package com.stephensookra.isaidduck.room

import kotlinx.serialization.json.*
import kotlin.random.Random
import kotlin.test.*

private val cases = Json.parseToJsonElement(repo.resolve("reader/cases/shared/round.json").readText()).jsonObject
private operator fun JsonElement.get(key: String) = jsonObject.getValue(key)
private val JsonElement.number get() = jsonPrimitive.double
private val JsonElement.text get() = jsonPrimitive.content
private val JsonElement.point get() = Point(jsonArray[0].number, jsonArray[1].number)
private val JsonElement.path get() = jsonArray.map { it.point }

class SameAnswersTest {
    private val coach = Role.Coach
    private val record = madeUp.record(cases.getValue("scene").text)
    private val limits = madeUp.limits(record)
    private fun Room.stayed(): Room {
        val one = seat(1)
        return after(Role.Player(one), ClientMsg.Lock(roundId, stayOn(drawing.scene.dot(one)))).shown()
    }

    @Test fun crossing() {
        val c = cases.getValue("crossing")
        val path = c["path"].path
        for (route in listOf(path, path.take(2) + c["insert"].point + path.last())) {
            val room = Room(madeUp).sealed()
            val lock = ClientMsg.Lock(room.roundId, Draft(route, c["leaveAt"].number))
            val table = Table(madeUp, room.after(Role.Player(seat(2)), lock).shown().revealed.now)
            assertEquals(c["arrival"].number, table.ribbons.single().arrival!!, 0.000005)
            assertEquals(c["open"].number, table.covered - table.start, 0.000005)
        }
    }

    @Test fun splits() {
        val random = Random(772)
        fun point() = Point(random.nextDouble(60.0), random.nextDouble(40.0))
        fun ribbon(path: List<Point>): Ribbon {
            val draft = Draft(path, 4.0)
            return Ribbon(Shown.Arrow(seat(2), draft, 32.0, ""), 5.4, 32.0, draft.visit(record, madeUp.constants))
        }
        fun blocked(path: List<Point>) = path.zipWithNext(madeUp.world::blocks).any { it }
        repeat(3000) {
            val a = point()
            val b = point()
            val c = point()
            val t = random.nextDouble()
            val path = listOf(a, b, c)
            val split = listOf(a, Point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t), b, c)
            assertEquals(blocked(path), blocked(split))
            for (grow in listOf(-madeUp.constants.spotSlack, madeUp.constants.spotSlack)) {
                assertEquals(path.distanceToRing(record.spot, grow) ?: -1.0, split.distanceToRing(record.spot, grow) ?: -1.0, 1e-8)
            }
            val shaken = Shake(it).path(path, madeUp.constants.fingerWidth)
            val extra = Shake(it).path(split, madeUp.constants.fingerWidth)
            assertTrue(metres(shaken[1], extra[2]) < 1e-8)
            val u = ribbon(path)
            val v = ribbon(split)
            if (u.arrival == null) assertNull(v.arrival) else assertEquals(u.arrival, v.arrival!!, 1e-8)
            fun open(r: Ribbon) = minOf(18.0, r.cover(8.0, record.spot) ?: 18.0) - 8
            assertEquals(open(u), open(v), 1e-8)
            for (second in 0..32) assertTrue(metres(u.at(second.toDouble()).point, v.at(second.toDouble()).point) < 1e-8)
        }
    }

    @Test fun drawings() {
        val room = Room(madeUp).sealed()
        val wall = cases.getValue("wall")
        val msg = ClientMsg.Lock(room.roundId, Draft(wall["path"].path))
        assertEquals(wall["refusal"].text, room.refusal(Role.Player(seat(1)), msg).field)
        assertEquals(wall["count"].number.toInt(), (room.viewFor(coach) as View.CoachWaiting).lockedCount)
        val ability = cases.getValue("ability")
        val stamp = Stamp(ability["ability"].text, ability["at"].number)
        val table = Table(madeUp, room.lock(1, ability["place"].text, stamp = stamp).shown().revealed.now)
        assertEquals(ability["cleared"].jsonPrimitive.boolean, table.result == GoalResult.Met)
        for (row in cases.getValue("moves").jsonArray) {
            val (x, y, u, v, ok) = row.jsonArray
            val draft = Draft(listOf(Point(x.number, y.number), Point(u.number, v.number)))
            assertEquals(if (ok.jsonPrimitive.boolean) null else DrawingFault.TooShort, faultIn(draft, limits))
        }
        for (row in cases.getValue("points").jsonArray) {
            val (n, collected, fault) = row.jsonArray
            val path = List(n.jsonPrimitive.int) { Point(6.0 + it % 2, 6.0) }
            val stroke = path.drop(1).fold(Stroke(path.take(1))) { line, p -> line.move(p, madeUp.world) }
            assertEquals(collected.jsonPrimitive.int, stroke.path.size)
            assertEquals(fault.text, faultIn(Draft(path), limits)!!.name.lowercase())
        }
    }

    @Test fun wordsAndCards() {
        for (row in cases.getValue("sentences").jsonArray) {
            val (sentence, size, ok) = row.jsonArray
            assertEquals(size.jsonPrimitive.int, sentence.text.length)
            assertEquals(ok.jsonPrimitive.boolean, Room(madeUp).apply(coach, ClientMsg.Seal("round-1", sentence.text, goals)) is Step.Done)
        }
        val horizontal = Draft(cases.getValue("secondsWalk").path)
        assertEquals(cases.getValue("seconds").jsonArray.first().jsonArray[1].text, TableWords.seconds(horizontal.thereAt(madeUp.constants.runSpeed)))
        for (row in cases.getValue("seconds").jsonArray) {
            val (value, expected) = row.jsonArray
            assertEquals(expected.text, TableWords.seconds(value.number))
        }
        val f = cases.getValue("finish")
        val (who, what, time, skip) = f["fields"].jsonArray.map { it.text }
        val room = Room(madeUp).sealed().stayed()
        val line = LastLine(who, what, time, skip)
        assertEquals(f["refusal"].text, room.refusal(coach, ClientMsg.Finish(room.roundId, line)).field)
        room.after(coach, ClientMsg.Finish(room.roundId, line.copy(leftOpen = f["allowOpen"].jsonPrimitive.boolean)))
        for (series in cases.getValue("series").jsonArray) {
            var current = Room(madeUp)
            val rounds = cases.getValue("rounds")
            repeat(rounds["max"].jsonPrimitive.int) { i ->
                if (i > 0) current = current.after(coach, ClientMsg.Next(current.roundId))
                val word = series["words"].jsonArray.getOrNull(i)
                current = current.sealed(word?.text ?: "Go").stayed()
                if (word != null) {
                    val before = series["before"].jsonArray[i].jsonPrimitive.int
                    assertEquals(if (before == 0) null else "round-$before", current.revealed.before?.id)
                    assertEquals(series["kinds"].jsonArray[i].text.replace("-", ""), current.revealed.now.kind.name.lowercase())
                }
            }
            assertEquals(rounds["refusal"].text, current.refusal(coach, ClientMsg.Next(current.roundId)).field)
        }
        for (saved in cases.getValue("restore")["android"].jsonArray) assertFails { Room.open(madeUp, saved.text) }
    }
}
