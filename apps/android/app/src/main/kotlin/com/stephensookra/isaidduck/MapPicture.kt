package com.stephensookra.isaidduck

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.CacheDrawScope
import androidx.compose.ui.draw.DrawResult
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.layer.drawLayer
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
import com.stephensookra.isaidduck.room.ShortMove
import com.stephensookra.isaidduck.room.Stamp
import com.stephensookra.isaidduck.room.World
import com.stephensookra.isaidduck.room.arrowhead
import com.stephensookra.isaidduck.room.at
import com.stephensookra.isaidduck.room.middle
import com.stephensookra.isaidduck.room.placeLabels
import com.stephensookra.isaidduck.room.seatLabels
import com.stephensookra.isaidduck.room.shortBy
import com.stephensookra.isaidduck.room.shortMove
import com.stephensookra.isaidduck.room.spotLabel
import com.stephensookra.isaidduck.room.upTo
import com.stephensookra.isaidduck.room.whole
import kotlin.math.max
import kotlin.math.min

internal class MapWork {
    var boards = 0
    var measures = 0
    var layers = 0
    var frames = 0
}

internal val LocalMapWork = staticCompositionLocalOf<MapWork?> { null }

class DrawingPad(val seat: Seat, val arrow: () -> MapArrow)

/** One arrow on the map. `second` is shown beside the arrowhead after the reveal. Somebody who stays (`hold`) gets a ring, not an arrow. */
data class MapArrow(
    val seat: Seat, val path: List<Point>, val stamp: Stamp?, val second: Double? = null,
    val hold: Boolean = false, val guess: Boolean = false,
)

/**
 * The floor for this round. `drawn` runs every arrow from 0 to 1 at the same time.
 * Seats in `missing` gave no answer. They stay on the map, but faint.
 */
@Composable
fun MapPicture(
    world: World, scene: PublicScene, spot: List<Point>, spotWord: String, modifier: Modifier = Modifier,
    me: Seat? = null, arrows: List<MapArrow> = emptyList(), missing: Set<Seat> = emptySet(), pad: DrawingPad? = null,
    progress: ((Seat) -> Double)? = null, drawn: () -> Float = { 1f },
) {
    val measurer = rememberTextMeasurer(32)
    val work = LocalMapWork.current
    Spacer(
        modifier.aspectRatio((world.size.w / world.size.h).toFloat()).clip(RoundedCornerShape(12.dp)).background(Paint.paper).drawWithCache {
            val board = Board(this, measurer, size, world, scene, spot, spotWord, me, missing, arrows, work)
            with(board) {
                if (pad != null) drawPad(pad) else {
                    val labels = secondLabels(arrows)
                    onDrawBehind { draw(arrows, labels, drawn(), progress) }
                }
            }
        },
    )
    MapSource(world)
}

@Composable
internal fun MapSource(world: World) {
    if (!world.madeUp) Text("From public match data.", style = Type.small)
}

private class Label(val words: TextLayoutResult, val box: Rect, val scale: Float = 1f)
private class SecondLabel(val box: Rect, val seat: TextLayoutResult, val second: TextLayoutResult)

/**
 * Where everything sits, in pixels. It grows with the person's text size as far as the map has room.
 * Past that, the list under the map says the same in full size.
 */
