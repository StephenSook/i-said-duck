package com.stephensookra.isaidduck.room

import kotlin.math.roundToInt

val toolSteps = (0..20).map { it / 20.0 }

fun toolPosition(at: Double) = when (at) {
    0.0 -> "At the start"
    1.0 -> "At the end"
    else -> "${(at * 100).roundToInt()}% of the way"
}

fun Constants.toolAt(path: List<Point>, spot: List<Point>, sameLevel: Boolean = true): Double {
    if (!sameLevel || path.size < 2 || spot.isEmpty() || path.last().insideRing(spot, abilityReach - spotSlack)) return 1.0
    val middle = spot.middle
    var walked = 0.0
    var best = 0.0
    var least = metres(path.first(), middle)
    for (i in 1..path.lastIndex) {
        val a = path[i - 1]
        val b = path[i]
        val length = metres(a, b)
        if (length == 0.0) continue
        val x = b.x - a.x
        val y = b.y - a.y
        val dot = (middle.x - a.x) * x + (middle.y - a.y) * y
        val t = (dot / (length * length)).coerceIn(0.0, 1.0)
        val distance = metres(Point(a.x + t * x, a.y + t * y), middle)
        if (distance < least) {
            least = distance
            best = walked + t * length
        }
        walked += length
    }
    val share = if (walked == 0.0) 0.0 else minOf(1.0, best / walked)
    if (path.at(share).insideRing(spot, abilityReach)) return share
    // A spot can have corners, so a point further from the middle can still be in reach.
    // Stay a little inside, because the reader does not count the limit itself.
    val first = path.distanceToRing(spot, abilityReach - spotSlack) ?: path.distanceToRing(spot, abilityReach - 0.01) ?: return 1.0
    return minOf(1.0, first / walked)
}
