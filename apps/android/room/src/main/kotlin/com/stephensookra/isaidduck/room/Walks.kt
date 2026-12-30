package com.stephensookra.isaidduck.room

import kotlin.math.roundToInt

fun World.walks(scene: PublicScene, seat: Seat): List<Place> {
    val dot = scene.dot(seat)
    return places.mapNotNull { place ->
        val path = route(dot, place.at)
        if (path.size < 2) null else place.copy(routeFrom = mapOf(seat to path))
    }
}

fun World.markedSpot(scene: PublicScene, seat: Seat, spot: List<Point>, level: Int, places: List<Place>): Place? {
    if (spot.isEmpty() || places.any { (it.level ?: 0) == level && it.at.insideRing(spot) }) return null
    val middle = spot.middle
    val path = route(scene.dot(seat), middle)
    if (path.size < 2 || Follow(this).throughWall(path)) return null
    return Place("Where they set up", middle, mapOf(seat to path), level)
}

/** Match web/src/map/route.ts. On ties the first point added wins, so keep both loop orders. */
private fun World.route(from: Point, to: Point): List<Point> {
    fun Point.grid() = Point(x.roundToInt().toDouble(), y.roundToInt().toDouble())
    val start = from.grid()
    val goal = to.grid()
    val cost = mutableMapOf(start to 0.0)
    val back = mutableMapOf<Point, Point>()
    val open = linkedSetOf(start)
    while (open.isNotEmpty()) {
        val here = open.minBy { cost.getValue(it) + metres(it, goal) }
        open.remove(here)
        if (here == goal) {
            val line = mutableListOf(to)
            var previous = back[here]
            while (previous != null) {
                line.add(previous)
                previous = back[previous]
            }
            line[line.lastIndex] = from
            return straighten(line.asReversed())
        }
        for (dx in -1..1) for (dy in -1..1) {
            if (dx == 0 && dy == 0) continue
            val next = Point(here.x + dx, here.y + dy)
            if (next.x < 1 || next.y < 1 || next.x > size.w - 1 || next.y > size.h - 1) continue
            val price = cost.getValue(here) + metres(here, next)
            if (price >= (cost[next] ?: Double.POSITIVE_INFINITY) || blocks(here, next)) continue
            cost[next] = price
            back[next] = here
            open.add(next)
        }
    }
    return emptyList()
}

internal fun World.straighten(line: List<Point>, blocked: (Point, Point) -> Boolean = this::blocks): List<Point> {
    val path = mutableListOf(line.first())
    var at = 0
    while (at < line.lastIndex) {
        var next = line.lastIndex
        while (next > at + 1 && blocked(line[at], line[next])) next--
        path.add(line[next])
        at = next
    }
    return path
}
