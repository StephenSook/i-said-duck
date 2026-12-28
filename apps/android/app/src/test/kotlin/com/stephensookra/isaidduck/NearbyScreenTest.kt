package com.stephensookra.isaidduck

import android.provider.Settings
import androidx.activity.ComponentActivity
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
import com.stephensookra.isaidduck.screens.CoachScreen
import com.stephensookra.isaidduck.screens.PlayerScreen
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
class NearbyScreenTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private fun rounds() = NearbyRounds(page.activity.bundled(), page.activity.shared("scenes.json"))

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
        page.setContent {
            Look {
                PlayerScreen(rounds, PlayerView(1, room, LinkState.READY, null, false, confirmed, closed = closed, shown = shown),
                    { actions++ }, { left = true })
            }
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
        page.runOnIdle { closed = false }
        page.runOnIdle { room = room.copy(locked = true, missing = listOf(2)) }
        doesNotSee("One question, then it locks")
        press("Open mine now")
        sees("Open your arrow before three phones sign?")
        press("Wait")
        assertEquals(before + 1, actions)
        press("Open mine now")
        page.onNode(hasContentDescription("Open mine now") and hasAnyAncestor(isDialog())).performClick()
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
        page.setContent {
            Look { CoachScreen(rounds, DeskView(codes, 0, LinkState.READY, phase, room, null, 0, null), { fail() }, {}) }
        }
        sees("Seats 2 and 4 left.")
        page.runOnIdle { room = room.copy(missing = listOf(2)) }
        sees("Seat 2 left. Their phone can come back until everyone is in.")
        page.runOnIdle { phase = DeskPhase.KEYS }
        sees("Waiting for seat 2.")
        page.runOnIdle {
            room = room.copy(missing = emptyList(), digits = "023456")
            phase = DeskPhase.DIGITS
        }
        doesNotSee("Show the six digits")
        press("They all match")
        val field = page.onNode(hasContentDescription("Your sentence"))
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
        assertEquals(goals, openedGoals(goalText(goals)))
        val signed = rounds.make(rounds.first, words)
        var phase by mutableStateOf(DeskPhase.DRAWING)
        var seconds by mutableIntStateOf(1)
        var room by mutableStateOf(CoachState(2, emptyList(), "023456", 1, null, "[]", emptyList(), emptyList(), null, emptyList()))
        page.setContent {
            Look { CoachScreen(rounds, DeskView(emptyList(), 5, LinkState.READY, phase, room, signed, seconds, null), {}, {}) }
        }
        sees("1 of 2 locked")
        press("Show the six digits")
        sees("0 2 3 4 5 6")
        press("Back")
        doesNotSee("Seat 1")
        page.onNodeWithText("Close the round").assertIsNotEnabled()
        page.runOnIdle { phase = DeskPhase.OPENING }
        sees("Show the six digits")
        doesNotSee("Go on without them")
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
        checkButtons()
        press("Change the words")
        sees("Start the round")
    }
}
