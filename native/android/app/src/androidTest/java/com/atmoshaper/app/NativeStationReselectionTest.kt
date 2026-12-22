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
    fun retryOnlyMatchesTheCurrentFailedSelection() {
        val failed = NativeStationPending("B", savedOnly = true, revision = 2, failed = true)
        assertTrue(failed.matchesFailedRetry("B", 2))
        assertFalse(failed.matchesFailedRetry(null, 2))
        assertFalse(failed.matchesFailedRetry("C", 2))
        assertFalse(failed.matchesFailedRetry("B", -1))
        assertFalse(failed.copy(id = "C", revision = 3).matchesFailedRetry("B", 2))
        assertFalse(failed.copy(revision = 3).matchesFailedRetry("B", 2))
        assertFalse(failed.copy(failed = false).matchesFailedRetry("B", 2))
    }

    @Test
    fun reselectionDuringCommitFollowsTheActualIncumbentAndLatestIntent() {
        val state = NativeStationReselection()
        val a = NativeStationSelection("A", savedOnly = true)
        val b = NativeStationSelection("B", savedOnly = false)
        val c = NativeStationSelection("C", savedOnly = false)
        assertTrue(state.defer(a, "A", authorizedId = "B"))
        assertNull("Canceled B leaves A active; no new preparation", state.resolve("A"))
        assertTrue(state.defer(a, "A", authorizedId = "B"))
        assertEquals("B committed before its cancel; A must be selected again", a, state.resolve("B"))
        assertNull(state.resolve("B"))
        assertTrue(state.defer(a, "A", authorizedId = "B"))
        assertFalse(state.defer(c, "A", authorizedId = "B"))
        assertNull("C superseded the deferred A request", state.resolve("B"))
        assertTrue(state.defer(a, "A", authorizedId = "B"))
        state.clear()
        assertNull("Stop or Pause must discard deferred playback", state.resolve("B"))

        assertTrue(state.defer(a, "A", "B"))
        assertTrue(state.defer(b, "A", "B"))
        assertNull("A→B→A→B resolves to the committed B without replay", state.resolve("B"))
        assertTrue(state.defer(a, "A", "B"))
        assertTrue(state.defer(b, "A", "B"))
        assertEquals("If the earlier B was canceled, select B again", b, state.resolve("A"))
        assertFalse(state.defer(c, "A", "B"))
        assertTrue(state.defer(b, "A", "B"))
        assertNull("A→B→C→B avoids duplicate active B", state.resolve("B"))
        assertFalse(state.defer(c, "A", "B"))
        assertTrue(state.defer(b, "A", "B"))
        assertEquals(b, state.resolve("A"))
        assertFalse(state.defer(a, "A", null))

        assertFalse(state.defer(c, null, "B"))
        assertTrue(state.defer(b, null, "B"))
        assertTrue("The first authorized station still owns deferred work", state.hasDeferred)
        assertEquals("B→C→B with no incumbent replays B if its first authorization was canceled", b, state.resolve(null))
        assertFalse(state.hasDeferred)
        assertFalse(state.defer(c, null, "B"))
        assertTrue(state.defer(b, null, "B"))
        assertNull("B→C→B with no incumbent resolves the first successful B", state.resolve("B"))
        assertFalse(state.hasDeferred)
    }
}
