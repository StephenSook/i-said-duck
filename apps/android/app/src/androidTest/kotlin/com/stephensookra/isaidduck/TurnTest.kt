package com.stephensookra.isaidduck

import android.content.pm.ActivityInfo
import android.content.res.Configuration
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Turns the page on a real phone in the middle of a drawing, and turns it back. */
@RunWith(AndroidJUnit4::class)
class TurnTest : Hands<MainActivity>(MainActivity::class.java) {
    private fun turn(to: Int, expected: Int) {
        page.activityRule.scenario.onActivity { it.requestedOrientation = to }
        page.waitUntil(10_000) { page.activity.resources.configuration.orientation == expected }
        page.waitUntil { drawnLine != null }
    }

    @Test
    fun aHalfDrawnArrowSurvivesTurningThePhone() {
        press("Draw what you would do")
        drag()
        pick("Leave", "After 3 seconds")
        val before = drawnLine
        assertTrue("The drag drew nothing:\n$everythingSaid", before != null)

        turn(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE, Configuration.ORIENTATION_LANDSCAPE)
        assertEquals(before, drawnLine)
        checkButtons()
        turn(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT, Configuration.ORIENTATION_PORTRAIT)
        assertEquals(before, drawnLine)
    }
}
