package com.stephensookra.isaidduck.room

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/** Orthographic view in dp. Rotate the floor about its centre, then tilt toward the viewer. */
class TableProjection(val table: Table, val width: Double, val height: Double, turn: Double, second: Double = 0.0) {
    private val size = table.world.size
    private val c = cos(turn)
    private val s = sin(turn)
    private val tilt = 0.43
    private val rise = if (width < 540) 54.0 else 36.0
    private val across = size.w * abs(c) + size.h * abs(s)
    private val depth = size.h * abs(c) + size.w * abs(s)
    private val scale = minOf((width - 32) / across, (height - 40) / (rise + tilt * depth)).coerceAtLeast(0.0)
    val perSecond = scale * rise / table.end

    fun project(p: Point, second: Double = 0.0): Point {
        val x = p.x - size.w / 2
        val y = p.y - size.h / 2
        return Point(
            width / 2 + scale * (x * c - y * s),
            height / 2 + scale * tilt * (x * s + y * c) + perSecond * (table.end / 2 - second),
        )
    }

    fun project(moment: Moment) = project(moment.point, moment.second)

    private val corners = listOf(Point(0.0, 0.0), Point(size.w, 0.0), Point(size.w, size.h), Point(0.0, size.h))
    fun sheet(second: Double) = corners.map { project(it, second) }

    val paths = table.ribbons.map { ribbon -> ribbon.vertices.map(::project) }
    val dots = table.ribbons.map { project(it.at(second)) }
    private val markers = dots.map { dot ->
        val radius = if (dots.count { metres(it, dot) < 12 } > 1) 20.0 else 8.0
        Box(dot.x - radius, dot.y - radius, dot.x + radius, dot.y + radius)
    }
    private val column = table.spot.flatMap { listOf(project(it), project(it, table.limit)) }
    private val columnBounds = Box(column.minOf { it.x }, column.minOf { it.y }, column.maxOf { it.x }, column.maxOf { it.y })

    // Keep numbers off the ring and the vertical line the dot follows after stopping.
    val labels = placeLabels(
        paths.map { it.last() }, 28.0, 28.0, Box(0.0, 0.0, width.coerceAtLeast(28.0), height.coerceAtLeast(28.0)),
        avoiding = markers + columnBounds + table.ribbons.map {
            val stop = it.vertices.last().point
            val top = project(stop, table.end)
            Box(top.x - 6, top.y - 6, top.x + 6, project(it.vertices.last()).y + 6)
        },
        trails = table.ribbons.flatMap { ribbon -> (0..20).map { project(ribbon.at(it * table.end / 20)) } },
        gap = 8.0,
    )

    fun hit(tap: Point): Seat? {
        val label = labels.indexOfFirst { it.holds(tap) }
        if (label >= 0) return table.ribbons[label].arrow.seat
        val distances = paths.map { path -> (1..path.lastIndex).minOf { distanceToSegment(tap, path[it - 1], path[it]) } }
        return distances.indices.minByOrNull { distances[it] }?.takeIf { distances[it] <= 16 }?.let { table.ribbons[it].arrow.seat }
    }

    companion object {
        fun turn(angle: Double) = angle.coerceIn(-1.4, 1.4)
    }
}
