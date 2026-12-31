package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.LastLine
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.madeUp
import com.stephensookra.isaidduck.room.repo
import kotlinx.serialization.json.*
import kotlin.test.*

private val wireCard = Json { ignoreUnknownKeys = true }

class LiveSeatTest {
    private var time = 0L
    private class Task(val due: Long, val run: () -> Unit)
    private val tasks = mutableListOf<Task>()
    private fun after(ms: Long, run: () -> Unit): () -> Unit {
        val task = Task(time + ms, run)
        tasks.add(task)
        return { tasks.remove(task) }
    }
    private fun advance(ms: Long) {
        val end = time + ms
        while (tasks.any { it.due <= end }) {
            val next = tasks.minBy { it.due }
            tasks.remove(next)
            time = next.due
            next.run()
        }
        time = end
    }

    private class Fake(val events: Events) : Line {
        val sent = mutableListOf<String>()
        var closed = false
        override fun send(text: String) = !closed && sent.add(text)
        override fun close() { closed = true }
        fun welcome() {
            events.open()
            events.message(fixture("welcome"))
        }
        fun page(name: String = "drawing") = events.message(fixture("view-$name"))
    }
    private val lines = mutableListOf<Fake>()
    private val line get() = lines.last()

    @Test fun offlineCutoffAndMarchPractice() {
        val end = MATCH_ENDS
        var wall = end - 1
        fun join() = LiveSeat("made-up", ::after, { Fake(it).also(lines::add) }, now = { wall }).also {
            it.start()
            line.welcome()
        }
        val match = fixture("view-drawing").replace("\"madeUp\":true", "\"madeUp\":false")
        val early = join()
        line.events.message(match)
        line.events.lost(4004)
        // Closed early is only closed. The rounds are over when their time is up.
        assertEquals(Status.Closed, early.state.status)
        assertNull(early.state.view)
        assertFalse(early.matchEnded)
        val player = join()
        line.events.message(match)
        assertIs<View.Drawing>(player.state.view)
        line.events.lost()
        wall = end
        advance(1)
        assertEquals(Status.Closed, player.state.status)
        assertNull(player.state.view)
        assertNull(player.state.pending)
        assertTrue(player.matchEnded)
        wall = java.time.LocalDate.of(2027, 3, 1).toEpochDay() * 86_400_000L
        val late = join()
        line.events.message(match)
        assertNull(late.state.view)
        val practice = join()
        line.page()
        practice.checkTime()
        assertIs<View.Drawing>(practice.state.view)
    }

    @Test fun sharedFinishLines() {
        val table = Json.parseToJsonElement(repo.resolve("content/made-up/finish-lines.json").readText()).jsonObject
        val cases = table.getValue("cases").jsonArray
        assertTrue(table.getValue("madeUp").jsonPrimitive.boolean && cases.isNotEmpty())
        val base = Json.parseToJsonElement(fixture("view-revealed")).jsonObject.getValue("view").jsonObject.getValue("now").jsonObject
        for (item in cases) {
            fun field(name: String) = item.jsonObject.getValue(name).jsonPrimitive.content
            val changes = table.getValue("rounds").jsonObject.getValue(field("round")).jsonObject
            val now = wireCard.decodeFromJsonElement<LiveShown>(JsonObject(base + changes))
            val card = wireCard.decodeFromJsonElement<LastLine>(table.getValue("cards").jsonObject.getValue(field("card")))
            for (sent in listOf(field("line"), field("expected"))) for (gap in listOf(false, true)) {
                val player = LiveSeat("made-up", ::after, { Fake(it).also(lines::add) })
                player.start()
                line.welcome()
                line.events.message(Json.encodeToString<ServerMsg>(ServerMsg.Page(View.Revealed(now, null, null))))
                assertIs<View.Revealed>(player.state.view)
                if (gap) {
                    line.events.lost()
                    advance(1000)
                    line.welcome()
                }
                line.events.message(Json.encodeToString<ServerMsg>(ServerMsg.Page(View.Finished(sent, card, null))))
                val end = assertIs<View.Finished>(player.state.display(madeUp))
                assertEquals(if (gap) sent else field("expected"), end.line, field("round"))
                if (field("round") == "team") {
                    assertEquals(!gap && field("card") == "ignore", end.doneMeans != null)
                }
            }
        }
    }

