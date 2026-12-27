package com.stephensookra.isaidduck

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.stephensookra.isaidduck.room.Box
import com.stephensookra.isaidduck.room.Point
import com.stephensookra.isaidduck.room.PublicScene
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Stamp
import com.stephensookra.isaidduck.room.World
import com.stephensookra.isaidduck.room.at
import com.stephensookra.isaidduck.room.metres
import com.stephensookra.isaidduck.room.placeLabels
import com.stephensookra.isaidduck.room.upTo
import com.stephensookra.isaidduck.room.whole
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/** One arrow on the map. `second` is shown beside the arrowhead after the reveal. */
data class MapArrow(val seat: Seat, val path: List<Point>, val stamp: Stamp?, val second: Double? = null)

/**
 * The made-up map, drawn from the shared file. `drawn` runs every arrow from 0 to 1 at the same time.
 * Seats in `missing` gave no answer. They stay on the map, but faint.
 */
@Composable
fun MapPicture(
    world: World, scene: PublicScene, spot: List<Point>, spotWord: String, modifier: Modifier = Modifier,
    me: Seat? = null, arrows: List<MapArrow> = emptyList(), missing: Set<Seat> = emptySet(), names: Boolean = false, drawn: () -> Float = { 1f },
) {
    val measurer = rememberTextMeasurer(32)
    Spacer(
        modifier.aspectRatio((world.size.w / world.size.h).toFloat()).clip(RoundedCornerShape(12.dp)).background(Paint.paper).drawWithCache {
            // While someone draws, the word stays where it is and the arrow goes over it. After that it makes room for the arrows.
            val board = Board(this, measurer, size, world, scene, spot, spotWord, me, missing, if (me == null) arrows else emptyList())
            val labels = board.secondLabels(arrows)
            val placeNames = if (names) board.placeNames() else emptyList()
            onDrawBehind { with(board) { draw(arrows, placeNames, labels, drawn()) } }
        },
    )
}

private class Label(val words: TextLayoutResult, val box: Rect)
private class SecondLabel(val box: Rect, val seat: TextLayoutResult, val second: TextLayoutResult)

