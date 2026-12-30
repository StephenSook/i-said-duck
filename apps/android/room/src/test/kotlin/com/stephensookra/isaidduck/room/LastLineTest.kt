package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.*

private val lenient = Json { ignoreUnknownKeys = true }

class LastLineTest {
    @Serializable private data class Fault(val field: String, val why: String, val fix: String)
    @Serializable private data class Table(val madeUp: Boolean, val wording: String, val faults: Map<String, Fault>, val cases: List<List<String>>)

    private fun revealed(wording: String): Room {
        val room = Room(madeUp).after(Role.Coach, ClientMsg.Seal("round-1", wording, listOf(Goal.Ignore)))
        return room.after(Role.Player(seat(1)), ClientMsg.Lock(room.roundId, stayOn(room.drawing.scene.dot(seat(1))))).shown()
    }

    @Test fun nearbyChecksOnlySeatsThatAnswered() {
        val now = revealed("Wait here.").revealed.now
        val plan = now.suggestedLine.copy(who = "Seat 1")
        assertEquals("who", now.finishFault(plan.copy(who = "Seat 2"), nearby = true)?.field)
        assertEquals("skipIf", now.finishFault(plan.copy(skipIf = "now"), nearby = true)?.field)
        assertNull(now.finishFault(plan, nearby = true))
        val card = now.card(plan)
        val lines = card.personalLines(madeUp.world)
        assertTrue(lines[0].startsWith("This is your job."))
        assertTrue(lines[1].contains("No arrow from you in this one."))
        val refused = card.personalLines(madeUp.world, setOf(seat(2)))
        assertTrue(refused[1].contains("Your arrow was refused."))
        assertTrue(refused[2].contains("No arrow from you in this one."))
    }

    @Test fun websiteCases() {
        val file = repo.resolve("apps/android/room/src/test/resources/last-line.json")
        val table = lenient.decodeFromString<Table>(file.readText())
        assertTrue(table.madeUp && table.cases.size >= 40)
        val room = revealed(table.wording)
        assertEquals(table.cases.first()[3], room.revealed.now.suggestedLine.skipIf)
        for ((who, what, time, skip, result) in table.cases) {
            val line = LastLine(who, what, time, skip)
            val step = room.apply(Role.Coach, ClientMsg.Finish(room.roundId, line))
            if (result == "ok") {
                val card = assertIs<View.Finished>(assertIs<Step.Done>(step, skip).room.viewFor(Role.Coach))
                assertEquals("$who checks it with $what, $time. Skip it if $skip.", card.line.text)
            } else {
                val fault = table.faults.getValue(result)
                assertEquals<Step>(Step.Refused(fault.field, fault.why, fault.fix), step, line.toString())
            }
        }
    }

    @Test fun suggestionDoesNotCopyTheCoach() {
        val room = revealed("You see it is NOT there!")
        val line = room.revealed.now.suggestedLine
        assertEquals("their alarm box is gone", line.skipIf)
        // One arrow is too few to name a seat, so the coach picks one.
        room.after(Role.Coach, ClientMsg.Finish(room.roundId, line.copy(who = line.who.ifEmpty { "Seat 2" })))
    }
}
