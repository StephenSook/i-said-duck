package com.stephensookra.isaidduck.room

import com.stephensookra.isaidduck.room.Shown.Arrow
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.roundToInt

data class Plan(val seats: List<Seat>, val place: String, val time: String, val detail: String)

private fun direction(from: Point, end: Point): String {
    val angle = atan2(from.y - end.y, from.x - end.x)
    val index = ((angle * 4 / PI).roundToInt() + 8) % 8
    return listOf("right", "bottom right", "below", "bottom left", "left", "top left", "above", "top right")[index]
}

private const val AT = 4.0
private const val NEAR = 9.0

internal fun World.nearby(point: Point) = places.minByOrNull { metres(it.at, point) }
    ?.takeIf { metres(it.at, point) < NEAR }?.name

internal fun position(place: String?) = if (place == null) "on open ground" else "near $place"

fun World.location(point: Point) = position(nearby(point))

/** Where an arrow stops, with the website's distances: at a place, near it, or on open ground. */
internal fun World.stop(point: Point): String {
    val name = nearby(point)?.replaceFirst(Regex("^The "), "the ") ?: return "open ground"
    return if (places.minOf { metres(it.at, point) } < AT) name else "near $name"
}

private fun World.place(ends: List<Point>): String {
    fun closest(points: List<Point>, nearOnly: Boolean): String {
        val best = places.map { p -> p.name to points.maxOf { metres(p.at, it) } }.minByOrNull { it.second }
        return when {
            best == null || best.second >= NEAR -> "Open ground"
            best.second < AT && !nearOnly -> best.first
            else -> "Near ${best.first}"
        }
    }
    return ends.map { closest(listOf(it), false) }.distinct().singleOrNull() ?: closest(ends, true)
}

internal fun Content.plans(arrows: List<Arrow>, used: List<Seat>, groups: List<List<Seat>> = emptyList(), corrected: Boolean = false): List<Plan> {
    val rule = constants.samePlan
    fun approach(a: Arrow): Point? {
        val path = a.draft.path
        val length = path.metres
        return if (length > rule.wayIn) path.at(1 - rule.wayIn / length) else null
    }
    fun together(a: Arrow, b: Arrow): Boolean {
        if ((a.seat in used) != (b.seat in used)) return false
        if (a.draft.hold || b.draft.hold) return a.draft.hold && b.draft.hold
        if (a.draft.endLevel != b.draft.endLevel || abs(a.thereAt - b.thereAt) > rule.seconds ||
            metres(a.draft.path.last(), b.draft.path.last()) > rule.metres) return false
        return metres(approach(a) ?: return true, approach(b) ?: return true) <= rule.wayIn
    }

    // A live room supplies the groups. Solo compares every pair, using stop times.
    val supplied = groups.filter { it.isNotEmpty() }
    val live = supplied.flatten().sortedBy { it.number } == arrows.map { it.seat }.sortedBy { it.number }
    val sets = if (live) {
        supplied.map { group -> arrows.filter { it.seat in group } }
    } else {
        val solo = mutableListOf<MutableList<Arrow>>()
        for (arrow in arrows) {
            val group = solo.firstOrNull { row -> row.all { together(it, arrow) } }
            if (group == null) solo.add(mutableListOf(arrow)) else group.add(arrow)
        }
        solo.sortedByDescending { it.size }
    }

    class Row(val group: List<Arrow>) {
        val ends = group.map { it.draft.path.last() }
        val place = if (group.all { it.draft.hold }) Sentences.STAYS else world.place(ends)
        val tools = group.filter { it.seat in used }.mapNotNull { it.draft.stamp?.ability }.distinct()
        val stop = group.maxOf { it.thereAt }
        val level = group.first().draft.endLevel
    }
    val rows = sets.map { Row(it) }
    return rows.mapIndexed { index, row ->
        val peers = rows.filter { it !== row && it.place == row.place }
        val detail = mutableListOf<String>()
        if (row.tools.isNotEmpty()) detail.add(row.tools.joinToString() + " at spot")
        else if (peers.any { it.tools.isNotEmpty() }) detail.add(if (corrected) "No ability marked here" else "No ability at spot")
        if (peers.any { it.level != row.level }) detail.add("Level ${row.level}")
        if (!row.group.first().draft.hold && peers.any {
                it.level == row.level && it.tools.isEmpty() == row.tools.isEmpty() && abs(it.stop - row.stop) <= rule.seconds
            }) {
            val apart = peers.flatMap { it.ends }.firstOrNull { p -> row.ends.any { metres(it, p) > rule.metres } }
            if (apart != null) detail.add("Stops " + direction(row.ends.first(), apart))
            else {
                val ways = row.group.mapNotNull { a -> approach(a)?.let { direction(it, a.draft.path.last()) } }.distinct()
                if (ways.isNotEmpty()) detail.add("From " + ways.joinToString(" or "))
            }
        }
        val times = row.group.filterNot { it.draft.hold }.map { it.headAt.roundToInt() }.distinct().sorted()
        val time = when (times.size) {
            0 -> ""
            1 -> "${times.first()} s"
            else -> "${times.first()} to ${times.last()} s"
        }
        Plan(if (live) supplied[index] else row.group.map { it.seat }, row.place, time, detail.joinToString(" · "))
    }
}
