package com.atmoshaper.app

import android.net.Uri
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class NativeStationMediaRequestsTest {
    @Test
    fun onlyExactLocalMarkerCanResolveToCanonicalStationMedia() {
        val original = "https://media.atmoshaper.com/atmosphere/generative-fm/fixture/sample.ogg"
        val parsed = checkNotNull(NativeStationMediaRequest.parse(Uri.parse("$original?atmoStationRequest=42")))
        assertEquals(original, parsed.uri.toString())
        assertEquals(42, parsed.revision)
        for (rejected in listOf(
            original, "$original?atmoStationRequest=0", "$original?atmoStationRequest=01",
            "$original?atmoStationRequest=2147483648", "$original?atmoStationRequest=1&extra=2",
            "$original?atmoStationRequest=1#fragment", "$original?atmoStationRequest=%31",
            "${original.replace("media.atmoshaper.com", "other.example")}?atmoStationRequest=1",
            "${original.replace("/fixture/", "/%2e%2e/")}?atmoStationRequest=1",
            "https://media.atmoshaper.com/atmosphere/atmoshaper/v1/audio/ambient.ogg?atmoStationRequest=1",
        )) {
            assertNull(rejected, NativeStationMediaRequest.parse(Uri.parse(rejected)))
        }
    }

    @Test
    fun obsoleteConnectionsDisconnectWhileLatestWaitsForActualRetirement() {
        val scope = NativeStationMediaRequests()
        val executor = Executors.newSingleThreadExecutor()
        try {
            scope.open(1)
            scope.open(2)
            val stale = checkNotNull(scope.owner(1))
            val latest = checkNotNull(scope.owner(2))
            val heldSetup = HeldConnection()
            val heldBody = HeldConnection()
            val next = HeldConnection()
            assertTrue(stale.register(heldSetup))
            assertTrue(stale.register(heldBody))
            val bodyClosed = CountDownLatch(1)
            val allowClose = CountDownLatch(1)
            val body = object : InputStream() {
                override fun read(): Int = -1
                override fun close() {
                    bodyClosed.countDown()
                    check(allowClose.await(5, TimeUnit.SECONDS))
                    stale.released(heldBody)
                }
            }
            assertTrue(stale.opened(heldBody, body))
            val waitingStarted = CountDownLatch(1)
            val waiting = executor.submit<Boolean> { waitingStarted.countDown(); latest.register(next) }
            assertTrue(waitingStarted.await(5, TimeUnit.SECONDS))
            scope.cancel(1)
            assertTrue(heldSetup.disconnected.await(5, TimeUnit.SECONDS))
            assertTrue(heldBody.disconnected.await(5, TimeUnit.SECONDS))
            assertTrue(bodyClosed.await(5, TimeUnit.SECONDS))
            assertNull(scope.owner(1))
            assertFalse(stale.register(HeldConnection()))
            val early = runCatching { waiting.get(150, TimeUnit.MILLISECONDS) }.isSuccess
            assertFalse(early)
            allowClose.countDown()
            assertTrue(waiting.get(5, TimeUnit.SECONDS))
            assertFalse(next.disconnected.await(100, TimeUnit.MILLISECONDS))
            stale.released(heldSetup)
            latest.released(next)
        } finally {
            scope.close()
            executor.shutdownNow()
        }
    }

    private class HeldConnection : HttpURLConnection(URL("https://example.invalid/fixture")) {
        val disconnected = CountDownLatch(1)
        override fun disconnect() { disconnected.countDown() }
        override fun connect() = Unit
        override fun usingProxy() = false
    }
}