/** Where everything sits, in pixels. Text never goes under 14 dp, however small the map is. */
private class Board(
    density: Density, private val measurer: TextMeasurer, private val size: Size, private val world: World,
    private val scene: PublicScene, spot: List<Point>, spotWord: String, private val me: Seat?, private val missing: Set<Seat>, inTheWay: List<MapArrow>,
) {
    private val dp = density.density
    private val flat = Density(dp, 1f)
    private val unit = (size.width / world.size.w).toFloat()
    private val text = max(14f, unit / dp * 1.7f) * density.fontScale.coerceIn(1f, 1.5f)
    private val frame = Rect(Offset.Zero, size)

    private fun Point.px() = Offset((x * unit).toFloat(), (y * unit).toFloat())
    private fun measure(words: String, colour: Color, weight: Int = 900) =
        measurer.measure(words, TextStyle(colour, text.sp, FontWeight(weight), fontFamily = Nunito), softWrap = false, maxLines = 1, density = flat)
    private fun white(words: String) = measure(words, Color.White)

    private val walls = world.walls.map { it.shape() }
    private val ring = spot.shape()
    private val dots = scene.players.map(::dot)

    /** The word sits under the ring, or on another side when an arrow ends there. It stays on the map near an edge. */
    private val word = white(spotWord).let { words ->
        val width = words.size.width + text * dp * 1.4f
        val height = words.size.height + 4 * dp
        val around = ring.getBounds().inflate(4 * dp)
        val sides = listOf(
            Offset(around.center.x - width / 2, around.bottom), Offset(around.center.x - width / 2, around.top - height),
            Offset(around.right, around.center.y - height / 2), Offset(around.left - width, around.center.y - height / 2),
        ).map {
            val left = it.x.coerceIn(4 * dp, max(4 * dp, size.width - width - 4 * dp))
            val top = it.y.coerceIn(4 * dp, size.height - height - 4 * dp)
            Rect(left, top, left + width, top + height)
        }
        val near = text * dp * 0.8f
        Label(words, sides.minBy { side ->
            val space = side.inflate(near)
            dots.count { it.box.overlaps(side) } * 20 + (if (side.overlaps(ring.getBounds())) 40 else 0) +
                inTheWay.sumOf { arrow ->
                    val tool = arrow.stamp?.let { if (arrow.path.at(it.at).px() in space) 20 else 0 } ?: 0
                    tool + (if (arrow.path.last().px() in space) 20 else 0) + (0..40).count { arrow.path.at(it / 40.0).px() in side }
                }
        })
    }

    private fun List<Point>.shape() = map { it.px() }.closed()
    private fun List<Offset>.closed() = Path().also { path ->
        forEachIndexed { i, p -> if (i == 0) path.moveTo(p.x, p.y) else path.lineTo(p.x, p.y) }
        path.close()
    }

    private fun dot(player: PublicScene.Player): Label {
        val seat = player.seat
        val high = text * dp * 1.75f
        val words = white(if (seat == null) "E" else if (seat == me) "You" else "${seat.number}")
        val wide = if (seat != null && seat == me) max(high, words.size.width + text * dp) else high
        return Label(words, Rect(player.at.px() - Offset(wide / 2, high / 2), Size(wide, high)))
    }

    /** A name that would sit under something else is left out. The list always has all of them. */
    fun placeNames(): List<Label> {
        val taken = (dots.map { it.box } + ring.getBounds() + word.box).toMutableList()
        return world.places.mapNotNull { place ->
            val words = measure(place.name, Paint.quietText, 800)
            val at = place.at.px()
            val box = Rect(at - Offset(words.size.width / 2f, words.size.height / 2f), Size(words.size.width.toFloat(), words.size.height.toFloat()))
            val inside = box.left >= 2 * dp && box.top >= 0 && box.right <= size.width - 2 * dp && box.bottom <= size.height
            if (!inside || taken.any { it.overlaps(box) }) null else Label(words, box).also { taken += box }
        }
    }

    /** Each label holds the seat and its second, so five arrows to one place can still be told apart. */
    fun secondLabels(arrows: List<MapArrow>): List<SecondLabel> {
        val timed = arrows.filter { it.second != null }
        if (timed.isEmpty()) return emptyList()
        val seconds = timed.map { measure("${it.second!!.whole} s", Paint.ink) }
        val high = text * 1.6
        val wide = high + seconds.maxOf { it.size.width } / dp + text * 0.9
        fun Offset.flat() = Point((x / dp).toDouble(), (y / dp).toDouble())
        fun Rect.flat() = Box((left / dp).toDouble(), (top / dp).toDouble(), (right / dp).toDouble(), (bottom / dp).toDouble())
        val boxes = placeLabels(
            timed.map { it.path.last().px().flat() }, wide, high, frame.flat().grow(-3.0),
            avoiding = (dots.map { it.box } + word.box + ring.getBounds() + timed.mapNotNull { it.stamp?.let { stamp -> tile(it.path.at(stamp.at).px()) } }).map { it.flat() },
            trails = timed.flatMap { arrow -> (0..40).map { arrow.path.at(it / 40.0).px().flat() } },
        )
        return timed.mapIndexed { i, arrow ->
            val box = boxes[i].run { Rect((left * dp).toFloat(), (top * dp).toFloat(), (right * dp).toFloat(), (bottom * dp).toFloat()) }
            SecondLabel(box, white("${arrow.seat.number}"), seconds[i])
        }
    }

    fun DrawScope.draw(arrows: List<MapArrow>, names: List<Label>, labels: List<SecondLabel>, drawn: Float) {
        walls.forEach { drawPath(it, Paint.wall) }
        names.forEach { drawText(it.words, topLeft = it.box.topLeft) }
        drawPath(ring, Color.White, alpha = 0.7f)
        drawPath(ring, Paint.ink, style = Stroke(max(2 * dp, unit * 0.5f), join = StrokeJoin.Round))
        if (me != null) pill(word, Paint.ink)
        arrows.forEach { arrow(it, drawn.toDouble()) }
        if (me == null) pill(word, Paint.ink)
        scene.players.forEachIndexed { i, player -> person(player, dots[i]) }
        if (drawn >= 1) labels.forEach { second(it) }
    }

    private fun DrawScope.write(words: TextLayoutResult, middle: Offset, alpha: Float = 1f) =
        drawText(words, topLeft = middle - Offset(words.size.width / 2f, words.size.height / 2f), alpha = alpha)

    private fun DrawScope.pill(label: Label, fill: Color, line: Color? = null, alpha: Float = 1f) {
        val round = CornerRadius(label.box.height / 2)
        drawRoundRect(fill, label.box.topLeft, label.box.size, round, alpha = alpha)
        if (line != null) drawRoundRect(line, label.box.topLeft, label.box.size, round, Stroke(2 * dp), alpha)
        write(label.words, label.box.center, alpha)
    }

    private fun DrawScope.person(player: PublicScene.Player, dot: Label) {
        if (player.seat != null) return pill(dot, if (player.seat == me) Paint.ink else Paint.deepSky, Color.White, if (player.seat in missing) 0.4f else 1f)
        val far = dot.box.height * 0.62f
        val diamond = listOf(Offset(0f, -far), Offset(far, 0f), Offset(0f, far), Offset(-far, 0f)).map { dot.box.center + it }.closed()
        drawPath(diamond, Paint.deepCoral)
        drawPath(diamond, Color.White, style = Stroke(2 * dp, join = StrokeJoin.Round))
        write(dot.words, dot.box.center)
    }

    /** A paper gap keeps each arrow readable where lines cross. */
    private fun DrawScope.arrow(arrow: MapArrow, drawn: Double) {
        val walked = arrow.path.upTo(drawn)
        if (walked.size < 2 || drawn <= 0) return
        val mine = arrow.seat == me
        val wide = max((if (mine) 5f else 3.5f) * dp, unit * (if (mine) 0.9f else 0.6f))
        val colour = if (mine) Paint.ink else Paint.deepSky
        val points = walked.map { it.px() }
        val trail = Path().apply {
            moveTo(points[0].x, points[0].y)
            points.drop(1).forEach { lineTo(it.x, it.y) }
        }
        fun line(width: Float) = Stroke(width, cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawPath(trail, Paint.paper, style = line(wide + 4 * dp))
        drawPath(trail, colour, style = line(wide))

        // The head points along the last stretch, not along the last tiny step of a finger.
        val end = walked.last()
        val back = walked.last { metres(it, end) > 2 || it == walked[0] }
        val turn = atan2(end.y - back.y, end.x - back.x).toFloat()
        val long = wide * 2.2f
        val tip = points.last()
        val head = listOf(Offset(long, 0f), Offset(-long * 0.8f, long), Offset(-long * 0.8f, -long))
            .map { tip + Offset(it.x * cos(turn) - it.y * sin(turn), it.x * sin(turn) + it.y * cos(turn)) }.closed()
        drawPath(head, Paint.paper, style = Stroke(3 * dp, join = StrokeJoin.Round))
        drawPath(head, colour)

        if (arrow.stamp != null && drawn >= arrow.stamp.at) bolt(arrow.path.at(arrow.stamp.at).px())
    }

    private fun tile(at: Offset) = Rect(at, text * dp * 0.75f)

    /** Where an ability is used: a small yellow tile with a bolt. */
    private fun DrawScope.bolt(at: Offset) {
        val tile = tile(at)
        drawRoundRect(Paint.sun, tile.topLeft, tile.size, CornerRadius(5 * dp))
        drawRoundRect(Paint.ink, tile.topLeft, tile.size, CornerRadius(5 * dp), Stroke(2 * dp))
        val zigzag = listOf(0.4f to -1.1f, -0.8f to 0.3f, 0.1f to 0.3f, -0.3f to 1.2f, 0.9f to -0.3f, 0f to -0.3f)
        drawPath(zigzag.map { (x, y) -> at + Offset(x, y) * (tile.width / 3.4f) }.closed(), Paint.ink)
    }

    private fun DrawScope.second(label: SecondLabel) {
        val box = label.box
        val round = CornerRadius(box.height / 2)
        drawRoundRect(Color.White, box.topLeft, box.size, round)
        drawRoundRect(Paint.deepSky, box.topLeft, box.size, round, Stroke(1.5f * dp))
        val seat = Offset(box.left + box.height / 2, box.center.y)
        drawCircle(Paint.deepSky, box.height / 2, seat)
        write(label.seat, seat)
        write(label.second, Offset((box.left + box.height + box.right) / 2 - dp, box.center.y))
    }
}
