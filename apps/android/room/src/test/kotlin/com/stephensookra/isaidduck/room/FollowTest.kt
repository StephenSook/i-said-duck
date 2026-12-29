package com.stephensookra.isaidduck.room

import java.util.Locale
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.math.*
import kotlin.test.*

class FollowTest {
    @Serializable private class Cases(val madeUp: Boolean, val cases: List<Case>, val lifts: List<Lift>)
    @Serializable private class Lift(val end: Point, val finger: Point, val full: Boolean, val expected: Boolean)
    @Serializable private class Case(
        val map: String, val start: Point, val fingers: List<Point>, val metresPerPixel: Double, val expected: List<Point>,
    )

    private class Shed(val x: Int, val y: Int, val door: Int) {
        fun wall() = buildList<Point> {
            fun put(dx: Int, bottom: Int) = add(Point((x + dx).toDouble(), bottom.toDouble()))
            put(0, y)
            put(38, y)
            put(38, y + 1)
            for (dx in listOf(30, 26, 22, 9, 5)) {
                val end = if (dx > 10) min(114, y + 36) - door else y + 23
                put(dx + 1, y + 1)
                put(dx + 1, end)
                put(dx, end)
                put(dx, y + 1)
            }
            put(0, y + 1)
        }
    }

    private val sheds = listOf(7, 43, 79).flatMap { y -> listOf(4, 45, 85).mapIndexed { i, x -> Shed(x, y, i + 2) } }
    private fun box(x: Double, y: Double, w: Double, h: Double) =
        listOf(Point(x, y), Point(x + w, y), Point(x + w, y + h), Point(x, y + h))

    private val orchard = World(true, "orchard", World.Size(125.0, 115.0), listOf(
        box(0.0, 0.0, 125.0, 1.0), box(0.0, 114.0, 125.0, 1.0),
        box(0.0, 1.0, 1.0, 113.0), box(124.0, 1.0, 1.0, 113.0),
    ) + sheds.map { it.wall() }, emptyList(), madeUp.constants.maxPoints)

    @Test fun everySharedDrag() {
        val sample = Json.decodeFromString<Cases>(shared("follow-cases.json"))
        assertTrue(sample.madeUp && sample.cases.size >= 8)
        assertTrue(sample.lifts.isNotEmpty())
        for (lift in sample.lifts) {
            val line = Stroke(List(if (lift.full) madeUp.world.maxPoints else 1) { lift.end })
            assertEquals(lift.expected, line.stoppedShort(lift.finger, madeUp.world), lift.finger.toString())
        }
        val maps = listOf(madeUp.world, orchard).associateBy { it.name }
        for (case in sample.cases) {
            val world = maps.getValue(case.map)
            val follow = Follow(world)
            var line = Stroke(listOf(case.start))
            case.fingers.forEachIndexed { i, point -> line = follow.move(line, point, case.metresPerPixel, i.toLong()) }
            assertEquals(line, Json.decodeFromString<Stroke>(Json.encodeToString(line)))
            assertEquals(case.expected.size, line.path.size, case.map)
            case.expected.zip(line.path).forEach { (a, b) -> assertTrue(metres(a, b) < 1e-8, "$a != $b") }
            // A start on a wall's face touches it. That first step still may not go through.
            assertTrue(line.path.zipWithNext().none { (a, b) -> if (world.touchesWall(a, a)) world.blocks(a, b) else world.touchesWall(a, b) })
        }
    }

    @Test fun capsBendsAndTimeAndKeepsBlockedTaps() {
        val follow = Follow(orchard)
        val at = Point(12.0, 29.0)
        val line = Stroke(List(orchard.maxPoints - 1) { at }, strokes = List(orchard.maxPoints - 1) { 50L })
        val full = follow.move(line, Point(15.0, 29.0), 0.0, 40)
        assertEquals(orchard.maxPoints, full.path.size)
        assertEquals(50L, full.strokes.last())
        assertSame(full, follow.move(full, Point(16.0, 31.0), 1.0, 60))
        val tap = follow.begin(line, Point(13.5, 17.0))
        assertTrue(tap.touchedWall)
        assertEquals(line.path, tap.path)
        val target = Point(105.0, 90.0)
        assertEquals(target, follow.begin(Stroke(listOf(Point(12.0, 20.0))), target).path.last())
    }

    @Test fun snapOnlyWhileMovingAndWithinBothLimits() {
        val world = orchard.copy(walls = listOf(box(10.0, 10.0, 20.0, 20.0)))
        val follow = Follow(world)
        val start = Stroke(listOf(Point(8.0, 20.0)))
        val finger = Point(14.0, 20.0)
        assertTrue(follow.begin(start, finger).touchedWall)
        assertEquals(9.95, follow.move(start, finger, 1.0, 15).path.last().x, 1e-8)
        assertEquals(start.path, follow.move(start, finger, 0.1, 15).path)
        assertEquals(start.path, follow.move(start, Point(16.0, 20.0), 1.0, 15).path)
        assertTrue(world.touchesWall(Point(8.0, 12.0), Point(12.0, 8.0)))
    }

    @Test fun orchardDrags() {
        val follow = Follow(orchard)
        val scale = 1 / 2.7
        assertEquals(232, orchard.walls.sumOf { it.size })
        println("| Maximum error in pixels | Drags | Misses | Wall crossings | Moves | 95th percentile in ms |")
        println("|---|---|---|---|---|---|")
        for (pixels in listOf(0, 4, 8, 12)) {
            var seed = 27122026L
            fun random(): Double {
                seed = seed * 16807 % 2147483647
                return seed / 2147483647.0
            }
            val times = mutableListOf<Long>()
            var missed = 0
            var crossed = 0
            repeat(220) { i ->
                val shed = sheds[i % 6]
                val offset = listOf(5, 9, 22, 26, 30)[(random() * 5).toInt()]
                val edge = shed.y + (if (offset > 10) 36 - shed.door else 23)
                val left = shed.x + offset - 1.5
                val turns = mutableListOf(
                    Point(left, edge - 8 - random() * 10), Point(left, edge + 1.0),
                    Point(left + 4, edge + 1.0), Point(left + 4, edge - 8 - random() * 10),
                )
                if (random() < 0.5) turns.reverse()
                var line = Stroke(turns.take(1))
                for ((a, b) in turns.zipWithNext()) {
                    val steps = ceil(metres(a, b) / 1.2).toInt()
                    for (k in 1..steps) {
                        val angle = random() * PI * 2
                        val error = random() * pixels * scale
                        val finger = Point(a.x + (b.x - a.x) * k / steps + cos(angle) * error,
                            a.y + (b.y - a.y) * k / steps + sin(angle) * error)
                        val before = System.nanoTime()
                        line = follow.move(line, finger, scale, times.size.toLong())
                        times += System.nanoTime() - before
                    }
                }
                assertEquals(line.path.size, line.strokes.size)
                assertTrue(line.strokes.zipWithNext().all { (a, b) -> a <= b })
                if (metres(line.path.last(), turns.last()) > 5) missed++
                if (line.path.zipWithNext().any { (a, b) -> orchard.blocks(a, b) || orchard.touchesWall(a, b) }) crossed++
            }
            val p95 = times.sorted()[ceil(times.size * 0.95).toInt() - 1] / 1e6
            println("| $pixels | 220 | $missed | $crossed | ${times.size} | ${"%.4f".format(Locale.ROOT, p95)} |")
            assertEquals(6163, times.size)
            assertEquals(0, crossed)
            assertTrue(missed <= 6)
            assertTrue(p95 < 4)
        }
    }
}
