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

/** Fit the whole label inside the map. Players take priority over the label. */
fun spotLabel(ring: Box, width: Double, height: Double, map: Box, people: List<Box>,
              avoiding: List<Box> = emptyList(), trails: List<Point> = emptyList()): Box {
    var scale = minOf(1.0, (map.width - 1) / width, (map.height - 1) / height)
    repeat(12) {
        val box = placeLabels(listOf(ring.middle), width * scale, height * scale, map,
            people + ring + avoiding, trails, ring.height / 2 + 4).single()
        if (people.none(box::overlaps)) return box
        scale *= 0.9
    }
    return Box(0.0, 0.0, 0.0, 0.0)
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

/** Only return displaced labels. Start with the shortest leader pointing away from the nearest seat. */
fun seatLabels(seats: Map<Seat, Box>, size: Double, frame: Box): Map<Seat, Box> {
    fun gap(a: Box, b: Box, dot: Boolean = false): Double {
        val extra = (a.width - a.height + if (dot) 0.0 else b.width - b.height) / 2
        return hypot(max(0.0, kotlin.math.abs(a.middle.x - b.middle.x) - extra), a.middle.y - b.middle.y)
    }
    val crowded = seats.filter { [seat, a] -> seats.any { [other, b] -> other != seat && gap(a, b) < a.height * 0.68 } }
    val placed = (seats - crowded.keys).values.toMutableList()
    val labels = mutableMapOf<Seat, Box>()
    for ([seat, a] in crowded) {
        val nearest = (seats - seat).values.minBy { gap(a, it) }.middle
        val at = a.middle
        val away = kotlin.math.atan2(at.y - nearest.y, at.x - nearest.x)
        search@ for (step in 0..19) for (k in 0..15) {
            val turn = away + (if (k % 2 == 0) 1 else -1) * ((k + 1) / 2) * PI / 8
            val distance = (1.15 + step * 0.25) * size
            val x = (at.x + cos(turn) * distance - a.width / 2).coerceIn(frame.left, frame.right - a.width)
            val y = (at.y + sin(turn) * distance - a.height / 2).coerceIn(frame.top, frame.bottom - a.height)
            val label = Box(x, y, x + a.width, y + a.height)
            if (seats.values.any { gap(label, it, dot = true) < size * 1.08 }) continue
            if (placed.any { gap(label, it) < a.height * 0.68 }) continue
            labels[seat] = label
            break@search
        }
        placed += labels[seat] ?: a
    }
    return labels
}
