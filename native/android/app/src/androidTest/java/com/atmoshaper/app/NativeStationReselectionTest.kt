package com.atmoshaper.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeStationReselectionTest {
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
}
