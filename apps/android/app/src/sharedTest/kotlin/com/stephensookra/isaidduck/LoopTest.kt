package com.stephensookra.isaidduck

import androidx.activity.ComponentActivity
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.FontScale
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.isPopup
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.Content
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Plays the app the way a person does: read the words, touch the buttons. */
abstract class Hands<A : ComponentActivity>(kind: Class<A>) {
    @get:Rule
    val page = createAndroidComposeRule(kind)

    private val nodes get() = page.onAllNodes(SemanticsMatcher("any") { true }).fetchSemanticsNodes()

    private fun SemanticsNode.says(): String = (config.getOrNull(SemanticsProperties.ContentDescription).orEmpty() + config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text }).joinToString(" ")

    protected val everythingSaid get() = nodes.joinToString("\n") { it.says() }

    /** Every button on this page has words and is at least 48 dp high and wide. */
    protected fun checkButtons() {
        val buttons = page.onAllNodes(hasClickAction()).fetchSemanticsNodes()
        assertTrue("No button was found, so nothing was checked", buttons.isNotEmpty())
        val least = 47.9f * page.density.density
        for (button in buttons) {
            val isField = button.config.contains(SemanticsActions.SetText)
            assertTrue("A button on this page has no words: ${button.config}", button.says().isNotBlank() || isField)
            assertTrue("\"${button.says()}\" is only ${button.size.width / page.density.density} by ${button.size.height / page.density.density} dp", button.size.width >= least && button.size.height >= least)
        }
    }

    protected fun press(words: String) {
        page.mainClock.advanceTimeBy(500)
        val button = page.onNode(hasClickAction() and (hasText(words) or hasContentDescription(words)))
        if (button.fetchSemanticsNode().canScroll()) button.performScrollTo()
        button.assertIsDisplayed().performClick()
        page.waitForIdle()
    }

    private fun SemanticsNode.canScroll() = generateSequence(parent) { it.parent }.any { it.config.contains(SemanticsActions.ScrollBy) }

    protected fun pick(list: String, choice: String) {
        page.onNode(hasContentDescription("$list, ", substring = true)).performScrollTo().performClick()
        page.onNode(hasText(choice) and hasAnyAncestor(isPopup())).performScrollTo().performClick()
        page.waitForIdle()
    }

    protected fun sees(words: String) = assertTrue("\"$words\" is not on this page:\n$everythingSaid", words in everythingSaid)
    protected fun doesNotSee(words: String) = assertTrue("\"$words\" may not be on this page yet", words !in everythingSaid)

    /** Seat 1 starts at 6, 6 on a map of 76 by 52. The line goes around the wall next to it. */
    protected fun drag() = page.onNodeWithTag("map").performScrollTo().performTouchInput {
        fun at(x: Float, y: Float) = Offset(x / 76 * width, y / 52 * height)
        down(at(6f, 6f))
        listOf(at(7f, 9f), at(7.5f, 13f), at(8f, 17f), at(14f, 18f), at(23f, 19f)).forEach { moveTo(it) }
        up()
    }

    protected val drawnLine get() = Regex("You leave at 3 s and get there at \\d+ s\\.").find(everythingSaid)?.value
}

