package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot

internal const val MIN_STEP = 0.6
private const val NEAR_THE_DOT = 4.0

fun showDragHint(points: Int, holding: Boolean) = !holding && points <= 1

/** One finger line. It always starts at the player's dot, stops at walls and stays on the map. */
@Serializable
data class Stroke(
    val path: List<Point>,
    val touchedWall: Boolean = false,
    val strokes: List<Long> = List(path.size) { 0L },
) {
    fun stoppedShort(finger: Point, world: World) =
        path.isNotEmpty() && path.size < world.maxPoints && metres(path.last(), finger) > 3 &&
            finger in world && !world.touchesWall(finger, finger)

    /** A touch near the dot starts a drag. A touch further away walks straight there, so tapping works as well as dragging. */
    fun begin(at: Point, world: World): Stroke {
        val line = beginDrag(at, world)
        return if (line.touchedWall) copy(touchedWall = true) else line
    }

    fun beginDrag(at: Point, world: World): Stroke {
        val dot = Stroke(path.take(1))
        return if (metres(path[0], at) > NEAR_THE_DOT) dot.move(at, world) else dot
    }

    fun move(to: Point, world: World, ms: Long = 0): Stroke = when {
        path.isEmpty() -> this
        path.size >= world.maxPoints -> this
        to !in world || metres(path.last(), to) < MIN_STEP -> this
        world.touchesWall(path.last(), to) -> copy(touchedWall = true)
        else -> append(listOf(to), ms)
    }

    internal fun append(points: List<Point>, ms: Long): Stroke {
        val end = maxOf(ms, strokes.lastOrNull() ?: 0L)
        var length = path.metres
        val next = path.forAppend()
        val times = strokes.forAppend()
        for (point in points) {
            length += metres(next.last(), point)
            next.add(point)
            times.add(end)
        }
        return Stroke(DrawnPath(next, length), strokes = Prefix(times))
    }
}

// The pad only appends. Older frames see a fixed prefix, even if the finger has moved again.
private open class Prefix<T>(val items: ArrayList<T>) : AbstractList<T>(), RandomAccess {
    override val size = items.size
    override fun get(index: Int): T {
        if (index !in indices) throw IndexOutOfBoundsException(index.toString())
        return items[index]
    }
}

// Starting from an older frame or a restored line needs its own copy.
private fun <T> List<T>.forAppend() = if (this is Prefix<T> && size == items.size) items else ArrayList(this)

private class DrawnPath(points: ArrayList<Point>, val length: Double) : Prefix<Point>(points)
internal val List<Point>.drawnLength get() = (this as? DrawnPath)?.length

data class Limits(val constants: Constants, val roundEndsAt: Double)

internal val Constants.minimumWalk get() = minPath - 1e-9

/** The website keeps these in web/src/draw/faults.ts. A test fails if the two stop matching. */
enum class DrawingFault(internal val why: String, internal val fix: String) {
    Empty("There is no path yet.", "Drag from your dot to where you would go."),
    TooShort("That path is too short to read.", "Drag a little further."),
    Scribble("That path loops too much to read.", "Draw one line to where you would go."),
    TooFar("That takes more than the usual top speed.", "Leave earlier or go somewhere closer."),
}

/**
 * Can this drawing be read at all? The same checks as `isUsable` in reader/ts/read.ts. It never says if the answer is a good one.
 * Empty also covers anything that is not a real drawing: bad numbers, impossible times, or a flood of points.
 */
fun faultIn(draft: Draft, limits: Limits): DrawingFault? {
    val c = limits.constants
    val path = draft.path
    val real = path.size in 1..c.maxPoints && draft.leaveAt in 0.0..limits.roundEndsAt && (draft.stamp?.at ?: 0.0) in 0.0..1.0 &&
        path.all { abs(it.x) <= c.maxCoordinate && abs(it.y) <= c.maxCoordinate }
    val length = path.metres
    return when {
        !real -> DrawingFault.Empty
        draft.hold -> if (path.size == 1 && draft.leaveAt == 0.0) null else DrawingFault.Empty
        length < c.minimumWalk -> DrawingFault.TooShort
        isScribble(path, length, c.scribble) -> DrawingFault.Scribble
        length > c.topSpeed * (limits.roundEndsAt - draft.leaveAt) -> DrawingFault.TooFar
        else -> null
    }
}

private fun isScribble(path: List<Point>, length: Double, limit: Constants.Scribble): Boolean {
    val size = hypot(path.maxOf { it.x } - path.minOf { it.x }, path.maxOf { it.y } - path.minOf { it.y })
    val turned = path.windowed(3) { [a, b, c] ->
        val u = Point(b.x - a.x, b.y - a.y)
        val v = Point(c.x - b.x, c.y - b.y)
        abs(atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y))
    }.sum()
    return turned > limit.turns * 2 * PI && length > limit.ratio * size
}
