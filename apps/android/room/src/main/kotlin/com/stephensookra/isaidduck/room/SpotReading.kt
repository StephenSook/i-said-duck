package com.stephensookra.isaidduck.room

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

enum class GoalResult { Uncertain, Met, Missed }

data class Visit(val arrival: Double?, val usedAt: Double?, val reaches: Boolean, val clears: Boolean)
data class SpotReading(val visits: List<Visit>, val owners: List<Seat>, val result: GoalResult, val reason: String?, val canAssign: Boolean, val goalsMet: List<Boolean>, val sure: Boolean, val steady: Boolean)

/** [steady] is false when a drone at the edge of its reach could change a marked answer. */
internal fun goalResult(goals: List<Goal>, met: List<Boolean>, sure: Boolean, arrows: List<Shown.Arrow>, steady: Boolean = true): Pair<GoalResult, String?> {
    val matches = goals.filterIndexed { i, _ -> met.getOrNull(i) == true }
    if (arrows.size < 5 && Goal.OneClears !in matches && goals.any { it != Goal.OneClears }) {
        return GoalResult.Uncertain to if (arrows.isEmpty()) "Nobody answered, so there are too few to tell." else "${arrows.size} of 5 answered, too few to tell."
    }
    if (!steady) return GoalResult.Uncertain to null
    if (arrows.size == 5 && arrows.all { it.draft.hold } && Goal.GoAround in goals && matches.none { it != Goal.GoAround }) {
        return GoalResult.Missed to "All five stayed put, so nobody went around it."
    }
    val result = if (!sure) GoalResult.Uncertain else if (matches.isEmpty()) GoalResult.Missed else GoalResult.Met
    return result to null
}

internal fun Visit.timely(entryAt: Double) = reaches && usedAt != null && usedAt <= entryAt

private fun Draft.arrival(spot: List<Point>, level: Int, speed: Double, grow: Double, route: List<Point> = path): Double? =
    if (endLevel != level) null else route.distanceToRing(spot, grow)?.let { leaveAt + it / speed }

internal fun Draft.visit(record: SceneRecord, constants: Constants, grow: Double = 0.0) =
    visit(record.spot, record.spotLevel, record.entryAt, constants, grow)

internal fun Draft.visit(spot: List<Point>, level: Int, entryAt: Double, constants: Constants, grow: Double = 0.0): Visit {
    val used = stamp?.let { leaveAt + it.at * path.metres / constants.runSpeed }
    val reaches = endLevel == level && stamp != null && path.at(stamp.at).insideRing(spot, constants.abilityReach + grow + 1e-9)
    return Visit(arrival(spot, level, constants.runSpeed, grow), used, reaches, stamp?.ability?.lowercase() == "drone" && reaches && used != null && used <= entryAt)
}

/** As in reader/ts/read.ts, compare each mark separately and count owners as nobody, one or many. */
internal fun readSpot(record: SceneRecord, c: Constants, arrows: List<Shown.Arrow>, goals: List<Goal>): SpotReading {
    val deadline = record.entryAt + 1e-9
    val answered = arrows.any { it.draft.hold || it.draft.path.metres >= c.minimumWalk }
    fun marks(visits: List<Visit>, reader: Boolean): List<Boolean> {
        val unspent = answered && visits.none { it.reaches }
        return goals.map {
            when (it) {
                Goal.OneClears -> visits.count { v -> if (reader) v.timely(record.entryAt) else v.clears } == 1
                Goal.Ignore -> unspent
                Goal.GoAround -> unspent && visits.none { v -> v.arrival != null }
            }
        }
    }
    fun owners(visits: List<Visit>) = visits.indices.filter { (visits[it].arrival ?: Double.POSITIVE_INFINITY) <= deadline }
    val visits = arrows.map { it.draft.visit(record, c) }
    val seats = owners(visits)
    val plain = minOf(2, seats.size)
    val met = marks(visits, reader = false)
    // The reader checks confidence using all timely abilities.
    val readerMarks = marks(visits, reader = true)
    fun oneDrone(visits: List<Visit>) = visits.count { it.clears } == 1
    val steady = Goal.OneClears !in goals || listOf(c.spotSlack, -c.spotSlack).all { grow ->
        oneDrone(arrows.map { it.draft.visit(record, c, grow) }) == oneDrone(visits)
    }
    fun reading(settled: Boolean): SpotReading {
        val sure = settled && steady
        val [result, reason] = goalResult(goals, met, sure, arrows, steady)
        return SpotReading(visits, seats.map { arrows[it].seat }, result, reason, result != GoalResult.Missed && met.any { it }, met, sure, steady)
    }

    for (grow in listOf(c.spotSlack, -c.spotSlack)) {
        val other = arrows.map { it.draft.visit(record, c, grow) }
        if (minOf(2, owners(other).size) != plain || marks(other, reader = true) != readerMarks) return reading(false)
    }
    val shake = Shake(c.seed)
    var changed = 0
    repeat(c.shakes) {
        val count = arrows.count { arrow ->
            val path = shake.path(arrow.draft.path, c.fingerWidth)
            (arrow.draft.arrival(record.spot, record.spotLevel, c.runSpeed, 0.0, path) ?: Double.POSITIVE_INFINITY) <= deadline
        }
        if (minOf(2, count) != plain) changed++
    }
    return reading(changed.toDouble() / c.shakes <= c.unsureAbove)
}

/** xoshiro128** seeded by splitmix32. Consume two draws even for a stay. */
internal class Shake(seed: Int) {
    private var state = seed
    private fun split(): Int {
        state += 0x9e3779b9.toInt()
        var z = state
        z = (z xor (z ushr 16)) * 0x21f0aaad
        z = (z xor (z ushr 15)) * 0x735a2d97
        return z xor (z ushr 15)
    }
    private var a = split()
    private var b = split()
    private var c = split()
    private var d = split()

    private fun next(): Double {
        val out = (b * 5).rotateLeft(7) * 9
        val t = b shl 9
        c = c xor a
        d = d xor b
        b = b xor c
        a = a xor d
        c = c xor t
        d = d.rotateLeft(11)
        return out.toUInt().toDouble() / 4294967296.0
    }

    fun path(points: List<Point>, width: Double): List<Point> {
        val angle = next() * 2 * PI
        val far = sqrt(next()) * width / 2
        val length = points.metres
        if (length == 0.0) return points
        val x = cos(angle)
        val y = sin(angle)
        var walked = 0.0
        return points.mapIndexed { i, p ->
            if (i > 0) walked += metres(points[i - 1], p)
            val shift = far * walked / length
            Point(p.x + x * shift, p.y + y * shift)
        }
    }
}
