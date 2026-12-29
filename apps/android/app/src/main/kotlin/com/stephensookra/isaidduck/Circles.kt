package com.stephensookra.isaidduck

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import com.stephensookra.isaidduck.room.Point

// Each coach reveal owns its marks. Coordinates are fractions of the map, independent of either display.
internal class Circles {
    val paths = mutableStateListOf<List<Point>>()

    @Composable
    fun ClearButton() {
        if (paths.isNotEmpty()) QuietButton("Clear circles") { paths.clear() }
    }
}

internal fun Modifier.circleLayer(pen: Circles?): Modifier {
    if (pen == null) return this
    return drawWithContent {
        drawContent()
        fun Point.pixel() = Offset(x.toFloat() * size.width, y.toFloat() * size.height)
        for (path in pen.paths) {
            for (i in 1 until path.size) {
                val from = path[i - 1].pixel()
                val to = path[i].pixel()
                drawLine(Color.White, from, to, 7.dp.toPx(), StrokeCap.Round)
                drawLine(Paint.ink, from, to, 3.dp.toPx(), StrokeCap.Round)
            }
        }
    }
}

internal fun Modifier.coachPen(pen: Circles?): Modifier {
    if (pen == null) return this
    return circleLayer(pen).pointerInput(pen) {
        awaitEachGesture {
            val down = awaitFirstDown()
            val start = inkPoint(down.type == PointerType.Stylus, down.position.x, down.position.y,
                size.width, size.height) ?: return@awaitEachGesture
            down.consume()
            val path = mutableStateListOf(start)
            pen.paths.add(path)
            do {
                val touch = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                val point = inkPoint(true, touch.position.x, touch.position.y, size.width, size.height)
                if (point != null && path.last() != point) path.add(point)
                touch.consume()
            } while (touch.pressed)
        }
    }
}
