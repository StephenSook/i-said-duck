package com.stephensookra.isaidduck.room

import com.stephensookra.isaidduck.room.live.LiveShown
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.sqrt

data class Moment(val point: Point, val second: Double)

/** A ribbon starts on the floor, waits until leaveAt, then follows the original vertices. */
class Ribbon internal constructor(val arrow: Shown.Arrow, speed: Double, end: Double, visit: Visit, timed: Boolean = true) {
    private val draft = arrow.draft
    private val path = draft.path
    val arrival = visit.arrival
    val usedAt = visit.usedAt
    val clears = timed && visit.clears
    val vertices = buildList {
        add(Moment(path.first(), 0.0))
        if (path.metres == 0.0) {
            add(Moment(path.first(), end))
        } else {
            if (draft.leaveAt > 0) add(Moment(path.first(), draft.leaveAt))
            var distance = 0.0
            for (i in 1..path.lastIndex) {
                val step = metres(path[i - 1], path[i])
                if (step == 0.0) continue
                distance += step
                add(Moment(path[i], draft.leaveAt + distance / speed))
            }
        }
    }

    /** Intersect the time sheet with the ribbon. After arrival the dot stays above the end. */
    fun at(second: Double): Moment {
        val i = vertices.indexOfFirst { it.second >= second }
        if (i < 0) return vertices.last().copy(second = second)
        if (i == 0) return vertices.first().copy(second = second)
        val a = vertices[i - 1]
        val b = vertices[i]
        return Moment(between(a.point, b.point, (second - a.second) / (b.second - a.second)), second)
    }

    // Only the time window in reader/ts/read.ts. A pass before entry does not close it.
    internal fun cover(start: Double, spot: List<Point>): Double? {
        if (clears) return start
        return arrival?.takeIf { it > start || path.last().insideRing(spot) }?.coerceAtLeast(start)
    }
}

class Table private constructor(
    content: Floor, val madeUp: Boolean, val spot: List<Point>, val start: Double, details: RevealDetails, visits: List<Visit>,
) {
    constructor(content: Content, shown: Shown) : this(
        content, shown.scene.madeUp, shown.notes.spot, content.record(shown.scene.id).entryAt, shown.details, shown.reading.visits,
    )

    constructor(content: Floor, shown: LiveShown, details: RevealDetails = shown.details(content)) : this(
        content, shown.scene.madeUp, shown.notes.spot, shown.entryAt, details,
        details.arrows.map { it.draft.visit(shown.notes.spot, shown.notes.spotLevel, shown.entryAt, content.constants) },
    )

    val world = content.world
    val limit = start + content.constants.openWindow
    val end = maxOf(limit, details.arrows.maxOfOrNull { it.thereAt } ?: limit)
    val result = details.result
    internal val reason = details.reason
    val feelLine = details.feelLine
    val coachWord = if (details.coachReading == null) null else details.spotWord
    val ribbons = details.arrows.zip(visits) { arrow, visit -> Ribbon(arrow, content.constants.runSpeed, end, visit, coachWord == null) }
    val covered = ribbons.mapNotNull { it.cover(start, spot) }.fold(limit, ::minOf)

    /** False after a correction or a close call. Then the table gives no time and draws no wall. */
    val timed = coachWord == null && (result != GoalResult.Uncertain || ribbons.isEmpty())

    fun replayStatus(second: Double) = coachWord ?: when {
        ribbons.isEmpty() -> "Nobody answered"
        result == GoalResult.Uncertain -> TableWords.UNSURE
        else -> status(second)
    }

    fun tickAt(second: Double) = replayStatus(second) == "Covered"

    fun status(second: Double) = coachWord ?: when {
        second < start -> "Before they go in"
        second >= limit -> "After the check"
        second < covered -> "Open"
        else -> "Covered"
    }
}

fun Shown.Arrow.progress(second: Double) = when {
    draft.hold || second >= thereAt -> 1.0
    second <= draft.leaveAt -> 0.0
    else -> (second - draft.leaveAt) / (thereAt - draft.leaveAt)
}

private fun between(a: Point, b: Point, t: Double) = Point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)

internal fun distanceToSegment(p: Point, a: Point, b: Point): Double {
    val dx = b.x - a.x
    val dy = b.y - a.y
    val square = dx * dx + dy * dy
    val t = if (square == 0.0) 0.0 else ((p.x - a.x) * dx + (p.y - a.y) * dy) / square
    return metres(p, between(a, b, t.coerceIn(0.0, 1.0)))
}

internal fun Point.insideRing(spot: List<Point>, grow: Double = 0.0): Boolean {
    var edge = Double.POSITIVE_INFINITY
    var inside = false
    var a = spot.last()
    for (b in spot) {
        edge = minOf(edge, distanceToSegment(this, a, b))
        if ((a.y > y) != (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside
        a = b
    }
    if (edge < 1e-9) return grow >= 0
    return if (inside) edge >= -grow else edge <= grow
}

/** Earliest contact with any edge, including a single vertex or collinear overlap. */
internal fun List<Point>.distanceToRing(spot: List<Point>, grow: Double = 0.0): Double? {
    if (isEmpty()) return null
    if (first().insideRing(spot, grow)) return 0.0
    val margin = maxOf(0.0, grow) + 1e-6
    val left = spot.minOf { it.x } - margin
    val right = spot.maxOf { it.x } + margin
    val top = spot.minOf { it.y } - margin
    val bottom = spot.maxOf { it.y } + margin
    var walked = 0.0
    for (i in 1..lastIndex) {
        val a = this[i - 1]
        val b = this[i]
        val length = metres(a, b)
        if (length == 0.0) continue
        if (maxOf(a.x, b.x) < left || minOf(a.x, b.x) > right || maxOf(a.y, b.y) < top || minOf(a.y, b.y) > bottom) {
            walked += length
            continue
        }
        val dx = b.x - a.x
        val dy = b.y - a.y
        var first = Double.POSITIVE_INFINITY
        fun consider(t: Double) {
            if (t !in -1e-12..1.000000000001 || t >= first) return
            val share = t.coerceIn(0.0, 1.0)
            val slack = if (grow == 0.0) 0.0 else 1e-9
            if (between(a, b, share).insideRing(spot, grow + slack)) first = share
        }
        for (k in spot.indices) {
            val c = spot[k]
            val d = spot[(k + 1) % spot.size]
            val ex = d.x - c.x
            val ey = d.y - c.y
            val x = c.x - a.x
            val y = c.y - a.y
            val det = dx * ey - dy * ex
            val cross = x * ey - y * ex
            val mid = (x * dx + y * dy) / (length * length)
            if (grow == 0.0) {
                if (det != 0.0) consider(cross / det)
                if (abs(x * dy - y * dx) <= 1e-9 * length) consider(mid)
            } else {
                // Both offset edges and the round parts at the corners.
                val offset = grow * hypot(ex, ey)
                if (det != 0.0) {
                    consider((cross - offset) / det)
                    consider((cross + offset) / det)
                }
                val gap = (x * dy - y * dx) / length
                val square = grow * grow - gap * gap
                if (square >= -1e-12) {
                    val half = sqrt(maxOf(0.0, square)) / length
                    consider(mid - half)
                    consider(mid + half)
                }
            }
        }
        consider(1.0)
        if (first.isFinite()) return walked + first * length
        walked += length
    }
    return null
}
