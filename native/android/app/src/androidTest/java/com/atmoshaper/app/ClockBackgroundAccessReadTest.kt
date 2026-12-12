package com.atmoshaper.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ClockBackgroundAccessReadTest {
    @Test
    fun ambiguousExportCanRecoverExactOwnedBackgroundDuringSameClockVisit() = runBlocking {
        val reads = listOf(null, ClockBackgroundAccess.unavailable, owned())
        var attempts = 0
        val recovered = readClockBackgroundAccessWithRetry(read = { reads[attempts++] }, wait = {})
        assertEquals(ClockAccessStatus.Verified, recovered.status)
        assertEquals(setOf(effectId), recovered.ownedIds)
        assertEquals(3, attempts)
    }

    @Test
    fun stableMissingInvalidAndNoGrantAreNeverRetried() = runBlocking {
        listOf(result("missing"), result("invalid"), result("no-grant", issuedAt = issued)).forEach { terminal ->
            var attempts = 0
            val exact = readClockBackgroundAccessWithRetry(read = {
                if (attempts++ == 0) terminal else owned()
            }, wait = { error("Exact denial must not be retried") })
            assertEquals(terminal, exact)
            assertEquals(1, attempts)
        }
    }

    @Test
    fun failedExportRetriesAreBoundedAndRetainFreeOnlyAccess() = runBlocking {
        var attempts = 0
        val result = readClockBackgroundAccessWithRetry(read = {
            attempts++
            error("Transient packaged WebView failure")
        }, wait = {})
        assertEquals(ClockBackgroundAccess.unavailable, result)
        assertEquals(4, attempts)
    }

    @Test
    fun replacedGenerationCannotPublishItsPendingOwnedGrant() = runBlocking {
        val generations = MutableStateFlow(false)
        val waiting = CompletableDeferred<Unit>()
        val newDenial = CompletableDeferred<ClockBackgroundAccess>()
        val stale = CompletableDeferred<ClockBackgroundAccess>()
        val reader = launch(start = CoroutineStart.UNDISPATCHED) {
            generations.collectLatest { replacement ->
                if (replacement) {
                    newDenial.complete(readClockBackgroundAccessWithRetry(
                        read = { result("missing") }, wait = { error("Exact missing result must be terminal") },
                    ))
                } else {
                    var attempts = 0
                    stale.complete(readClockBackgroundAccessWithRetry(
                        read = { if (attempts++ == 0) null else owned() },
                        wait = {
                            waiting.complete(Unit)
                            CompletableDeferred<Unit>().await()
                        },
                    ))
                }
            }
        }
        try {
            withTimeout(3_000L) {
                waiting.await()
                generations.value = true
                assertEquals(ClockAccessStatus.Missing, newDenial.await().status)
                assertEquals(false, stale.isCompleted)
            }
        } finally {
            reader.cancelAndJoin()
        }
    }

    private companion object {
        const val effectId = "massage-lab-prismatic-burst"
        const val issued = 1_800_000_000_000L

        fun owned() = result("verified", issuedAt = issued, owned = listOf(effectId))

        fun result(status: String, issuedAt: Long? = null, owned: List<String> = emptyList()) =
            ClockBackgroundAccess.decode(JSONObject()
                .put("status", status)
                .put("issuedAt", issuedAt ?: JSONObject.NULL)
                .put("paidThrough", JSONObject.NULL)
                .put("clockValidAfter", issuedAt?.minus(60_000L) ?: JSONObject.NULL)
                .put("ownedIds", JSONArray(owned)).toString())
    }
}
