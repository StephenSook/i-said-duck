package com.stephensookra.isaidduck

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.*
import androidx.compose.ui.test.*
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.nearby.nearbyFile
import com.stephensookra.isaidduck.nearby.nearbyPermissions
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf

@RunWith(AndroidJUnit4::class)
class NamedTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private fun inspect(name: String): Int {
        page.waitForIdle()
        val result = namedAudit(page, page.density.density)
        assertTrue("$name:\n${result.faults.joinToString("\n")}", result.faults.isEmpty())
        assertTrue("$name had no controls to check; lifecycle ${page.activity.lifecycle.currentState}:\n$everythingSaid", result.controls > 0)
        return result.controls
    }

    private fun inspectFirstScreen(name: String): Int {
        val controls = inspect(name)
        val nodes = page.onAllNodes(SemanticsMatcher("screen reader nodes") { true }, useUnmergedTree = true).fetchSemanticsNodes()
        assertTrue("$name had no heading", nodes.any { it.config.contains(SemanticsProperties.Heading) })
        val images = nodes.filter { it.config.getOrNull(SemanticsProperties.Role) == Role.Image }
        assertTrue("$name exposed a picture without words", images.all {
            it.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty().any(String::isNotBlank)
        })
        return controls
    }

    /** What a map leaves out when it is read aloud. Without these words somebody who cannot see it cannot use it. */
    private fun missingWords(said: String, needed: List<Regex>) = needed.filterNot { it.containsMatchIn(said) }.map { it.pattern }

    private fun checkMapWords(name: String, vararg needed: String) {
        val maps = page.onAllNodes(SemanticsMatcher("spoken map") { true }, useUnmergedTree = true).fetchSemanticsNodes()
            .flatMap { it.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty() }.filter { it.startsWith("Map of ") }
        assertEquals("$name should have one map with words", 1, maps.size)
        assertEquals("$name: the map does not say", emptyList<String>(), missingWords(maps.single(), needed.map(::Regex)))
        needed.forEach { part ->
            val cut = maps.single().replace(Regex(part), "")
            assertEquals("$name: the check must miss $part", listOf(part), missingWords(cut, listOf(Regex(part))))
        }
    }

    /** Four planted faults and one good control. Each fault must be reported, so the check itself cannot stop working unseen. */
    @Test fun theCheckReportsEachKindOfFault() {
        fun control(words: String?, size: Int) = Modifier.size(size.dp).semantics {
            if (words != null) contentDescription = words
            onClick { true }
        }
        page.setContent {
            Column {
                Box(control("Good", 48))
                Box(control(null, 48))
                Box(control("Small", 40))
                Box(control("Twin", 48))
                Box(control("Twin", 48).semantics { stateDescription = "On" })
                Box(Modifier.size(48.dp).semantics {
                    editableText = AnnotatedString("what a person typed")
                    setText { true }
                })
            }
        }
        val result = namedAudit(page, page.density.density)
        assertEquals(6, result.controls)
        assertEquals(result.faults.joinToString("\n"), 4, result.faults.size)
        assertEquals(2, result.faults.count { "has no spoken words" in it })
        assertEquals(1, result.faults.count { "'Small' is 40.0 by 40.0 dp" in it })
        assertEquals(1, result.faults.count { it.endsWith("have the same words: Twin") })
    }

    private fun openList(name: String, option: String, pageName: String): Int {
        page.onNode(hasContentDescription("$name, ", substring = true)).performScrollTo().performClick()
        page.waitForIdle()
        val count = inspect(pageName)
        page.onNode(hasText(option) and hasAnyAncestor(isPopup())).performClick()
        page.waitForIdle()
        return count
    }

    private fun practiceAt(fontScale: Float): Int {
        if ("You have a saved room." in everythingSaid) {
            press("Leave it")
            press("Back")
        }
        var controls = inspect("First page at font scale $fontScale")
        press("Use my words")
        controls += inspect("Use my words at font scale $fontScale")
        press("Draw what you would do")
        controls += inspect("Draw what you would do at font scale $fontScale")
        controls += openList("Ability", "Drone", "Ability list at font scale $fontScale")
        controls += openList("Go to", "The corner", "Place list at font scale $fontScale")
        controls += inspect("Draw what you would do with choices at font scale $fontScale")

        press("Lock with a reason")
        controls += inspect("Lock with a reason at font scale $fontScale")
        val word = page.onAllNodes(hasClickAction()).fetchSemanticsNodes()
            .first { it.config.contains(SemanticsProperties.ToggleableState) }
        page.onNode(SemanticsMatcher("a word to act on") { it.id == word.id }).performScrollTo().performClick()
        press("I took it this way")
        for (seat in 2..5) {
            controls += inspect("Draw seat $seat after the reason at font scale $fontScale")
            press("Stay here")
            press("Lock my arrow")
        }

        controls += inspect("Wait before the reveal at font scale $fontScale")
        press("Show all five")
        controls += inspect("Reveal at font scale $fontScale")
        press("Open table")
        controls += inspect("Table at font scale $fontScale")
        press("Back to arrows")
        press("Write the last line")
        controls += inspect("Coach's last line at font scale $fontScale")
        if ("Leave this open on purpose." in everythingSaid) press("Leave this open on purpose.")
        press("Make the card")
        if ("Which seat?, Choose one seat" in everythingSaid) {
            pick("Which seat?", "Seat 1")
            press("Make the card")
        }
        controls += inspect("Finished card at font scale $fontScale")
        press("About")
        controls += inspect("About at font scale $fontScale")
        press("Close")

        press("Start again")
        press("Join a room")
        controls += inspect("Join a room with no server at font scale $fontScale")
        press("Back")
        shadowOf(page.activity.application).grantPermissions(*nearbyPermissions(true).toTypedArray())
        press("Play with no internet")
        controls += inspect("Play with no internet and no Bluetooth at font scale $fontScale")
        if ("End room" in everythingSaid) press("End room") else press("Back")
        nearbyFile(page.activity).clear()
        page.waitUntil { "Use my words" in everythingSaid }
        if (BuildConfig.ROOM_SITE.isBlank()) {
            assertFalse("Coach a room online must stay unavailable without a server", "Coach a room online" in everythingSaid)
        } else {
            press("Coach a room online")
            controls += inspect("Coach a room online at font scale $fontScale")
            press("Back")
        }
        return controls
    }

    @Test fun everyControlHasWordsAndRoomToPressAtBothTextSizes() {
        nearbyFile(page.activity).clear()
        val content = page.activity.bundled()
        val fontScale = mutableFloatStateOf(1f)
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(fontScale.floatValue)) {
                Look { App(content) }
            }
        }
        var controls = practiceAt(1f)
        page.runOnIdle { fontScale.floatValue = 2f }
        controls += practiceAt(2f)
        assertTrue("The whole run checked only $controls controls", controls >= 60)
    }

    @Test fun firstScreensHaveNamesHeadingsAndSpokenMaps() {
        nearbyFile(page.activity).clear()
        val content = page.activity.bundled()
        page.setContent { Look { App(content) } }

        var walked = 0
        var controls = 0
        controls += inspectFirstScreen("Start screen")
        walked++
        checkMapWords("Start screen", """They set up at \w+""")

        if (content.examples.size > 1) {
            page.onNode(hasContentDescription("Map, ", substring = true)).performScrollTo().performClick()
            page.waitForIdle()
            controls += inspectFirstScreen("Map choices")
            walked++
            page.onNode(hasText(content.mapName) and hasAnyAncestor(isPopup())).performClick()
            page.waitForIdle()
        }

        val opponent = content.choices().first().let { content.opening(it.scene.id).label }
        page.onNode(hasContentDescription("Opponent, ", substring = true)).performScrollTo().performClick()
        page.waitForIdle()
        controls += inspectFirstScreen("Opponent choices")
        walked++
        page.onNode(hasText(opponent) and hasAnyAncestor(isPopup())).performClick()
        page.waitForIdle()

        press("About")
        controls += inspectFirstScreen("About")
        walked++
        press("Close")
        press("Use my words")
        press("Draw what you would do")
        controls += inspectFirstScreen("Draw what you would do")
        walked++
        checkMapWords(
            "Draw what you would do", """You are seat 1, \w+""", """You know about one opponent, \w+""",
            """They set up at \w+""", """Use the lists below to choose a place and a time\.""",
        )

        assertEquals("The walkthrough did not visit every requested screen", 5, walked)
        assertTrue("The walkthrough checked no controls", controls > 0)
    }
}
