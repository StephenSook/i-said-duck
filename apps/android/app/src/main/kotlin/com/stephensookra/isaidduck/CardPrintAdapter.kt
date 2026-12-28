package com.stephensookra.isaidduck

import android.graphics.pdf.PdfDocument
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import com.stephensookra.isaidduck.room.View
import com.stephensookra.isaidduck.room.World
import java.io.IOException
import java.io.OutputStream
import kotlin.concurrent.thread

internal class CardPrintAdapter(private val card: View.Finished, private val world: World) : PrintDocumentAdapter() {
    private lateinit var attributes: PrintAttributes

    override fun onLayout(
        oldAttributes: PrintAttributes?, newAttributes: PrintAttributes, cancellation: CancellationSignal,
        callback: LayoutResultCallback, extras: Bundle?,
    ) {
        if (cancellation.isCanceled) return callback.onLayoutCancelled()
        attributes = newAttributes
        val info = PrintDocumentInfo.Builder("I Said Duck.pdf")
            .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(1).build()
        callback.onLayoutFinished(info, oldAttributes != newAttributes)
    }

    override fun onWrite(
        pages: Array<out PageRange>, destination: ParcelFileDescriptor, cancellation: CancellationSignal,
        callback: WriteResultCallback,
    ) {
        val paper = Paper(attributes)
        thread(name = "Print card") {
            val requested = pages.any { it.start == 0 }
            try {
                ParcelFileDescriptor.AutoCloseOutputStream(destination).use { output ->
                    if (cancellation.isCanceled || !requested) return@use
                    writeCard(output, paper, card, world, cancellation)
                }
            } catch (_: IllegalArgumentException) {
                callback.onWriteFailed("Choose a larger sheet of paper.")
                return@thread
            } catch (_: IOException) {
                if (cancellation.isCanceled) callback.onWriteCancelled() else callback.onWriteFailed("Could not write the card.")
                return@thread
            }
            if (cancellation.isCanceled || !requested) callback.onWriteCancelled() else callback.onWriteFinished(arrayOf(PageRange(0, 0)))
        }
    }
}

internal fun writeCard(output: OutputStream, paper: Paper, card: View.Finished, world: World, cancellation: CancellationSignal) {
    val pdf = PdfDocument()
    try {
        val sheet = pdf.startPage(PdfDocument.PageInfo.Builder(paper.width, paper.height, 1).create())
        drawCard(sheet.canvas, paper.area, card, world)
        pdf.finishPage(sheet)
        if (!cancellation.isCanceled) pdf.writeTo(output)
    } finally {
        pdf.close()
    }
}
