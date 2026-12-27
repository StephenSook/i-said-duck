package com.stephensookra.isaidduck

import androidx.annotation.DrawableRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.coerceAtMost
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import com.stephensookra.isaidduck.room.Seat

// The coach and the five players. The drawings come from tools/art, the same place as on the website.
// They only keep the words company, so a screen reader never hears about them.

private val heads = listOf(R.drawable.drawn_head_1, R.drawable.drawn_head_2, R.drawable.drawn_head_3, R.drawable.drawn_head_4, R.drawable.drawn_head_5)
private val leaning = listOf(R.drawable.drawn_lean_1, R.drawable.drawn_lean_2, R.drawable.drawn_lean_3, R.drawable.drawn_lean_4, R.drawable.drawn_lean_5)
private val holding = listOf(R.drawable.drawn_hold_1, R.drawable.drawn_hold_2, R.drawable.drawn_hold_3, R.drawable.drawn_hold_4, R.drawable.drawn_hold_5)

/** The people leave first when room is short: with very large text, and on a phone that lies down. */
@Composable
fun roomForPeople() = !bigText() && LocalWindowInfo.current.containerSize.height >= with(LocalDensity.current) { 480.dp.toPx() }

@Composable
private fun Drawn(@DrawableRes art: Int, modifier: Modifier) = Image(painterResource(art), contentDescription = null, modifier)

/** A card with somebody who looks over its top edge. Their fingers lie on the card, so they are drawn after it. */
@Composable
private fun LookedOver(above: @Composable BoxScope.() -> Unit, card: @Composable ColumnScope.() -> Unit) {
    Column {
        Box(Modifier.fillMaxWidth().zIndex(1f), content = above)
        Card(card)
    }
}

/** A title in the given lines, and the coach beside the last ones. With `wire` she holds up the one that ends in five plugs. */
@Composable
fun CoachCard(lines: List<String>, size: TextUnit = 40.sp, wire: Boolean = false, card: @Composable ColumnScope.() -> Unit) {
    val title = lines.joinToString(" ")
    if (roomForPeople()) {
        LookedOver({
            Box(Modifier.padding(bottom = 12.dp)) { Title(title, size, lines.joinToString("\n")) }
            Coach(wire)
        }, card)
    } else {
        Title(title, size)
        Card(card)
    }
}

/** The frame is 650 by 250 and its bottom is the edge of the card. Her fingers reach 44 further. */
@Composable
private fun BoxScope.Coach(wire: Boolean = false) {
    // The rest of the width is for the shortest line of a title.
    val words = 130.dp * LocalDensity.current.fontScale
    BoxWithConstraints(Modifier.matchParentSize()) {
        val wide = (maxWidth - words).coerceAtMost(244.dp)
        Box(Modifier.align(Alignment.BottomEnd).padding(end = 4.dp).width(wide).aspectRatio(650f / 250)) {
            Drawn(R.drawable.drawn_coach_peek, Modifier.matchParentSize())
            if (wire) Drawn(R.drawable.drawn_coach_wire, Modifier.matchParentSize())
            Drawn(R.drawable.drawn_coach_hand, Modifier.fillMaxWidth().wrapContentHeight(Alignment.Top, unbounded = true).aspectRatio(650f / 294))
        }
    }
}

/** All five look over the top edge of the answer. One of them brought the duck. */
@Composable
fun CrowdCard(card: @Composable ColumnScope.() -> Unit) {
    if (!roomForPeople()) return Card(card)
    LookedOver({
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val tall = (maxWidth * 0.235f).coerceAtMost(92.dp)
            for (layer in listOf(leaning, holding)) Row(Modifier.padding(horizontal = 12.dp)) {
                for (art in layer) Leaning(art, layer, tall, Modifier.weight(1f))
            }
        }
    }, card)
}

/** The player who has the job looks over the last card. When nobody has it, the coach does. */
@Composable
fun JobCard(seat: Seat?, card: @Composable ColumnScope.() -> Unit) {
    if (!roomForPeople()) return Card(card)
    LookedOver({
        val spot = Modifier.align(Alignment.BottomEnd).padding(end = 12.dp).width(110.dp)
        if (seat == null) {
            Box(Modifier.height(92.dp))
            Coach()
        } else {
            // This page has the colour of one of the jumpers.
            Leaning(if (seat.number == 3) R.drawable.drawn_lean_3_night else leaning[seat.number - 1], leaning, 92.dp, spot)
            Leaning(holding[seat.number - 1], holding, 92.dp, spot)
        }
    }, card)
}

/** One layer of one person. The frame is 580 by 438, down to the edge of the card. The hands reach 70 further. */
@Composable
private fun Leaning(@DrawableRes art: Int, layer: List<Int>, tall: Dp, modifier: Modifier) {
    val scale = tall / 438
    Box(modifier.height(tall).wrapContentSize(Alignment.TopCenter, unbounded = true)) {
        Drawn(art, Modifier.size(scale * 580, scale * if (layer === holding) 508 else 438))
    }
}

/** Everybody in one row, with an arrow just drawn. Their jumpers go on behind the button, down to the end of the screen. */
@Composable
fun Five(wide: Dp, modifier: Modifier) =
    // The frame is 1540 wide. A phone shows the middle 1316 of it, and a larger screen the outer arms too.
    Drawn(R.drawable.drawn_five, modifier.wrapContentSize(Alignment.TopCenter, unbounded = true).size(wide * 1540 / 1316, wide / FIVE))
const val FIVE = 1316f / 1080

/** A small round picture beside a seat number. */
@Composable
fun Head(seat: Seat) = Drawn(heads[seat.number - 1], Modifier.size(44.dp).clip(CircleShape).background(Paint.paleSky))
