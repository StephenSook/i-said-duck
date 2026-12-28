package com.stephensookra.isaidduck

import android.os.Looper
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
class ExampleScreenTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private fun start(scale: Float, font: Float = 1f) {
        Settings.Global.putFloat(page.activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, scale)
        val content = page.activity.bundled()
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(font)) {
                Look { App(content) }
            }
        }
        page.mainClock.advanceTimeBy(600)
    }

    private fun advance(ms: Long) {
        page.mainClock.advanceTimeBy(ms)
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test fun backgroundStopsPlaybackAndReplayStartsFresh() {
        start(1f)
        page.onNodeWithContentDescription("Play the example").assertIsDisplayed() // when the app opens, without scrolling
        page.mainClock.autoAdvance = false
        try {
            press("Play the example")
            advance(1800)
            press("Pause")
            advance(15000)
            doesNotSee("Try it yourself")
            press("Resume")
            advance(200)
            page.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
            page.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
            advance(15000)
            doesNotSee("Play again")
            press("Resume")
            advance(12000)
            sees("Try it yourself")
            press("Play again")
            advance(200)
            doesNotSee("Try it yourself")
            press("Close")
            advance(300)
            sees("Use my words")
            press("Draw what you would do")
            advance(600)
            sees("Seat 1 of 5")
        } finally {
            page.mainClock.autoAdvance = true
        }
    }

    @Config(qualifiers = "w320dp-h568dp-mdpi")
    @Test fun bothStillResultsAndNoChangeToPractice() {
        start(0f, 2f)
        val prefs = page.activity.getSharedPreferences("practice", 0)
        val prior = prefs.all.toMap()
        press("Play the example")
        sees("5 arrows, 5 plans.")
        sees("Seat 2 has the job.")
        doesNotSee("Pause")
        doesNotSee("Play again")
        checkButtons()
        doesNotSee("I read it differently")
        press("Try it yourself")
        shadowOf(Looper.getMainLooper()).idle()
        page.onNodeWithText("Draw what you would do").assertIsFocused()
        assertEquals(prior, prefs.all)
        sees("Use my words")
    }
}
