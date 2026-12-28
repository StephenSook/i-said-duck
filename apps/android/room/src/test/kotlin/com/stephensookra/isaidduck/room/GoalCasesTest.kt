package com.stephensookra.isaidduck.room

import kotlinx.serialization.json.*
import kotlin.test.*

class GoalCasesTest {
    @Test fun sharedGoalCases() {
        val examples = Json.parseToJsonElement(repo.resolve("web/src/local/goal-cases.json").readText()).jsonObject
        val cases = examples.getValue("cases").jsonArray
        assertTrue(examples.getValue("madeUp").jsonPrimitive.boolean && cases.isNotEmpty())
        for (example in cases) {
            val row = example.jsonObject
            val marked = row.getValue("goals").jsonArray.map {
                when (it.jsonPrimitive.content) {
                    "ignore" -> Goal.Ignore
                    "go-around" -> Goal.GoAround
                    "clear-with-ability" -> Goal.OneClears
                    else -> error("Unknown goal")
                }
            }
            var room = Room(madeUp)
            row["scene"]?.let {
                room = room.sealed().lock(1).shown().after(Role.Coach, ClientMsg.Next(room.roundId))
                assertEquals(it.jsonPrimitive.content, assertIs<View.Writing>(room.viewFor(Role.Coach)).scene.id)
            }
            room = room.after(Role.Coach, ClientMsg.Seal(room.roundId, Sentences.FIRST, marked))
            for (seat in Seat.all.take(row.getValue("count").jsonPrimitive.int)) {
                val first = row.getValue("first").jsonPrimitive.content
                val walk = row["walks"]?.jsonArray?.getOrNull(seat.number - 1)?.jsonObject
                room = when {
                    walk != null -> room.lock(seat.number, walk.getValue("place").jsonPrimitive.content, walk.getValue("leave").jsonPrimitive.double)
                    seat.number != 1 || first == "stay" -> room.after(Role.Player(seat), ClientMsg.Lock(room.roundId, stayOn(room.drawing.scene.dot(seat))))
                    first == "clear" -> room.lock(1, "The corner", stamp = Stamp("Drone", 1.0))
                    else -> room.lock(1, "Back yard")
                }
            }
            room = room.shown()
            val now = room.revealed.now
            val line = row.getValue("line").jsonPrimitive.content
            assertEquals(row.getValue("result").jsonPrimitive.content, now.result.name.lowercase())
            assertEquals(line, now.goalLine)
            if (now.result == GoalResult.Uncertain) {
                assertEquals("", now.suggestedLine.who)
                if (row["canAssign"]?.jsonPrimitive?.boolean == false) {
                    val job = LastLine("Seat 3", "a drone", "now", "it is gone")
                    assertEquals("leftOpen", room.refusal(Role.Coach, ClientMsg.Finish(room.roundId, job)).field)
                }
                val done = room.after(Role.Coach, ClientMsg.Finish(room.roundId, LastLine(leftOpen = true)))
                val card = assertIs<View.Finished>(done.viewFor(Role.Coach))
                if ("walks" in row) assertTrue(card.line.leftOpen) else assertContains(card.shareText, line)
            }
        }
    }
}