    @Test fun openJobUsesTheRevealOnce() {
        val file = repo.resolve("content/made-up/open-job.json")
        val row = Json.parseToJsonElement(file.readText()).jsonObject
        assertTrue(row.getValue("madeUp").jsonPrimitive.boolean)
        val finish = row.getValue("finish").jsonObject
        val expected = row.getValue("expected")
        for (sent in listOf(finish.getValue("line"), expected)) {
            val player = LiveSeat("made-up", ::after, { Fake(it).also(lines::add) })
            player.start()
            line.welcome()
            line.events.message("""{"type":"view","view":${row["reveal"]}}""")
            assertIs<View.Revealed>(player.state.view)
            val end = JsonObject(finish + ("line" to sent))
            line.events.message("""{"type":"view","view":$end}""")
            val page = assertIs<View.Finished>(player.state.display(madeUp))
            assertEquals(expected.jsonPrimitive.content, page.line)
            assertEquals("No arrow from you in this one.", page.mine)
        }
    }

    @Test fun liveLines() {
        val file = repo.resolve("apps/android/room/src/test/resources/last-line.json")
        val table = Json.parseToJsonElement(file.readText()).jsonObject
        val rows = table.getValue("live").jsonArray
        assertTrue(table.getValue("madeUp").jsonPrimitive.boolean && rows.size >= 9)
        for (item in rows) {
            val row = item.jsonObject
            val player = LiveSeat("made-up", ::after, { Fake(it).also(lines::add) })
            player.start()
            val welcome = """{"type":"welcome","role":${row["seat"]},"token":"made-up"}"""
            line.events.message(welcome)
            if ("reload" !in row) {
                val now = table.getValue("now").jsonObject.toMutableMap()
                if ("alive" in row) now["habit"] = JsonObject(now.getValue("habit").jsonObject + ("state" to JsonPrimitive("alive")))
                row["map"]?.let { now["scene"] = JsonObject(now.getValue("scene").jsonObject + ("map" to it)) }
                line.events.message("""{"type":"view","view":{"phase":"revealed","now":${JsonObject(now)},"before":null,"control":null}}""")
                assertIs<View.Revealed>(player.state.view)
            }
            if ("gap" in row) {
                line.events.lost()
                advance(1000)
                line.events.message(welcome)
            }
            val card = JsonObject(table.getValue("card").jsonObject + ("leftOpen" to JsonPrimitive("leftOpen" in row)))
            val sent = JsonPrimitive(wireCard.decodeFromJsonElement<LastLine>(card).text)
            line.events.message("""{"type":"view","view":{"phase":"finished","line":$sent,"card":$card,"mine":${row["sent"]}}}""")
            val page = assertIs<View.Finished>(player.state.display(madeUp))
            assertEquals(sent.content, page.line)
            assertEquals(row.getValue("mine").jsonPrimitive.contentOrNull, page.mine)
        }
    }

    private val seat = LiveSeat("made-up-code-3", ::after, { Fake(it).also(lines::add) }, elapsedMs = { time })
    private val lock = Json.decodeFromString<ClientMsg>(fixture("lock", "client"))
    private val guess = assertIs<ClientMsg.Guess>(Json.decodeFromString<ClientMsg>(fixture("guess", "client")))
    private val skip = ClientMsg.Skip(guess.roundId)

    private fun reveal() {
        seat.start()
        line.welcome()
        line.page()
        line.page("revealed")
        assertTrue(tasks.any { it.due == 600L })
        assertEquals(3, seat.state.countdown)
    }

    @Test fun countdownOnceEvenWhenTheReadingChanges() {
        reveal()
        advance(700)
        line.page("revealed-corrected")
        assertTrue(tasks.any { it.due == 1200L })
        assertEquals(2, seat.state.countdown)
        advance(600)
        assertEquals(1, seat.state.countdown)
        advance(600)
        assertNull(seat.state.countdown)
        line.page("revealed")
        assertEquals(15000L, tasks.single().due)
    }

    @Test fun countdownDoesNotWaitForMissedBeatsAfterSleep() {
        reveal()
        time = 2000
        seat.checkTime()
        assertNull(seat.state.countdown)
        assertEquals(15000L, tasks.single().due)
    }

