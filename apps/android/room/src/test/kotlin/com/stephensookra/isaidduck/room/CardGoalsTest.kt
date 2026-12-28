package com.stephensookra.isaidduck.room

import com.stephensookra.isaidduck.room.live.LiveShown
import com.stephensookra.isaidduck.room.live.SeatState
import com.stephensookra.isaidduck.room.live.View as LiveView
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.*

private val looseJson = Json { ignoreUnknownKeys = true }

class CardGoalsTest {
    @Serializable private data class Live(val card: LastLine, val raw: String, val line: String, val mine: List<String>)
    @Serializable private data class Solo(val goals: List<String>, val count: Int, val first: String, val team: String?)
    @Serializable private data class Examples(val madeUp: Boolean, val shown: LiveShown, val live: List<Live>, val solo: List<Solo>)
    private val examples = looseJson.decodeFromString<Examples>(shared("card-goals.json"))

    @Test fun liveCards() {
        assertTrue(examples.madeUp && examples.live.size == 3)
        for (row in examples.live) for (seat in Seat.all) {
            val view = LiveView.Finished(row.raw, row.card, row.raw)
            val player = SeatState(seat = seat, view = view, finishedRound = examples.shown)
            val page = assertIs<LiveView.Finished>(player.display(madeUp))
            assertEquals(row.line, page.line)
            assertEquals(row.line, row.card.text)
            assertEquals(row.mine[seat.number - 1], page.mine)
            for (round in listOf(null, examples.shown.copy(scene = examples.shown.scene.copy(map = "Elsewhere")))) {
                val reload = assertIs<LiveView.Finished>(player.copy(finishedRound = round).display(madeUp))
                assertEquals(if (round == null) row.raw else row.line, reload.line)
                assertNull(reload.mine)
            }
        }
    }

    @Test fun timeAndChangeCue() {
        val room = Room(madeUp).after(Role.Coach, ClientMsg.Seal("round-1", "They move it.", listOf(Goal.Ignore))).allLocked().shown()
        val line = examples.live.first().card
        fun fault(value: LastLine) = room.refusal(Role.Coach, ClientMsg.Finish(room.roundId, value))
        for (cue in listOf(" ", "nothing", "THEY move it!", "their trap")) {
            assertEquals(Step.Refused("skipIf", "For \"Change this if\", name one thing you can see about the other team.",
                "Try \"their alarm box is gone\"."), fault(line.copy(`when` = "their trap", skipIf = cue)))
        }
        assertEquals(Step.Refused("when", "When does this plan apply?", "Give a time."), fault(line.copy(`when` = " ")))
        fault(examples.live.last().card.copy(withWhat = "x".repeat(141), skipIf = "their box is gone"))
        val trimmed = line.copy(`when` = " now ", skipIf = " they leave ")
        assertEquals("Nobody uses an ability here now unless they leave.", trimmed.text)
        room.after(Role.Coach, ClientMsg.Finish(room.roundId, trimmed))
    }

    @Test fun soloAndSavedCards() {
        assertTrue(examples.madeUp && examples.solo.isNotEmpty())
        for (row in examples.solo) {
            val goals = row.goals.map { LiveShown.Mark(it).goal }
            var room = Room(madeUp).after(Role.Coach, ClientMsg.Seal("round-1", Sentences.FIRST, goals))
            for (seat in Seat.all.take(row.count)) {
                room = when {
                    seat.number != 1 || row.first == "stay" -> room.after(Role.Player(seat), ClientMsg.Lock(room.roundId, stayOn(room.drawing.scene.dot(seat))))
                    row.first == "clear" -> room.lock(1, "The corner", stamp = Stamp("Drone", 1.0))
                    else -> room.lock(1, "Back yard")
                }
            }
            room = room.shown()
            val now = room.revealed.now
            assertEquals(row.team, now.team?.withWhat)
            if (row.team != null) {
                assertEquals("when we go in", now.suggestedLine.`when`)
                assertEquals("they move it", now.suggestedLine.skipIf)
            }
            fun saved(line: LastLine): View.Finished {
                val done = room.after(Role.Coach, ClientMsg.Finish(room.roundId, line))
                val encoded = done.save()
                assertFalse("pickOne" in encoded)
                return assertIs<View.Finished>(Room.open(madeUp, encoded).viewFor(Role.Coach))
            }
            for (plan in examples.live) {
                if (row.team == null || (plan.card.who == "Everyone" && row.team != plan.card.withWhat)) {
                    room.refusal(Role.Coach, ClientMsg.Finish(room.roundId, plan.card))
                    continue
                }
                val form = now.suggestedLine.copy(who = "seat 2")
                assertEquals(plan.card, form.cardJob(now.team, plan.card.who != "Everyone"))
                val card = saved(plan.card)
                assertEquals(plan.line, card.text)
                assertTrue(card.shareText.startsWith(plan.line))
            }
            if (row.team != null) {
                val old = saved(LastLine("Seat 2", "a drone", "now", "they move it"))
                assertEquals("The coach chose Seat 2. Seat 2 checks it with a drone, now. Skip it if they move it.", old.text)
            }
        }
    }
}
