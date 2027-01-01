package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.GoalResult
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Table
import com.stephensookra.isaidduck.room.madeUp
import kotlinx.serialization.json.*
import kotlin.test.*

class FeelTest {
    private fun page(name: String) = assertIs<ServerMsg.Page>(serverMsg(fixture("view-$name"))).view
    private val round = assertIs<View.Revealed>(page("revealed")).now
    private val match = "The arrows match, but not everyone was sure."
    private fun why(seat: Int, feel: String?) = LiveShown.Why(Seat(seat), Reason("clear", "chose-it", feel))

    @Test fun savedReasonsKeepKnownChoicesAndLeaveOthersOut() {
        val old = ClientMsg.Say(round.id, Reason("clear", "chose-it"))
        assertNull(old.reason.feel)
        assertFalse("feel" in old.text())
        assertEquals(old, Json.decodeFromString<ClientMsg>(old.text()))
        for (choice in listOf("sure", "guessing")) {
            val message = old.copy(reason = old.reason.copy(feel = choice))
            assertEquals(message, Json.decodeFromString<ClientMsg>(message.text()))
            assertEquals(JsonPrimitive(choice), Json.parseToJsonElement(message.text()).jsonObject["reason"]!!.jsonObject["feel"])
        }
        for (unknown in listOf("\"maybe\"", "null", "false", "{}", "[]")) {
            val text = old.text().replace("\"basis\":", "\"feel\":$unknown,\"basis\":")
            assertContains(text, "\"feel\":")
            assertEquals(old, Json.decodeFromString<ClientMsg>(text))
        }
    }

    @Test fun nearbyNeverCarriesAChoice() {
        assertFalse(ReasonRoom.Nearby.askFeel)
        for (feel in listOf(null, "sure", "guessing")) {
            val reason = ReasonRoom.Nearby.reason("clear", "chose-it", feel)
            assertNull(reason.feel)
            assertFalse("feel" in Json.encodeToString(reason))
            assertEquals(feel, ReasonRoom.Live.reason("clear", "chose-it", feel).feel)
        }
    }

    @Test fun waitingKeepsTheWordButNoChoice() {
        val locked = assertIs<View.Drawing>(page("drawing-locked"))
        val sent = locked.copy(myReason = assertNotNull(locked.myReason).copy(feel = "guessing"))
        val text = Json.encodeToString<ServerMsg>(ServerMsg.Page(sent))
        assertContains(text, "\"feel\":\"guessing\"")
        val waiting = assertIs<View.Drawing>(assertIs<ServerMsg.Page>(serverMsg(text)).view)
        assertEquals(locked, waiting)
        assertFalse("feel" in Json.encodeToString(waiting))
    }

    @Test fun onlyAnsweredSeatsCountAndEachRoundHasItsOwnLine() {
        val fifth = LiveAnswer(Seat(5), round.id, listOf(round.scene.dot(Seat(5))), 0.0, null, 0, hold = true)
        val old = round.copy(answers = round.answers.reversed() + fifth, seats = emptyList(), reasons = listOf(why(3, null)),
            reading = round.reading.copy(goalsMet = round.goals.map { false }, arrivals = round.reading.arrivals.map { it.copy(cleared = false) }))
        assertNull(old.details(madeUp).feelLine)
        assertNull(Table(madeUp, old).feelLine)
        assertFalse("was sure" in old.details(madeUp).spoken)
        val guesses = listOf(4, 1, 2).map { why(it, "guessing") }
        val shown = old.copy(reasons = old.reasons + guesses)
        val line = "3 of 5 were guessing. 2 did not say."
        val facts = shown.details(madeUp)
        assertEquals(GoalResult.Missed, facts.result)
        assertEquals(line, facts.feelLine)
        assertEquals(line, Table(madeUp, shown).feelLine)
        assertContains(facts.spoken, line)
        assertFalse("did not say if" in facts.spoken)
        val end = assertIs<View.Finished>(page("finished")).copy(mine = "Private instruction.")
        val card = assertIs<View.Finished>(SeatState(view = end, finishedRound = shown).display(madeUp))
        assertTrue(card.shareText.lines()[1].startsWith("Done means: "))
        assertFalse("Done means" in end.shareText)
        assertContains(card.shareText, line)
        assertFalse("Private instruction." in card.shareText)
        assertFalse(line in end.shareText)

        val two = shown.copy(answers = shown.answers.filter { it.seat.number in listOf(3, 1) },
            reasons = guesses + why(3, "sure"))
        val pair = two.details(madeUp)
        assertEquals("1 of 2 was guessing.", pair.feelLine)
        assertFalse("Seat 3 was sure." in pair.spoken)
        assertFalse("Seat 1 was guessing." in pair.spoken)
        assertFalse("Seat 2 was guessing." in pair.spoken)
        val one = two.copy(answers = two.answers.filter { it.seat == Seat(3) })
        assertEquals("1 of 1 was sure.", one.details(madeUp).feelLine)
        assertNull(one.copy(answers = emptyList()).details(madeUp).feelLine)
    }

    @Test fun sharedLiveCountAndOldComparison() {
        val now = assertIs<View.Revealed>(page("revealed-feel")).now
        assertEquals("1 of 4 was guessing. 3 did not say. $match", now.details(madeUp).feelLine)
        val old = round.copy(reasons = listOf(why(1, "sure"), why(3, "sure")))
        val text = Json.encodeToString<ServerMsg>(ServerMsg.Page(View.Revealed(now, old, now)))
        assertContains(text, "\"feel\":")
        val back = assertIs<View.Revealed>(assertIs<ServerMsg.Page>(serverMsg(text)).view)
        assertEquals("2 of 4 were sure. 2 did not say.", back.before?.details(madeUp)?.feelLine)
        assertEquals(now.details(madeUp).feelLine, back.control?.details(madeUp)?.feelLine)
        assertFalse("\"feel\":" in Json.encodeToString(back))
    }

    @Test fun onlyAMatchWithAGuessGetsTheExtraSentence() {
        val shown = round.copy(reasons = listOf(why(2, "guessing")))
        val line = "1 of 4 was guessing. 3 did not say."
        assertEquals("$line $match", shown.details(madeUp).feelLine)
        val end = page("finished")
        val card = assertIs<View.Finished>(SeatState(view = end, finishedRound = shown).display(madeUp))
        assertContains(card.shareText, "$line $match")
        val one = round.copy(answers = round.answers.filter { it.seat == Seat(1) }, reasons = listOf(why(1, "guessing")))
        assertEquals("1 of 1 was guessing. $match", one.details(madeUp).feelLine)
        val uncertain = shown.copy(reading = shown.reading.copy(sure = false))
        assertEquals(line, uncertain.details(madeUp).feelLine)
        val sure = shown.copy(reasons = listOf(why(2, "sure"), why(1, "sure")))
        assertEquals("2 of 4 were sure. 2 did not say.", sure.details(madeUp).feelLine)
    }
}
