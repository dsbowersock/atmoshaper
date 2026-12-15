package com.atmoshaper.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ClockKaleidoscopeReadoutProfileTest {
    private val stock = ClockAppearance.readOnly.copy(glow = true, shadow = true)

    @Test
    fun acceptsOnlyTheMeasuredActiveNativeReadout() {
        assertTrue(stock.hasMeasuredStockClockReadout())
        listOf(
            stock.copy(twentyFourHour = true),
            stock.copy(seconds = true),
            stock.copy(font = ClockTypeface.Sans),
            stock.copy(color = "#E4E4EF"),
            stock.copy(glow = false),
            stock.copy(glowColor = "#AA7722"),
            stock.copy(glowStrength = 0.55f),
            stock.copy(shadow = false),
            stock.copy(shadowColor = "#FFFFFF"),
            stock.copy(shadowStrength = 0.55f),
            stock.copy(shadowDirection = 60f),
            stock.copy(shadowDistance = 15f),
            stock.copy(shadowFeather = 12f),
            stock.copy(stroke = true),
            stock.copy(rotation = true),
            stock.copy(forwardGlow = true),
        ).forEach { assertFalse(it.hasMeasuredStockClockReadout()) }
    }

    @Test
    fun kaleidoscopeCanIncludeLiveSecondsWithoutWideningOtherReadoutSettings() {
        val seconds = stock.copy(seconds = true)
        assertFalse(seconds.hasMeasuredStockClockReadout())
        assertTrue(seconds.hasMeasuredStockClockReadout(allowSeconds = true))
        assertFalse(seconds.copy(twentyFourHour = true).hasMeasuredStockClockReadout(allowSeconds = true))
        assertFalse(seconds.copy(font = ClockTypeface.Sans).hasMeasuredStockClockReadout(allowSeconds = true))
        assertFalse(seconds.copy(glow = false).hasMeasuredStockClockReadout(allowSeconds = true))
    }

    @Test
    fun measuredTwentyFourHourProfileKeepsItsOwnClockScope() {
        val twentyFourHour = stock.copy(twentyFourHour = true)
        assertTrue(twentyFourHour.hasMeasuredStockTwentyFourHourReadout())
        assertFalse(stock.hasMeasuredStockTwentyFourHourReadout())
        assertFalse(twentyFourHour.copy(seconds = true).hasMeasuredStockTwentyFourHourReadout())
        assertFalse(twentyFourHour.copy(font = ClockTypeface.Sans).hasMeasuredStockTwentyFourHourReadout())
        assertFalse(twentyFourHour.copy(glow = false).hasMeasuredStockTwentyFourHourReadout())
    }

    @Test
    fun keepsInactiveSavedEffectsAndOtherPreferencesEligible() {
        assertTrue(
            stock.copy(
                color = "#ffffff",
                glowColor = "#ff7a1a",
                keepAwake = !stock.keepAwake,
                strokeWidth = 2f,
                rotationRange = 20f,
                forwardGlowLength = 1.5f,
            ).hasMeasuredStockClockReadout(),
        )
    }
}
