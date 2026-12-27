package com.stephensookra.isaidduck.room

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** A box on the screen. The unit is up to the screen. */
data class Box(val left: Double, val top: Double, val right: Double, val bottom: Double) {
    val width get() = right - left
    val height get() = bottom - top
    val middle get() = Point((left + right) / 2, (top + bottom) / 2)

    fun grow(by: Double) = Box(left - by, top - by, right + by, bottom + by)
    fun holds(p: Point) = p.x in left..right && p.y in top..bottom
    fun overlaps(other: Box) = shared(other) > 0
    internal fun shared(other: Box) = max(0.0, min(right, other.right) - max(left, other.left)) * max(0.0, min(bottom, other.bottom) - max(top, other.top))
}

/**
 * Finds a free place for one label beside each arrow end, so five arrows to one spot stay readable.
 * Every label stays on the map, and covers no other label and nothing in `avoiding` unless there is no room left.
 * `trails` are points along the lines. A label moves off a line when it can. `gap` is the space between a label and its arrow.
 */
fun placeLabels(ends: List<Point>, width: Double, height: Double, map: Box, avoiding: List<Box> = emptyList(), trails: List<Point> = emptyList(), gap: Double = 12.0): List<Box> {
    val placed = mutableListOf<Box>()
    for (end in ends) {
        fun cost(box: Box): Double {
            val near = box.grow(2.0)
            return placed.sumOf { near.shared(it) * 100 } + avoiding.sumOf { near.shared(it) * 10 } + ends.count(near::holds) * 400 + trails.count(near::holds) * 12 +
                hypot(box.middle.x - end.x, box.middle.y - end.y)
        }
        placed += (0 until 12).flatMap { ring ->
            (0 until 16).map { step ->
                val angle = step * PI / 8
                val left = (end.x + cos(angle) * (width / 2 + gap + ring * 14) - width / 2).coerceIn(map.left, map.right - width)
                val top = (end.y + sin(angle) * (height / 2 + gap + ring * 14) - height / 2).coerceIn(map.top, map.bottom - height)
                Box(left, top, left + width, top + height)
            }
        }.minBy(::cost)
    }
    return placed
}
