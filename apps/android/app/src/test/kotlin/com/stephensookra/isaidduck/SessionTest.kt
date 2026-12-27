package com.stephensookra.isaidduck

import androidx.activity.ComponentActivity
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.FontScale
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.text.TextLayoutResult
import androidx.lifecycle.ViewModelProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.blocks
import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.screens.LivePages
import com.stephensookra.isaidduck.screens.LiveView
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
class SessionTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private val link = "http://10.0.2.2:8787/play#aaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb"
    private val invite = requireNotNull(invite(link, "", debug = true))
    private lateinit var events: Events
    private val sent = mutableListOf<String>()

    private fun message(name: String): JsonObject {
        val raw = requireNotNull(javaClass.getResource("/server/$name.json")).readText()
        val fixture = Json.parseToJsonElement(raw).jsonObject
        assertEquals(JsonPrimitive(true), fixture["madeUp"])
        return fixture.getValue("msg").jsonObject
    }

    private fun start() = Session(page.activity.bundled(), SeatStore(page.activity), link, invite) {
        events = it
        object : Line {
            override fun send(text: String) = sent.add(text)
            override fun close() = Unit
        }
    }

    private fun guessing(kept: Move? = null) = page.runOnIdle {
        val session = start()
        events.open()
        events.message(message("welcome").toString())
        val view = (serverMsg(message("view-guessing").toString()) as ServerMsg.Page).view as View.Guessing
        events.message(Json.encodeToString<ServerMsg>(ServerMsg.Page(view.copy(myGuess = kept))))
        session
    }

    @Config(qualifiers = "w390dp-h844dp")
    @Test fun guessFromTheirDotWaitForConfirmationAndCompareOnlyAtReveal() {
        val session = guessing()
        page.setContent { Look { LiveView(session) } }
        sees("Someone clear the kettle first.")
        sees("Where will seat 2 go? Only you see this guess.")
        sees("Guess for seat 2")
        doesNotSee("You are seat 2")
        doesNotSee("Seat 2 leaves")
        doesNotSee("The coach hoped for")
        doesNotSee("Ability")
        checkButtons()
        press("Keep my guess")
        sees("There is no path yet.")
        assertNull(session.state.pending)
        page.waitUntil { "Go to, Choose a place" in everythingSaid }
        pick("Go to", "The corner")
        val view = session.state.view as View.Guessing
        assertEquals(Sketch(), SeatStore(page.activity).read()!!.sketch)
        press("Keep my guess")
        doesNotSee("Your guess is kept")
        doesNotSee("Keep my guess")
        doesNotSee("Skip")
        val guess = Json.decodeFromString<ClientMsg>(sent.last()) as ClientMsg.Guess
        assertEquals(view.round.id, guess.roundId)
        assertEquals(view.aboutSeat, guess.aboutSeat)
        assertEquals(view.round.scene.dot(view.aboutSeat), guess.draft.path.first())
        assertEquals(1, sent.count { "\"guess\"" in it })
        assertNull(SeatStore(page.activity).read()!!.pending)
        page.runOnIdle { events.message(Json.encodeToString<ServerMsg>(ServerMsg.Page(view.copy(myGuess = guess.draft)))) }
        sees("Your guess is kept on this page. Waiting for the others.")
        doesNotSee("Seat 2 leaves")
        doesNotSee("The dashed line")
        doesNotSee("The coach hoped for")
        page.runOnIdle { events.message(message("view-revealed").toString()) }
        sees("Seat 2 leaves")
        sees("The dashed line is your guess for seat 2. It is never scored or saved.")
        sees("Your guess for seat 2 ends near The corner.")
        sees("No answer from seat 5.")
        page.runOnIdle { events.message(message("view-revealed-compare").toString()) }
        doesNotSee("Your guess for seat")
        doesNotSee("The dashed line")
        page.runOnIdle { session.player.close() }
    }

    @Config(qualifiers = "w1366dp-h768dp-mdpi")
    @Test fun handDrawnGuessShowsDashesOverTheSameRealPath() {
        val session = guessing()
        val view = session.state.view as View.Guessing
        val world = session.pad.content.world
        val dot = view.round.scene.dot(view.aboutSeat)
        val shown = (serverMsg(message("view-revealed").toString()) as ServerMsg.Page).view as View.Revealed
        val end = shown.now.answers.single { it.seat == view.aboutSeat }.path.last()
        assertEquals(dot.x, end.x, 0.0)
        page.setContent { Look { LiveView(session) } }
        page.onNodeWithTag("map").performTouchInput {
            val x = (width * dot.x / world.size.w).toFloat()
            down(Offset(x, (height * dot.y / world.size.h).toFloat()))
            moveTo(Offset(x, (height * end.y / world.size.h).toFloat()))
            up()
        }
        press("Keep my guess")
        val guess = session.state.pending as ClientMsg.Guess
        assertEquals(dot, guess.draft.path.first())
        page.runOnIdle {
            events.message(Json.encodeToString<ServerMsg>(ServerMsg.Page(view.copy(myGuess = guess.draft))))
            events.message(message("view-revealed").toString())
        }
        val map = page.onNode(hasContentDescription("Your guess for seat 2", substring = true))
        val pixels = map.performScrollTo().captureToImage().toPixelMap()
        val x = (pixels.width * dot.x / world.size.w).toInt()
        val column = (0 until pixels.height).map { y -> pixels[x, y] }
        assertTrue(column.zipWithNext().count { (a, b) -> a != Paint.night && b == Paint.night } >= 2)
        assertTrue(column.any { it == Paint.deepSky || it == Paint.ink })
        page.runOnIdle { session.player.close() }
    }

    @Config(qualifiers = "w768dp-h1024dp")
    @Test fun skipSendsOnceAndLeavesNoGuess() {
        val session = guessing()
        lateinit var input: InputModeManager
        page.setContent {
            input = LocalInputModeManager.current
            Look { LiveView(session) }
        }
        press("They stay")
        sees("They stay on their dot.")
        page.runOnIdle { assertTrue(input.requestInputMode(InputMode.Keyboard)) }
        page.onNodeWithContentDescription("Skip").performScrollTo()
            .performSemanticsAction(SemanticsActions.RequestFocus)
            .assertIsFocused()
            .performKeyInput { pressKey(Key.Enter) }
        doesNotSee("Keep my guess")
        doesNotSee("Skip")
        assertEquals(listOf(ClientMsg.Skip((session.state.view as View.Guessing).round.id).text()), sent.drop(2))
        page.runOnIdle { events.message(message("view-drawing-locked").toString()) }
        sees("Waiting for the others.")
        doesNotSee("Your guess is kept")
        page.runOnIdle { events.message(message("view-revealed").toString()) }
        sees("Seat 2 leaves")
        doesNotSee("The dashed line")
        page.runOnIdle { session.player.close() }
    }

    @Test fun restartUsesOnlyTheRoomsConfirmedGuess() {
        val first = guessing()
        val view = first.state.view as View.Guessing
        val dot = view.round.scene.dot(view.aboutSeat)
        page.runOnIdle {
            first.pad.sketch { stay(true) }
            first.player.close()
        }
        val second = guessing(Move(first.pad.desk.sketch.draft(dot)))
        page.setContent { Look { LiveView(second) } }
        sees("Your guess is kept")
        doesNotSee("Skip")
        doesNotSee("Seat 2 leaves")
        assertTrue(sent.all { "\"hello\"" in it })
        page.runOnIdle { events.message(message("view-revealed").toString()) }
        sees("Your guess for seat 2 is to stay.")
        sees("Seat 2 leaves")
        page.runOnIdle { second.player.close() }
    }

    @Config(qualifiers = "w320dp-h640dp")
    @Test fun largeTextKeepsTheWholeRoomBarInTwoLines() {
        val session = guessing()
        page.runOnIdle { ViewModelProvider(page.activity)[LiveRoom::class.java].session = session }
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(2f)) {
                Look { LivePages(session.pad.content) {} }
            }
        }
        val bar = page.onNodeWithText("Live room / Connected / Seat 3")
        val layouts = mutableListOf<TextLayoutResult>()
        bar.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { assertTrue(it(layouts)) }
        assertTrue(layouts.single().lineCount in 1..2)
        assertFalse(layouts.single().hasVisualOverflow)
        val bottom = maxOf(bar.fetchSemanticsNode().boundsInRoot.bottom, page.onNodeWithContentDescription("Back").fetchSemanticsNode().boundsInRoot.bottom)
        assertTrue(bottom <= 160 * page.density.density)
        checkButtons()
        page.runOnIdle { session.player.close() }
    }

    @Test fun aPlaceBehindAWallUsesTheWholeWalk() {
        val session = page.runOnIdle { start() }
        page.runOnIdle {
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString().replace("by the kettle.", "on 2030-01-10."))
        }
        page.setContent { Look { LiveView(session) } }
        sees("Jan 10, 2030")
        val world = session.pad.content.world
        val scene = (session.state.view as View.Drawing).round.scene
        val dot = scene.dot(requireNotNull(session.state.seat))
        val target = world.places.first { world.blocks(dot, it.at) }
        page.waitUntil { "Go to, Choose a place" in everythingSaid }
        pick("Go to", target.name)
        val path = session.pad.desk.sketch.draft(dot).path
        assertEquals(dot, path.first())
        assertEquals(target.at, path.last())
        assertTrue(path.size > 2)
        for ((a, b) in path.zipWithNext()) assertFalse(world.blocks(a, b))
        page.runOnIdle { session.player.close() }
    }

    @Test fun aNewSessionRestoresTheDrawingAndSendsTheHeldLock() {
        val first = page.runOnIdle { start() }
        page.runOnIdle {
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString())
            first.pad.sketch { stay(true) }
            events.lost()
            first.player.close()
        }
        val second = page.runOnIdle { start() }
        page.setContent { Look { LiveView(second) } }
        sees("You stay on your dot.")
        press("Lock my arrow")
        assertTrue(second.state.held)
        page.runOnIdle {
            events.open()
            assertTrue("token" in sent.last())
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString())
            assertEquals(1, sent.count { "\"lock\"" in it })
            val locked = message("view-drawing-locked")
            val view = locked.getValue("view").jsonObject
            events.message(JsonObject(locked + ("view" to JsonObject(view + ("myReason" to JsonNull)))).toString())
        }
        sees("Which word")
        doesNotSee("Seat 1 leaves")
        press("someone")
        press("I chose this")
        assertTrue("chose-it" in sent.last())
        page.runOnIdle { events.message(message("view-drawing-locked").toString()) }
        sees("Waiting for the others.")
        doesNotSee("Seat 1 leaves")
        page.runOnIdle { events.message(message("view-revealed").toString()) }
        sees("No answer from seat 5.")
        sees("The coach hoped for: one person clears it with an ability, or everyone goes around it.")
        sees("This matches an answer the coach marked.")
        page.runOnIdle { events.message(message("view-finished").toString().replace("before the entry", "on 2030-01-10")) }
        sees("Your last line")
        sees("Jan 10, 2030")
        assertNull(SeatStore(page.activity).read())
    }
}
