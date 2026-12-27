package com.stephensookra.isaidduck.room

import kotlin.math.abs

data class Moment(val point: Point, val second: Double)

/** A ribbon starts on the floor, waits until leaveAt, then follows the original vertices. */
class Ribbon internal constructor(val arrow: Shown.Arrow, speed: Double, end: Double, spot: List<Point>) {
    private val draft = arrow.draft
    private val path = draft.path
    val arrival = path.distanceToRing(spot)?.let { draft.leaveAt + it / speed }

    /** When the ability is used, and whether it reaches the spot from there. */
    val usedAt = draft.stamp?.let { draft.leaveAt + it.at * path.metres / speed }
    val reaches = draft.stamp?.let { path.at(it.at).insideRing(spot, abilityReach) } ?: false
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
    internal fun cover(start: Double, speed: Double, spot: List<Point>): Double? {
        if (usedAt != null && usedAt <= start && reaches) return start
        return arrival?.takeIf { it > start || path.last().insideRing(spot) }?.coerceAtLeast(start)
    }
}

// The mobile Constants type omits this field. TableTest checks it against the shared file.
internal const val abilityReach = 3.0

class Table(content: Content, shown: Shown) {
    val world = content.world
    val spot = shown.notes.spot
    val start = content.record(shown.scene.id).entryAt
    val limit = start + content.constants.openWindow
    val end = maxOf(limit, shown.arrows.maxOfOrNull { it.thereAt } ?: limit)
    private val speed = content.constants.runSpeed
    val ribbons = shown.arrows.filter { it.draft.path.isNotEmpty() }.map { Ribbon(it, speed, end, spot) }
    val covered = ribbons.mapNotNull { it.cover(start, speed, spot) }.fold(limit, ::minOf)

    val met = shown.goals.any { goal ->
        when (goal) {
            Goal.OneClears -> ribbons.count { it.reaches && (it.usedAt ?: Double.POSITIVE_INFINITY) <= start } == 1
            Goal.Ignore -> ribbons.isNotEmpty() && ribbons.none { it.reaches }
            Goal.GoAround -> ribbons.isNotEmpty() && ribbons.none { it.reaches || it.arrival != null }
        }
    }

    fun status(second: Double) = when {
        second < start -> "Before entry"
        second >= limit -> "After the check"
        second < covered -> "Open"
        else -> "Covered"
    }
}

private fun between(a: Point, b: Point, t: Double) = Point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)

internal fun distanceToSegment(p: Point, a: Point, b: Point): Double {
    val dx = b.x - a.x
    val dy = b.y - a.y
    val square = dx * dx + dy * dy
    val t = if (square == 0.0) 0.0 else ((p.x - a.x) * dx + (p.y - a.y) * dy) / square
    return metres(p, between(a, b, t.coerceIn(0.0, 1.0)))
}

private fun Point.insideRing(spot: List<Point>, reach: Double = 0.0): Boolean {
    var inside = false
    var a = spot.last()
    for (b in spot) {
        val gap = distanceToSegment(this, a, b)
        if (gap < 1e-9 || gap <= reach) return true
        if ((a.y > y) != (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside
        a = b
    }
    return inside
}

/** Earliest contact with any edge, including a single vertex or collinear overlap. */
private fun List<Point>.distanceToRing(spot: List<Point>): Double? {
    if (first().insideRing(spot)) return 0.0
    var walked = 0.0
    for (i in 1..lastIndex) {
        val a = this[i - 1]
        val b = this[i]
        val length = metres(a, b)
        if (length == 0.0) continue
        val dx = b.x - a.x
        val dy = b.y - a.y
        var first = Double.POSITIVE_INFINITY
        fun consider(t: Double) {
            if (t !in -1e-12..1.000000000001 || t >= first) return
            val share = t.coerceIn(0.0, 1.0)
            if (between(a, b, share).insideRing(spot)) first = share
        }
        for (k in spot.indices) {
            val c = spot[k]
            val d = spot[(k + 1) % spot.size]
            val ex = d.x - c.x
            val ey = d.y - c.y
            val x = c.x - a.x
            val y = c.y - a.y
            val det = dx * ey - dy * ex
            if (det != 0.0) consider((x * ey - y * ex) / det)
            if (abs(x * dy - y * dx) <= 1e-9 * length) consider((x * dx + y * dy) / (length * length))
        }
        consider(1.0)
        if (first.isFinite()) return walked + first * length
        walked += length
    }
    return null
}
