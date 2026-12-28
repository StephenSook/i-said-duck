package com.stephensookra.isaidduck

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.FontScale
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.Recording
import com.stephensookra.isaidduck.screens.PlayRecording
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class RecordingScreenTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private fun open(broken: Boolean = false) {
        val content = page.activity.bundled()
        val run = Recording.list(content, """
            [{"madeUp":true,"group":"Group 1","people":5,"consent":"2030-01-02","scene":0,"kind":"first",
              "wording":"Somebody clear the alarm box before we go in.","recordedOn":"2030-01-02","sawRoundBefore":false}]
        """).single()
        val data = if (broken) "[" else "[" + File("../../../content/made-up/recorded-session.json").readText() + "]"
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(2f)) {
                Look { PlayRecording(content, run, { data }) {} }
            }
        }
        page.mainClock.advanceTimeBy(600)
        doesNotSee("Clear the box now.")
        doesNotSee("All five are you")
    }

    @Test fun drawAndReadInOrder() {
        open()
        pick("Go to", "Long gate")
        press("Lock my arrow")
        page.waitUntil { "2 rounds." in everythingSaid }
        sees("Your arrow.")
        sees("First words")
        sees("New words")
        assertTrue(everythingSaid.indexOf("First words") < everythingSaid.indexOf("New words"))
        sees("The words left this open.")
        checkButtons()
    }

    @Test fun skipAndRefuse() {
        open(broken = true)
        press("Skip drawing, show the five")
        page.waitUntil { Recording.REFUSAL in everythingSaid }
        doesNotSee("First words")
        checkButtons()
    }

    @Test fun emptyList() {
        val content = page.activity.bundled()
        page.setContent { Look { App(content) } }
        sees("Draw what you would do")
        doesNotSee("Choose a recording")
        doesNotSee(Recording.REFUSAL)
    }
}