private class Board(
    density: Density, private val measurer: TextMeasurer, private val size: Size, private val world: World,
    private val scene: PublicScene, spot: List<Point>, private val spotWord: String, private val me: Seat?, private val missing: Set<Seat>, inTheWay: List<MapArrow>,
    private val work: MapWork?,
) {
    init { work?.let { it.boards++ } }
    private val dp = density.density
    private val flat = Density(dp, 1f)
    private val unit = (size.width / world.size.w).toFloat()
    private val text = max(14f, unit / dp * 1.7f).let { it * density.fontScale.coerceIn(1f, max(1f, size.width / dp / 18 / it)) }
    private val frame = Rect(Offset.Zero, size)

    private fun Point.px() = Offset((x * unit).toFloat(), (y * unit).toFloat())
    private fun measure(words: String, colour: Color, weight: Int = 900): TextLayoutResult {
        work?.let { it.measures++ }
        return measurer.measure(words, TextStyle(colour, text.sp, FontWeight(weight), fontFamily = Nunito), softWrap = false, maxLines = 1, density = flat)
    }
    private fun white(words: String) = measure(words, Color.White)

    private val walls = world.walls.map { it.shape() }
    private val ring = spot.shape()
    private val starts = scene.players.map(::dot)
    private val myNumber = me?.let { white(it.number.toString()) }
    private val moved = seatLabels(scene.players.mapIndexedNotNull { i, player ->
        player.seat?.let { it to starts[i].box.flat() }
    }.toMap(), text.toDouble(), frame.flat().grow(-2.0))
    private val dots = starts.mapIndexed { i, label ->
        scene.players[i].seat?.let { moved[it] }?.let { Label(label.words, it.px()) } ?: label
    }

    private val spotAt = spot.middle.px()

    /** The word sits under the ring. When arrows are in the way it goes to the closest free place, and a line ties it to the ring. */
    private val word = white(spotWord).let { words ->
        val width = words.size.width / dp + text * 1.4
        val box = spotLabel(
            ring.getBounds().flat(), width, words.size.height / dp + 4.0, frame.flat().grow(-4.0),
            people = (dots + starts).map { it.box.flat() },
            avoiding = (heads(inTheWay) + tiles(inTheWay)).map { it.flat() }, trails = trails(inTheWay),
        )
        Label(words, box.px(), (box.width / width).toFloat())
    }

    private fun Offset.flat() = Point((x / dp).toDouble(), (y / dp).toDouble())
    private fun Rect.flat() = Box((left / dp).toDouble(), (top / dp).toDouble(), (right / dp).toDouble(), (bottom / dp).toDouble())
    private fun Box.px() = Rect((left * dp).toFloat(), (top * dp).toFloat(), (right * dp).toFloat(), (bottom * dp).toFloat())
    private fun trails(arrows: List<MapArrow>) = arrows.filter { !it.hold }.flatMap { arrow -> (0..40).map { arrow.path.at(it / 40.0).px().flat() } }
    private fun tile(at: Offset) = Rect(at, text * dp * 0.75f)
    private fun heads(arrows: List<MapArrow>) = arrows.map { if (it.hold) ring(it) else Rect(it.path.last().px(), wide(it) * 2.4f) }
    private fun tiles(arrows: List<MapArrow>) = arrows.mapNotNull { arrow -> arrow.stamp?.let { tile(usedAt(arrow, it)) } }

    /** Around the dot of somebody who stays. It stays whole at the edge of the map. */
    private fun ring(arrow: MapArrow) = starts[scene.players.indexOfFirst { it.seat == arrow.seat }].box.inflate(4 * dp).intersect(frame.deflate(2 * dp))

    /** On the path. For somebody who stays it sits on the ring, so the seat number can still be read. */
    private fun usedAt(arrow: MapArrow, stamp: Stamp) = if (arrow.hold) {
        val [side, half] = ring(arrow) to (text * 0.75f + 2) * dp
        Offset(min(side.right, size.width - half), max(side.top, half))
    } else arrow.path.at(stamp.at).px()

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
        val corner = player.at.px() - Offset(wide / 2, high / 2)
        return Label(words, Rect(Offset(corner.x.coerceIn(2 * dp, size.width - wide - 2 * dp), corner.y), Size(wide, high)))
    }

    /** A name that would sit under something else is left out. The list always has all of them. */
    private fun placeNames(): List<Label> {
        val taken = (dots.map { it.box } + ring.getBounds() + word.box).toMutableList()
        return world.places.mapNotNull { place ->
            val words = measure(place.name, Paint.quietText, 800)
            val at = place.at.px()
            val box = Rect(at - Offset(words.size.width / 2f, words.size.height / 2f), Size(words.size.width.toFloat(), words.size.height.toFloat()))
            val inside = box.left >= 2 * dp && box.top >= 0 && box.right <= size.width - 2 * dp && box.bottom <= size.height
            if (!inside || taken.any { it.overlaps(box) }) null else Label(words, box).also {
                taken += box.copy(left = box.left - 4 * dp, right = box.right + 4 * dp) // Two names never touch.
            }
        }
    }

    /** Each label holds the seat and its second, so five arrows to one place can still be told apart. */
    fun secondLabels(arrows: List<MapArrow>): List<SecondLabel> {
        val timed = arrows.filter { it.second != null && !it.hold }
        if (timed.isEmpty()) return emptyList()
        val seconds = timed.map { measure("${it.second!!.whole} s", Paint.ink) }
        val high = text * 1.6
        val wide = high + seconds.maxOf { it.size.width } / dp + text * 0.9
        val boxes = placeLabels(
            timed.map { it.path.last().px().flat() }, wide, high, frame.flat().grow(-3.0),
            avoiding = (dots.map { it.box } + word.box + ring.getBounds() + heads(arrows) + tiles(arrows)).map { it.flat() },
            trails = trails(arrows),
        )
        return timed.mapIndexed { i, arrow ->
            SecondLabel(boxes[i].px(), white("${arrow.seat.number}"), seconds[i])
        }
    }

    /** An arrow too short for the name on its start. Asked of the whole path, so nothing changes while the arrow runs. */
    private fun shortOf(arrow: MapArrow): ShortMove? {
        val i = scene.players.indexOfFirst { it.seat == arrow.seat }
        if (arrow.seat in moved || arrow.hold || i < 0 || arrow.path.size < 2) return null
        val head = arrow.path.arrowhead(long(arrow)).map { it.whole() }
        return shortMove(scene.players[i].at.whole(), head, (text * dp).toDouble(), Point(dots[i].box.width.toDouble(), dots[i].box.height.toDouble()))
    }
    private fun Point.whole() = Point(x * unit, y * unit)
    private fun Point.offset() = Offset(x.toFloat(), y.toFloat())

    private fun DrawScope.floor(names: List<Label>) {
        walls.forEach { drawPath(it, Paint.wall) }
        names.forEach { drawText(it.words, topLeft = it.box.topLeft) }
        if (word.scale > 0f) drawLine(Paint.ink, spotAt, word.box.center, max(2 * dp, unit * 0.5f))
        drawPath(ring, Paint.paper)
        drawPath(ring, Color.White, alpha = 0.7f)
        if (spotWord == "Open") clipPath(ring) {
            val bounds = ring.getBounds()
            var x = bounds.left - bounds.height
            while (x < bounds.right) {
                drawLine(Paint.deepCoral, Offset(x, bounds.bottom), Offset(x + bounds.height, bounds.top), 3 * dp)
                x += 7 * dp
            }
        }
        drawPath(ring, Paint.ink, style = Stroke(max(2 * dp, unit * 0.5f), join = StrokeJoin.Round))
    }

    // Keep the original paint order even when two dots overlap the start of a short arrow.
    fun CacheDrawScope.drawPad(pad: DrawingPad): DrawResult {
        val index = scene.players.indexOfFirst { it.seat == pad.seat }
        val names = placeNames()
        fun layer(paint: DrawScope.() -> Unit) = obtainGraphicsLayer().apply {
            work?.let { it.layers++ }
            record { paint() }
        }
        val map = layer {
            floor(names)
            if (me != null) pill(word, Paint.ink)
        }
        val guessLabel = if (me == null) layer { pill(word, Paint.ink) } else null
        val before = layer {
            leaders()
            for (i in 0 until index) person(scene.players[i], dots[i])
        }
        val after = layer {
            for (i in index + 1 until scene.players.size) person(scene.players[i], dots[i])
        }
        return onDrawBehind {
            work?.let { it.frames++ }
            val arrow = pad.arrow()
            val short = shortOf(arrow)
            drawLayer(map)
            if (!arrow.hold && arrow.path.size > 1) {
                val hasLine = line(arrow, arrow.path)
                arrow.stamp?.let { bolt(usedAt(arrow, it)) }
                if (short == null) head(arrow, arrow.path, hasLine)
            }
            guessLabel?.let { drawLayer(it) }
            if (arrow.hold) stay(arrow, 1f)
            drawLayer(before)
            val player = scene.players[index]
            if (short == null) person(player, dots[index]) else shortStart(player, arrow, short, true)
            drawLayer(after)
            if (arrow.hold) arrow.stamp?.let { bolt(usedAt(arrow, it)) }
        }
    }

    fun DrawScope.draw(arrows: List<MapArrow>, labels: List<SecondLabel>, drawn: Float, progress: ((Seat) -> Double)?) {
        fun share(arrow: MapArrow) = if (arrow.guess) 1.0 else progress?.invoke(arrow.seat) ?: drawn.toDouble()
        val short = arrows.mapNotNull { arrow -> shortOf(arrow)?.let { arrow to it } }
        floor(emptyList())
        val drawing = arrows.any { it.second == null && !it.guess }
        if (drawing) pill(word, Paint.ink)
        // Heads go on last, so nothing hides where an arrow ends.
        val [staying, walking] = arrows.partition { it.hold }
        val walked = walking.filter { it.path.size > 1 && share(it) > 0 }.map { it to it.path.upTo(share(it)) }
        val lines = walked.map { [arrow, path] -> line(arrow, path) }
        leaders()
        walked.forEach { [arrow] -> arrow.stamp?.let { if (share(arrow) >= it.at) bolt(arrow.path.at(it.at).px()) } }
        walked.forEachIndexed { i, [arrow, path] -> if (short.none { it.first == arrow }) head(arrow, path, lines[i]) }
        if (!drawing) pill(word, Paint.ink)
        staying.forEach { stay(it, share(it).toFloat()) }
        scene.players.forEachIndexed { i, player ->
            val move = short.firstOrNull { it.first.seat == player.seat }
            if (move == null) person(player, dots[i]) else shortStart(player, move.first, move.second, share(move.first) >= 1)
        }
        staying.forEach { arrow -> if (share(arrow) > 0) arrow.stamp?.let { bolt(usedAt(arrow, it)) } }
        if (drawn >= 1) labels.forEach { second(it) }
    }

    private fun DrawScope.leaders() {
        for ([seat, label] in moved) {
            val at = scene.dot(seat).px()
            val alpha = if (seat in missing) 0.4f else 1f
            drawLine(Paint.deepSky, at, label.px().center, 2 * dp, alpha = alpha)
            drawCircle(Paint.deepSky, 3 * dp, at, alpha = alpha)
        }
    }

    private fun DrawScope.write(words: TextLayoutResult, middle: Offset, alpha: Float = 1f) =
        drawText(words, topLeft = middle - Offset(words.size.width / 2f, words.size.height / 2f), alpha = alpha)

    private fun DrawScope.pill(label: Label, fill: Color, line: Color? = null, alpha: Float = 1f) {
        val round = CornerRadius(label.box.height / 2)
        drawRoundRect(fill, label.box.topLeft, label.box.size, round, alpha = alpha)
        if (line != null) drawRoundRect(line, label.box.topLeft, label.box.size, round, Stroke(2 * dp), alpha)
        scale(label.scale, pivot = label.box.center) { write(label.words, label.box.center, alpha) }
    }

    private fun DrawScope.person(player: PublicScene.Player, dot: Label) {
        if (player.seat != null) return pill(dot, if (player.seat == me) Paint.ink else Paint.deepSky, Color.White, if (player.seat in missing) 0.4f else 1f)
        val far = dot.box.height * 0.62f
        val diamond = listOf(Offset(0f, -far), Offset(far, 0f), Offset(0f, far), Offset(-far, 0f)).map { dot.box.center + it }.closed()
        drawPath(diamond, Paint.deepCoral)
        drawPath(diamond, Color.White, style = Stroke(2 * dp, join = StrokeJoin.Round))
        write(dot.words, dot.box.center)
    }

    /** The start of a short arrow: the number of the seat, with the head on top once the arrow is there. */
    private fun DrawScope.shortStart(player: PublicScene.Player, arrow: MapArrow, move: ShortMove, there: Boolean) {
        val round = text * dp * 0.875f
        drawCircle(colour(arrow), round, player.at.px())
        drawCircle(Color.White, round, player.at.px(), style = Stroke(2 * dp))
        val number = if (arrow.seat == me) checkNotNull(myNumber) else starts[scene.players.indexOf(player)].words
        write(number, move.number.offset())
        if (!there) return
        val mark = move.mark.map { it.offset() }.closed()
        drawPath(mark, if (move.tick) colour(arrow) else Paint.paper, style = Stroke(if (move.tick) text * dp * 0.12f else 3 * dp, join = StrokeJoin.Round))
        drawPath(mark, if (move.tick) Color.White else colour(arrow))
    }

    private fun wide(arrow: MapArrow) = max((if (arrow.seat == me) 5f else 3.5f) * dp, unit * (if (arrow.seat == me) 0.9f else 0.6f))
    private fun colour(arrow: MapArrow) = when {
        arrow.guess -> Paint.night
        arrow.seat == me -> Paint.ink
        else -> Paint.deepSky
    }

    // Leave gaps in the paper edge too, so an answer on the same path still shows.
    private fun dash(arrow: MapArrow) =
        if (arrow.guess) PathEffect.dashPathEffect(floatArrayOf(6 * dp, 8 * dp)) else null

    private fun DrawScope.stay(arrow: MapArrow, drawn: Float) {
        val ring = ring(arrow)
        val round = CornerRadius(ring.height / 2)
        val effect = dash(arrow)
        drawRoundRect(Paint.paper, ring.topLeft, ring.size, round, Stroke(7 * dp, pathEffect = effect), drawn)
        drawRoundRect(colour(arrow), ring.topLeft, ring.size, round, Stroke(3 * dp, pathEffect = effect), drawn)
    }

    /** A paper gap keeps each arrow readable where lines cross. */
    private fun DrawScope.line(arrow: MapArrow, walked: List<Point>): Boolean {
        val points = walked.shortBy(long(arrow))
        val trail = Path().apply {
            points.forEachIndexed { i, point ->
                val p = point.px()
                if (i == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y)
            }
        }
        val effect = dash(arrow)
        fun line(width: Float) = Stroke(width, cap = if (arrow.guess) StrokeCap.Butt else StrokeCap.Round, join = StrokeJoin.Round, pathEffect = effect)
        drawPath(trail, Paint.paper, style = line(wide(arrow) + 4 * dp))
        drawPath(trail, colour(arrow), style = line(wide(arrow)))
        return points.size > 1
    }

    private fun DrawScope.head(arrow: MapArrow, walked: List<Point>, hasLine: Boolean) {
        val corners = walked.arrowhead(long(arrow)).map { it.px() }
        val head = corners.closed()
        drawPath(head, Paint.paper, style = Stroke(3 * dp, join = StrokeJoin.Round))
        // The paper edge cuts the line off from its head. This joins them again.
        val neck = (corners[1] + corners[2]) / 2f
        if (hasLine) drawLine(colour(arrow), neck + (neck - corners[0]) * 0.15f, neck, wide(arrow))
        drawPath(head, colour(arrow))
    }

    private fun long(arrow: MapArrow) = wide(arrow) * 2.2 / unit

    /** Where an ability is used: a small yellow tile with a bolt. */
    private fun DrawScope.bolt(at: Offset) {
        val tile = tile(at)
        drawRoundRect(Paint.sun, tile.topLeft, tile.size, CornerRadius(5 * dp))
        drawRoundRect(Paint.ink, tile.topLeft, tile.size, CornerRadius(5 * dp), Stroke(2 * dp))
        val zigzag = listOf(0.4f to -1.1f, -0.8f to 0.3f, 0.1f to 0.3f, -0.3f to 1.2f, 0.9f to -0.3f, 0f to -0.3f)
        drawPath(zigzag.map { [x, y] -> at + Offset(x, y) * (tile.width / 3.4f) }.closed(), Paint.ink)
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
