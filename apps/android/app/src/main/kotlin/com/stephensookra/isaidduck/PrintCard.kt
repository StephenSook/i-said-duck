package com.stephensookra.isaidduck

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint as Ink
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.print.PrintAttributes
import android.text.StaticLayout
import android.text.TextPaint
import androidx.core.content.FileProvider
import androidx.core.graphics.createBitmap
import androidx.core.graphics.withTranslation
import java.io.File
import java.io.IOException
import com.stephensookra.isaidduck.room.*
import kotlin.math.roundToInt

internal const val NEARBY_ROOM = "Room with no internet"

internal class CardCopy(val text: String, val habit: Habit, val solo: View.Finished? = null, doneMeans: String? = null) {
    constructor(page: View.Finished) : this(page.text, page.habit, page)

    val title = solo?.title ?: NEARBY_ROOM
    val caption = solo?.caption ?: listOfNotNull(doneMeans)
    val shareText = solo?.shareText ?: (listOf(title, text) + caption + listOf(Sentences.COUNTS, habit.stillTrue) +
        habit.countLines + Sentences.MADE_UP + habit.watchLines).joinToString("\n")
}

/** Share a read-only copy of the printed sheet. Each share keeps its own file. */
internal fun cardPicture(context: Context, card: CardCopy, world: World): Intent {
    val folder = File(context.cacheDir, "cards")
    if (!folder.isDirectory && !folder.mkdirs()) throw IOException()
    val yesterday = System.currentTimeMillis() - 86_400_000L
    folder.listFiles()?.filter { it.lastModified() < yesterday }?.forEach { it.delete() }
    val file = File.createTempFile("card-", ".png", folder)
    val paper = Paper(PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.NA_LETTER).build())
    val bitmap = createBitmap(paper.width * 2, paper.height * 2)
    try {
        bitmap.eraseColor(Color.WHITE)
        drawCard(Canvas(bitmap).apply { scale(2f, 2f) }, paper.area, card, world)
        file.outputStream().use { if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) throw IOException() }
    } finally {
        bitmap.recycle()
    }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.cards", file)
    return Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        clipData = ClipData.newUri(context.contentResolver, card.text, uri)
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
}

internal class CardSheet(val bounds: RectF, val blocks: List<StaticLayout>)

/** The sheet in the printer, in points of 1/72 inch. Printers give thousandths of an inch. */
internal class Paper(attributes: PrintAttributes) {
    private val size = attributes.mediaSize ?: PrintAttributes.MediaSize.NA_LETTER
    private val margins = attributes.minMargins ?: PrintAttributes.Margins.NO_MARGINS
    val width = (size.widthMils * 0.072).roundToInt()
    val height = (size.heightMils * 0.072).roundToInt()
    val area = RectF(margin(margins.leftMils), margin(margins.topMils), width - margin(margins.rightMils), height - margin(margins.bottomMils))
    private fun margin(mils: Int) = maxOf(36f, mils * 0.072f) + 3f
}

internal fun drawCard(canvas: Canvas, area: RectF, card: CardCopy, world: World): CardSheet {
    val solo = card.solo
    val shown = solo?.shown
    require(!area.isEmpty)
    val width = maxOf(520, area.width().toInt())
    val habit = card.habit
    val playerLines = solo?.playerLines(world).orEmpty()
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
        add("I Said Duck   /   ${world.name}   /   ${card.title}", 12, bold = true, gap = 10)
        add(card.text, points, bold = true, gap = 10)
        for (line in card.caption) add(line)
        if (solo != null && shown != null) {
            solo.oldPlan?.let { add(it) }
            add("Coach: ${shown.wording}", 14, gap = 10)
            val wide = if (points >= 20) 300f else 240f
            map.set((width - wide) / 2, height + 8, (width + wide) / 2, height + 8 + (wide * world.size.h / world.size.w).toFloat())
            height = map.bottom + 12
        }
        add(Sentences.COUNTS, bold = true)
        add(habit.stillTrue)
        for (line in habit.countLines) add(line)
        height += 10
        if (solo != null) {
            add(Sentences.PLAYERS, bold = true)
            for (row in playerLines) add(row)
            height += 10
            add(Sentences.CARD_GUIDE, 11)
            add(solo.lockLine, 10)
        }
        add(Sentences.MADE_UP, 10)
        if (height <= area.height()) break
    }

    val scale = minOf(1f, area.width() / width, area.height() / height)
    val left = area.centerX() - width * scale / 2
    val bounds = RectF(left, area.top, left + width * scale, area.top + height * scale)
    with(canvas) {
        translate(left, area.top)
        scale(scale, scale)
        for ([block, y] in blocks) withTranslation(0f, y) { block.draw(this) }
        if (shown != null) {
            translate(map.left, map.top)
            drawCardMap(shown, map.width() / world.size.w, world)
        }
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
    val walks = shown.arrows.filterNot { it.draft.hold }
    val length = 3.3 / unit
    for (arrow in walks) drawPath(path(arrow.draft.path.shortBy(length), closed = false), line)
    for (arrow in walks) drawPath(path(arrow.draft.path.arrowhead(length)), label)
    for (arrow in shown.arrows) {
        val draft = arrow.draft
        val start = shown.scene.dot(arrow.seat)
        val x = (start.x * unit).toFloat()
        val y = (start.y * unit).toFloat()
        if (draft.hold) drawCircle(x, y, 9f, line)
        label.color = Color.WHITE
        drawCircle(x, y, 6f, label)
        drawCircle(x, y, 6f, line)
        label.color = Color.BLACK
        drawText(arrow.seat.number.toString(), x, y + 3f, label)
    }
}