    @Test fun countdownLostLineAndReturn() {
        reveal()
        line.events.lost()
        assertNull(seat.state.countdown)
        advance(1000)
        line.welcome()
        line.page("revealed")
        assertEquals(16000L, tasks.single().due)
        assertNull(seat.state.countdown)
        line.events.message(fixture("view-drawing").replace("made-up-round-1", "made-up-round-2"))
        seat.close()
        seat.start()
        line.welcome()
        line.page("revealed-compare")
        assertEquals(16000L, tasks.single().due)
        assertNull(seat.state.countdown)
    }

    @Test fun countdownNewRoundAfterLateJoin() {
        seat.start()
        line.welcome()
        line.page("revealed")
        assertEquals(15000L, tasks.single().due)
        line.events.message(fixture("view-drawing").replace("made-up-round-1", "made-up-round-2"))
        line.page("revealed-compare")
        assertTrue(tasks.any { it.due == 600L })
        assertEquals(3, seat.state.countdown)
        line.page("finished")
        assertNull(seat.state.countdown)
        assertTrue(tasks.isEmpty())
    }

    @Test fun countdownRefusalIsImmediate() {
        reveal()
        line.events.message(fixture("refused"))
        assertEquals("roundId", seat.state.fault?.field)
        assertNull(seat.state.countdown)
        assertEquals(15000L, tasks.single().due)
    }

    @Test fun unreadableUpdateGetsAFreshViewWithTheSameKey() {
        seat.start()
        line.welcome()
        line.page()
        val old = line
        old.events.message("bad")
        old.events.message("pong")
        assertTrue(old.closed)
        assertEquals(Status.Retrying, seat.state.status)
        assertEquals(2, lines.size)
        line.welcome()
        assertEquals(fixture("hello-token", "client"), line.sent.first())
        line.page("revealed")
        assertIs<View.Revealed>(seat.state.view)
        assertEquals(Status.Online, seat.state.status)
    }

    @Test fun unreadableRoomKeepsTheSeatForRetry() {
        seat.start()
        line.welcome()
        line.page()
        repeat(2) { line.events.message("""{"type":"new"}""") }
        assertEquals(Status.Online, seat.state.status)
        line.events.message("bad")
        line.welcome()
        line.events.message("pong")
        line.events.message("""{"type":"view"}""")
        assertTrue(line.closed)
        assertEquals("Could not read the room.", seat.state.fault?.why)
        seat.rejoin()
        line.events.open()
        assertEquals(fixture("hello-token", "client"), line.sent.single())
    }

    private fun kept(draft: Move = guess.draft) {
        val view = assertIs<View.Guessing>(seat.state.view)
        line.events.message(Json.encodeToString<ServerMsg>(ServerMsg.Page(view.copy(myGuess = draft))))
    }

    @Test fun aGuessIsSentOnceAndOnlyForTheRequestedSeat() {
        seat.start()
        line.welcome()
        line.page("guessing")
        seat.submit(guess.copy(aboutSeat = Seat(4)))
        seat.submit(guess.copy(roundId = "old"))
        assertNull(seat.state.pending)
        seat.submit(guess)
        seat.submit(guess)
        seat.submit(skip)
        assertEquals(listOf(guess.text()), line.sent.drop(2))
        line.events.lost()
        advance(1000)
        line.welcome()
        kept()
        seat.submit(guess)
        seat.submit(skip)
        assertNull(seat.state.pending)
        assertEquals(2, line.sent.size)
        assertEquals(guess.draft, assertIs<View.Guessing>(seat.state.view).myGuess)
        line.page("revealed")
        assertEquals(guess, seat.state.guess)
        assertEquals(assertIs<ServerMsg.Page>(serverMsg(fixture("view-revealed"))).view, seat.state.view)
        line.page("revealed-compare")
        assertNull(seat.state.guess)
    }

