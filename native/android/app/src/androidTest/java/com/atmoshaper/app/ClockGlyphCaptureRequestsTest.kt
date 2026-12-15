package com.atmoshaper.app

import androidx.compose.ui.geometry.Size
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ClockGlyphCaptureRequestsTest {
    private val size = Size(800f, 400f)
    private val resized = Size(640f, 320f)

    @Test
    fun allowsOneRetryAfterTheCurrentCaptureFails() {
        val captures = ClockGlyphCaptureRequests()
        val initial = checkNotNull(captures.begin(size))
        assertFalse(initial.retry)
        assertNull(captures.begin(size))

        captures.fail(initial)
        val retry = checkNotNull(captures.begin(size))
        assertTrue(retry.retry)
        assertFalse(captures.isCurrent(initial))
        assertTrue(captures.isCurrent(retry))

        captures.fail(retry)
        assertNull(captures.begin(size))
        assertFalse(checkNotNull(captures.begin(resized)).retry)
    }

    @Test
    fun staleFailureDoesNotRetryTheCaptureForANewerSize() {
        val captures = ClockGlyphCaptureRequests()
        val old = checkNotNull(captures.begin(size))
        val current = checkNotNull(captures.begin(resized))
        captures.fail(old)

        assertFalse(captures.isCurrent(old))
        assertTrue(captures.isCurrent(current))
        assertNull(captures.begin(resized))
    }

    @Test
    fun staleFailureDoesNotEraseTheCurrentCaptureRetry() {
        val captures = ClockGlyphCaptureRequests()
        val superseded = checkNotNull(captures.begin(size))
        val current = checkNotNull(captures.begin(resized))

        captures.fail(current)
        captures.fail(superseded)

        val retry = checkNotNull(captures.begin(resized))
        assertTrue(retry.retry)
        assertTrue(captures.isCurrent(retry))
        assertNull(captures.begin(resized))
    }
}
