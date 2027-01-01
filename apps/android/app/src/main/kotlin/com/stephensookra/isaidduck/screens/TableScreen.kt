package com.stephensookra.isaidduck.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.stephensookra.isaidduck.*
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.TableWords.seconds
import kotlin.math.ceil
import kotlin.math.round

@Composable
internal fun TableScreen(content: Content, shown: Shown, close: () -> Unit) {
    val table = remember(shown) { Table(content, shown) }
    TableScreen(table, solo = true, close = close)
}

@Composable
internal fun TableScreen(
    table: Table, solo: Boolean, emptySeats: Map<Seat, String> = emptyMap(),
    notice: @Composable () -> Unit = {}, close: () -> Unit,
) {
    var angle by rememberSaveable { mutableDoubleStateOf(-0.55) }
    var second by rememberSaveable { mutableDoubleStateOf(if (table.coachWord == null) (table.start + table.covered) / 2 else table.start) }
    var selected by rememberSaveable { mutableIntStateOf(0) }
    fun follow(seat: Seat) {
        selected = if (selected == seat.number) 0 else seat.number
    }
    fun turn(delta: Double) {
        angle = TableProjection.turn(angle + delta)
    }

    // The picture keeps its own column in landscape, even when the words need to scroll.
    val window = LocalWindowInfo.current.containerSize
    val wide = window.width > window.height && window.width >= with(LocalDensity.current) { 600.dp.toPx() }
    val compact = !wide && !bigText() && window.height <= with(LocalDensity.current) { 720.dp.toPx() }
    val picture: @Composable ColumnScope.() -> Unit = {
        TablePicture(table, angle, second, selected, ::turn, ::follow,
            if (wide) Modifier.weight(1f) else Modifier.aspectRatio(if (compact) 1.42f else 1.24f))
        MapSource(table.world)
        Row(Modifier.fillMaxWidth(), Arrangement.SpaceEvenly) {
            QuietButton(TableWords.LEFT, Modifier.weight(1f)) { turn(-0.35) }
            QuietButton(TableWords.RIGHT, Modifier.weight(1f)) { turn(0.35) }
        }
    }
    Page(TableWords.TITLE, Paint.paleSky, onAbout = null, beside = if (wide) picture else null,
        footer = { MainButton("Back to arrows", onClick = close) }) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            notice()
            Title(TableWords.TITLE)
            if (solo) Text(if (table.ribbons.size == 5) TableWords.ALL else "You drew every answer.", style = Type.strong)
            else if (table.ribbons.isEmpty()) Text("Nobody answered", style = Type.strong)
            Text(TableWords.GUIDE)
        }
        Column {
            if (!wide) picture()
            val status = table.replayStatus(second)
            Text("Time ${seconds(second)}   $status", style = Type.quote,
                color = if (status == "Open") Paint.deepCoral else Paint.ink)
            Slider(
                second.toFloat(),
                { second = (round(it * 100.0) / 100).coerceIn(0.0, table.end) },
                Modifier.semantics(mergeDescendants = true) {
                    contentDescription = "Time"
                    val seats = table.ribbons.filter { selected == 0 || it.arrow.seat.number == selected }
                    val positions = seats.joinToString(". ") {
                        "Seat ${it.arrow.seat.number}. ${TableWords.position(table.world, it, second)}"
                    }
                    stateDescription = "${seconds(second)}, $status. $positions"
                }.height(48.dp),
                valueRange = 0f..table.end.toFloat(),
            )
            // The longest of these lines always has its room, at every text size, so nothing jumps when a seat is chosen.
            Box {
                for (ribbon in table.ribbons) {
                    val seat = ribbon.arrow.seat.number
                    val on = seat == selected
                    Text("Following seat $seat. ${TableWords.position(table.world, ribbon, second)}",
                        if (on) Modifier else Modifier.clearAndSetSemantics {}, color = if (on) Color.Unspecified else Color.Transparent, style = Type.strong)
                }
            }
            Spacer(Modifier.height(8.dp))
            Text(TableWords.window(table), style = Type.strong)
            if (table.timed) Text("Stripes mean open. Solid means covered. The check ends at ${seconds(table.limit)}.", style = Type.small)
            table.feelLine?.let { Text(it) }
        }
        Card {
            for (seat in Seat.all) {
                val ribbon = table.ribbons.find { it.arrow.seat == seat }
                if (ribbon == null) Text(emptySeats[seat] ?: "Seat ${seat.number}. ${TableWords.MISSING}")
                else {
                    val on = selected == seat.number
                    val arrow = ribbon.arrow
                    val position = TableWords.position(table.world, ribbon, second)
                    val timing = if (arrow.draft.hold) "" else
                        "Leaves at ${seconds(arrow.draft.leaveAt)}. Ends ${arrow.end} at ${seconds(arrow.thereAt)}. "
                    val arrival = ribbon.arrival?.let { "At the spot by ${seconds(it)}." } ?: "Never reaches the spot."
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .background(if (on) Paint.paleSun else Color.White)
                            .toggleable(on, role = androidx.compose.ui.semantics.Role.Button) { follow(seat) }
                            .semantics { if (!on) onClick(label = "Tap a path or a seat to follow it.", action = null) }
                            .heightIn(min = 48.dp).padding(horizontal = 8.dp, vertical = 4.dp),
                    ) {
                        Text("Seat ${seat.number}. $position", color = Paint.deepSky, style = Type.strong)
                        Text(timing + arrival, style = Type.small)
                        TableWords.ability(ribbon, !table.timed)?.let { Text(it, style = Type.small) }
                    }
                }
            }
        }
    }
}

