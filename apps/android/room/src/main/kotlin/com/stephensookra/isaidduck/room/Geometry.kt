package com.stephensookra.isaidduck.room

import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.min

fun metres(a: Point, b: Point) = hypot(b.x - a.x, b.y - a.y)

val List<Point>.metres: Double get() {
    drawnLength?.let { return it }
    var length = 0.0
    for (i in 1..lastIndex) length += metres(this[i - 1], this[i])
    return length
}

val List<Point>.middle: Point get() = Point(sumOf { it.x } / size, sumOf { it.y } / size)

/** The part of the path walked so far. `share` is 0 to 1. */
fun List<Point>.upTo(share: Double): List<Point> {
    if (size < 2 || share >= 1) return this
    var left = share.coerceAtLeast(0.0) * metres
    val walked = mutableListOf(first())
    for (i in 1..lastIndex) {
        val a = this[i - 1]
        val b = this[i]
        val step = metres(a, b)
        if (left <= step && step > 0) {
            walked += Point(a.x + (b.x - a.x) * left / step, a.y + (b.y - a.y) * left / step)
            break
        }
        walked += b
        left -= step
    }
    return walked
}

fun List<Point>.at(share: Double): Point = upTo(share).last()

/**
 * The three corners of an arrowhead. The tip is the end of the path itself, so a run that stops short of the ring looks short of it.
 * It points along the last stretch, not along the last tiny step of a finger.
 */
fun List<Point>.arrowhead(long: Double): List<Point> {
    val tip = last()
    val back = last { metres(it, tip) > 2 || it == this[0] }
    val away = metres(back, tip).takeIf { it > 0 } ?: return listOf(tip, tip, tip)
    val (x, y) = Point((tip.x - back.x) / away, (tip.y - back.y) / away)
    fun corner(side: Double) = Point(tip.x - long * 1.8 * x - side * y, tip.y - long * 1.8 * y + side * x)
    return listOf(tip, corner(long), corner(-long))
}

/** The path without its last `cut` metres, so the line ends under the arrowhead. */
fun List<Point>.shortBy(cut: Double): List<Point> = if (metres <= cut) take(1) else upTo(1 - cut / metres)

/** The second this run ends, from its length and a real running speed. Finger speed never counts. */
fun Draft.thereAt(runSpeed: Double) = leaveAt + path.metres / runSpeed

operator fun World.contains(p: Point) = p.x >= 0 && p.y >= 0 && p.x <= size.w && p.y <= size.h

/** The named place closest to a point, for people who cannot see the map. */
fun World.nearestPlace(p: Point) = places.minByOrNull { metres(it.at, p) }?.name.orEmpty()

/** True when a straight walk goes into a wall or through one. */
fun World.blocks(a: Point, b: Point) = blocked(a, b, false)

// Stored routes may graze a corner. A new bend must clear the entire edge.
internal fun World.touchesWall(a: Point, b: Point) = blocked(a, b, true)

private fun World.blocked(a: Point, b: Point, strict: Boolean) = walls.any { wall ->
    var inside = false
    for (i in wall.indices) {
        val c = wall[i]
        val d = wall[(i + 1) % wall.size]
        if (cross(a, b, c, d, strict)) return@any true
        if (c.y > b.y != d.y > b.y && b.x < (d.x - c.x) * (b.y - c.y) / (d.y - c.y) + c.x) inside = !inside
    }
    inside
}

private fun cross(a: Point, b: Point, c: Point, d: Point, strict: Boolean): Boolean {
    fun side(p: Point, q: Point, r: Point) = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
    if (!strict) return (side(a, b, c) > 0) != (side(a, b, d) > 0) && (side(c, d, a) > 0) != (side(c, d, b) > 0)
    return maxOf(a.x, b.x) >= minOf(c.x, d.x) && minOf(a.x, b.x) <= maxOf(c.x, d.x) &&
        maxOf(a.y, b.y) >= minOf(c.y, d.y) && minOf(a.y, b.y) <= maxOf(c.y, d.y) &&
        side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0
}

/** How a move is shown when its head would lie under the name on the start. `mark` is the head on top of the dot, or a tick when the end lies on the dot itself. */
data class ShortMove(val number: Point, val mark: List<Point>, val tick: Boolean)

/**
 * Null when there is room for the name. Everything is in one unit: `head` has the tip first, `text` is the size of the number, `name` is the size of the name.
 * The dot stays on the start and the tip on the true end. Only the number moves a little inside the dot, to the side the tick leaves free.
 */
fun shortMove(start: Point, head: List<Point>, text: Double, name: Point): ShortMove? {
    val (tip, left, right) = head
    val neck = Point((left.x + right.x) / 2, (left.y + right.y) / 2)
    val long = metres(neck, tip).takeIf { it > 0 } ?: return null
    val half = metres(left, right) / 2
    val (x, y) = Point((tip.x - neck.x) / long, (tip.y - neck.y) / long)
    fun place(ahead: Double, side: Double) = Point(tip.x + ahead * x - side * y, tip.y + ahead * y + side * x)
    val gap = text * 0.15
    val under = listOf(0.0 to 0.0, -long to 0.0, -long to half, -long to -half, -long / 2 to half / 2, -long / 2 to -half / 2).any { (a, b) ->
        val p = place(a, b)
        abs(p.x - start.x) < name.x / 2 + gap && abs(p.y - start.y) < name.y / 2 + gap
    }
    if (!under) return null
    val away = metres(start, tip)
    if (away >= text) {
        val fits = min(long, away - text * 0.38 - gap)
        return ShortMove(start, listOf(tip, place(-fits, half * fits / long), place(-fits, -half * fits / long)), false)
    }
    val tick = (tip.x - start.x) * x + (tip.y - start.y) * y - text * 0.22
    val back = (if (tick < 0) -tick - text * 0.55 else text * 0.55 - tick).coerceIn(-text * 0.35, text * 0.35)
    val (arm, side, thick) = Triple(text * 0.28, text * 0.5, text * 0.17)
    val mark = listOf(place(0.0, 0.0), place(-arm, side), place(-arm - thick, side), place(-thick, 0.0), place(-arm - thick, -side), place(-arm, -side))
    return ShortMove(Point(start.x - x * back, start.y - y * back), mark, true)
}
