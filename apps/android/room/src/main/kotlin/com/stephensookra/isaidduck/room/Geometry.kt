package com.stephensookra.isaidduck.room

import kotlin.math.hypot

fun metres(a: Point, b: Point) = hypot(b.x - a.x, b.y - a.y)

val List<Point>.metres: Double get() = zipWithNext(::metres).sum()

val List<Point>.middle: Point get() = Point(sumOf { it.x } / size, sumOf { it.y } / size)

/** The part of the path walked so far. `share` is 0 to 1. */
fun List<Point>.upTo(share: Double): List<Point> {
    if (size < 2 || share >= 1) return this
    var left = share.coerceAtLeast(0.0) * metres
    val walked = mutableListOf(first())
    for (i in 1..lastIndex) {
        val (a, b) = this[i - 1] to this[i]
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
fun World.blocks(a: Point, b: Point) = walls.any { wall -> inside(b, wall) || wall.sides().any { (c, d) -> cross(a, b, c, d) } }

private fun List<Point>.sides() = indices.map { this[it] to this[(it + 1) % size] }

private fun inside(p: Point, wall: List<Point>) = wall.sides().count { (a, b) ->
    a.y > p.y != b.y > p.y && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x
} % 2 == 1

private fun cross(a: Point, b: Point, c: Point, d: Point): Boolean {
    fun side(p: Point, q: Point, r: Point) = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) > 0
    return side(a, b, c) != side(a, b, d) && side(c, d, a) != side(c, d, b)
}
