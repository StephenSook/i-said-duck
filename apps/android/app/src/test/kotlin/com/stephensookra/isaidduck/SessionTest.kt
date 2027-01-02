package com.stephensookra.isaidduck

import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.FontScale
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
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
import com.stephensookra.isaidduck.room.Floor
import com.stephensookra.isaidduck.room.Place
import com.stephensookra.isaidduck.room.blocks
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.screens.LivePages
import com.stephensookra.isaidduck.screens.LiveBar
import com.stephensookra.isaidduck.screens.LiveView
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** The shared samples play on a map that no app packs. These tests are about a round on a packed one. */
internal fun packedMap(sample: String) = sample.replace("\"Teapot\"", "\"Pondside\"")

@RunWith(AndroidJUnit4::class)
class SessionTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private val link = "http://10.0.2.2:8787/play#aaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb"
    private lateinit var events: Events
    private val sent = mutableListOf<String>()

    private fun message(name: String): JsonObject {
        val raw = packedMap(requireNotNull(javaClass.getResource("/server/$name.json")).readText())
        val fixture = Json.parseToJsonElement(raw).jsonObject
        assertEquals(JsonPrimitive(true), fixture["madeUp"])
        return fixture.getValue("msg").jsonObject
    }

    private fun start(address: String = link, load: LoadFloor = { _, _ -> error("Unexpected season request") }) = Session(
        page.activity.bundled(), SeatStore(page.activity), address, requireNotNull(invite(address, "", debug = true)), load, now = { wall },
    ) {
        events = it
        object : Line {
            override fun send(text: String) = sent.add(text)
            override fun close() = Unit
        }
    }

    private fun finishCount() {
        shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(1800))
    }

    // madeUp: true
    @Test @Config(qualifiers = "w640dp-h320dp-land-mdpi")
    fun reconnectingCoachCanScrollPastTheControlsAtLargeText() {
        val site = "https://duck.example"
        val keys = "abcdefg".map { it.toString().repeat(22) }
        val store = SeatStore(page.activity)
        assertTrue(store.saveCoach(CoachTicket(site, keys[0], keys[1], keys.drop(2), store.now())))
        val coach = OnlineCoach(store, page.activity.bundled(), { _, listener ->
            events = listener
            object : Line {
                override fun send(text: String) = sent.add(text)
                override fun close() = Unit
            }
        }, site)
        coach.resume()
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(2f)) {
                Look { com.stephensookra.isaidduck.screens.OnlineCoachPages(coach) {} }
            }
        }
        page.runOnIdle {
            events.open()
            events.message("""{"type":"welcome","role":"coach","token":"${keys[1]}"}""")
            events.message(message("view-coach-waiting").toString())
            events.lost()
        }
        page.onNodeWithText("Reconnecting").performScrollTo().assertIsDisplayed()
        page.onNodeWithText("Show the arrows").performScrollTo().assertIsDisplayed()
        for (label in listOf("Seats and big screen", "Back")) {
            page.onNodeWithContentDescription(label).performScrollTo().assertIsDisplayed()
        }
        coach.close()
    }

    // madeUp: true
    @Test fun coachWritesAsSoonAsAMapFromTheSiteArrives() {
        val site = "https://duck.example"
        val keys = "abcdefg".map { it.toString().repeat(22) }
        val store = SeatStore(page.activity)
        val packed = page.activity.bundled()
        assertTrue(store.saveCoach(CoachTicket(site, keys[0], keys[1], keys.drop(2), store.now())))
        val arrive = mutableListOf<(Floor?) -> Unit>()
        val coach = OnlineCoach(store, packed, { _, listener ->
            events = listener
            object : Line {
                override fun send(text: String) = sent.add(text)
                override fun close() = Unit
            }
        }, site, { { _, done -> arrive += done; {} } })
        coach.resume()
        page.setContent { Look { com.stephensookra.isaidduck.screens.OnlineCoachPages(coach) {} } }
        page.runOnIdle {
            events.open()
            events.message("""{"type":"welcome","role":"coach","token":"${keys[1]}"}""")
            events.message(message("view-writing").toString().replace("\"${packed.world.name}\"", "\"Garden\""))
        }
        sees("Getting the map.")
        page.runOnIdle {
            arrive.single()(object : Floor by packed { override val world = packed.world.copy(name = "Garden") })
        }
        doesNotSee("Joining")
        sees("Start the round")
        coach.close()
    }

    // madeUp: true
    @Test fun coachKeepsOnlyTheRequestedReplacementAfterClosing() {
        val site = "https://example.org"
        val keys = (0..8).map { it.toString().repeat(22) }
        val store = SeatStore(page.activity)
        val ticket = CoachTicket(site, keys[0], keys[1], keys.slice(3..7), store.now(), offered = emptySet())
        assertTrue(store.saveCoach(ticket))
        val coach = OnlineCoach(store, page.activity.bundled(), { _, line ->
            events = line
            object : Line {
                override fun send(text: String) = sent.add(text)
                override fun close() = Unit
            }
        }, site)
        coach.resume()
        coach.active(true)
        events.open()
        events.message("""{"type":"welcome","role":"coach","token":"${keys[1]}"}""")
        val seats = Seat.all.map { View.Lobby.Place(it, it.number != 3, null) }
        val lobby = """{"type":"view","view":{"phase":"lobby","seats":${Json.encodeToString(seats)},"habits":[]}}"""
        events.message(lobby)
        assertTrue(coach.ready)
        assertFalse(coach.offer(3))
        coach.send(CoachAction.NewCode(Seat(3)))
        events.message("""{"type":"new-code","seat":2,"code":"${keys[8]}"}""")
        assertFalse(coach.ready)
        events.message("""{"type":"new-code","seat":3,"code":"${keys[8]}"}""")
        val place = seats[2].copy(code = keys[8])
        assertTrue(coach.ready && coach.ticket?.link(place) != null)
        events.message(lobby)
        assertTrue(coach.offer(3))
        events.message(message("view-coach-waiting").toString())
        events.message(message("view-revealed").toString())
        assertTrue(coach.invitations.singleOrNull()?.seat == Seat(3))
        coach.close()
        val restored = requireNotNull(store.savedCoach(site))
        assertTrue(restored.link(place) != null && restored.link(place.copy(code = keys[5])) == null)
    }

    @Test @Config(qualifiers = "w320dp-h640dp-mdpi")
    fun stillCountdownKeepsBackAndSpeaksOnceUntilRefused() {
        android.provider.Settings.Global.putFloat(page.activity.contentResolver,
            android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        drawingRoom()
        page.runOnIdle { events.message(message("view-revealed").toString()) }
        val prompt = page.onNodeWithContentDescription("Pick up your phones. 3, 2, 1.")
        assertEquals(LiveRegionMode.Polite, prompt.fetchSemanticsNode().config[SemanticsProperties.LiveRegion])
        sees("Back")
        doesNotSee("Replay time")
        shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(600))
        prompt.assertExists()
        page.runOnIdle { events.message(message("refused").toString()) }
        prompt.assertDoesNotExist()
        sees("Read the new words and draw again.")
        sees("Replay time")
    }

    private var wall = java.time.LocalDate.of(2027, 1, 1).toEpochDay() * 86_400_000L

    @Test @Config(sdk = [36])
    fun roundAlertReplacesWaitingAndClearsOnReturn() {
        page.runOnIdle {
            shadowOf(page.activity.application).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
            val session = start()
            val manager = requireNotNull(page.activity.getSystemService(android.app.NotificationManager::class.java))
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-waiting-for-coach").toString())
            session.alerts.enable(page.activity, true)
            session.alerts.background(true)
            events.message(message("view-drawing").toString())
            val note = manager.activeNotifications.single().notification
            assertEquals("A new round is ready", note.extras.getCharSequence(android.app.Notification.EXTRA_TITLE))
            assertEquals("Draw your arrow.", note.extras.getCharSequence(android.app.Notification.EXTRA_TEXT))
            val tap = shadowOf(requireNotNull(note.contentIntent)).savedIntent
            assertEquals(RoundTap.Live, roundTap(page.activity, tap))
            assertNull(tap.data)
            session.alerts.background(false)
            assertTrue(manager.activeNotifications.isEmpty())
            assertNull(roundTap(page.activity, tap))
            session.close()
        }
    }

    @Test fun wakingAfterTheEndClearsTheSeatAndCancelsTheFloor() {
        var cancelled = false
        val session = page.runOnIdle {
            val joined = start(load = { _, _ ->
                val cancel: Cancel = { cancelled = true }
                cancel
            })
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString().replace("\"madeUp\":true", "\"madeUp\":false"))
            assertEquals(MapStatus.Loading, joined.mapStatus)
            wall = java.time.LocalDate.of(2027, 3, 1).toEpochDay() * 86_400_000L
            joined.player.checkTime()
            joined
        }
        page.setContent { Look { LiveView(session) {} } }
        sees("These match rounds are over.")
        sees("Try the made-up rounds")
        assertTrue(cancelled)
        assertNull(session.maps.floor)
        assertNull(session.state.view)
        assertNull(SeatStore(page.activity).read(link))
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
        page.setContent { Look { WithAlerts(session.alerts) { LiveView(session) } } }
        page.onNodeWithText("Drag where they go").assertExists()
        doesNotSee("See updates on your lock screen. A new round can make a sound.")
        sees("Someone clear the kettle first.")
        sees("Where will seat 2 go? Only you see this guess.")
        sees("Guess for seat 2")
        doesNotSee("You are seat 2")
        doesNotSee("Seat 2 leaves")
        doesNotSee("The coach asked for")
        doesNotSee("Ability")
        checkButtons()
        press("Keep my guess")
        sees("There is no path yet.")
        assertNull(session.state.pending)
        page.waitUntil { "Go to, Choose a place" in everythingSaid }
        pick("Go to", "The corner")
        page.onNodeWithText("Drag where they go").assertDoesNotExist()
        page.onNodeWithContentDescription("Drag where they go", substring = true).assertExists()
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
        sees("See updates on your lock screen. A new round can make a sound.")
        doesNotSee("Seat 2 leaves")
        doesNotSee("The dashed line")
        doesNotSee("The coach asked for")
        page.runOnIdle { events.message(message("view-revealed").toString()) }
        finishCount()
        sees("Seat 2 leaves")
        sees("The dashed line is your guess for seat 2. It does not count toward the result.")
        sees("Your guess for seat 2 ends near The corner.")
        sees("Seat 5: no answer.")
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
        finishCount()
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
        finishCount()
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
        finishCount()
        sees("Your guess for seat 2 is to stay.")
        sees("Seat 2 leaves")
        page.runOnIdle { second.player.close() }
    }

    @Test fun stayingSendsTheLevelOfTheStartingDot() {
        val session = page.runOnIdle {
            val joined = start()
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString().replace("\"level\":0", "\"level\":3"))
            joined
        }
        page.setContent { Look { LiveView(session) } }
        press("Stay here")
        press("Lock my arrow")
        val lock = Json.decodeFromString<ClientMsg>(sent.last()) as ClientMsg.Lock
        assertTrue(lock.draft.hold)
        assertEquals(3, lock.draft.endLevel)
        page.runOnIdle { session.close() }
    }

    private fun drawingRoom(): LiveRoom {
        val room = page.runOnIdle {
            ViewModelProvider(page.activity)[LiveRoom::class.java].also {
                it.session = start()
                events.open()
                events.message(message("welcome").toString())
                events.message(message("view-drawing").toString())
            }
        }
        val content = requireNotNull(room.session).pad.content
        page.setContent { Look { LivePages(content) {} } }
        return room
    }

    private fun back() = page.runOnIdle { page.activity.onBackPressedDispatcher.onBackPressed() }

    @Test fun failedRetryReturnsTheSameEditableArrow() {
        val session = requireNotNull(drawingRoom().session)
        press("Stay here")
        val sketch = session.pad.desk.sketch
        assertTrue(sketch.hold)
        press("Lock my arrow")
        repeat(2) {
            page.runOnIdle {
                events.lost()
                session.player.start()
                events.open()
                events.message(message("welcome").toString())
                events.message(message("view-drawing").toString())
            }
        }
        sees("Your arrow did not lock.")
        sees("Tap Lock again.")
        assertEquals(sketch, session.pad.desk.sketch)
        press("Lock my arrow")
        assertTrue(session.state.pending is ClientMsg.Lock)
        page.runOnIdle { session.close() }
    }

    @Test fun finishAfterADropCannotConfirmTheLock() {
        for (sentFirst in listOf(false, true)) page.runOnIdle {
            val session = start()
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString())
            val view = session.state.view as View.Drawing
            val dot = view.round.scene.dot(requireNotNull(session.state.seat))
            if (!sentFirst) events.lost()
            session.player.submit(ClientMsg.Lock(view.round.id, Move(Sketch(hold = true).draft(dot))))
            if (sentFirst) events.lost()
            assertTrue(session.state.held)
            session.player.close()
            val back = start()
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-finished").toString())
            assertEquals(Status.Finished, back.state.status)
            assertNull(back.state.pending)
            assertEquals("We could not confirm your arrow.", back.state.fault?.why)
            assertNotNull(SeatStore(page.activity).instructions())
        }
    }

    @Test fun reopenedCardKeepsTheSourceAndCutoff() {
        for (match in listOf(true, false, null)) page.runOnIdle {
            wall = java.time.LocalDate.of(2027, 1, 1).toEpochDay() * 86_400_000L
            val first = start(load = { _, _ -> {} })
            events.open()
            events.message(message("welcome").toString())
            if (match != null) {
                val drawing = message("view-drawing").toString().replace("Pondside", "Garden")
                events.message(if (match) drawing.replace("\"madeUp\":true", "\"madeUp\":false") else drawing)
                assertEquals(MapStatus.Loading, first.mapStatus)
            }
            val text = requireNotNull(page.activity.getSharedPreferences("live-seat", 0).getString("seat", null))
            assertEquals(match, Json.decodeFromString<SavedSeat>(text).match)
            assertEquals(match != null, "match" in Json.parseToJsonElement(text).jsonObject)
            first.close()
            val back = start()
            assertEquals(requireNotNull(first.state.token), back.state.token)
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-finished").toString())
            assertTrue(back.state.view is View.Finished)
            assertEquals(match == false, back.madeUp)
            wall = java.time.LocalDate.of(2027, 3, 1).toEpochDay() * 86_400_000L
            back.player.checkTime()
            assertEquals(match != false, back.state.view == null)
            assertNull(SeatStore(page.activity).instructions())
            back.close()
        }
    }

    @Test fun lateFloorCompletesTheSameCard() {
        val packed = page.activity.bundled()
        val garden = object : Floor by packed {
            override val world = packed.world.copy(name = "Garden")
        }
        val finish = message("view-finished")
        val card = JsonObject(finish.getValue("view").jsonObject + ("mine" to JsonNull))
        val cards = listOf(false, true).map { slow ->
            lateinit var arrive: (Floor?) -> Unit
            val session = page.runOnIdle {
                val joined = start(load = { _, done ->
                    arrive = done
                    val cancel: Cancel = {}
                    cancel
                })
                events.open()
                events.message(message("welcome").toString())
                events.message(message("view-revealed").toString().replace("Pondside", "Garden"))
                if (!slow) arrive(garden)
                events.message(JsonObject(finish + ("view" to card)).toString())
                joined
            }
            if (slow) {
                page.setContent { Look { LiveView(session) } }
                sees(card.getValue("line").jsonPrimitive.content)
                page.runOnIdle { arrive(garden) }
            }
            val result = session.state.view as View.Finished
            assertNull(session.state.finishedRound)
            assertNull(session.maps.floor)
            assertNull(SeatStore(page.activity).instructions())
            page.runOnIdle { session.close() }
            result
        }
        assertNotNull(cards.first().mine)
        assertEquals(cards.first(), cards.last())
    }

    @Test fun onlyWalkGoesToTheMarkedSpot() {
        val packed = page.activity.bundled()
        val session = page.runOnIdle {
            val joined = start(load = { scene, done ->
                val start = scene.dot(requireNotNull(SeatStore(page.activity).read(link)?.seat))
                val floor = object : Floor by packed {
                    override val places = emptyMap<String, List<Place>>()
                    override val world = packed.world.copy(name = "Garden", walls = emptyList(),
                        places = listOf(packed.world.places.first().copy(at = start)))
                }
                done(floor)
                val cancel: Cancel = {}
                cancel
            })
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString().replace("Pondside", "Garden"))
            joined
        }
        page.setContent { Look { LiveView(session) } }
        page.waitUntil { "Go to, Choose a place" in everythingSaid }
        pick("Go to", "Where they set up")
        assertEquals("Where they set up", session.pad.desk.sketch.place)
        page.runOnIdle { session.close() }
    }

    @Test fun firstViewCanShowTheFinishButCannotSaveIt() {
        page.runOnIdle {
            val session = start()
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-finished").toString())
            assertTrue(session.state.view is View.Finished)
            val store = SeatStore(page.activity)
            assertNull(store.read(link))
            assertNull(store.instructions())
            assertFalse(page.activity.getSharedPreferences("live-seat", 0).contains("line"))
            assertFalse(session.madeUp)
        }
    }

    @Test fun aSiteMapDoesNotRestoreAWaitingReasonOrChoice() {
        page.runOnIdle {
            val packed = page.activity.bundled()
            val garden = object : Floor by packed {
                override val world = packed.world.copy(name = "Garden")
            }
            val first = start(load = { _, done ->
                done(garden)
                val cancel: Cancel = {}
                cancel
            })
            events.open()
            events.message(message("welcome").toString())
            val locked = message("view-drawing-locked").toString().replace("Pondside", "Garden")
            val view = (serverMsg(locked) as ServerMsg.Page).view as View.Drawing
            events.message(Json.encodeToString<ServerMsg>(ServerMsg.Page(view.copy(myReason = null))))
            assertSame(garden, first.maps.floor)
            val prefs = page.activity.getSharedPreferences("live-seat", 0)
            val receipt = prefs.all.toMap()
            events.lost()
            val waiting = ClientMsg.Say(view.round.id, Reason("clear", "chose-it", "guessing"))
            first.player.submit(waiting)
            assertEquals(waiting, first.state.pending)
            assertEquals(receipt, prefs.all)
            first.close()
            val back = start()
            assertEquals(requireNotNull(first.state.token), back.state.token)
            assertNull(back.state.pending)
            assertNull(back.state.view)
            back.close()
        }
    }

    @Test fun packedFinishAfterRestartExpiresEvenWhenTheSeatIsGone() {
        page.runOnIdle {
            val first = start()
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-revealed").toString())
            first.close()
            val session = start()
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-finished").toString())
            assertEquals(Status.Finished, session.state.status)
            val line = requireNotNull(SeatStore(page.activity).instructions())
            assertNotNull(SeatStore(page.activity) { line.savedAt + 86_399_999 }.instructions())
            assertNull(SeatStore(page.activity) { line.savedAt + 86_400_000 }.instructions())
            assertNull(SeatStore(page.activity).instructions())
        }
    }

    // madeUp: true
    @Test fun replacementInviteOnTheSamePhone() {
        page.runOnIdle {
            val first = start()
            events.open()
            events.message(message("welcome").toString())
            first.close()
            assertTrue(SeatStore(page.activity).read(link) != null)
            val fresh = "c".repeat(22)
            val next = start(link.substringBeforeLast('.') + "." + fresh)
            events.open()
            val hello = Json.parseToJsonElement(sent.last()).jsonObject
            assertTrue(hello["seatCode"] == JsonPrimitive(fresh) && "token" !in hello)
            events.message(message("welcome").toString())
            assertEquals(first.state.seat, next.state.seat)
            next.close()
        }
    }

    @Test fun returningToTheFirstRoomUsesItsOwnKey() {
        page.runOnIdle {
            val first = start()
            events.open()
            events.message(message("welcome").toString())
            val token = requireNotNull(first.state.token)
            first.player.close()
            val other = start(link.replace("a".repeat(22), "c".repeat(22)))
            events.open()
            assertFalse(token in sent.last())
            events.message(JsonObject(message("welcome") + ("token" to JsonPrimitive("made-up-other"))).toString())
            assertEquals("made-up-other", other.state.token)
            other.player.close()
            val back = start()
            events.open()
            assertTrue(token in sent.last())
            back.player.close()
        }
    }

    @Test fun welcomeReplacesABrokenSeatBeforeOK() {
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        assertTrue(prefs.edit().putString("seat", "broken").commit())
        page.runOnIdle {
            val first = start()
            events.open()
            events.message(message("welcome").toString())
            assertNotNull(first.notices.line)
            assertTrue("broken" in prefs.all.values)
            first.player.close()
            val second = start()
            events.open()
            assertTrue("token" in sent.last())
            assertNotNull(second.notices.line)
            second.notices.dismiss()
            assertFalse("broken" in prefs.all.values)
            assertEquals(first.state.token, SeatStore(page.activity).read()?.token)
            second.player.close()
        }
    }

    @Test fun closingTheRoomDoesNotReportADamagedDrawing() {
        val session = requireNotNull(drawingRoom().session)
        page.runOnIdle {
            session.pad.sketch { stay(true) }
            events.lost(4004)
            assertEquals(Status.Closed, session.state.status)
            assertNull(session.notices.line)
        }
    }

    @Test fun aRevealedAnswerNeedsNoLockReply() {
        val session = requireNotNull(drawingRoom().session)
        page.runOnIdle {
            session.pad.sketch { stay(true) }
            events.message(message("view-revealed").toString())
            assertTrue((session.state.view as View.Revealed).now.answers.any { it.seat == session.state.seat })
            assertNull(session.notices.line)
        }
    }

    @Test fun aPendingLockIsNotADamagedSave() {
        val session = requireNotNull(drawingRoom().session)
        press("Stay here")
        press("Lock my arrow")
        page.runOnIdle {
            assertTrue(session.state.pending is ClientMsg.Lock)
            events.message(message("view-waiting-for-coach").toString())
            assertTrue(session.state.view is View.Waiting)
            assertNull(session.notices.line)
        }
    }

    @Test fun revealWarnsAboutAnUnsentGuessEvenWhenMyArrowIsThere() {
        val session = guessing()
        page.runOnIdle {
            session.pad.sketch { stay(true) }
            events.message(message("view-revealed").toString())
            assertEquals(DRAWING_LOST, session.notices.line)
            session.player.close()
        }
    }

    @Test fun joinAgainAfterTwoBrokenUpdates() {
        val room = drawingRoom()
        page.runOnIdle {
            events.message("bad")
            events.message("""{"type":"new"}""")
        }
        sees("Lock my arrow")
        page.runOnIdle {
            events.open()
            events.message(message("welcome").toString())
            events.message("bad")
        }
        sees("Could not read the room.")
        press("Join again")
        page.runOnIdle {
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString())
        }
        sees("Lock my arrow")
        assertEquals(Status.Online, room.session?.state?.status)
    }

    @Test fun closingWhileOnlyTheFlagDiffersCancelsTheLoad() {
        page.runOnIdle {
            var stopped = false
            lateinit var reply: (Floor?) -> Unit
            val session = start(load = { scene, done ->
                assertFalse(scene.madeUp)
                reply = done
                val cancel: Cancel = { stopped = true }
                cancel
            })
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString().replace("\"madeUp\":true", "\"madeUp\":false"))
            assertEquals(MapStatus.Loading, session.mapStatus)
            events.lost(4004)
            assertTrue(stopped)
            reply(null)
            assertEquals(Status.Closed, session.state.status)
            assertEquals(MapStatus.Ready, session.mapStatus)
            assertNull(session.maps.floor)
            assertNull(SeatStore(page.activity).read(link))
        }
    }

    @Test fun finishAfterRestartDoesNotSaveAnUnknownMapCard() {
        page.runOnIdle {
            val first = start(load = { _, _ ->
                val cancel: Cancel = {}
                cancel
            })
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString().replace(first.pad.content.world.name, "Garden"))
            assertEquals(MapStatus.Loading, first.mapStatus)
            first.close()
            val restarted = start()
            assertEquals(first.state.token, restarted.state.token)
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-finished").toString())
            assertEquals(Status.Finished, restarted.state.status)
            assertNull(SeatStore(page.activity).instructions())
        }
    }

    @Config(qualifiers = "w320dp-h740dp")
    @Test fun seasonStaysOutOfTheSeatPracticeAndWidget() {
        val callbacks = mutableListOf<(Floor?) -> Unit>()
        val session = page.runOnIdle {
            val joined = start(load = { _, done ->
                callbacks.add(done)
                val cancel: Cancel = {}
                cancel
            })
            events.open()
            events.message(message("welcome").toString())
            joined
        }
        fun snapshot() = listOf("live-seat", "practice", "last-card").associateWith {
            page.activity.getSharedPreferences(it, 0).all.toMap()
        }
        val welcome = snapshot()
        val token = requireNotNull(session.state.token)
        val packed = session.pad.content
        val garden = object : Floor {
            override val constants = packed.constants
            override val world = packed.world.copy(name = "Garden", madeUp = false)
            override val places = packed.places
        }
        fun changed(name: String) = message(name).toString()
            .replace("\"madeUp\":true", "\"madeUp\":false")
            .replace("\"map\":\"${packed.world.name}\"", "\"map\":\"Garden\"")
        page.setContent { Look { LiveView(session) } }
        page.runOnIdle { events.message(changed("view-drawing")) }
        sees("Getting the map.")
        val before = snapshot()
        fun receipt(values: Map<String, *>) = Json.parseToJsonElement(values.getValue("seat") as String).jsonObject
        val original = receipt(welcome.getValue("live-seat"))
        val marked = receipt(before.getValue("live-seat"))
        assertEquals(JsonPrimitive(true), marked["match"])
        assertEquals(original - "savedAt", marked - "match" - "savedAt")
        assertEquals(welcome - "live-seat", before - "live-seat")
        assertEquals(welcome.getValue("live-seat") - "seat", before.getValue("live-seat") - "seat")
        page.runOnIdle { callbacks.single()(null) }
        sees("This app cannot show this map.")
        doesNotSee("Open in the browser")
        sees("If it fails again, ask the coach to open a new room.")
        checkButtons()
        press("Try again")
        page.runOnIdle { callbacks[1](garden) }
        sees("From public match data.")
        // The list of places arrives a moment later and moves the buttons under it.
        page.waitUntil { "Go to, Choose a place" in everythingSaid }
        doesNotSee("Made-up round")
        assertEquals(token, session.state.token)
        val round = message("view-drawing").getValue("view").jsonObject.getValue("round").toString()
        assertNotNull(nearbyRound(round))
        assertNull(nearbyRound(round.replace("true", "false")))
        press("Stay here")
        assertEquals(before, snapshot())
        press("Lock my arrow")
        assertTrue(session.state.pending is ClientMsg.Lock)
        assertEquals(before, snapshot())
        page.runOnIdle { events.message(changed("view-revealed")) }
        sees("Seat 5: no answer.")
        assertEquals(before, snapshot())
        page.runOnIdle { events.message(message("view-finished").toString()) }
        sees("Your last line")
        assertNull(session.maps.floor)
        assertNull(SeatStore(page.activity).instructions())
        assertNull(SeatStore(page.activity).read(link))
        assertEquals(before - "live-seat", snapshot() - "live-seat")
        assertTrue(snapshot().getValue("live-seat").isEmpty())
    }

    @Test fun unmarkedRoundShowsOnlyTheRefusal() {
        val session = requireNotNull(drawingRoom().session)
        sees("Lock my arrow")
        val bad = message("view-drawing").toString().replace("\"madeUp\":true", "\"madeUp\":null")
        page.runOnIdle { events.message(bad) }
        sees("This round is not marked as made up.")
        doesNotSee("Lock my arrow")
        assertNull(session.state.view)
        assertNull(SeatStore(page.activity).read()?.drawing)
    }

    @Test fun bothBackButtonsProtectAnUnfinishedDrawing() {
        val room = drawingRoom()
        page.waitUntil { "Go to, Choose a place" in everythingSaid }
        pick("Go to", "The corner")
        val sketch = requireNotNull(room.session).pad.desk.sketch
        assertNotNull(sketch.stroke)
        back()
        sees("Leave the room?")
        sees("Use your link to come back to this room.")
        press("Stay")
        assertEquals(sketch, requireNotNull(room.session).pad.desk.sketch)
        press("Back")
        press("Leave")
        assertNull(room.session)
        assertEquals(sketch, SeatStore(page.activity).read()?.sketch)
    }

    @Test fun backLeavesAnUntouchedSeatAtOnce() {
        val room = drawingRoom()
        back()
        assertNull(room.session)
    }

    @Test fun backLeavesAfterLock() {
        val room = drawingRoom()
        press("Stay here")
        back()
        press("Stay")
        press("Lock my arrow")
        back()
        assertNull(room.session)
    }

    @Config(qualifiers = "w390dp-h844dp")
    @Test fun correctionChangesTheOpenRevealInPlace() {
        drawingRoom()
        fun show(name: String) = page.runOnIdle { events.message(message(name).toString()) }
        show("view-revealed")
        finishCount()
        sees("Seat 1 has the job.")
        val slider = page.onNodeWithContentDescription("Replay time")
        slider.performScrollTo().performSemanticsAction(SemanticsActions.SetProgress) { assertTrue(it(3f)) }
        press("What counts as one plan?")
        val scroll = page.onNode(androidx.compose.ui.test.hasScrollAction())
        fun offset() = scroll.fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange].value()
        val initial = offset()
        assertTrue(initial > 0f)
        val count = sent.size
        repeat(2) {
            show("view-revealed-corrected")
            sees("The coach read it this way.")
            sees("Seat 2 cleared it.")
            sees("Our reading was that Seat 1 cleared it.")
            sees("Seat 1 went there without clearing it.")
            sees("Seat 5: no answer.")
            sees(Sentences.RULE)
            val heading = page.onNode(hasText(Sentences.COACH_CREDIT) and hasText("Seat 2 cleared it."))
            assertEquals(LiveRegionMode.Polite, heading.fetchSemanticsNode().config[SemanticsProperties.LiveRegion])
            assertEquals(initial, offset(), 1f)
            doesNotSee("I read it differently")
            doesNotSee("Use our reading")
            val config = slider.fetchSemanticsNode().config
            assertEquals(3f, config[SemanticsProperties.ProgressBarRangeInfo].current, 0.01f)
            assertTrue("3 s, Seat 2." in config[SemanticsProperties.StateDescription])
        }
        show("view-revealed")
        sees("Seat 1 has the job.")
        doesNotSee("The coach read it this way.")
        assertEquals(3f, slider.fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current, 0.01f)
        assertEquals(count, sent.size)
        val raw = message("view-revealed-compare")
        val view = raw.getValue("view").jsonObject
        val first = view.getValue("before").jsonObject
        val compare = view + mapOf(
            "before" to JsonObject(first + ("coachReading" to JsonArray(emptyList()))),
            "control" to JsonObject(first + ("coachReading" to JsonPrimitive("unsure"))),
        )
        show("view-revealed-compare")
        page.runOnIdle { events.message(JsonObject(raw + ("view" to JsonObject(compare))).toString()) }
        val change = "Before: the coach says nobody cleared it. Same words again: the coach cannot tell. After:"
        val comparison = page.onNodeWithText(change, substring = true).fetchSemanticsNode()
        assertEquals(LiveRegionMode.Polite, comparison.config[SemanticsProperties.LiveRegion])
    }

    @Test fun malformedCorrectionLeavesTheOldRevealUntilRejoin() {
        drawingRoom()
        val old = message("view-revealed")
        val view = old.getValue("view").jsonObject
        val bad = JsonObject(view.getValue("now").jsonObject + ("coachReading" to JsonNull))
        val update = JsonObject(old + ("view" to JsonObject(view + ("now" to bad))))
        page.runOnIdle {
            events.message(old.toString())
            events.message(update.toString())
        }
        sees("Seat 1 has the job.")
        page.runOnIdle {
            events.open()
            events.message(message("welcome").toString())
            events.message(update.toString())
        }
        sees("Join again")
    }

    @Config(qualifiers = "w320dp-h640dp-mdpi")
    @Test fun correctedFinishWrapsOnceAtDoubleTextSize() {
        val session = page.runOnIdle { start() }
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(2f)) { Look { LiveView(session) } }
        }
        val raw = message("view-finished")
        val view = raw.getValue("view").jsonObject
        val prefix = "The coach read it this way. Seat 2 cleared it. Our reading was that Seat 1 cleared it. "
        val all = prefix + view.getValue("line").jsonPrimitive.content
        val finish = view + mapOf("line" to JsonPrimitive(all), "mine" to JsonPrimitive(all))
        page.runOnIdle {
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-revealed-corrected").toString())
            events.message(JsonObject(raw + ("view" to JsonObject(finish))).toString())
        }
        val layouts = mutableListOf<TextLayoutResult>()
        page.onNodeWithText(all).performScrollTo().performSemanticsAction(SemanticsActions.GetTextLayoutResult) { assertTrue(it(layouts)) }
        assertFalse(layouts.single().hasVisualOverflow)
        assertEquals(1, everythingSaid.split(prefix).size - 1)
    }

    @Test fun liveTableFollowsOnlyAnswersUntilTheNextPage() {
        drawingRoom()
        doesNotSee("Open table")
        page.runOnIdle { events.message(message("view-revealed").toString()) }
        finishCount()
        press("Open table")
        doesNotSee("You drew every answer")
        doesNotSee("All five are you")
        val slider = page.onNodeWithContentDescription("Time").performScrollTo()
        val range = slider.fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].range
        for (step in 0..10) {
            val target = range.endInclusive * step / 10
            slider.performSemanticsAction(SemanticsActions.SetProgress) { setTo -> assertTrue(setTo(target)) }
            sees("Seat 5. No answer")
            val config = slider.fetchSemanticsNode().config
            assertEquals(target, config[SemanticsProperties.ProgressBarRangeInfo].current, 0.01f)
            val positions = config[SemanticsProperties.StateDescription]
            assertTrue("Seat 1." in positions)
            assertFalse("Seat 5." in positions)
        }
        back()
        sees("Seat 5: no answer.")
        press("Open table")
        press("Back to arrows")
        press("Open table")
        page.runOnIdle { events.message(message("view-finished").toString()) }
        sees("Your last line")
        doesNotSee("Back to arrows")
    }

    @Config(qualifiers = "w320dp-h640dp-mdpi")
    @Test fun allRoomStatusesFitAtDoubleTextSize() {
        val current = androidx.compose.runtime.mutableStateOf(SeatState())
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(2f)) {
                Look { LiveBar(current.value) {} }
            }
        }
        val action = ClientMsg.Skip("made-up-round")
        val cases = listOf(
            SeatState(Status.Joining) to "Joining",
            SeatState(Status.Online) to "Connected",
            SeatState(Status.Online, pending = action) to "Sending",
            SeatState(Status.Retrying) to "Reconnecting",
            SeatState(Status.Retrying, pending = action) to "Offline. Will send when back.",
            SeatState(Status.Closed) to "Room closed",
            SeatState(Status.Elsewhere) to "This seat is open elsewhere.",
            SeatState(Status.Failed) to "Disconnected",
            SeatState(Status.Finished) to "Finished",
        )
        assertEquals(Status.entries.toSet(), cases.map { it.first.status }.toSet())
        for ((state, text) in cases) {
            page.runOnIdle { current.value = state.copy(seat = Seat(3)) }
            sees("Seat 3")
            val bar = page.onNodeWithText(text)
            val layouts = mutableListOf<TextLayoutResult>()
            bar.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { assertTrue(it(layouts)) }
            val layout = layouts.single()
            assertTrue(text, layout.lineCount in 1..2)
            assertFalse(text, layout.hasVisualOverflow)
            assertEquals(Type.strong.fontSize, layout.layoutInput.style.fontSize)
            for (line in 1 until layout.lineCount) assertTrue(text, text[layout.getLineStart(line) - 1].isWhitespace())
            assertTrue(text, bar.fetchSemanticsNode().boundsInRoot.bottom <= 160 * page.density.density)
            checkButtons()
        }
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

    @Test fun restartAfterLockSendsOnlyOnAnOpenDrawing() {
        page.runOnIdle {
            val first = start()
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString())
            events.lost()
            first.pad.sketch { stay(true) }
            val round = (first.state.view as View.Drawing).round
            val move = Move(first.pad.desk.sketch.draft(round.scene.dot(requireNotNull(first.state.seat))))
            first.player.submit(ClientMsg.Lock(round.id, move))
            first.player.close()
            val second = start()
            events.open()
            events.message(message("welcome").toString())
            assertEquals(0, sent.count { "\"lock\"" in it })
            events.message(message("view-drawing").toString())
            events.message(message("view-drawing-locked").toString())
            assertEquals(1, sent.count { "\"lock\"" in it })
            assertNull(SeatStore(page.activity).read()?.pending)
            second.player.close()
        }
    }

    // madeUp: true
    @Test fun savingAnotherRoomKeepsTheFirstRequestAcrossRestart() {
        val site = "https://example.org"
        val codes = (0..9).map { it.toString().repeat(22) }
        val store = SeatStore(page.activity)
        val sessions = store.sessions(site)
        fun room(id: Int) = CoachSession(CoachTicket(site, codes[id], codes[1], codes.slice(2..6), wall))
        val first = room(0)
        val post = requireNotNull(first.save())
        assertTrue(sessions.storeWaiting(SessionPanel(first, sessions)))
        first.receive(0, false)
        val other = room(7)
        val panel = SessionPanel(other, sessions)
        assertNotNull(other.save())
        assertTrue(sessions.storeWaiting(panel))
        other.receive(201, true, """{"id":"${codes[8]}","deleteKey":"${codes[9]}"}""")
        assertTrue(sessions.update(panel))
        val back = SeatStore(page.activity)
        assertEquals(1, back.readSessions(site).size)
        val attempts = mutableListOf<SessionRequest>()
        val restarted = SavedSessions(site, back) { request, reply ->
            attempts.add(request)
            reply(0, false, "")
        }
        assertTrue(other.link != null && restarted.pages.single().link == other.link)
        restarted.retryPending()
        val retry = attempts.single()
        assertTrue(post.method == retry.method && post.url == retry.url &&
            post.body == retry.body && post.authorization == retry.authorization && post.contentType == retry.contentType)
    }

    // madeUp: true
    @Test fun fourWaitThenRetryInOrderAndForgetStopsLateReplies() {
        val site = "https://example.org"
        val store = SeatStore(page.activity)
        val codes = (0..9).map { it.toString().repeat(22) }
        val replies = mutableListOf<(Int, Boolean, String) -> Unit>()
        val sessions = SavedSessions(site, store) { _, reply -> replies.add(reply) }
        fun room(c: Char) = SessionPanel(CoachSession(CoachTicket(site, c.toString().repeat(22),
            codes[1], codes.slice(2..6), wall)), sessions)
        val rooms = ('a'..'d').map { room(it) }
        for (panel in rooms) {
            panel.save()
            replies.last()(0, false, "")
        }
        val fifth = room('e')
        fifth.save()
        assertFalse(fifth.busy)
        assertEquals("Four rooms still wait for an answer. Try those again first.", fifth.note)
        assertEquals(4, replies.size)
        assertEquals(4, SavedSessions(site, SeatStore(page.activity)).pending.size)
        sessions.retryPending()
        sessions.retryPending()
        assertTrue(sessions.busy)
        assertEquals(5, replies.size)
        replies.last()(404, true, "{}")
        assertEquals(6, replies.size)
        assertTrue(rooms[1].busy)
        val body = """{"id":"${codes[8]}","deleteKey":"${codes[9]}"}"""
        replies.last()(201, true, body)
        replies.last()(429, true, "{}")
        replies.last()(0, false, "")
        assertFalse(sessions.busy)
        assertTrue(sessions.reason.contains("This session is missing or was deleted."))
        assertEquals(2, store.readWaitingSession(site).size)
        assertEquals(1, store.readSessions(site).size)
        sessions.pages.single().remove()
        replies.last()(204, false, "")
        assertTrue(store.readSessions(site).isEmpty())
        sessions.retryPending()
        val sent = replies.size
        sessions.forgetWaiting()
        replies.last()(201, true, body)
        assertEquals(sent, replies.size)
        assertTrue(rooms.all { it.waiting == null })
        assertTrue(sessions.pending.isEmpty() && sessions.pages.isEmpty())
        val back = SavedSessions(site, SeatStore(page.activity))
        assertTrue(back.pending.isEmpty() && back.pages.isEmpty() && !back.unreadable)
    }

    @Test fun lostReplyRetriesOnceThenKeepsTheRequest() {
        val site = "https://example.org"
        val store = SeatStore(page.activity)
        val codes = (0..6).map { it.toString().repeat(22) }
        var attempts = 0
        val sessions = SavedSessions(site, store) { _, done ->
            attempts++
            done(0, false, "")
        }
        val room = sessions.keepFinished(CoachTicket(site, codes[0], codes[1], codes.drop(2), store.now()))
        room.saveFromTap()
        assertEquals(2, attempts)
        assertEquals(1, SavedSessions(site, store).pending.size)
    }

    @Test fun finishedIsNeverSentUntilChosen() {
        val site = "https://example.org"
        val codes = (0..6).map { it.toString().repeat(22) }
        val store = SeatStore(page.activity) { wall }
        val sessions = SavedSessions(site, store)
        sessions.keepFinished(CoachTicket(site, codes[0], codes[1], codes.drop(2), wall))
        val restored = SavedSessions(site, store) { _, _ -> fail("No permission to publish") }
        restored.retryPending()
        assertTrue(restored.pending.isEmpty())
        restored.discard(restored.finished.single())
        assertTrue(SavedSessions(site, store).finished.isEmpty())
    }

    @Test fun waitingTicketIsStoredBeforeSendAndRepeatedReceiptStaysOneRow() {
        val site = "https://example.org"
        val codes = (0..9).map { it.toString().repeat(22) }
        val ticket = CoachTicket(site, codes[0], codes[1], codes.slice(2..6), wall)
        val body = """{"id":"${codes[8]}","deleteKey":"${codes[9]}"}"""
        val store = SeatStore(page.activity)
        page.runOnIdle {
            val sessions = store.sessions(site)
            val first = CoachSession(ticket)
            assertNotNull(first.save())
            val panel = SessionPanel(first, sessions)
            assertTrue(sessions.storeWaiting(panel))
            assertTrue(codes[0] == store.readWaitingSession(site).single().ticket.invite.room)
            first.receive(201, true, body)
            assertTrue(sessions.update(panel))
            assertTrue(store.readWaitingSession(site).isEmpty())

            val retry = CoachSession(ticket)
            assertNotNull(retry.save())
            val replay = SessionPanel(retry, sessions)
            assertTrue(sessions.storeWaiting(replay))
            retry.receive(201, true, body)
            assertTrue(sessions.update(replay))
            assertEquals(1, sessions.pages.size)
            assertEquals(1, store.readSessions(site).size)

            val refused = CoachSession(ticket)
            assertNotNull(refused.save())
            val refusal = SessionPanel(refused, sessions)
            assertTrue(sessions.storeWaiting(refusal))
            refused.receive(403, true, "{}")
            assertTrue(sessions.update(refusal))
            assertTrue(store.readWaitingSession(site).isEmpty())
        }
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
        page.setContent { Look { WithAlerts(second.alerts) { LiveView(second) } } }
        sees("You stay on your dot.")
        page.onNodeWithText("Drag where you go").assertDoesNotExist()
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
        val offer = "Tell me when something happens"
        val hint = "See updates on your lock screen. A new round can make a sound."
        doesNotSee(hint)
        doesNotSee(offer)
        val sentence = (second.state.view as View.Drawing).round.wording
        val actions = page.onNodeWithText(sentence, substring = true)
            .fetchSemanticsNode().config[SemanticsActions.CustomActions]
        assertTrue(actions.any { hint in it.label && offer in it.label })
        doesNotSee("Seat 1 leaves")
        page.onNode(hasClickAction() and hasText("I took it this way") and hasText("I thought the words meant this.")).assertExists()
        page.onNode(hasClickAction() and hasText("I chose this") and hasText("I picked the move myself.")).assertExists()
        press("someone")
        press("I chose this")
        assertTrue("chose-it" in sent.last())
        page.runOnIdle { events.message(message("view-drawing-locked").toString()) }
        sees("Waiting for the others.")
        sees(hint)
        sees(offer)
        doesNotSee("Seat 1 leaves")
        page.runOnIdle { events.message(message("view-revealed").toString()) }
        finishCount()
        doesNotSee(hint)
        doesNotSee(offer)
        sees("Seat 5: no answer.")
        val reading = (second.state.view as View.Revealed).now.reading
        val clear = reading.arrivals.single { it.cleared }
        sees("Seat ${clear.seat.number} has the job.")
        sees("4 arrows, ${reading.groups.size} plans.")
        doesNotSee("The coach asked for one.")
        doesNotSee("This matches an answer the coach marked.")
        page.runOnIdle {
            val finish = message("view-finished")
            val view = finish.getValue("view").jsonObject + ("mine" to JsonPrimitive("Meet on 2030-01-10."))
            events.message(JsonObject(finish + ("view" to JsonObject(view))).toString())
        }
        sees("Your last line")
        sees("Meet on Jan 10, 2030.")
        sees("For everyone: " + message("view-finished").getValue("view").jsonObject.getValue("line").jsonPrimitive.content)
        val reopened = SeatStore(page.activity)
        assertNull(reopened.read())
        assertEquals("Meet on 2030-01-10.", reopened.instructions()?.mine)
        reopened.removeInstructions()
        assertNull(SeatStore(page.activity).instructions())
    }
}