@Composable
private fun TablePicture(
    table: Table, angle: Double, second: Double, selected: Int,
    turn: (Double) -> Unit, follow: (Seat) -> Unit, modifier: Modifier,
) {
    val dp = LocalDensity.current.density.toDouble()
    var size by remember { mutableStateOf(IntSize.Zero) }
    val view = remember(size, dp, table, angle, second) { TableProjection(table, size.width / dp, size.height / dp, angle, second) }
    val latestTurn by rememberUpdatedState(turn)
    val latestFollow by rememberUpdatedState(follow)
    val measure = rememberTextMeasurer()
    val numbers = remember(measure) {
        Seat.all.map { measure.measure(it.number.toString(), Type.button.copy(fontSize = 16.sp, color = Color.White)) }
    }
    val counts = remember(measure) {
        (2..5).associateWith { measure.measure("x$it", Type.tag.copy(color = Paint.ink)) }
    }
    val dots = view.dots
    Canvas(
        modifier.fillMaxWidth().onSizeChanged { size = it }.testTag("table")
            .pointerInput(view, second) {
                detectTapGestures { tap ->
                    val point = Point(tap.x / dp, tap.y / dp)
                    val dot = dots.indices.minByOrNull { metres(point, dots[it]) }
                    val hit = if (dot != null && metres(point, dots[dot]) <= 8) table.ribbons[dot].arrow.seat else view.hit(point)
                    hit?.let(latestFollow)
                }
            }
            .pointerInput(dp) { detectHorizontalDragGestures { change, amount ->
                change.consume()
                latestTurn(-amount / dp / 120)
            } },
    ) {
        if (view.width == 0.0) return@Canvas
        fun Point.px() = Offset((x * dp).toFloat(), (y * dp).toFloat())
        fun line(a: Point, b: Point, color: Color, width: Float) =
            drawLine(color, a.px(), b.px(), width.dp.toPx(), StrokeCap.Round)
        fun polygon(points: List<Point>, color: Color) {
            val path = Path()
            for ([index, p] in points.withIndex()) {
                val at = p.px()
                if (index == 0) path.moveTo(at.x, at.y) else path.lineTo(at.x, at.y)
            }
            path.close()
            drawPath(path, color)
        }
        polygon(view.sheet(0.0), Color.White)
        for (wall in table.world.walls) polygon(wall.map { view.project(it) }, Color(0xFFBDCFE2))
        polygon(view.sheet(second), Color(0x4400AEEF))
        // Trace the near half of the ring from left to right. One path avoids seams between facets.
        val rim = table.spot.map { view.project(it) }
        val left = rim.indices.minBy { rim[it].x }
        val right = rim.indices.maxBy { rim[it].x }
        val direction = if (rim[(left + 1) % rim.size].y > rim[(left + rim.size - 1) % rim.size].y) 1 else -1
        val front = buildList {
            var i = left
            while (i != right) {
                add(table.spot[i])
                i = (i + rim.size + direction) % rim.size
            }
            add(table.spot[right])
        }
        fun band(low: Double, high: Double, color: Color) {
            if (low >= high) return
            polygon(front.map { view.project(it, low) } + front.asReversed().map { view.project(it, high) }, color)
        }
        band(0.0, table.start, Color(0xFF829CB9))
        if (table.timed) {
            band(table.covered, table.limit, Paint.ink)
            val open = table.covered - table.start
            if (open > 0) {
                val count = ceil(open * view.perSecond / 10).toInt().coerceAtLeast(2)
                val pitch = open / (count - 0.5)
                repeat(count) {
                    val from = table.start + pitch * it
                    band(from, from + pitch / 2, Paint.deepCoral)
                }
            }
            val edge = if (table.covered == table.limit) Paint.deepCoral else Paint.ink
            val top = table.spot.map { view.project(it, table.limit) }
            for (i in top.indices) line(top[i], top[(i + 1) % top.size], edge, 3f)
        }
        val order = table.ribbons.indices.sortedBy { table.ribbons[it].arrow.seat.number == selected }
        fun colour(i: Int) = when {
            selected == 0 -> Paint.deepSky
            table.ribbons[i].arrow.seat.number == selected -> Paint.ink
            else -> Color(0xFF6388A7)
        }
        for (i in order) {
            val path = view.paths[i]
            val ribbon = table.ribbons[i]
            val width = if (ribbon.arrow.seat.number == selected) 9f else 5f
            for (j in 1..path.lastIndex) line(path[j - 1], path[j], Color.White, width + 3)
            for (j in 1..path.lastIndex) line(path[j - 1], path[j], colour(i), width)
            val end = ribbon.vertices.last()
            if (second > end.second) {
                val steps = ceil((second - end.second) * view.perSecond / 9).toInt()
                for (k in 0 until steps) {
                    val t = end.second + k * 9 / view.perSecond
                    line(view.project(end.point, t), view.project(end.point, minOf(second, t + 3 / view.perSecond)), colour(i), 3f)
                }
            }
            line(path.last(), view.labels[i].middle, colour(i), 3f)
            drawCircle(colour(i), 4.dp.toPx(), path.last().px())
        }
        // As on the web, count dots too close to distinguish. Following a seat isolates its own dot.
        val remaining = order.filter { selected == 0 || table.ribbons[it].arrow.seat.number == selected }.toMutableSet()
        while (remaining.isNotEmpty()) {
            val point = dots[remaining.first()]
            val group = remaining.filter { metres(point, dots[it]) < 12 }
            remaining.removeAll(group.toSet())
            val at = point.px()
            val count = counts[group.size]
            val radius = if (count == null) 4.5.dp.toPx() else maxOf(11.dp.toPx(), count.size.width / 2f + 2.dp.toPx())
            drawCircle(Color.White, radius + 3.5.dp.toPx(), at)
            drawCircle(Paint.ink, radius + 2.5.dp.toPx(), at)
            drawCircle(Paint.sun, radius, at)
            if (count != null) drawText(count, topLeft = at - Offset(count.size.width / 2f, count.size.height / 2f))
        }
        for (i in order) {
            val at = view.labels[i].middle.px()
            val text = numbers[table.ribbons[i].arrow.seat.number - 1]
            drawCircle(Color.White, 15.dp.toPx(), at)
            drawCircle(if (selected == 0) Paint.deepSky else if (colour(i) == Paint.ink) Paint.ink else Paint.night, 13.dp.toPx(), at)
            drawText(text, topLeft = at - Offset(text.size.width / 2f, text.size.height / 2f))
        }
    }
}
