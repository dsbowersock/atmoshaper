package com.atmoshaper.app

import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Process
import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Direction
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeMusicJourneyTest {
    private val device = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())

    @Test
    fun reselectionDuringCommitFollowsTheActualIncumbentAndLatestIntent() {
        val state = NativeStationReselection()
        val a = NativeStationSelection("A", savedOnly = true)
        val c = NativeStationSelection("C", savedOnly = false)
        assertTrue(state.defer(a, "A", awaitingCommit = true))
        assertNull("Canceled B leaves A active; no new preparation", state.resolve("A"))
        assertTrue(state.defer(a, "A", awaitingCommit = true))
        assertEquals("B committed before its cancel; A must be selected again", a, state.resolve("B"))
        assertNull(state.resolve("B"))
        assertTrue(state.defer(a, "A", awaitingCommit = true))
        assertFalse(state.defer(c, "A", awaitingCommit = true))
        assertNull("C superseded the deferred A request", state.resolve("B"))
        assertTrue(state.defer(a, "A", awaitingCommit = true))
        state.clear()
        assertNull("Stop or Pause must discard deferred playback", state.resolve("B"))
    }

    @Test
    fun musicControlsAreNativeAndIdleUntilPlay() {
        ActivityScenario.launch(HomeActivity::class.java).use {
            openMusic()
            text("aisatsana (generative remix)")
            text("Play")
            assertFalse(device.hasObject(By.text("Playing")))
            assertFalse(device.hasObject(By.clazz("android.webkit.WebView")))
        }
    }

    @Test
    fun stationSearchShowsExistingCreditsAndExplainsUnsupportedPlayback() {
        ActivityScenario.launch(HomeActivity::class.java).use {
            openMusic()
            chooseStation("Little Bells")
            text("Ready to play")
            text("Credits").click()
            text("Alex Bainter")
            text("MIT")
            device.pressBack()
            chooseStation("Drone")
            text("This station's engine is unavailable in the native player.")
            assertFalse(checkNotNull(text("Play").parent).isEnabled)
        }
    }

    @Test
    fun androidFocusResumesAnInterruptionUntilTheUserStops() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("verifyAisatsana") == "true")
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val audio = context.getSystemService(AudioManager::class.java)
        val interruption = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build())
            .setOnAudioFocusChangeListener { }
            .build()
        ActivityScenario.launch(HomeActivity::class.java).use {
            openMusic()
            text("Play").click()
            text("Playing", timeout = 60_000)
            try {
                assertEquals(AudioManager.AUDIOFOCUS_REQUEST_GRANTED, audio.requestAudioFocus(interruption))
                text("Interrupted")
                audio.abandonAudioFocusRequest(interruption)
                text("Playing")
                assertEquals(AudioManager.AUDIOFOCUS_REQUEST_GRANTED, audio.requestAudioFocus(interruption))
                text("Interrupted")
                text("Stop").click()
                text("Ready to play")
                audio.abandonAudioFocusRequest(interruption)
                assertFalse(device.wait(Until.hasObject(By.text("Playing")), 2_000))
            } finally {
                audio.abandonAudioFocusRequest(interruption)
                device.findObject(By.text("Stop"))?.run { if (isEnabled) click() }
            }
        }
    }

    @Test
    fun independentForegroundClaimantInterruptsAndStopPreventsRecovery() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        assumeTrue(InstrumentationRegistry.getArguments().getString("verifyAisatsana") == "true")
        val claimantPackage = instrumentation.context.packageName
        val claimant = "$claimantPackage/com.atmoshaper.app.FocusClaimActivity"
        val home = "${instrumentation.targetContext.packageName}/com.atmoshaper.app.HomeActivity"
        fun openClaimant() {
            device.executeShellCommand("am start -W -f 0x10000000 -n $claimant")
            val uid = checkNotNull(device.wait(Until.findObject(By.textStartsWith("Claimant UID: ")), 10_000))
                .text.substringAfter(": ").toInt()
            assertNotEquals("Instrumentation focus must come from another UID", Process.myUid(), uid)
        }
        fun expectAudioStatus(expected: NativeAudioStatus) {
            val deadline = SystemClock.elapsedRealtime() + 10_000
            while (NativeAudio.status.value != expected && SystemClock.elapsedRealtime() < deadline) {
                SystemClock.sleep(50)
            }
            assertEquals(expected, NativeAudio.status.value)
        }
        ActivityScenario.launch(HomeActivity::class.java).use {
            openMusic()
            text("Play").click()
            text("Playing", timeout = 60_000)
            try {
                openClaimant()
                text("Claim focus").click()
                text("Focus granted")
                expectAudioStatus(NativeAudioStatus.Interrupted)
                text("Release focus").click()
                text("Focus released")
                expectAudioStatus(NativeAudioStatus.Playing)
                text("Claim focus").click()
                text("Focus granted")
                expectAudioStatus(NativeAudioStatus.Interrupted)
                device.executeShellCommand("am start -W -f 0x10000000 -n $home")
                if (!device.hasObject(By.text("Stop"))) openMusic()
                text("Stop").click()
                expectAudioStatus(NativeAudioStatus.Idle)
                openClaimant()
                text("Release focus").click()
                text("Focus released")
                SystemClock.sleep(2_000)
                assertEquals(NativeAudioStatus.Idle, NativeAudio.status.value)
            } finally {
                device.executeShellCommand("am start -W -f 0x10000000 -n $claimant")
                device.wait(Until.findObject(By.text("Release focus")), 3_000)?.click()
                device.pressBack()
                device.executeShellCommand("am start -W -f 0x10000000 -n $home")
                device.findObject(By.text("Stop"))?.run { if (isEnabled) click() }
            }
        }
    }

    private fun openMusic() {
        repeat(5) {
            if (device.findObject(By.text("Music")) == null) {
                device.findObject(By.scrollable(true))?.scroll(Direction.DOWN, 0.55f)
            }
        }
        text("Music").click()
    }

    private fun chooseStation(title: String) {
        text("Search stations").click()
        val field = checkNotNull(device.wait(Until.findObject(By.res("native_station_query")), 10_000))
        field.setText(title)
        // The search textbox and result have identical accessibility text.
        checkNotNull(device.wait(Until.findObject(By.text(title).clazz("android.widget.TextView")), 10_000)).click()
        check(device.wait(Until.gone(By.res("native_station_query")), 10_000)) { "Station picker stayed open" }
        text(title)
    }

    private fun text(label: String, timeout: Long = 10_000): UiObject2 =
        checkNotNull(device.wait(Until.findObject(By.text(label)), timeout)) { "Expected '$label'" }
}
