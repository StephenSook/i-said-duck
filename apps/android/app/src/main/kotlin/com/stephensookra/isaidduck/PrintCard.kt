package com.stephensookra.isaidduck

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint as Ink
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.print.PrintAttributes
import android.text.StaticLayout
import android.text.TextPaint
import com.stephensookra.isaidduck.room.*
import kotlin.math.roundToInt

internal class CardSheet(val bounds: RectF, val blocks: List<StaticLayout>)

internal fun drawCard(pdf: PdfDocument, attributes: PrintAttributes, card: View.Finished, world: World): CardSheet {
    val shown = requireNotNull(card.shown)
    val size = attributes.mediaSize ?: PrintAttributes.MediaSize.NA_LETTER
    val margins = attributes.minMargins ?: PrintAttributes.Margins.NO_MARGINS
    // Printers give thousandths of an inch. PDF uses 72 points per inch.
    val paperWidth = (size.widthMils * 0.072).roundToInt()
    val paperHeight = (size.heightMils * 0.072).roundToInt()
    fun margin(mils: Int) = maxOf(36f, mils * 0.072f) + 3f
    val area = RectF(margin(margins.leftMils), margin(margins.topMils),
        paperWidth - margin(margins.rightMils), paperHeight - margin(margins.bottomMils))
    require(!area.isEmpty)
    val width = maxOf(520, area.width().toInt())
    val habit = card.habit
    fun place(name: String) = if (name.startsWith("The ")) "the " + name.drop(4) else name
    val spot = place(world.nearestPlace(shown.notes.spot.middle))
    val group = if (shown.missing.isEmpty()) "1 person alone. ${TableWords.ALL} 1 round." else shown.details.groupLine(alone = true)
    val seen = if (card.seenBefore) "You saw this round before." else "Your first look in this session."
    val title = when {
        card.line.leftOpen -> "Still open"
        habit.state == Habit.State.Dead -> "These notes are old"
        else -> "One job. One person."
    }

    val blocks = mutableListOf<Pair<StaticLayout, Float>>()
    var height = 0f
    val map = RectF()
    fun add(words: String, points: Int = 12, bold: Boolean = false, gap: Int = 4) {
        val paint = TextPaint(Ink.ANTI_ALIAS_FLAG).apply {
            textSize = points.toFloat()
            typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        }
        val text = words.replace('\n', ' ').replace('\r', ' ')
        val block = StaticLayout.Builder.obtain(text, 0, text.length, paint, width).build()
        blocks.add(block to height)
        height += block.height + gap
    }
    // Fit the plan first. Scale the whole sheet only if it still needs room.
    for (points in listOf(24, 20, 17, 15)) {
        blocks.clear()
        height = 0f
        add("I Said Duck   /   ${world.name}   /   $title", 12, bold = true, gap = 10)
        if (card.result == GoalResult.Uncertain) add(TableWords.UNSURE, 14, bold = true)
        add(card.text, points, bold = true, gap = 10)
        if (habit.state == Habit.State.Dead) add(if (card.line.leftOpen) card.line.text else "The plan was: ${card.line.text}")
        add("Coach: ${shown.wording}", 14, gap = 10)
        add("$group $seen", 11)
        val wide = if (points >= 20) 300f else 240f
        map.set((width - wide) / 2, height + 8, (width + wide) / 2, height + 8 + (wide * world.size.h / world.size.w).toFloat())
        height = map.bottom + 12
        for (seat in Seat.all) {
            val arrow = shown.arrows.find { it.seat == seat }
            val action = if (arrow == null) "No answer." else {
                val there = !arrow.draft.hold && place(arrow.endsNear) == spot
                val go = if (arrow.draft.hold) "Stay where you start." else "Go to ${place(arrow.endsNear)}."
                when {
                    habit.state == Habit.State.Dead && there -> "You drew $spot. Skip that check unless you see it."
                    habit.state == Habit.State.Dead -> "Skip the check at $spot unless you see it. $go"
                    card.line.leftOpen -> go
                    card.line.assignedSeat == seat -> "Check $spot as the plan says."
                    there -> "Leave $spot to ${card.line.who}."
                    else -> "No change for you. $go"
                }
            }
            add("Seat ${seat.number}. $action")
        }
        height += 10
        add(habit.stillTrue, bold = true)
        for ((name, count) in listOf("Before" to habit.early, "After" to habit.later, "Other teams" to habit.others)) {
            add("$name: ${count.share}, ${count.dates}")
        }
        height += 10
        add("For the day before. Players may not bring it into an official match.", 11)
        add("Made-up teams, map, counts and dates. The coach locked the choices before anyone drew.", 10)
        if (height <= area.height()) break
    }

    val scale = minOf(1f, area.width() / width, area.height() / height)
    val left = area.centerX() - width * scale / 2
    val bounds = RectF(left, area.top, left + width * scale, area.top + height * scale)
    val page = pdf.startPage(PdfDocument.PageInfo.Builder(paperWidth, paperHeight, 1).create())
    try {
        with(page.canvas) {
            translate(left, area.top)
            scale(scale, scale)
            for ((block, y) in blocks) {
                save()
                translate(0f, y)
                block.draw(this)
                restore()
            }
            translate(map.left, map.top)
            drawCardMap(shown, map.width() / world.size.w, world)
        }
    } finally {
        pdf.finishPage(page)
    }
    return CardSheet(bounds, blocks.map { it.first })
}

internal fun Canvas.drawCardMap(shown: Shown, unit: Double, world: World) {
    fun path(points: List<Point>, closed: Boolean = true) = Path().apply {
        points.forEachIndexed { i, p ->
            val x = (p.x * unit).toFloat()
            val y = (p.y * unit).toFloat()
            if (i == 0) moveTo(x, y) else lineTo(x, y)
        }
        if (closed) close()
    }
    val line = Ink(Ink.ANTI_ALIAS_FLAG).apply {
        style = Ink.Style.STROKE
        strokeJoin = Ink.Join.ROUND
        strokeWidth = 1f
        color = Color.GRAY
    }
    val label = Ink(Ink.ANTI_ALIAS_FLAG).apply {
        textSize = 9f
        textAlign = Ink.Align.CENTER
        typeface = Typeface.DEFAULT_BOLD
    }
    for (wall in world.walls) drawPath(path(wall), line)
    line.color = Color.BLACK
    line.strokeWidth = 1.5f
    drawPath(path(shown.notes.spot), line)
    for (arrow in shown.arrows) {
        val draft = arrow.draft
        val start = shown.scene.dot(arrow.seat)
        val x = (start.x * unit).toFloat()
        val y = (start.y * unit).toFloat()
        if (draft.hold) drawCircle(x, y, 9f, line) else {
            val length = 3.3 / unit
            drawPath(path(draft.path.shortBy(length), closed = false), line)
            drawPath(path(draft.path.arrowhead(length)), label)
        }
        label.color = Color.WHITE
        drawCircle(x, y, 6f, label)
        drawCircle(x, y, 6f, line)
        label.color = Color.BLACK
        drawText(arrow.seat.number.toString(), x, y + 3f, label)
    }
}
