package com.stephensookra.isaidduck

import android.content.ContextWrapper
import android.content.SharedPreferences
import android.os.Looper
import androidx.compose.runtime.saveable.SaverScope
import androidx.lifecycle.Lifecycle
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.live.CoachTicket
import com.stephensookra.isaidduck.room.live.CoachSession
import com.stephensookra.isaidduck.room.live.WaitingSession
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.robolectric.Shadows.shadowOf
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class RestoreTest : Hands<MainActivity>(MainActivity::class.java) {
    private val fixtures = Json { ignoreUnknownKeys = true }

    private val cases = Json.parseToJsonElement(requireNotNull(javaClass.getResource("/round.json")).readText()).jsonObject

    @Test fun saveNamesMapAndOldSaveStillOpens() {
        val content = page.activity.bundled()
        val game = Game(content, WordStore(page.activity))
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Wait.", listOf(Goal.OneClears)) })
        val text = requireNotNull(WordStore(page.activity).session())
        val saved = Json.parseToJsonElement(text).jsonObject
        assertEquals(content.world.name, saved["map"]?.jsonPrimitive?.content)
        val old = requireNotNull(Game.saver(content).restore(JsonObject(saved - "map").toString()))
        runBlocking { old.readPending() }
        assertEquals(Seat(1), old.player?.first)
        assertEquals(content.world.name, old.content.world.name)
    }

    @Test fun switchingOpeningsAndMapsKeepsEachDraftAcrossLaunches() {
        val first = page.activity.bundled()
        fun launch() = Game(first, WordStore(page.activity)).also { runBlocking { it.readPending() } }
        val other = first.examples.last()
        val second = other.choices()[1].scene.id
        val game = launch()
        game.editWords("Wait by the door.")
        game.editGoals(listOf(Goal.Ignore))
        game.choose(other)
        assertNull(game.desk.sentence)
        game.editWords("Go around.")
        game.editGoals(emptyList())
        game.choose(other, second)
        assertNull(game.desk.sentence)
        game.editWords("Stay.")
        val back = launch()
        back.choose(first)
        assertEquals("Wait by the door.", back.desk.sentence)
        assertEquals(listOf(Goal.Ignore), back.desk.goals)
        val again = launch()
        again.choose(other)
        assertEquals("Go around.", again.desk.sentence)
        assertTrue(again.desk.goals.isEmpty())
        again.choose(other, second)
        assertEquals("Stay.", again.desk.sentence)
        again.startAgain()
        val reset = launch()
        reset.choose(first)
        assertNull(reset.desk.sentence)
    }

    @Test fun everyPairRestoresItsOpeningAndCoachEdits() {
        val first = page.activity.bundled()
        fun launch() = Game(first, WordStore(page.activity)).also { runBlocking { it.readPending() } }
        for (map in first.examples) for (choice in map.choices()) {
            val id = choice.scene.id
            val opening = map.opening(id)
            launch().choose(map, id)
            val fresh = launch()
            assertEquals(id, (fresh.coach as View.Writing).scene.id)
            assertEquals(listOf(opening.goal), fresh.desk.goals)
            assertNull(fresh.desk.sentence)
            fresh.editWords("Wait.")
            val picked = Goal.entries.filter { it != opening.goal }
            fresh.editGoals(picked)
            val edited = launch()
            assertEquals(id, (edited.coach as View.Writing).scene.id)
            assertEquals(picked, edited.desk.goals)
            assertEquals("Wait.", edited.desk.sentence)
        }
    }

    @Test fun anotherTeamStartsFreshAndRestoresTheDrawing() {
        val first = page.activity.bundled()
        fun launch() = Game(first, WordStore(page.activity)).also { runBlocking { it.readPending() } }
        assertEquals(3, first.examples.size)
        for (example in first.examples) {
            val game = launch()
            assertFalse(game.canSwitch)
            assertEquals(example.world.name, game.content.world.name)
            assertEquals(Desk(goals = listOf((game.coach as View.Writing).opening.goal)), game.desk)
            game.editWords("Wait.")
            assertEquals("Wait.", launch().desk.sentence)
            assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Wait.", game.desk.goals) })
            val dot = requireNotNull(game.player).second.round.scene.dot(Seat(1))
            assertTrue(game.send(Role.Player(Seat(1))) { ClientMsg.Lock(it, stayOn(dot)) })
            val start = requireNotNull(game.player).second.round.scene.dot(Seat(2))
            game.sketch { tap(Stroke(listOf(start))) }
            assertEquals(listOf(start), launch().desk.sketch.stroke?.path)
            game.sketch { stay(true) }
            val resumed = launch()
            assertEquals(Seat(2), resumed.player?.first)
            assertTrue(resumed.desk.sketch.hold)
            assertEquals(example.world.name, resumed.content.world.name)
            resumed.reveal()
            runBlocking { resumed.readPending() }
            assertTrue(resumed.send(Role.Coach) { ClientMsg.ReadRound(it, CoachReading(null)) })
            assertFalse(resumed.canSwitch)
            assertTrue(resumed.send(Role.Coach) { ClientMsg.Finish(it, LastLine(leftOpen = true)) })
            assertTrue(resumed.canSwitch)
            resumed.anotherTeam()
            assertNull((resumed.coach as View.Writing).before)
            assertEquals(Desk(goals = listOf((resumed.coach as View.Writing).opening.goal)), resumed.desk)
        }
        assertEquals(first.world.name, launch().content.world.name)
    }

    @Test fun coachChoiceSurvivesFreshLaunch() {
        val content = page.activity.bundled()
        fun launch() = Game(content, WordStore(page.activity)).also { runBlocking { it.readPending() } }
        val game = launch()
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, Sentences.FIRST, listOf(Goal.OneClears)) })
        val dot = requireNotNull(game.player).second.round.scene.dot(Seat(1))
        assertTrue(game.send(Role.Player(Seat(1))) { ClientMsg.Lock(it, stayOn(dot)) })
        game.reveal()
        runBlocking { game.readPending() }
        assertTrue(game.send(Role.Coach) { ClientMsg.ReadRound(it, CoachReading(null)) })
        val restored = launch()
        assertEquals("The coach cannot tell.", (restored.coach as View.Revealed).now.details.title)
        assertTrue(restored.send(Role.Coach) { ClientMsg.ReadRound(it, null) })
        assertEquals("1 stayed put.", (launch().coach as View.Revealed).now.details.title)
        restored.startAgain()
        assertTrue(launch().coach is View.Writing)
    }

    @Test fun invalidSavesReturnToWriting() {
        val saver = Game.saver(page.activity.bundled())
        val inputs = cases.getValue("restore").jsonObject.getValue("android").jsonArray
        for (input in inputs) {
            val text = input.jsonPrimitive.content
            val envelope = buildJsonObject { put("room", text) }.toString()
            for (saved in listOf(text, envelope)) {
                val game = requireNotNull(saver.restore(saved))
                runBlocking { game.readPending() }
                assertEquals("Could not read your saved round.", game.notices.line)
                game.notices.dismiss()
                assertNull(game.notices.line)
                assertFalse(game.busy)
                assertTrue(game.coach is View.Writing)
                assertTrue(game.open.isEmpty())
            }
        }
    }

    @Test fun wordsSurviveANewGameUntilSent() {
        val content = page.activity.bundled()
        val words = WordStore(page.activity)
        val typing = Game(content, words)
        typing.editWords("Wait")
        typing.editGoals(listOf(Goal.Ignore))
        typing.editWords("Wait here.")
        val game = Game(content, words)
        assertEquals("Wait here.", game.desk.sentence)
        assertEquals(listOf(Goal.Ignore), game.desk.goals)
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Wait here.", game.desk.goals) })
        assertNull(Game(content, words).desk.sentence)
        assertFalse(page.activity.getSharedPreferences("practice", 0).contains("goals"))
    }

    @Test fun oldWordsAndAnEmptyChoiceAreDifferent() {
        val content = page.activity.bundled()
        val words = WordStore(page.activity)
        val prefs = page.activity.getSharedPreferences("practice", 0)
        assertTrue(prefs.edit().putString("sentence", "Wait here.").remove("goals").commit())
        val game = Game(content, words)
        assertEquals("Wait here.", game.desk.sentence)
        assertEquals(listOf(Goal.OneClears), game.desk.goals)
        game.editGoals(emptyList())
        words.flush()
        assertTrue(Game(content, words).desk.goals.isEmpty())
    }

    @Test fun anUnreadableDraftIsKeptWithItsReplacement() {
        val prefs = page.activity.getSharedPreferences("practice", 0)
        assertTrue(prefs.edit().putString("sentence", "Wait.").putString("goals", "broken").commit())
        val words = WordStore(page.activity)
        val game = Game(page.activity.bundled(), words)
        assertEquals(ROUND_LOST, game.notices.line)
        game.editWords("Go.")
        words.flush()
        assertEquals("Wait.", prefs.getString("damagedSentence", null))
        assertEquals("broken", prefs.getString("damagedGoals", null))
        assertEquals("Go.", prefs.getString("sentence", null))
        game.startAgain()
        words.flush()
        assertFalse(prefs.contains("damagedSentence"))
        assertFalse(prefs.contains("damagedGoals"))
    }

    @Test fun goalOnlyChangesSurviveStoppingAndStartingFresh() {
        val activity = page.activity
        val content = activity.bundled()
        press("Use my words")
        press(Goal.OneClears.say)
        press(Goal.GoAround.say)
        press(Goal.Ignore.say)
        page.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        val prefs = activity.getSharedPreferences("practice", 0)
        assertEquals("[\"GoAround\",\"Ignore\"]", prefs.getString("goals", null))
        val reopened = Game(content, WordStore(activity))
        assertNotNull(reopened.desk.sentence)
        assertEquals(listOf(Goal.GoAround, Goal.Ignore), reopened.desk.goals)
    }

    @Test fun writingDoesNotCommitOnMainAndReportsFailure() {
        val prefs = page.activity.getSharedPreferences("practice", 0)
        val threads = java.util.concurrent.CopyOnWriteArrayList<Thread>()
        val context = object : ContextWrapper(page.activity) {
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences = object : SharedPreferences by prefs {
                override fun edit(): SharedPreferences.Editor = object : SharedPreferences.Editor by prefs.edit() {
                    override fun putString(key: String, value: String?): SharedPreferences.Editor = this
                    override fun commit(): Boolean {
                        threads.add(Thread.currentThread())
                        return false
                    }
                }
            }
        }
        val words = WordStore(context)
        val game = Game(page.activity.bundled(), words)
        // Reading waits its turn behind the write. Then the main thread hears how the write went.
        fun edit(text: String) {
            page.runOnIdle { game.editWords(text) }
            words.read()
            shadowOf(Looper.getMainLooper()).idle()
        }
        edit("Wait here.")
        assertEquals(SAVE_FAILED, game.notices.line)
        assertEquals(1, threads.size)
        assertNotSame(Looper.getMainLooper().thread, threads.single())
        assertEquals("Wait here.", game.desk.sentence)
        // Full storage must not put a message in front of every letter.
        game.notices.dismiss()
        edit("Wait here. Go.")
        assertEquals(2, threads.size)
        assertNull(game.notices.line)
    }

    @Test fun seatsExpireSeparatelyAndDropTheOldest() {
        var now = System.currentTimeMillis()
        fun open() = SeatStore(page.activity) { now }
        fun link(c: Char) = "https://duck.example/play#" + c.toString().repeat(22) + "." + "b".repeat(22)
        fun save(c: Char) = open().save(SavedSeat(link(c), "made-up-$c", Seat(1), null, null, Sketch()))
        save('a')
        now += 1000
        save('b')
        assertEquals("made-up-a", open().read(link('a'))?.token)
        now += 86_399_000
        assertNull(open().read(link('a')))
        assertEquals("made-up-b", open().read(link('b'))?.token)
        for (c in 'c'..'f') save(c)
        assertNull(open().read(link('b')))
        for (c in 'c'..'f') assertEquals("made-up-$c", open().read(link(c))?.token)
        open().forget(link('f'))
        assertEquals("made-up-e", open().read()?.token)
    }

    // madeUp: true
    @Test fun oldSingleWaitingSessionAndNewerRoomExpireSeparately() {
        var now = System.currentTimeMillis()
        val site = "https://example.org"
        val codes = (0..9).map { it.toString().repeat(22) }
        fun ticket(start: Int) = CoachTicket(site, codes[start], codes[start + 1], codes.slice(start + 2..start + 6), now)
        fun open() = SeatStore(page.activity) { now }
        val first = WaitingSession(ticket(0), now)
        assertTrue(first.isFresh(now - 1))
        assertTrue(first.ticket.valid(site, now - 1))
        val name = "waiting-session:$site"
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        assertTrue(prefs.edit().putString(name, Json.encodeToString(first)).commit())
        assertTrue(page.activity.getSharedPreferences("live-seat", 0).contains(name))
        assertTrue(codes[0] == open().readWaitingSession(site).single().ticket.invite.room)
        now++
        val newer = WaitingSession(ticket(3), now)
        assertTrue(open().saveWaitingSession(site, open().readWaitingSession(site) + newer))
        assertTrue(open().readWaitingSession(site).map { it.ticket.invite.room } == listOf(codes[0], codes[3]))
        now += 86_399_999L
        assertTrue(codes[3] == open().readWaitingSession(site).single().ticket.invite.room)
        now++
        assertTrue(open().readWaitingSession(site).isEmpty())
        assertFalse(page.activity.getSharedPreferences("live-seat", 0).contains(name))
    }

    // madeUp: true
    @Test fun invitationCanRetryOnlyUntilItsRecordIsStored() {
        val site = "https://example.org"
        val keys = (0..7).map { it.toString().repeat(22) }
        val body = """{"roomId":"${keys[0]}","coachToken":"${keys[1]}","screenCode":"${keys[2]}","seatCodes":${Json.encodeToString(keys.drop(3))}}"""
        val store = SeatStore(failFirstSave(skip = 1))
        assertTrue(store.saveCoach(CoachTicket.created(site, body, store.now())))
        val coach = OnlineCoach(store, page.activity.bundled(), { _, _ -> error("Unexpected connection") }, site)
        assertFalse(coach.offer(1))
        assertTrue(coach.saveFailed)
        assertEquals(5, requireNotNull(store.savedCoach(site)).unused.size)
        assertTrue(coach.offer(1))
        assertFalse(coach.saveFailed)
        assertFalse(coach.offer(1))
        assertEquals(4, requireNotNull(store.savedCoach(site)).unused.size)
    }

    // madeUp: true
    @Test fun finishedWinsOverActiveOnRestartAndDiscard() {
        val site = "https://example.org"
        val codes = (0..7).map { it.toString().repeat(22) }
        val store = SeatStore(page.activity)
        fun room(index: Int) = CoachTicket(site, codes[index], codes[1], codes.slice(2..6), store.now())
        SavedSessions(site, store).keepFinished(room(0))
        assertTrue(store.saveCoach(room(0)))
        val back = SavedSessions(site, store)
        assertNull(store.savedCoach(site))
        assertTrue(store.saveCoach(room(0)))
        back.discard(back.finished.single())
        assertNull(store.savedCoach(site))
        assertTrue(SavedSessions(site, store).finished.isEmpty())
        back.keepFinished(room(0))
        assertTrue(store.saveCoach(room(7)))
        val other = SavedSessions(site, store)
        other.discard(other.finished.single())
        assertEquals(codes[7], store.savedCoach(site)?.invite?.room)
    }

    // madeUp: true
    @Test fun retryStorageFailureKeepsTheOldTicketAndSendsNothing() {
        val site = "https://example.org"
        val codes = (0..6).map { it.toString().repeat(22) }
        val now = System.currentTimeMillis()
        val old = WaitingSession(CoachTicket(site, codes[0], codes[1], codes.slice(2..6), now), now)
        assertTrue(SeatStore(page.activity).saveWaitingSession(site, listOf(old)))
        val sessions = SavedSessions(site, SeatStore(failFirstSave())) { _, _ -> error("Unexpected save") }
        sessions.retryPending()
        assertFalse(sessions.busy)
        assertEquals("This phone could not keep the delete key. An earlier try may still have saved this room. Try again.", sessions.reason)
        assertEquals(now, SeatStore(page.activity).readWaitingSession(site).single().savedAt)
    }

    // madeUp: true
    @Test fun receiptWriteFailureKeepsTicketUntilTheNextSuccessfulWrite() {
        val site = "https://example.org"
        val store = SeatStore(failFirstSave(skip = 1))
        val codes = (0..9).map { it.toString().repeat(22) }
        val replies = mutableListOf<(Int, Boolean, String) -> Unit>()
        val sessions = SavedSessions(site, store) { _, reply -> replies.add(reply) }
        fun room(c: Char) = SessionPanel(CoachSession(CoachTicket(site, c.toString().repeat(22),
            codes[1], codes.slice(2..6), System.currentTimeMillis())), sessions)
        val a = room('a')
        a.save()
        replies.last()(201, true, """{"id":"${codes[7]}","deleteKey":"${codes[8]}"}""")
        assertFalse(a.stored)
        sessions.forgetWaiting()
        assertFalse(a.discarded)
        assertNotNull(a.receipt)
        assertEquals(1, store.readWaitingSession(site).size)
        a.remove()
        replies.last()(503, false, "")
        assertNotNull(a.link)
        room('b').save()
        assertEquals(2, store.readWaitingSession(site).size)
        replies.last()(201, true, """{"id":"${codes[9]}","deleteKey":"${codes[0]}"}""")
        assertTrue(a.stored)
        assertEquals(2, store.readSessions(site).size)
        assertTrue(store.readWaitingSession(site).isEmpty())
    }

    // madeUp: true
    @Test fun comingBackToAWaitingRoomCanSaveItAgain() {
        val site = "https://example.org"
        val codes = (0..9).map { it.toString().repeat(22) }
        val now = System.currentTimeMillis()
        val ticket = CoachTicket(site, codes[0], codes[1], codes.slice(2..6), now)
        val store = SeatStore(page.activity)
        assertTrue(store.saveWaitingSession(site, listOf(WaitingSession(ticket, now))))
        val replies = mutableListOf<(Int, Boolean, String) -> Unit>()
        val sessions = SavedSessions(site, store) { _, reply -> replies.add(reply) }
        val again = SessionPanel(CoachSession(ticket), sessions)
        again.save()
        assertEquals(1, replies.size)
        assertEquals("", again.note)
        assertEquals(listOf(again), sessions.pending)
        replies.single()(201, true, """{"id":"${codes[7]}","deleteKey":"${codes[8]}"}""")
        assertTrue(store.readWaitingSession(site).isEmpty())
        assertEquals(1, store.readSessions(site).size)
    }

    // madeUp: true
    @Test fun forgetClearsEverySiteAndKeepsReceipts() {
        val store = SeatStore(page.activity)
        val codes = (0..9).map { it.toString().repeat(22) }
        val sites = listOf("https://example.org", "https://example.net")
        for (site in sites) {
            val ticket = CoachTicket(site, codes[0], codes[1], codes.slice(2..6), System.currentTimeMillis())
            val sessions = store.sessions(site)
            val saved = CoachSession(ticket)
            val panel = SessionPanel(saved, sessions)
            assertNotNull(saved.save())
            assertTrue(sessions.storeWaiting(panel))
            saved.receive(201, true, """{"id":"${codes[8]}","deleteKey":"${codes[9]}"}""")
            assertTrue(sessions.update(panel))
            val next = CoachSession(CoachTicket(site, codes[7], codes[1], codes.slice(2..6), System.currentTimeMillis()))
            assertNotNull(next.save())
            assertTrue(sessions.storeWaiting(SessionPanel(next, sessions)))
        }
        store.sessions(sites.first()).forgetWaiting()
        for (site in sites) {
            assertTrue(store.sessions(site).pending.isEmpty())
            assertTrue(store.readWaitingSession(site).isEmpty())
            assertEquals(1, store.readSessions(site).size)
        }
    }

    private fun saved(room: Char, seat: Int = 1): SavedSeat {
        val link = "https://duck.example/play#" + room.toString().repeat(22) + "." + seat.toString().repeat(22)
        return SavedSeat(link, "made-up-$room-$seat", Seat(seat), null, null, Sketch())
    }

    @Test fun failedReadMergesSeatsOnRecovery() {
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        val first = saved('a').copy(savedAt = System.currentTimeMillis())
        val second = saved('a', 2)
        val original = Json.encodeToString(first)
        assertTrue(prefs.edit().putString("seat", original).commit())
        var blocked = true
        val context = object : ContextWrapper(page.activity) {
            override fun getApplicationContext() = this
            override fun getSharedPreferences(name: String, mode: Int) = object : SharedPreferences by prefs {
                override fun getAll(): MutableMap<String, *> {
                    check(!blocked)
                    return prefs.all
                }
            }
        }
        val store = SeatStore(context)
        store.save(second)
        assertEquals(original, prefs.getString("seat", null))
        assertFalse(prefs.contains("seat1"))
        assertEquals(store.readFailed, store.notices.line)
        blocked = false
        assertEquals(second.token, store.read(second.link)?.token)
        assertEquals(first.token, store.read(first.link)?.token)
        assertTrue(prefs.getString("seat", null).orEmpty().contains(second.token))
        assertTrue(prefs.getString("seat1", null).orEmpty().contains(first.token))
    }

    @Test fun changingSeatsDoesNotCostAnotherRoom() {
        val store = SeatStore(page.activity)
        for (room in 'a'..'d') store.save(saved(room))
        val next = saved('d', 2)
        assertNull(store.read(next.link))
        store.save(next)
        val reopened = SeatStore(page.activity)
        assertEquals(saved('a').token, reopened.read(saved('a').link)?.token)
        assertTrue(reopened.read(saved('d').link)?.token == saved('d').token)
        assertEquals(next.token, reopened.read(next.link)?.token)
        reopened.save(saved('e'))
        assertNull(reopened.read(saved('a').link))
        assertEquals(saved('b').token, reopened.read(saved('b').link)?.token)
    }

    private fun failFirstSave(count: Int = 1, skip: Int = 0): ContextWrapper {
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        var attempts = 0
        return object : ContextWrapper(page.activity) {
            override fun getSharedPreferences(name: String, mode: Int) = object : SharedPreferences by prefs {
                override fun edit(): SharedPreferences.Editor {
                    if (++attempts <= skip || attempts > skip + count) return prefs.edit()
                    return object : SharedPreferences.Editor by prefs.edit() {
                        override fun commit() = false
                    }
                }
            }
        }
    }

    @Test fun twoFailedSavesSurviveAnotherActivitySavingFirst() {
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        val old = SeatStore(failFirstSave(2))
        val a = saved('a')
        val b = saved('b')
        val raw = requireNotNull(javaClass.getResource("/server/view-drawing.json")).readText()
        val fixture = Json.parseToJsonElement(raw).jsonObject
        assertEquals(JsonPrimitive(true), fixture["madeUp"])
        val view = fixture.getValue("msg").jsonObject.getValue("view")
        val drawing = a.copy(
            drawing = fixtures.decodeFromJsonElement(view),
            sketch = Sketch(hold = true),
        )
        old.save(a)
        old.save(drawing)
        assertTrue(old.failed)
        assertFalse(prefs.contains("seat"))
        val reopened = SeatStore(page.activity)
        reopened.save(b)
        shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(3))
        assertEquals(b.token, reopened.read()?.token)
        assertNotNull(drawing.drawing)
        assertEquals(drawing.drawing, reopened.read(a.link)?.drawing)
        assertEquals(drawing.sketch, reopened.read(a.link)?.sketch)
        assertTrue(prefs.getString("seat1", null).orEmpty().contains(a.token))
        reopened.forget(a.link)
        old.save(saved('c'))
        assertNull(SeatStore(page.activity).read(a.link))
        assertEquals(b.token, SeatStore(page.activity).read(b.link)?.token)
    }

    @Test fun recoveryExpiresFromOriginalSaveWithoutOK() {
        var time = System.currentTimeMillis()
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        fun open() = SeatStore(page.activity) { time }
        val a = saved('a').copy(sketch = Sketch(leaveAt = -1))
        open().save(a)
        time += 86_399_999
        val store = open()
        store.repairDrawing(requireNotNull(store.read()))
        assertTrue(prefs.contains("damagedDrawing"))
        assertFalse(a.token in prefs.getString("damagedDrawing", null).orEmpty())
        open().save(saved('b'))
        time++
        val reopened = open()
        assertEquals(saved('b').token, reopened.read()?.token)
        assertFalse(prefs.contains("damagedDrawing"))
        assertFalse(prefs.all.values.any { a.token in it.toString() })
        assertNull(reopened.notices.line)
    }

    @Test fun anOldDrawingBackupDropsTheKeyEvenBeforeExpiry() {
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        val a = saved('a').copy(savedAt = System.currentTimeMillis(), sketch = Sketch(leaveAt = -1))
        assertTrue(prefs.edit().putString("damagedDrawing", Json.encodeToString(a)).commit())
        val store = SeatStore(page.activity)
        assertNull(store.read())
        assertEquals(DRAWING_LOST, store.notices.line)
        assertEquals(Json.encodeToString(a.sketch), prefs.getString("damagedDrawing", null))
    }

    @Test fun oldRecoveryCopiesExpireOnFirstRead() {
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        val old = saved('a').copy(savedAt = System.currentTimeMillis() - 86_400_001)
        val bytes = Json.encodeToString(old)
        assertTrue(prefs.edit().putString("damagedSeat", bytes).putString("damagedDrawing", bytes)
            .putString("line", "broken").commit())
        val store = SeatStore(page.activity)
        assertNull(store.instructions())
        assertTrue(prefs.all.isEmpty())
    }

    @Test fun retryFromPreviousActivityCannotUndoForgetAndSave() {
        val a = saved('a')
        val b = saved('b')
        SeatStore(page.activity).save(a)
        val old = SeatStore(failFirstSave())
        old.save(a)
        assertTrue(old.failed)
        val reopened = SeatStore(page.activity)
        reopened.forget(a.link)
        reopened.save(b)
        assertFalse(reopened.failed)
        assertEquals(b.token, SeatStore(page.activity).read()?.token)
        shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(3))
        val disk = SeatStore(page.activity)
        assertNull(disk.read(a.link))
        assertEquals(b.token, disk.read(b.link)?.token)
    }

    @Test fun aFailedWriteRetriesWithoutSpendingAnotherCode() {
        val store = SeatStore(failFirstSave())
        val link = "https://duck.example/play#aaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb"
        store.save(SavedSeat(link, "made-up", Seat(1), null, null, Sketch()))
        assertTrue(store.failed)
        shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(3))
        assertEquals("made-up", SeatStore(page.activity).read()?.token)
        assertFalse(store.failed)
    }

    @Test fun aRoomIsNotSavedWhenThePhoneCannotKeepItsTicket() {
        val site = "https://example.org"
        val codes = (0..6).map { it.toString().repeat(22) }
        val sessions = SeatStore(failFirstSave()).sessions(site)
        val panel = SessionPanel(CoachSession(CoachTicket(site, codes[0], codes[1], codes.slice(2..6), System.currentTimeMillis())), sessions)
        panel.save()
        assertFalse(panel.busy)
        assertTrue(sessions.pending.isEmpty())
        assertTrue(panel.note.contains("we did not save it"))
        assertFalse(panel.note.contains(codes[1]))
    }

    @Test fun damagedSeatIsNotAnEmptySeat() {
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        assertTrue(prefs.edit().putString("seat", "broken").commit())
        val store = SeatStore(page.activity)
        assertNull(store.read())
        assertEquals("Could not restore your seat. Ask the coach for a new link.", store.notices.line)
        assertTrue("broken" in prefs.all.values)
        store.notices.dismiss()
        assertFalse("broken" in prefs.all.values)
        val reopened = SeatStore(page.activity)
        assertNull(reopened.read())
        assertNull(reopened.notices.line)
    }

    @Test fun aBadDrawingKeepsTheRoundAndAnEncodingFailureIsVisible() {
        val content = page.activity.bundled()
        val saver = Game.saver(content)
        val scope = object : SaverScope { override fun canBeSaved(value: Any) = true }
        val game = Game(content)
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Go", listOf(Goal.OneClears)) })
        game.desk = Desk(sketch = Sketch(leaveAt = -1))
        val raw = requireNotNull(with(saver) { scope.save(game) })
        val restored = requireNotNull(saver.restore(raw))
        runBlocking { restored.readPending() }
        assertEquals(DRAWING_LOST, restored.notices.line)
        assertEquals(Sketch(), restored.desk.sketch)
        assertNotNull(restored.player)
        val current = requireNotNull(with(saver) { scope.save(restored) })
        assertEquals(raw, Json.parseToJsonElement(current).jsonObject["damaged"]?.jsonPrimitive?.content)
        restored.notices.dismiss()
        assertNotEquals(raw, with(saver) { scope.save(restored) })
        game.desk = Desk(sketch = Sketch(useAt = Double.NaN))
        assertEquals(SAVE_FAILED, with(saver) { scope.save(game) })
        assertEquals(SAVE_FAILED, game.notices.line)
    }

    @Test fun rotationKeepsNewLocksAndTheOldNoticeUntilOK() {
        val saver = Game.saver(page.activity.bundled())
        val scope = object : SaverScope { override fun canBeSaved(value: Any) = true }
        fun open(text: String) = requireNotNull(saver.restore(text)).also { runBlocking { it.readPending() } }
        val game = open("broken")
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Go", listOf(Goal.OneClears)) })
        val (seat, view) = requireNotNull(game.player)
        assertTrue(game.send(Role.Player(seat)) { ClientMsg.Lock(it, stayOn(view.round.scene.dot(seat), null)) })
        val back = open(requireNotNull(with(saver) { scope.save(game) }))
        assertEquals(Seat(2), back.player?.first)
        assertEquals(ROUND_LOST, back.notices.line)
        back.notices.dismiss()
        val clean = requireNotNull(with(saver) { scope.save(back) })
        assertFalse("broken" in clean)
        assertNull(open(clean).notices.line)
    }

    @Test fun aNewLineTakesTheLevelOfThePlayer() {
        val line = Stroke(listOf(Point(2.0, 2.0), Point(3.0, 2.0)))
        val saved = Sketch(endLevel = 2)
        assertEquals(1, saved.tap(line, 1).endLevel)
        assertEquals(1, saved.walk(line, level = 1).endLevel)
    }

    @Test fun aBlockedTapDoesNotAddAWalkToStay() {
        val content = page.activity.bundled()
        val dot = content.scenes.first().scene.dot(Seat(1))
        val stay = Sketch(ability = "Drone").stay(true)
        val tapped = stay.tap(Stroke(listOf(dot), touchedWall = true))
        assertEquals(stay, tapped)
        assertTrue(tapped.fits(content, dot))
    }

    @Test fun savedDrawingFollowsTheSpotUntilThePlayerChooses() {
        val content = page.activity.bundled()
        val dot = content.scenes.first().scene.dot(Seat(1))
        val step = if (dot.x > content.world.size.w / 2) -1.0 else 1.0
        fun point(metres: Int) = Point(dot.x + step * metres, dot.y)
        val notes = Notes("", "", "", List(3) { point(10) })
        fun line(length: Int) = Stroke(listOf(dot, point(length)))
        fun reopened(sketch: Sketch): Sketch = Json.decodeFromString<Sketch>(Json.encodeToString(sketch))
            .also { assertTrue(it.fits(content, dot)) }
        fun at(sketch: Sketch) = sketch.draft(dot, notes, content.constants).stamp!!.at
        val auto = reopened(Sketch(line(23), ability = "Drone"))
        assertEquals(10.0 / 23, at(auto), 1e-12)
        assertEquals(1.0, at(auto.walk(line(23), level = 1)), 0.0)
        for (choice in listOf(0.65, 1.0)) {
            assertEquals(choice, at(reopened(auto.copy(useAt = choice)).walk(line(20))), 0.0)
        }
    }

    @Test fun untouchedSketchClearsTheCorner() {
        val content = page.activity.bundled()
        val a = cases.getValue("ability").jsonObject
        val scene = cases.getValue("scene").jsonPrimitive.content
        val seat = Seat(1)
        val path = content.places.getValue(scene).first { it.name == a.getValue("place").jsonPrimitive.content }.routeFrom.getValue(seat)
        val notes = content.notes(content.scenes.first { it.scene.id == scene })
        val draft = Sketch(ability = a.getValue("ability").jsonPrimitive.content).walk(Stroke(path)).draft(path.first(), notes, content.constants)
        assertEquals(a.getValue("at").jsonPrimitive.double, draft.stamp!!.at, 0.0)
        val game = Game(content)
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Go", listOf(Goal.OneClears)) })
        assertTrue(game.send(Role.Player(seat)) { ClientMsg.Lock(it, draft) })
        game.reveal()
        runBlocking { game.readPending() }
        assertFalse(game.busy)
        assertEquals(a.getValue("cleared").jsonPrimitive.boolean, (game.coach as View.Revealed).now.result == GoalResult.Met)
    }
}
