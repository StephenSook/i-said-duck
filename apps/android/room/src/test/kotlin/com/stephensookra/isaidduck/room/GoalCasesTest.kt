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
            var room = Room(madeUp).after(Role.Coach, ClientMsg.Seal("round-1", Sentences.FIRST, marked))
            for (seat in Seat.all.take(row.getValue("count").jsonPrimitive.int)) {
                val first = row.getValue("first").jsonPrimitive.content
                room = when {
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
                val done = room.after(Role.Coach, ClientMsg.Finish(room.roundId, LastLine(leftOpen = true)))
                assertContains(assertIs<View.Finished>(done.viewFor(Role.Coach)).shareText, line)
            }
        }
    }
}