    @Test fun anEmptyPathIsRefusedBeforeItCanBecomeAnArrow() {
        seat.start()
        line.welcome()
        line.page("guessing")
        val view = assertIs<View.Guessing>(seat.state.view)
        val good = Json.encodeToString<ServerMsg>(ServerMsg.Page(view.copy(myGuess = guess.draft)))
        val path = Json.encodeToString(guess.draft.path)
        assertTrue(path in good)
        line.events.message(good.replace(path, "[]"))
        assertEquals(Status.Retrying, seat.state.status)
        line.welcome()
        assertNull(assertIs<View.Guessing>(seat.state.view).myGuess)
        line.page("revealed")
        assertNull(seat.state.guess)
    }

    @Test fun aRevealWhileSkippingDoesNotReportALostAnswer() {
        seat.start()
        line.welcome()
        line.page("guessing")
        seat.submit(skip)
        line.page("revealed")
        assertNull(seat.state.fault)
        assertNull(seat.state.pending)
        assertNull(seat.state.guess)
    }

    @Test fun aSkipIsSentOnceAndCannotReplaceAConfirmedGuessOnReturn() {
        seat.start()
        line.welcome()
        line.page("guessing")
        seat.submit(skip)
        seat.submit(skip)
        seat.submit(guess)
        assertEquals(listOf(skip.text()), line.sent.drop(2))
        line.events.lost()
        advance(1000)
        line.welcome()
        kept()
        assertNull(seat.state.pending)
        assertEquals(2, line.sent.size)
    }

    @Test fun remembersKeyAndOnlySendsAfterTheNewView() {
        seat.start()
        line.welcome()
        assertEquals(listOf(fixture("hello-seat", "client"), fixture("hello-token", "client")), line.sent)
        assertEquals(Seat(3), seat.state.seat)
        line.page()
        val old = line
        old.events.lost()
        seat.submit(lock)
        seat.submit(lock)
        assertTrue(seat.state.held)
        advance(1000)
        old.events.lost(4004)
        old.page("finished")
        line.welcome()
        assertEquals(listOf(fixture("hello-token", "client"), fixture("hello-token", "client")), line.sent)
        line.page()
        line.page()
        assertEquals(1, line.sent.count { it == lock.text() })
        assertFalse(seat.state.held)
        assertEquals(Status.Online, seat.state.status)
        line.page("drawing-locked")
        assertNotNull(assertIs<View.Drawing>(seat.state.view).myReason)
        line.page("finished")
        assertNull(seat.state.token)
        assertTrue(line.closed)
        assertTrue(tasks.isEmpty())
    }

    @Test fun unansweredPing() {
        seat.start()
        line.welcome()
        line.page()
        advance(14999)
        assertEquals(2, line.sent.size)
        advance(1)
        assertEquals("ping", line.sent.last())
        advance(4999)
        line.events.message("pong")
        advance(10001)
        assertEquals(2, line.sent.count { it == "ping" })
        advance(4999)
        assertFalse(line.closed)
        advance(1)
        assertTrue(line.closed)
        repeat(8) { advance(15000) }
        assertTrue(lines.size > 6)
        assertEquals(Status.Retrying, seat.state.status)
    }

    @Test fun neverInStopsAfterSixAttempts() {
        seat.start()
        for ((i, seconds) in listOf(1, 2, 4, 8, 10).withIndex()) {
            advance(5000)
            assertTrue(line.closed)
            advance(seconds * 1000L - 1)
            assertEquals(i + 1, lines.size)
            advance(1)
            assertEquals(i + 2, lines.size)
        }
        advance(60000)
        assertEquals(Status.Failed, seat.state.status)
        assertEquals(6, lines.size)
        assertTrue(tasks.isEmpty())
    }

    @Test fun closedAndMovedStop() {
        for ((code, expected) in listOf(4004 to Status.Closed, 4009 to Status.Elsewhere)) {
            val player = LiveSeat("code", ::after, { Fake(it).also(lines::add) })
            player.start()
            line.welcome()
            line.events.lost(code)
            assertEquals(expected, player.state.status)
            assertTrue(tasks.isEmpty())
            if (code == 4004) assertNull(player.state.token)
        }
    }

    @Test fun refusalBeforeWelcomeStopsAndAnotherSeatsAnswerIsIgnored() {
        seat.start()
        line.events.open()
        line.events.message(fixture("refused"))
        assertEquals(Status.Failed, seat.state.status)
        assertTrue(tasks.isEmpty())
        val player = LiveSeat("code", ::after, { Fake(it).also(lines::add) })
        player.start()
        line.welcome()
        line.page()
        val before = player.state.view
        line.events.message(fixture("view-drawing-locked").replace("\"seat\":3,\"roundId\"", "\"seat\":4,\"roundId\""))
        assertSame(before, player.state.view)
        line.events.message(fixture("refused"))
        line.page()
        assertNotNull(player.state.fault)
    }

