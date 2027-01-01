package com.stephensookra.isaidduck

import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.*
import androidx.compose.ui.test.*
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.nearby.nearbyFile
import com.stephensookra.isaidduck.nearby.nearbyPermissions
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.room.live.View as LiveView
import com.stephensookra.isaidduck.screens.LivePages
import com.stephensookra.isaidduck.screens.OnlineCoachPages
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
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
        assertTrue("$name had no heading:\n$everythingSaid", nodes.any { it.config.contains(SemanticsProperties.Heading) })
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
            .flatMap { it.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty() }
            .filter { it.startsWith("Map of ") || it.startsWith("They set up at ") || Regex("(?i)\\barrows?\\b").containsMatchIn(it) }
        assertEquals("$name should have one map with words", 1, maps.size)
        assertEquals("$name: the map does not say", emptyList<String>(), missingWords(maps.single(), needed.map(::Regex)))
        needed.forEach { part ->
            val cut = maps.single().replace(Regex(part), "")
            assertEquals("$name: the check must miss $part", listOf(part), missingWords(cut, listOf(Regex(part))))
        }
    }

    @Test fun liveRoomPagesHaveNamesHeadingsAndSafeMapWords() {
        val content = page.activity.bundled()
        val record = content.scenes.first()
        val scene = record.scene
        val world = content.world
        val habits = content.habits.associateBy { it.id }
        val habit = requireNotNull(habits[record.habitId])
        val notes = LiveNotes("A made-up note for this test.", habit.early, record.spot, record.spotLevel, record.habitId)
        val roundId = "named-test-round"
        val round = LiveRound(roundId, scene, notes, "Help the ducks by the gate.", record.roundEndsAt)
        val otherPlace = content.places.getValue(scene.id).first {
            it.name != world.nearestPlace(notes.spot.middle) && it.routeFrom[Seat(2)] != null
        }
        val otherDestination = world.location(otherPlace.at)
        val answers = listOf(Seat(1), Seat(2)).map { seat ->
            val place = if (seat == Seat(2)) otherPlace else content.places.getValue(scene.id).first {
                it.name != otherPlace.name && it.routeFrom[seat] != null
            }
            LiveAnswer(seat, roundId, place.routeFrom.getValue(seat), 0.0, null, 0)
        }
        val arrowDestinations = answers.map { world.location(it.path.last()) }

        // NamedTest.practiceAt already audits the player join page as "Join a room with no server".
        val expectedPages = listOf(
            "Coach room start", "Coach writing page", "Coach waiting page", "Coach reveal",
            "Player drawing page", "Player page after lock", "Player reveal",
        )
        val walked = mutableListOf<String>()
        var controls = 0
        fun audit(name: String) {
            controls += inspectFirstScreen(name)
            walked += name
        }
        fun checkNoOtherArrow(name: String) {
            assertFalse("$name spoke another player's destination $otherDestination:\n$everythingSaid", otherDestination in everythingSaid)
        }
        fun checkCoachHasNoArrows(name: String) {
            arrowDestinations.forEach { destination ->
                assertFalse("$name spoke a player's destination $destination:\n$everythingSaid", destination in everythingSaid)
            }
        }

        val site = "https://duck.example"
        val keys = "cdefghi".map { it.toString().repeat(22) }
        val room = ViewModelProvider(page.activity)[LiveRoom::class.java]
        var events: Events? = null
        room.dial = { _, listener ->
            events = listener
            object : Line {
                override fun send(text: String) = true
                override fun close() = Unit
            }
        }
        val ticket = CoachTicket(site, keys[0], keys[1], keys.drop(2), System.currentTimeMillis())
        assertTrue(room.store(page.activity).saveCoach(ticket))
        room.hostOnline(page.activity, content, site)
        val coach = requireNotNull(room.coach)
        val showingPlayer = mutableStateOf(false)
        page.setContent {
            Look {
                if (showingPlayer.value) LivePages(content) {} else OnlineCoachPages(coach) {}
            }
        }
        press("Go back to your room")
        page.runOnIdle {
            requireNotNull(events).apply {
                open()
                message("""{"type":"welcome","role":"coach","token":"${keys[1]}"}""")
                message("""{"type":"view","view":{"phase":"lobby","seats":${Json.encodeToString(Seat.all.map { LiveView.Lobby.Place(it, false, null) })},"habits":[]}}""")
            }
        }
        audit("Coach room start")
        checkCoachHasNoArrows("Coach room start")

        page.runOnIdle {
            requireNotNull(events).message(
                """{"type":"view","view":{"phase":"writing","roundId":"$roundId","scene":${Json.encodeToString(scene)},"notes":${Json.encodeToString(notes)},"before":null,"seats":[1,2,3,4,5],"habits":[]}}""",
            )
        }
        audit("Coach writing page")
        checkMapWords("Coach writing page", Regex.escape("They set up at ${world.nearestPlace(notes.spot.middle)}"))
        checkCoachHasNoArrows("Coach writing page")

        page.runOnIdle {
            requireNotNull(events).message(
                """{"type":"view","view":{"phase":"coach-waiting","round":${Json.encodeToString(round)},"lockedCount":5,"reasonCount":2,"revealFrom":"2000-01-01T00:00:00Z","goals":[]}}""",
            )
        }
        audit("Coach waiting page")
        checkCoachHasNoArrows("Coach waiting page")
        val shown = LiveShown(
            roundId, scene, notes, round.wording, answers,
            LiveShown.Reading(emptyList(), answers.map { LiveShown.Arrival(3.0, it.seat) }, true, emptyList()),
            emptyList(), emptyList(), record.entryAt,
        )
        val reveal = LiveView.Revealed(shown, null, null)
        page.runOnIdle { requireNotNull(events).message(Json.encodeToString<ServerMsg>(ServerMsg.Page(reveal))) }
        shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(1800))
        audit("Coach reveal")
        checkMapWords("Coach reveal", Regex.escape(otherDestination))

        room.leave()
        page.runOnIdle { showingPlayer.value = true }
        room.receive("$site/play#${keys[0]}.${keys[1]}", site)
        assertTrue("The made-up player invite was not accepted", room.incoming != null)
        room.connect(content, room.store(page.activity), requireNotNull(room.incoming))
        page.waitForIdle()
        page.runOnIdle {
            requireNotNull(events).apply {
                open()
                message(Json.encodeToString<ServerMsg>(ServerMsg.Welcome(Seat(1), "fake-player-token")))
                message(Json.encodeToString<ServerMsg>(ServerMsg.Page(LiveView.Drawing(round, null, null))))
            }
        }
        audit("Player drawing page")
        checkMapWords(
            "Player drawing page",
            Regex.escape("You are seat 1, ${world.location(scene.dot(Seat(1)))}"),
            Regex.escape("You know about one opponent, ${world.location(scene.players.first { it.seat == null }.at)}"),
            Regex.escape("They set up at ${world.nearestPlace(notes.spot.middle)}"),
        )
        checkNoOtherArrow("Player drawing page")

        val mine = answers.first()
        val reason = Reason("duck", "took-it-this-way")
        page.runOnIdle {
            requireNotNull(events).message(Json.encodeToString<ServerMsg>(ServerMsg.Page(LiveView.Drawing(round, mine, reason))))
        }
        audit("Player page after lock")
        checkMapWords(
            "Player page after lock",
            "Your own arrow",
            Regex.escape("They set up at ${world.nearestPlace(notes.spot.middle)}"),
        )
        checkNoOtherArrow("Player page after lock")

        page.runOnIdle { requireNotNull(events).message(Json.encodeToString<ServerMsg>(ServerMsg.Page(reveal))) }
        shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(1800))
        audit("Player reveal")
        checkMapWords("Player reveal", Regex.escape(otherDestination))

        assertEquals("The walkthrough did not visit every listed live-room page", expectedPages, walked)
        assertTrue("The walkthrough checked only $controls controls across ${walked.size} pages", controls > walked.size)
        println("Audited ${walked.size} uncovered live-room pages and $controls controls")
        room.leave()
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
