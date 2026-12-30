package com.stephensookra.isaidduck

import android.content.Context
import androidx.activity.ComponentActivity
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.FontScale
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.core.content.edit
import androidx.core.content.getSystemService
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.isOff
import androidx.compose.ui.test.isOn
import androidx.compose.ui.test.isPopup
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.Content
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.runner.RunWith

/** Plays the app the way a person does: read the words, touch the buttons. */
abstract class Hands<A : ComponentActivity>(kind: Class<A>) {
    /** A phone keeps the practice of the test before this one. Each test starts like a new player, before the page opens. */
    @get:Rule(order = 0)
    val newPlayer = object : ExternalResource() {
        override fun before() {
            ApplicationProvider.getApplicationContext<Context>()
                .getSharedPreferences("practice", Context.MODE_PRIVATE).edit(commit = true) { clear() }
        }
    }

    @get:Rule(order = 1)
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
        if (words == "Show all five" || words.startsWith("Show it now")) {
            page.waitUntil { "Open table" in everythingSaid }
        }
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

    protected fun drawFive() {
        val places = listOf("The corner", "Long gate", "Garden", "Middle gap", "Low road")
        places.forEachIndexed { i, place ->
            sees("Seat ${i + 1} of 5")
            sees("All five are you. Nobody else has answered.")
            pick("Go to", place)
            pick("Leave", "After 2 seconds")
            if (i == 0) pick("Ability", "Drone")
            checkButtons()
            // Before the reveal a page never says where another seat went, what the coach hoped for, or the later count.
            places.take(i).forEach { doesNotSee("ends near $it") }
            doesNotSee("hoped")
            doesNotSee("The Geese set the alarm box here in 12 of 20 rounds")
            press("Lock my arrow")
        }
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

    @Test fun practiceChoicesAtLargeText() {
        start(2f)
        for (map in content.examples) {
            if (map !== content) pick("Map", map.mapName)
            for (record in map.choices()) {
                val opening = map.opening(record.scene.id)
                val label = if (opening.place == null) "Opponent" else "Way in"
                pick(label, opening.label)
                sees(opening.words)
                sees(opening.why)
                checkButtons()
            }
        }
        press("Use my words")
        page.onNode(hasText(content.examples.last().opening("court-3").goal.say)).assert(isOn())
    }

    @Test fun pastingTwoLinesKeepsTheWordsApart() {
        start()
        press("Use my words")
        page.onNode(hasContentDescription("Your sentence")).performTextReplacement("Clear\nthe box.")
        press("Draw what you would do")
        sees("Clear the box.")
    }

    @Test fun sixRevealsIncludingSameWords() {
        start()
        press("Draw what you would do")
        for (number in 1..6) {
            press("Stay here")
            press("Lock my arrow")
            press("Show it now, with 1 of 5")
            if (number > 1) press("Put both side by side")
            if (number == 6) {
                sees("That was the last round.")
                doesNotSee("Change the words again")
                break
            }
            press(if (number == 1) "Change the words" else "Change the words again")
            if (number == 1) press("Same words again")
            else page.onNode(hasContentDescription("New sentence")).performScrollTo().performTextReplacement("Clear the box on $number.")
            press("Try it on a similar round")
        }
    }

    private fun playWholeLoop(textSize: Float) {
        start(textSize)
        sees("Same words. Five ways.")
        sees("30 of 50 rounds")
        sees("Alarm box, 30 of 50")
        val actions = listOf("Draw what you would do", "Play the example", "Join a room")
        val order = actions.map { everythingSaid.indexOf(it) }
        assertTrue(order.first() >= 0 && order.zipWithNext().all { (a, b) -> a < b })
        sees("For VALORANT coaches. Say one sentence. Five players draw their moves. How many plans do you see?")
        sees("Our estimate: 44% to 66% of rounds.")
        sees("Jan 10, 2030 to Apr 10, 2030")
        checkButtons()
        doesNotSee("Answers you would be happy with")
        press("Use my words")
        sees("Answers you would be happy with")
        page.onNode(hasContentDescription("Your sentence")).performScrollTo().performTextReplacement("Go and look at the box.")
        checkButtons()
        press("Draw what you would do")
        sees("Go and look at the box.")
        sees("Drag where you go")
        drawFive()

        sees("Five arrows locked")
        checkButtons()
        press("Show all five")
        sees("5 arrows, 5 plans.")
        for (seat in 1..5) page.onNode(hasText("Seat $seat")).assertExists()
        sees("All five are you")
        sees("A small wobble could change who reaches the spot in time. So we do not score it.")
        doesNotSee("The words left this open.")
        press("Open table")
        sees("Too close to call.")
        for (words in listOf("The spot is covered", "The spot stays open", "That covers the spot")) doesNotSee(words)
        press("Back to arrows")
        sees("Seat 2 leaves at 2 seconds and ends near Long gate")
        sees("There at")
        checkButtons()
        press("Change the words")
        sees("You said: \"Go and look at the box.\"")
        doesNotSee("right away.")
        doesNotSee("Seat to name")
        page.onNode(hasContentDescription("New sentence")).performScrollTo().performTextReplacement("Somebody clear the alarm box right away.")
        checkButtons()
        press("Try it on a similar round")
        sees("Somebody clear the alarm box right away.")
        drawFive()

        press("Show all five")
        press("Put both side by side")
        sees("First words.")
        sees("New words.")
        sees("Two similar rounds, not the same one.")
        sees("Neither round tells us who has the job.")
        sees("We cannot tell if the new words helped.")
        checkButtons()
        press("Write the last line")
        sees("Too close to call. Choose who has the job or leave it open.")
        sees("Which seat?, Choose one seat")
        page.onNode(hasText("Leave this open on purpose.") and hasClickAction()).assert(isOff())
        checkButtons()
        press("Make the card")
        sees("One person needs the job. Choose one seat.")
        pick("Which seat?", "Seat 2")
        sees("Which seat?, Seat 2")
        doesNotSee("One person needs the job.")
        press("Make the card")
        sees("One job. One person.")
        sees("The coach chose Seat 2. The drawing did not settle it. Seat 2 checks it with a drone, before anyone goes in. Skip it if you see it is not there.")
        sees("The Geese set the alarm box here in 12 of 20 rounds")
        sees("Made-up teams, map and counts.")
        sees("Do they still do this?")
        sees("What each player takes away")
        sees("Use this card the day before. Keep it out of the match.")
        sees("Answers you would be happy with were locked at")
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
        sees("There is no path yet. Drag from your dot to where you would go.")
        sees("Seat 1 of 5")
    }

    private fun stay(on: Boolean) = page.onNode(hasText("Stay here") and hasClickAction()).performScrollTo().assert(if (on) isOn() else isOff())

    @Test fun coachReading() {
        start(2f)
        press("Draw what you would do")
        repeat(2) {
            pick("Go to", "The corner")
            press("Lock my arrow")
        }
        press("Show it now, with 2 of 5")
        val edit = "I read it differently"
        press(edit)
        sees("Who clears the spot?")
        press("Nobody")
        press("Cancel")
        doesNotSee("Use our reading")
        press(edit)
        press("Two or more seats")
        sees("Which seats?")
        press("Seat 2")
        page.onNode(hasText("Use my reading") and hasClickAction()).assertIsNotEnabled()
        page.onNode(hasText("Seat 3") and hasClickAction()).assertDoesNotExist()
        checkButtons()
        press("Seat 1")
        press("Use my reading")
        sees("Seats 1 and 2 cleared it.")
        press("Use our reading")
        sees("You asked for one. Two went.")
        press(edit)
        press("One seat")
        sees("Which seat?")
        press("Seat 1")
        press("Use my reading")
        sees("Seat 1 cleared it.")
        sees("The coach read it this way.")
        sees("Our reading was that nobody cleared it.")
        press("Open table")
        sees("Times follow the drawn paths.")
        doesNotSee("The spot stays open")
        press("Back to arrows")
        press("Change the words")
        sees("Seat to name, Seat 1")
        press("Try it on a similar round")
        press("Stay here")
        press("Lock my arrow")
        press("Show it now, with 1 of 5")
        doesNotSee("Use our reading")
        press(edit)
        press("I cannot tell")
        press("Use my reading")
        press("Put both side by side")
        sees("Before: the coach says Seat 1 cleared it. After: the coach cannot tell.")
        press("Finish with these words")
        doesNotSee("With what?")
        press("Leave this open on purpose.")
        press("Make the card")
        sees("The coach cannot tell. Still open: nobody has this job.")
        sees("Round recap")
        sees("Share as picture")
        press("Copy for team chat")
        page.runOnIdle {
            val clip = page.activity.getSystemService<android.content.ClipboardManager>()?.primaryClip
            assertTrue(requireNotNull(clip).getItemAt(0).text.toString().contains("The coach read it this way. The coach cannot tell."))
        }
        press("Start again")
    }

    @Test fun anotherTeam() {
        start(2f)
        doesNotSee("Way in")
        for (place in listOf("Roof hatch", "Our turret", "The corner")) {
            if (place == "The corner") pick("Way in", "Bakery door")
            doesNotSee("Another team")
            press("Draw what you would do")
            press("Stay here")
            press("Lock my arrow")
            press("Show it now, with 1 of 5")
            doesNotSee("Another team")
            press("Finish with these words")
            press("Leave this open on purpose.")
            press("Make the card")
            checkButtons()
            press("Another team")
            sees("They set up at $place.")
        }
    }

    @Test fun teamPlanAndSeatChoice() {
        start()
        press("Use my words")
        press("Nobody spends anything on it")
        press("Draw what you would do")
        repeat(5) {
            press("Stay here")
            press("Lock my arrow")
        }
        press("Show all five")
        press("Write the last line")
        sees("Nobody uses an ability here.")
        sees("Change this if")
        doesNotSee("With what?")
        doesNotSee("Which seat?")
        checkButtons()
        press("Give one player the job instead")
        sees("With what?")
        sees("Skip it if")
        pick("Which seat?", "Seat 2")
        press("Make the card")
        sees("The coach chose Seat 2. Seat 2 checks it with a drone, when we go in. Skip it if they move it.")
        sees("Seat 2. This is your job.")
        sees("Copy for team chat")
        sees("One job. One person.")
        sees("Share as picture")
        checkButtons()
    }

    @Test
    fun aPlayerCanStayOnTheirDot() {
        start()
        press("Draw what you would do")
        pick("Go to", "The corner")
        pick("Leave", "After 2 seconds")
        pick("Ability", "Smoke")
        stay(on = false)
        press("Stay here")
        stay(on = true)
        sees("You stay on your dot.")
        sees("Go to, Choose a place")
        doesNotSee("You leave at")
        doesNotSee("Leave, ")
        doesNotSee("Use it, ")
        checkButtons()

        // A place, a drag and a second press each end the stay. The time starts again at 0.
        pick("Go to", "Garden")
        stay(on = false)
        sees("You leave at 0 s")
        press("Stay here")
        drag()
        stay(on = false)
        sees("You leave at 0 s")
        press("Stay here")
        press("Stay here")
        stay(on = false)
        press("Lock my arrow")
        sees("There is no path yet.")

        press("Stay here")
        doesNotSee("There is no path yet.")
        press("Lock my arrow")
        sees("Seat 2 of 5")
        press("Show it now, with 1 of 5")
        sees("1 arrow. Seat 1 stays put, with a smoke.")
        doesNotSee("Seat 1 leaves")
    }

    @Test
    fun aRingGoesAroundTheDotOfSomebodyWhoStays() {
        start()
        press("Draw what you would do")
        fun map() = page.onNodeWithTag("map").performScrollTo().captureToImage().toPixelMap()
        val before = map()
        press("Stay here")
        val after = map()
        val changed = (0 until after.height).flatMap { y -> (0 until after.width).filter { x -> before[x, y] != after[x, y] }.map { x -> Offset(x.toFloat(), y.toFloat()) } }
        assertTrue("Nothing changed on the map", changed.isNotEmpty())
        val dot = Offset(6f / 76 * after.width, 6f / 52 * after.height)
        assertTrue("The map changed away from the dot", changed.all { (it - dot).getDistance() < 40 * page.density.density })
    }

    @Test
    fun aPlayerCanStayAtDoubleTextSize() {
        start(2f)
        press("Draw what you would do")
        press("Stay here")
        sees("You stay on your dot.")
        checkButtons()
        press("Lock my arrow")
        press("Show it now, with 1 of 5")
        sees("Seat 1 stays put.")
    }

    @Test
    fun chooseAnotherAnsweringSeat() {
        start(2f)
        press("Draw what you would do")
        repeat(2) {
            pick("Go to", "The corner")
            press("Lock my arrow")
        }
        press("Show it now, with 2 of 5")
        sees("You asked for one. Two went. Nobody used an ability there.")
        press("What counts as one plan?")
        sees("Same place and level")
        sees("Different places can be right. What counts is that somebody takes the job.")
        press("Change the words")
        sees("Seat to name, Seat 2")
        pick("Seat to name", "Seat 1")
        sees("Seat to name, Seat 1")
        checkButtons()
        press("Try it on a similar round")
        sees("Seat 1, clear the alarm box before we go in.")
    }

    @Test
    fun secondRoundStartsWithMyChoicesAndSealsTheNewOnes() {
        start()
        press("Use my words")
        val first = "One person clears it with an ability"
        val second = "Everyone goes around it"
        press(second)
        press(first)
        press("Draw what you would do")
        fun revealOne() {
            press("Stay here")
            press("Lock my arrow")
            press("Show it now, with 1 of 5")
        }
        revealOne()
        sees("1 of 5 answered, too few to tell.")
        press("Change the words")
        page.onNode(hasText(second) and hasClickAction()).assert(isOn())
        page.onNode(hasText(first) and hasClickAction()).assert(isOff())
        press(second)
        press("Try it on a similar round")
        sees("Mark at least one answer")
        press(first)
        press("Try it on a similar round")
        doesNotSee("You asked for")
        revealOne()
        sees("You asked for one. Nobody went there.")
        doesNotSee("1 of 5 answered, too few to tell.")
    }

    @Test
    fun backClosesThePageOnTop() {
        start()
        press("About")
        sees("Where maps come from")
        sees("Be kind")
        sees("Words in a room come from people you know. If somebody writes something bad, leave the room and tell us.")
        sees("Report a problem")
        sees("Version ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        sees("isn't endorsed by Riot Games")
        checkButtons()
        page.runOnUiThread { page.activity.onBackPressedDispatcher.onBackPressed() }
        page.waitForIdle()
        sees("Same words. Five ways.")
    }

    @Test
    fun lastLineFocusesTheFirstFieldToFix() {
        start()
        press("Draw what you would do")
        pick("Go to", "The corner")
        pick("Ability", "Drone")
        press("Lock my arrow")
        press("Show it now, with 1 of 5")
        sees("Seat 1 has the job.")
        sees("1 arrow, 1 plan.")
        doesNotSee("One cleared it.")
        press("Write the last line")
        val what = page.onNode(hasContentDescription("With what?"))
        val time = page.onNode(hasContentDescription("When?"))
        val skip = page.onNode(hasContentDescription("Skip it if"))
        what.performTextReplacement("")
        time.performTextReplacement(" ")
        skip.performTextReplacement("we leave")
        press("Make the card")
        what.assertIsFocused()
        what.performTextReplacement("a drone")
        press("Make the card")
        time.assertIsFocused()
        time.performTextReplacement("now")
        press("Make the card")
        skip.assertIsFocused()
        sees("""For "Skip it if", name one thing you can see about the other team. Try "their alarm box is gone".""")
        skip.performTextReplacement("I hear their drone")
        doesNotSee("name one thing")
        press("Make the card")
        sees("Skip it if I hear their drone.")
    }

    @Test
    fun oneArrowIsEnoughAndTheOtherSeatsSayNoAnswer() {
        start()
        press("Draw what you would do")
        pick("Go to", "The corner")
        press("Lock my arrow")
        press("Show it now, with 1 of 5")
        sees("1 arrow, 1 plan.")
        sees("1 person alone. 1 seat answered. 1 round.")
        sees("Seats 2, 3, 4 and 5: no answer.")
        press("Finish with these words")
        press("Make the card")
        sees("This plan does not match an answer you marked.")
        press("Leave this open on purpose.")
        press("Make the card")
        sees("Still open: nobody has this job.")
    }
}

/** The app's own activity, closed and opened again by Android. */
@RunWith(AndroidJUnit4::class)
class KeepTest : Hands<MainActivity>(MainActivity::class.java) {
    @Test
    fun aCloseCallKeepsTheOpenChoice() {
        press("Draw what you would do")
        drawFive()
        press("Show all five")
        press("Finish with these words")
        // No answer the coach marked was met, so there is no seat to give the job to.
        sees("Too close to call. Change the words or leave the job open.")
        doesNotSee("Which seat?")
        press("Leave this open on purpose.")
        page.activityRule.scenario.recreate()
        page.waitUntil { "Make the card" in everythingSaid }
        page.onNode(hasText("Leave this open on purpose.") and hasClickAction()).assert(isOn())
        press("Make the card")
        sees("The drawing did not settle it. Still open: nobody has this job.")
    }

    @Test
    fun aHalfDrawnArrowIsKept() {
        press("Draw what you would do")
        drag()
        pick("Leave", "After 3 seconds")
        pick("Ability", "Smoke")
        val before = drawnLine
        assertTrue("The drag drew nothing:\n$everythingSaid", before != null)

        page.activityRule.scenario.recreate()
        page.waitUntil { drawnLine != null }
        assertEquals(before, drawnLine)
        sees("Ability, Smoke")
        press("Lock my arrow")
        sees("Seat 2 of 5")
    }

    @Test
    fun aStayIsKept() {
        press("Draw what you would do")
        press("Stay here")
        page.activityRule.scenario.recreate()
        page.waitUntil { "You stay on your dot." in everythingSaid }
        sees("You stay on your dot.")
        press("Lock my arrow")
        sees("Seat 2 of 5")
    }
}