    @Test fun whenTheWordsChangeAnOfflineLockCannotAnswerForTheNewRound() {
        seat.start()
        line.welcome()
        line.page()
        line.events.lost()
        seat.submit(lock)
        advance(1000)
        line.welcome()
        line.events.message(fixture("view-drawing").replace("made-up-round-1", "made-up-round-2"))
        assertEquals(2, line.sent.size)
        assertNull(seat.state.pending)
        assertNotNull(seat.state.fault)
    }

    private fun dropAndReturn() {
        line.events.lost()
        advance(1000)
        line.welcome()
        assertFalse(lock.text() in line.sent)
        line.page()
    }

    @Test fun newerOfflineLockWins() {
        seat.start()
        line.welcome()
        line.page()
        seat.submit(lock)
        line.events.lost()
        val newer = Json.decodeFromString<ClientMsg>(fixture("lock-hold", "client"))
        seat.submit(newer)
        advance(1000)
        line.welcome()
        line.page()
        assertEquals(listOf(newer.text()), line.sent.drop(2))
    }

    @Test fun aDifferentWelcomeCannotClaimTheLock() {
        seat.start()
        line.welcome()
        line.page()
        seat.submit(lock)
        line.events.lost()
        advance(1000)
        line.events.open()
        line.events.message(Json.encodeToString<ServerMsg>(ServerMsg.Welcome(Seat(4), "made-up-4")))
        line.page()
        assertFalse(lock.text() in line.sent)
        assertEquals(Seat(3), seat.state.seat)
    }

    @Test fun earlyCloseKeepsBothKindsOfSavedKey() {
        for (coach in listOf(false, true)) {
            val token = "made-up-token-3"
            val player = LiveSeat("", ::after, { Fake(it).also(lines::add) },
                initial = SeatState(token = token), coachToken = token.takeIf { coach })
            player.start()
            line.events.open()
            line.events.lost(4009)
            assertEquals(Status.Retrying, player.state.status)
            assertEquals(token, player.state.token)
            advance(1000)
            line.events.open()
            assertEquals(ClientMsg.Hello(token = token).text(), line.sent.single())
            line.events.message(if (coach) """{"type":"welcome","role":"coach","token":"$token"}""" else fixture("welcome"))
            line.events.lost(4009)
            assertEquals(Status.Elsewhere, player.state.status)
            assertNull(player.state.token)
        }
    }

    @Test fun sentLockOnlyRetriesOnce() {
        seat.start()
        line.welcome()
        line.page()
        seat.submit(lock)
        dropAndReturn()
        assertEquals(1, line.sent.count { it == lock.text() })
        dropAndReturn()
        assertFalse(lock.text() in line.sent)
        assertNull(seat.state.pending)
        assertEquals("Your arrow did not lock.", seat.state.fault?.why)
        assertEquals("Tap Lock again.", seat.state.fault?.fix)
        seat.submit(lock)
        assertNull(seat.state.fault)
        assertEquals(lock.text(), line.sent.last())
    }

    @Test fun aReplyOrRefusalCancelsTheRetry() {
        seat.start()
        line.welcome()
        line.page()
        for (reply in listOf("refused", "view-drawing")) {
            seat.submit(lock)
            assertEquals(lock.text(), line.sent.last())
            line.events.message(fixture(reply))
            dropAndReturn()
            assertFalse(lock.text() in line.sent)
        }
    }

    @Test fun aLockAlreadyTakenWhileDisconnectedDoesNotGoOutAgain() {
        seat.start()
        line.welcome()
        line.page()
        seat.submit(lock)
        assertEquals(lock.text(), line.sent.last())
        advance(5000)
        assertTrue(line.closed)
        advance(1000)
        line.welcome()
        line.page("drawing-locked")
        assertEquals(2, line.sent.size)
        assertNull(seat.state.pending)
        assertNull(seat.state.fault)
    }
}
