package com.stephensookra.isaidduck

import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.core.*
import com.stephensookra.isaidduck.nearby.*
import com.stephensookra.isaidduck.room.Goal
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.live.LiveAnswer
import com.stephensookra.isaidduck.screens.CoachScreen
import com.stephensookra.isaidduck.screens.CountIn
import com.stephensookra.isaidduck.screens.PlayerScreen
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
class NearbyScreenTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    @Test fun widgetStartsPracticeWithASavedButClosedRoom() {
        val file = nearbyFile(page.activity)
        file.save("made-up", """{"madeUp":true}""")
        val legacy = requireNotNull(file.read())
        assertTrue(legacy.packet == null && legacy.text.contains("madeUp"))
        try {
            val request = mutableStateOf(false)
            val content = page.activity.bundled()
            page.setContent { Look { App(content, request) } }
            sees("You have a saved room.")
            page.runOnIdle { request.value = true }
            doesNotSee("Leave this room first.")
            doesNotSee("You have a saved room.")
            sees("Draw what you would do")
            assertTrue(file.exists())
        } finally {
            file.clear()
        }
    }

    private fun rounds() = NearbyRounds(page.activity.bundled(), page.activity.shared("scenes.json"))

    // madeUp: true
    @Test fun lateArrowKeepsTheTeamLineAndExplainsTheMiss() {
        val rounds = rounds()
        val signed = rounds.make(rounds.first, rounds.firstWords)
        val missing = "No arrow from you in this one."
        val card = NearbyCard("Wait.", List(5) { "No change for you. $missing" })
        var locked by mutableStateOf(false)
        page.setContent {
            val seats = List(5) { if (locked && it == 0) SeatState.OPENED_LATE else SeatState.NO_ANSWER }
            val room = PhoneState(2, "023456", signed, null, locked, null, null, "[]",
                emptyList(), OwnArrow.FINE, CoachGoals.NotOpened, false, null, emptyList(), emptyList()).copy(seats = seats)
            Look { PlayerScreen(rounds, PlayerView(1, room, LinkState.READY, null, false, true, card = card), {}, {}) }
        }
        sees(missing)
        page.runOnIdle { locked = true }
        sees("Your arrow did not reach the coach in time.")
        doesNotSee(missing)
        sees("Wait.")
    }

    @Test fun bothBackButtonsProtectAMissingCard() {
        val rounds = rounds()
        val room = CoachState(2, emptyList(), "023456", 1, List(5) { SeatState.NO_ANSWER },
            "[]", emptyList(), emptyList(), null, emptyList())
        val desk = DeskView(emptyList(), 1, LinkState.READY, DeskPhase.SHOWN, room,
            rounds.make(rounds.first, rounds.firstWords), 0, null, card = NearbyCard("Wait.", List(5) { "" }))
        var exits = 0
        page.setContent { Look { CoachScreen(rounds, desk, {}, { exits++ }) } }
        press("Back")
        sees("Some phones do not have the last line yet.")
        press("Keep open")
        assertEquals(0, exits)
        page.runOnIdle { page.activity.onBackPressedDispatcher.onBackPressed() }
        sees("Some phones do not have the last line yet.")
        press("Close anyway")
        assertEquals(1, exits)
    }

    @Test fun roomCodesStayOutOfTheDecision() {
        val invite = writeCode("""{"madeUp":true,"room":"example-room","seatCode":"made-up-code","roomKey":"example-key"}""")
        val card = NearbyCard("Wait.", List(5) { "Stay where you start." })
        fun safe(value: NearbyCard) = value.safeToShare("made-up-round", "123456", listOf(invite))
        assertTrue(safe(card))
        for (value in listOf("123 456", invite, "made-up-code", "example-room", "example-key", "made-up-round")) {
            assertFalse(safe(card.copy(text = "Wait for $value.")))
            assertFalse(safe(card.copy(personal = List(5) { "Wait for $value." })))
        }
    }

    @Test fun onlyConfirmedOpenNearbyRoundsAskForAnArrow() {
        val rounds = rounds()
        val signed = rounds.make(rounds.first, rounds.firstWords)
        val room = PhoneState(2, "023456", signed, null, false, null, null, "[]",
            emptyList(), OwnArrow.FINE, CoachGoals.NotOpened, false, null, emptyList(), emptyList())
        fun progress(confirmed: Boolean, closed: Boolean = false) =
            PlayerView(1, room, LinkState.READY, null, false, confirmed, closed = closed).progress()
        assertNull(progress(false)?.drawing)
        assertEquals(requireNotNull(nearbyRound(signed)).id, progress(true)?.drawing)
        assertNull(progress(true, closed = true)?.drawing)
    }

    @Test fun nearbyTimeLimits() {
        val rounds = rounds()
        val round = Json.parseToJsonElement(rounds.make(rounds.first, rounds.firstWords)).jsonObject
        for (end in listOf(-1.0, 0.0, 600.0, 601.0, 1e300)) {
            val changed = JsonObject(round + ("roundEndsAt" to JsonPrimitive(end)))
            assertEquals(end == 0.0 || end == 600.0, nearbyRound(changed.toString()) != null)
        }
    }

    @Test fun everyOfflinePairKeepsItsPartner() {
        val played = mutableSetOf<String>()
        for (map in page.activity.bundled().examples) {
            val scenes = page.activity.shared(map.sceneFile)
            for (first in map.choices()) {
                val rounds = NearbyRounds(map, scenes, first.scene.id)
                val next = rounds.remaining(setOf(first.scene.id), rounds.first).first()
                assertEquals(first.similarId, next.scene.id)
                for (record in listOf(rounds.first, next)) {
                    val round = requireNotNull(rounds.read(rounds.make(record, rounds.firstWords)))
                    assertEquals(record.scene.id, round.scene.id)
                    assertEquals(map.opening(record.scene.id).words, round.wording)
                    played.add(round.scene.id)
                }
            }
        }
        assertEquals(12, played.size)
    }

    @Test @Config(qualifiers = "w320dp-h640dp-mdpi")
    fun oneCodeAtLargeTextWithKeyboardAndMotionOff() {
        assertTrue(Settings.Global.putFloat(page.activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f))
        val rounds = rounds()
        val codes = (1..5).map { writeCode("""{"madeUp":true,"seat":$it}""") }
        val desk = DeskView(codes, 0, LinkState.READY, DeskPhase.JOINING, null, null, 0, null)
        lateinit var input: InputModeManager
        page.setContent {
            input = LocalInputModeManager.current
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(2f)) {
                Look { CoachScreen(rounds, desk, {}, {}) }
            }
        }
        checkButtons()
        sees("QR code for seat 1")
        page.onNodeWithText("Everyone is in").assertIsNotEnabled()
        page.runOnIdle { assertTrue(input.requestInputMode(InputMode.Keyboard)) }
        page.onNodeWithContentDescription("Next seat").performScrollTo()
            .performSemanticsAction(SemanticsActions.RequestFocus).assertIsFocused()
            .performKeyInput { pressKey(Key.Enter) }
        sees("QR code for seat 2")
        doesNotSee("QR code for seat 1")
        doesNotSee("isaidduck-nearby:")
        press("Back")
        sees("QR code for seat 1")
    }

    @Test fun damagedSaveCanBeDiscardedWithoutOpeningBluetooth() {
        val activity = page.activity
        val saved = activity.noBackupFilesDir.resolve("nearby.json")
        saved.writeText("{")
        val content = activity.bundled()
        page.setContent { Look { App(content) } }
        page.waitUntil { "Go back to your room" in everythingSaid }
        press("Leave it")
        page.waitUntil { "Leave that room" in everythingSaid }
        assertTrue(saved.exists())
        press("Leave that room")
        page.waitUntil { !saved.exists() && "Play with no internet" in everythingSaid }
        doesNotSee("Allow nearby devices")
    }

    @Test fun savedSeatMustBeNamedBeforeItCanBeErased() {
        val file = RoomFile(page.activity.noBackupFilesDir)
        file.save("""{"madeUp":true,"room":"made-up","seat":2}""", """{"madeUp":true}""")
        try {
            val content = page.activity.bundled()
            page.setContent { Look { App(content) } }
            page.waitUntil { "Go back to your room" in everythingSaid }
            press("Leave it")
            page.waitUntil { "Leave the room you saved as seat 2?" in everythingSaid }
            sees("Leave that room")
            press("Keep it")
            page.waitUntil { "Play with no internet" in everythingSaid }
            assertTrue(file.exists())
        } finally {
            file.clear()
        }
    }

    @Test fun refusedScanCanOnlyGoBackOrOpenTheSave() {
        val rounds = rounds()
        val view = PlayerView(null, null, LinkState.CLOSED, "Open your saved room or scan its code.",
            true, false, savedConflict = true)
        var actions = 0
        var back = false
        page.setContent {
            Look { PlayerScreen(rounds, view, { actions++ }, { fail() }, { back = true }) }
        }
        doesNotSee("Leave it")
        press("Open your saved room")
        assertEquals(1, actions)
        press("Back")
        assertTrue(back)
    }

    @Test @Config(qualifiers = "w320dp-h640dp-mdpi")
    fun aPhoneNobodyCountsCanLookAgain() {
        val rounds = rounds()
        val room = PhoneState(null, null, null, null, false, null, null, "[]",
            emptyList(), OwnArrow.FINE, CoachGoals.NotOpened, false, null, emptyList(), emptyList())
        var unsure by mutableStateOf(false)
        var asked = 0
        page.setContent {
            Look { PlayerScreen(rounds, PlayerView(1, room, LinkState.READY, null, false, false, unsure), { asked++ }, {}) }
        }
        sees("Waiting for the coach.")
        doesNotSee("Look again")
        page.runOnIdle { unsure = true }
        sees("Is your seat counted on the coach's screen? If not, look again.")
        checkButtons()
        press("Look again")
        assertEquals(1, asked)
    }

    @Test @Config(qualifiers = "w390dp-h844dp-mdpi")
    fun lostLockedOffAndDeniedCanStillLeave() {
        val rounds = rounds()
        var link by mutableStateOf(LinkState.CONNECTING)
        var fault by mutableStateOf<String?>(null)
        var left = false
        page.setContent {
            Look { PlayerScreen(rounds, PlayerView(2, null, link, fault, false, false), {}, { left = true }) }
        }
        sees(ROOM_NOTICE)
        sees("Looking for the coach.")
        page.runOnIdle { link = LinkState.RETRYING }
        sees("Connection lost. Trying again.")
        page.runOnIdle { link = LinkState.PAUSED }
        sees("Unlock this phone.")
        page.runOnIdle { fault = "Turn on Bluetooth. Trying again." }
        sees("Turn on Bluetooth.")
        page.runOnIdle { fault = "Allow nearby devices to use Bluetooth." }
        sees("Open settings")
        press("Leave it")
        sees("Leave the room you saved as seat 2?")
        assertFalse(left)
        press("Leave that room")
        assertTrue(left)
    }

    @Test @Config(qualifiers = "w768dp-h1024dp-mdpi")
    fun digitsBeforeDrawingAndOneQuestionBeforeOpening() {
        val rounds = rounds()
        val signed = rounds.make(rounds.first, rounds.firstWords)
        var room by mutableStateOf(PhoneState(2, "023456", signed, null, false, null, null, "[]",
            emptyList(), OwnArrow.FINE, CoachGoals.NotOpened, false, null, emptyList(), emptyList()))
        var confirmed by mutableStateOf(false)
        var closed by mutableStateOf(false)
        var shown by mutableStateOf(true)
        var actions = 0
        var left = false
        val alerts = RoomAlerts()
        page.setContent {
            Look { WithAlerts(alerts) {
                PlayerScreen(rounds, PlayerView(1, room, LinkState.READY, null, false, confirmed, closed = closed, shown = shown),
                    { actions++ }, { left = true })
            } }
        }
        sees("0 2 3 4 5 6")
        doesNotSee("Lock my arrow")
        press("They do not match")
        press("Keep it")
        assertFalse(left)
        press("They match")
        assertEquals(1, actions)
        page.runOnIdle { confirmed = true }
        sees("Lock my arrow")
        doesNotSee("Open mine now")
        press("Stay here")
        val before = actions
        press("Lock my arrow")
        sees("One question, then it locks")
        doesNotSee("Locked in")
        assertEquals(before, actions)
        press("Back to my arrow")
        press("Lock my arrow")
        press("Lock without a reason")
        assertEquals(before + 1, actions)
        doesNotSee("Locked in")
        page.runOnIdle { closed = true }
        doesNotSee("One question, then it locks")
        doesNotSee("Lock my arrow")
        sees("Waiting for the others.")
        sees("See updates on your lock screen. A new round can make a sound.")
        page.runOnIdle { closed = false }
        page.runOnIdle { room = room.copy(locked = true, missing = listOf(2)) }
        doesNotSee("One question, then it locks")
        doesNotSee("Missing seats")
        doesNotSee("Waiting for the others.")
        doesNotSee("See updates on your lock screen. A new round can make a sound.")
        doesNotSee("Tell me when something happens")
        press("Open mine now")
        sees("Open your arrow before three phones sign?")
        press("Wait")
        assertEquals(before + 1, actions)
        press("Open mine now")
        press("Open my arrow")
        assertEquals(before + 2, actions)
        page.runOnIdle {
            shown = false
            room = room.copy(missing = null, seats = listOf(SeatState.LOCKED_NOT_OPENED) + List(4) { SeatState.NO_ANSWER })
        }
        sees("Waiting for the others.")
        doesNotSee("No arrows yet")
        doesNotSee("Seat 1: locked but not opened")
        page.runOnIdle { shown = true }
        sees("Seat 1: locked but not opened")
    }

    @Test @Config(qualifiers = "w320dp-h640dp-mdpi")
    fun namesMissingSeatsAndKeepsTheSentenceWhenCheckingDigits() {
        val rounds = rounds()
        val codes = listOf(writeCode("""{"madeUp":true,"seat":1}"""))
        var phase by mutableStateOf(DeskPhase.JOINING)
        var room by mutableStateOf(CoachState(2, listOf(2, 4), null, 0, null, "[]", emptyList(), emptyList(), null, emptyList()))
        var seconds by mutableIntStateOf(1)
        var restarted = false
        page.setContent {
            Look { CoachScreen(rounds, DeskView(codes, 0, LinkState.READY, phase, room, null, seconds, null),
                { fail() }, {}, { restarted = true }) }
        }
        sees("Seats 2 and 4 left.")
        page.runOnIdle { room = room.copy(missing = listOf(2)) }
        sees("Seat 2 left. Their phone can come back until everyone is in.")
        page.runOnIdle { phase = DeskPhase.KEYS }
        sees("Waiting for seat 2.")
        doesNotSee("Open a new room")
        page.runOnIdle { seconds = 0 }
        press("Open a new room")
        press("Stay")
        assertFalse(restarted)
        press("Open a new room")
        press("End the room")
        assertTrue(restarted)
        page.runOnIdle {
            room = room.copy(missing = emptyList(), digits = "023456")
            phase = DeskPhase.DIGITS
        }
        doesNotSee("Show the six digits")
        press("They all match")
        sees("With fewer than three players, each player opens their own arrow.")
        pick("Opponent", "The Swans")
        sees("The Swans set")
        val opening = rounds.content.opening(rounds.content.choices().last().scene.id)
        sees(opening.why)
        val field = page.onNode(hasContentDescription("Your sentence"))
        field.assertTextEquals(opening.words)
        field.performTextReplacement("Wait at the gate.")
        press("Show the six digits")
        sees("0 2 3 4 5 6")
        sees("2 phones are in.")
        checkButtons()
        press("Back")
        field.assertTextEquals("Wait at the gate.")
        press("Start the round")
        sees("No phone is connected. Wait for one to come back.")
        field.assertTextEquals("Wait at the gate.")
    }

    @Test @Config(qualifiers = "w1366dp-h768dp-land-mdpi")
    fun countOnlyUntilTheRoundOpens() {
        val rounds = rounds()
        val words = rounds.firstWords
        val goals = listOf(Goal.OneClears)
        assertNotNull(rounds.checkWords("", goals))
        assertNotNull(rounds.checkWords(words, emptyList()))
        assertNull(rounds.checkWords(words, goals))
        assertNotNull(rounds.checkWords("Wait for 023 456.", goals, "023456"))
        assertNotNull(rounds.checkWords("Use isaidduck-nearby:1:made-up", goals, "023456"))
        assertNull(rounds.checkWords("Seat 2, wait for 3 seconds.", goals, "023456"))
        assertEquals(goals, openedGoals(goalText(goals)))
        val signed = rounds.make(rounds.first, words)
        var phase by mutableStateOf(DeskPhase.DRAWING)
        var seconds by mutableIntStateOf(1)
        var room by mutableStateOf(CoachState(2, emptyList(), "023456", 1, null, "[]", emptyList(), emptyList(), null, emptyList()))
        val screen = BigScreen()
        val waiting = waitingPage(phase, words)
        page.setContent {
            CompositionLocalProvider(LocalBigScreen provides screen) {
                Look { CoachScreen(rounds, DeskView(emptyList(), 5, LinkState.READY, phase, room, signed, seconds, null), {}, {}) }
            }
        }
        sees("1 of 2 locked")
        page.runOnIdle { assertEquals(waiting, screen.picture?.page) }
        press("Show the six digits")
        sees("0 2 3 4 5 6")
        page.runOnIdle { assertEquals(waiting, screen.picture?.page) }
        press("Back")
        doesNotSee("Seat 1")
        page.onNodeWithText("Close the round").assertIsNotEnabled()
        page.runOnIdle { phase = DeskPhase.OPENING }
        sees("Show the six digits")
        doesNotSee("Go on without them")
        page.runOnIdle { assertEquals(waiting, screen.picture?.page) }
        page.runOnIdle { seconds = 0 }
        sees("Go on without them")
        page.runOnIdle {
            room = room.copy(seats = listOf(SeatState.LOCKED_NOT_OPENED) + List(4) { SeatState.NO_ANSWER })
            phase = DeskPhase.SHOWN
        }
        sees("Seat 1: locked but not opened")
        sees("Seat 2: did not lock")
        sees("Show the six digits")
        doesNotSee("Leaves at")
        doesNotSee("Pick up your phones")
        doesNotSee("Play it back")
        doesNotSee("Open table")
        checkButtons()
        page.runOnIdle {
            val picture = requireNotNull(screen.picture)
            assertTrue((picture.page as BigPage.Open).arrows.isEmpty())
            assertNotNull(picture.pen)
        }
        press("Change the words")
        sees("Start the round")
        page.runOnIdle { assertNull(screen.picture) }
        press("Back to the arrows")
        sees("Seat 1: locked but not opened")
        sees("Finish")
    }

    @Test fun changeTheWordsNeverReturnsToRoundOne() {
        val rounds = rounds()
        val seen = mutableSetOf<String>()
        var record = rounds.first
        for (index in rounds.content.scenes.indices) {
            assertTrue(seen.add(record.scene.id))
            val choices = rounds.remaining(seen, record)
            assertTrue(choices.none { it.scene.id in seen })
            if (index == rounds.content.scenes.lastIndex) assertTrue(choices.isEmpty())
            else record = choices.first()
        }
        assertEquals(rounds.content.scenes.size, seen.size)
        val room = CoachState(2, emptyList(), "023456", 0, List(5) { SeatState.NO_ANSWER },
            "[]", emptyList(), emptyList(), null, emptyList())
        val desk = DeskView(emptyList(), 2, LinkState.READY, DeskPhase.SHOWN, room,
            rounds.make(record, rounds.firstWords), 0, null, seen)
        var sent = 0
        page.setContent { Look { CoachScreen(rounds, desk, { sent++ }, {}) } }
        sees("You have played every round. Finish here.")
        doesNotSee("Change the words")
        press("Finish")
        sees("Nobody answered.")
        press("Make the card")
        sees("This plan does not match an answer you marked.")
        press("Leave this open on purpose.")
        press("Make the card")
        assertEquals(1, sent)
        doesNotSee("0 2 3 4 5 6")
    }

    @Test fun backAsksOnceWhenPlayersAreIn() {
        val rounds = rounds()
        val room = CoachState(2, emptyList(), "023456", 0, null, "[]", emptyList(), emptyList(), null, emptyList())
        val desk = DeskView(emptyList(), 2, LinkState.READY, DeskPhase.DIGITS, room, null, 0, null)
        var exits = 0
        page.setContent { Look { CoachScreen(rounds, desk, {}, { exits++ }) } }
        press("They all match")
        press("Show the six digits")
        page.runOnIdle { page.activity.onBackPressedDispatcher.onBackPressed() }
        sees("Start the round")
        doesNotSee("Leave and end")
        page.runOnIdle { page.activity.onBackPressedDispatcher.onBackPressed() }
        sees("Leave and end the room for everyone?")
        press("Stay")
        assertEquals(0, exits)
        sees("Start the round")
        press("End room")
        press("End the room")
        assertEquals(1, exits)
    }

    @Test fun aSingleTapSkipsTheSilentNumbers() {
        var done by mutableStateOf(false)
        page.mainClock.autoAdvance = false
        try {
            page.setContent {
                Look {
                    if (done) Text("The arrows") else CountIn("made-up", true) { done = true }
                }
            }
            page.mainClock.advanceTimeBy(100)
            sees("Pick up your phones")
            doesNotSee("3")
            page.mainClock.advanceTimeBy(600)
            doesNotSee("2")
            page.onNodeWithContentDescription("Pick up your phones").performClick()
            page.mainClock.advanceTimeByFrame()
            assertTrue(done)
            doesNotSee("Pick up your phones")
        } finally {
            page.mainClock.autoAdvance = true
        }
    }

    @Test fun motionOffOpensDirectlyAndEmptySeatsStayEmptyOnTheTable() {
        assertTrue(Settings.Global.putFloat(page.activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f))
        val rounds = rounds()
        val signed = rounds.make(rounds.first, rounds.firstWords)
        val round = requireNotNull(rounds.read(signed))
        val moves = Seat.all.take(3).map {
            LiveAnswer(it, round.id, listOf(round.scene.dot(it)), 0.0, null, 0, true)
        }
        val seats = List(3) { SeatState.ANSWERED } + List(2) { SeatState.NO_ANSWER }
        val room = CoachState(3, emptyList(), "023456", 3, seats, Json.encodeToString(moves),
            emptyList(), emptyList(), null, emptyList())
        val desk = DeskView(emptyList(), 3, LinkState.READY, DeskPhase.SHOWN, room, signed, 0, null)
        page.mainClock.autoAdvance = false
        try {
            page.setContent { Look { CoachScreen(rounds, desk, {}, {}) } }
            page.mainClock.advanceTimeBy(250)
            doesNotSee("Pick up your phones")
            sees("Replay time")
            sees("Seat 4: did not lock")
        } finally {
            page.mainClock.autoAdvance = true
        }
        press("Open table")
        sees("Seat 4: did not lock")
        press("Back to arrows")
        sees("Play it back")
    }
}