@RunWith(AndroidJUnit4::class)
class LoopTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private lateinit var content: Content

    @Before
    fun read() {
        content = page.activity.bundled()
    }

    private fun start(textSize: Float = 1f) = page.setContent {
        DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(textSize)) { Look { App(content) } }
    }

    private fun drawFive() {
        val places = listOf("The corner", "Long gate", "Garden", "Middle gap", "Low road")
        places.forEachIndexed { i, place ->
            sees("Seat ${i + 1} of 5")
            sees("All five are you. Nobody else has answered.")
            pick("Go to", place)
            pick("Leave", "After 2 seconds")
            if (i == 1) pick("Ability", "Drone")
            checkButtons()
            // Before the reveal a page never says where another seat went, what the coach hoped for, or the later count.
            places.take(i).forEach { doesNotSee("ends near $it") }
            doesNotSee("hoped")
            doesNotSee("Later matches")
            press("Lock my arrow")
        }
    }

    private fun playWholeLoop(textSize: Float) {
        start(textSize)
        sees("Same words. Five ways.")
        sees("30 of 50 rounds")
        checkButtons()
        press("Use my words")
        page.onNode(hasContentDescription("Your sentence")).performScrollTo().performTextReplacement("Go and look at the box.")
        checkButtons()
        press("Draw what you would do")
        sees("Go and look at the box.")
        drawFive()

        sees("Five arrows locked")
        checkButtons()
        press("Show all five")
        sees("All five arrows")
        sees("All five were you")
        sees("This version does not say who owns the spot. It only shows the arrows.")
        sees("Seat 2 leaves at 2 seconds and ends near Long gate")
        sees("The coach hoped for: one person clears it with an ability.")
        checkButtons()
        press("Change the words")
        sees("You said: \"Go and look at the box.\"")
        page.onNode(hasText("Say when", substring = true) and hasClickAction()).performScrollTo().performClick()
        checkButtons()
        press("Try it on a similar round")
        sees("Clear the alarm box in the first five seconds, then we all go in.")
        drawFive()

        press("Show all five")
        press("Put both side by side")
        sees("First words.")
        sees("New words.")
        sees("Two similar rounds, not the same one. All 10 arrows were you.")
        checkButtons()
        press("Write the last line")
        checkButtons()
        press("Make the card")
        sees("One job, one person")
        sees("Seat 2 checks it with a drone, before anyone goes in. Skip it if you see it is not there.")
        sees("Later matches")
        sees("Made up, like every team and count in this copy.")
        checkButtons()
        press("Start again")
        sees("Same words. Five ways.")
    }

    @Test
    fun theWholeLoopAtNormalTextSize() = playWholeLoop(1f)

    @Test
    fun theWholeLoopAtDoubleTextSize() = playWholeLoop(2f)

    @Test
    fun aLockWithNoArrowSaysWhatToDo() {
        start()
        press("Draw what you would do")
        press("Lock my arrow")
        sees("There is no path yet. Drag from your dot to where you would go, or choose a place.")
        sees("Seat 1 of 5")
    }

    @Test
    fun backClosesThePageOnTop() {
        start()
        press("About")
        sees("Made-up rounds only")
        sees("isn't endorsed by Riot Games")
        checkButtons()
        page.runOnUiThread { page.activity.onBackPressedDispatcher.onBackPressed() }
        page.waitForIdle()
        sees("Same words. Five ways.")
    }

    @Test
    fun oneArrowIsEnoughAndTheOtherSeatsSayNoAnswer() {
        start()
        press("Draw what you would do")
        pick("Go to", "The corner")
        press("Lock my arrow")
        press("Show it now, with 1 of 5")
        sees("One arrow")
        sees("This one was you")
        sees("No answer from seat 2, seat 3, seat 4, seat 5.")
        press("Finish with these words")
        page.onNode(hasText("Leave this open on purpose")).performScrollTo().performClick()
        press("Make the card")
        sees("Still open: nobody has this job.")
    }
}

/** The app's own activity, closed and opened again by Android. */
@RunWith(AndroidJUnit4::class)
class KeepTest : Hands<MainActivity>(MainActivity::class.java) {
    @Test
    fun aHalfDrawnArrowIsKept() {
        press("Draw what you would do")
        drag()
        pick("Leave", "After 3 seconds")
        pick("Ability", "Smoke")
        val before = drawnLine
        assertTrue("The drag drew nothing:\n$everythingSaid", before != null)

        page.activityRule.scenario.recreate()
        page.waitForIdle()
        assertEquals(before, drawnLine)
        sees("Ability, Smoke")
        press("Lock my arrow")
        sees("Seat 2 of 5")
    }
}
