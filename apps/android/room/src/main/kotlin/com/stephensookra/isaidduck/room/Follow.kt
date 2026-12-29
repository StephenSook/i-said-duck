package com.stephensookra.isaidduck.room

import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToInt

private const val HOP = 0.5

/** One map per drawing pad. Only build links for metre cells the finger actually visits. */
class Follow(private val world: World) {
    private val links = mutableMapOf<Point, List<Point>>()

    fun begin(previous: Stroke, at: Point): Stroke {
        val straight = previous.begin(at, world)
        if (!straight.touchedWall) return straight
        val walk = move(Stroke(previous.path.take(1)), at, 0.0, 0)
        return if (walk.touchedWall) straight else walk
    }

    fun move(line: Stroke, finger: Point, metresPerPixel: Double, ms: Long): Stroke {
        val direct = line.move(finger, world, ms)
        if (direct === line || !direct.touchedWall) return direct
        val from = line.path.last()
        // A player can stand right on a wall's face. Start just clear of it, or every way out would count as blocked.
        val here = if (world.touchesWall(from, from)) beside(from, HOP).firstOrNull() ?: from else from
        if (here != from && !world.touchesWall(here, finger)) return line.leave(here, listOf(finger), ms)
        val radius = minOf(5.0, 14 * metresPerPixel)
        val onWall = world.touchesWall(finger, finger)
        val options = if (onWall) beside(finger, radius) else listOf(finger)
        for (to in options) {
            val step = metres(here, to)
            if (step < MIN_STEP) return line
            val slack = if (!onWall && line.path.size > 1) minOf(step, radius) else 0.0
            val walk = if (onWall && !world.touchesWall(here, to)) listOf(to) else detour(here, to, 2 * step + 6 + slack)
            if (walk.isNotEmpty()) return line.leave(here, walk, ms)
        }
        return direct
    }

    /** Adds the walk. Goes by way of `here` only when the wall is in between. */
    private fun Stroke.leave(here: Point, walk: List<Point>, ms: Long): Stroke {
        val all = if (here != path.last() && world.blocks(path.last(), walk.first())) listOf(here) + walk else walk
        return append(all.take(world.maxPoints - path.size), ms)
    }

    private fun beside(p: Point, radius: Double): List<Point> {
        val options = mutableListOf<Point>()
        for (wall in world.walls) for (i in wall.indices) {
            val a = wall[i]
            val b = wall[(i + 1) % wall.size]
            val dx = b.x - a.x
            val dy = b.y - a.y
            val length = hypot(dx, dy)
            if (length == 0.0) continue
            val t = (((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length)).coerceIn(0.0, 1.0)
            val x = a.x + t * dx
            val y = a.y + t * dy
            if (hypot(x - p.x, y - p.y) > radius) continue
            for (offset in listOf(-0.05, 0.05)) {
                val q = Point(x + offset * dy / length, y - offset * dx / length)
                if (q in world && metres(p, q) <= radius && !world.touchesWall(q, q)) options += q
            }
        }
        return options.sortedBy { metres(it, p) }
    }

    /** Match contracts/src/walls.ts. Only a nearest exit or a list walk's two joins may clip a wall. */
    internal fun throughWall(path: List<Point>): Boolean {
        fun Point.whole() = Point(x.roundToInt().toDouble(), y.roundToInt().toDouble())
        fun Point.same(p: Point) = x == p.x && y == p.y // Like JavaScript, count -0 and 0 as equal.
        for (i in 1..path.lastIndex) {
            val a = path[i - 1]
            val b = path[i]
            if (!world.blocks(a, b)) continue
            if (world.touchesWall(a, a)) {
                val exits = beside(a, HOP)
                val near = exits.firstOrNull()
                if (near != null && metres(a, b) - metres(a, near) < 1e-6 && exits.any { metres(it, b) < 1e-6 }) continue
            }
            val from = a.whole()
            val to = b.whole()
            val first = i == 1 && b.same(to)
            val last = world.places.any { it.at.same(b) } && path.subList(1, i).all { it.same(it.whole()) }
            if (!first && !last) return true
            if (abs(from.x - to.x) > 1 || abs(from.y - to.y) > 1) return true
            val blocked = if (from == to) !last else world.blocks(from, to)
            if (blocked) return true
        }
        return false
    }

    private fun neighbours(at: Point): List<Point> = buildList {
        for (x in at.x.toInt() - 1..at.x.toInt() + 1) for (y in at.y.toInt() - 1..at.y.toInt() + 1) {
            val next = Point(x + 0.5, y + 0.5)
            if (next != at && next in world && !world.touchesWall(at, next)) add(next)
        }
    }

    private class Step(val at: Point, val cost: Double, val total: Double)

    private fun detour(from: Point, to: Point, limit: Double): List<Point> {
        val bias = if (metres(from, to) > 20) 1.5 else 1.0
        val open = mutableListOf(Step(from, 0.0, metres(from, to)))
        val best = mutableMapOf(from to 0.0)
        val back = mutableMapOf<Point, Point>()
        while (open.isNotEmpty()) {
            // Keep insertion order on ties, as in follow.ts.
            val step = open.removeAt(open.indices.minBy { open[it].total })
            val at = step.at
            if (step.cost != best[at]) continue
            if (at != from && metres(at, to) <= 2 && !world.touchesWall(at, to)) {
                val path = listOf(to) + generateSequence(at) { back[it] }.toList()
                val walk = world.straighten(path.asReversed(), world::touchesWall)
                if (walk.metres <= limit) return walk.drop(1)
            }
            val near = if (at == from) neighbours(at) else links.getOrPut(at) { neighbours(at) }
            for (next in near) {
                val price = step.cost + metres(at, next)
                val left = metres(next, to)
                if (price + left > limit * 1.1 + 1 || price >= (best[next] ?: Double.POSITIVE_INFINITY)) continue
                best[next] = price
                back[next] = at
                open += Step(next, price, price + bias * left)
            }
        }
        return emptyList()
    }
}
