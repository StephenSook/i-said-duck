package com.stephensookra.isaidduck

import android.Manifest
import android.os.Build
import android.util.Log
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class LiveRoomTest : Hands<MainActivity>(MainActivity::class.java) {
    private fun join() {
        assumeTrue("Live room testing needs a debug build.", BuildConfig.DEBUG)
        val link = InstrumentationRegistry.getArguments().getString("roomInvite").orEmpty()
        assumeTrue("Give roomInvite a fresh player link to run this test.", link.isNotBlank())
        if (Build.VERSION.SDK_INT >= 37) {
            InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(
                page.activity.packageName, Manifest.permission.ACCESS_LOCAL_NETWORK,
            )
        }
        press("Join a room")
        page.onNode(hasContentDescription("Invite link")).performTextReplacement(link)
        press("Join")
        waitFor("Connected", 15)
        sees("Seat ")
    }

    private fun waitFor(words: String, seconds: Long) {
        page.waitUntil("\"$words\" on the page", seconds * 1000) { words in everythingSaid }
    }

    /** The computer that runs the room cuts the line at "drawn" and mends it at "held". */
    private fun tell(moment: String) = Log.i("DuckRound", moment)

    @Test fun joinsWithAPlayerLink() {
        join()
        press("Back")
    }

    /** Needs a coach and four more seats on the computer, and somebody there who cuts the line. */
    @Test fun playsARoundThroughALostLine() {
        assumeTrue("Give wholeRound true when the other seats are ready.", InstrumentationRegistry.getArguments().getString("wholeRound") == "true")
        join()
        val seat = Regex("Seat (\\d)").find(everythingSaid)!!.groupValues[1].toInt()
        tell("joined")
        waitFor("Lock my arrow", 30)
        checkButtons()
        doesNotSee("All five arrows")
        waitFor("Go to, ", 10)
        pick("Go to", "The corner")
        val drawn = everythingSaid.lines().first { "ends near" in it || "You leave" in it }
        page.activityRule.scenario.recreate()
        page.waitForIdle()
        waitFor("Lock my arrow", 15)
        sees(drawn)
        tell("drawn")
        waitFor("Reconnecting", 30)
        sees(drawn)
        press("Lock my arrow")
        waitFor("Offline. Will send when back.", 5)
        tell("held")
        waitFor("Which word did you act on?", 40)
        page.onNode(hasClickAction() and hasText("I took it this way") and hasText("I thought the words meant this.")).assertExists()
        page.onNode(hasClickAction() and hasText("I chose this") and hasText("I picked the move myself.")).assertExists()
        press("clear")
        press("I took it this way")
        waitFor("Waiting for the others.", 10)
        // Nobody else's answer is here before the reveal.
        (1..5).filter { it != seat }.forEach { doesNotSee("Seat $it") }
        tell("said why")
        waitFor("Open table", 60)
        (1..5).forEach { sees("Seat $it: \"clear\". I took it this way.") }
        checkButtons()
        tell("revealed")
        press("Open table")
        press("Back to arrows")
        tell("table")
        waitFor("last line", 60)
        tell("finished")
    }
}
