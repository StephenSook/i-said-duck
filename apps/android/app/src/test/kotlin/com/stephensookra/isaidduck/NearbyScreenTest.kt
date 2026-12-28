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
        page.waitUntil { !saved.exists() && "Play with no internet" in everythingSaid }
        doesNotSee("Allow nearby devices")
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
            Look { PlayerScreen(rounds, PlayerView(null, null, link, fault, false, false), {}, { left = true }) }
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
        assertTrue(left)
    }

    @Test @Config(qualifiers = "w768dp-h1024dp-mdpi")
    fun digitsBeforeDrawingAndOneQuestionBeforeOpening() {
        val rounds = rounds()
        val signed = rounds.make(rounds.first, rounds.firstWords)
        var room by mutableStateOf(PhoneState(2, "023456", signed, null, false, null, null, "[]",
            emptyList(), OwnArrow.FINE, CoachGoals.NotOpened, false, null, emptyList(), emptyList()))
        var confirmed by mutableStateOf(false)
        var actions = 0
        var left = false
        page.setContent {
            Look {
                PlayerScreen(rounds, PlayerView(1, room, LinkState.READY, null, false, confirmed),
                    { actions++ }, { left = true })
            }
        }
        sees("0 2 3 4 5 6")
        doesNotSee("Lock my arrow")
        press("They do not match")
        assertTrue(left)
        press("They match")
        assertEquals(1, actions)
        page.runOnIdle { confirmed = true }
        sees("Lock my arrow")
        doesNotSee("Open mine now")
        page.runOnIdle { room = room.copy(locked = true, missing = listOf(2)) }
        press("Open mine now")
        sees("Open your arrow before three phones sign?")
        press("Wait")
        assertEquals(1, actions)
        press("Open mine now")
        page.onNode(hasContentDescription("Open mine now") and hasAnyAncestor(isDialog())).performClick()
        assertEquals(2, actions)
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
        var room by mutableStateOf(CoachState(5, emptyList(), null, 1, null, "[]", emptyList(), emptyList(), null, emptyList()))
        page.setContent {
            Look { CoachScreen(rounds, DeskView(emptyList(), 5, LinkState.READY, phase, room, signed, seconds, null), {}, {}) }
        }
        sees("1 of 5 locked")
        doesNotSee("Seat 1")
        page.onNodeWithText("Close the round").assertIsNotEnabled()
        page.runOnIdle { phase = DeskPhase.OPENING }
        doesNotSee("Go on without them")
        page.runOnIdle { seconds = 0 }
        sees("Go on without them")
        page.runOnIdle {
            room = room.copy(seats = listOf(SeatState.LOCKED_NOT_OPENED) + List(4) { SeatState.NO_ANSWER })
            phase = DeskPhase.SHOWN
        }
        sees("Seat 1: locked but not opened")
        sees("Seat 2: did not lock")
        doesNotSee("Leaves at")
        checkButtons()
        press("Change the words")
        sees("Start the round")
    }
}
