package com.stephensookra.isaidduck

import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PrintAttributes
import android.graphics.pdf.PdfRenderer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import com.stephensookra.isaidduck.room.*

/** Only a real phone can make the PDF. */
@RunWith(AndroidJUnit4::class)
class PrintTest {
    @Test fun aRealPhoneMakesOnePage() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val content = context.bundled()
        var room = Room(content)
        fun send(msg: ClientMsg, role: Role = Role.Coach) { room = (room.apply(role, msg) as Step.Done).room }
        val scene = content.scenes.first().scene
        send(ClientMsg.Seal(room.roundId, "Watch the box.", listOf(Goal.Ignore)))
        val gate = content.places.getValue(scene.id).first { it.name == "Long gate" }
        for (seat in Seat.all) send(ClientMsg.Lock(room.roundId, Draft(gate.routeFrom.getValue(seat))), Role.Player(seat))
        send(ClientMsg.Reveal(room.roundId))
        send(ClientMsg.Finish(room.roundId, LastLine("Seat 2", "a dart", "before you go in", "their alarm box is gone")))
        val card = room.viewFor(Role.Coach) as View.Finished
        val file = File(context.cacheDir, "card.pdf")
        val attributes = PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.NA_LETTER).build()
        file.outputStream().use { writeCard(it, Paper(attributes), CardCopy(card), content.world, CancellationSignal()) }
        ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { opened ->
            PdfRenderer(opened).use { pdf ->
                assertEquals(1, pdf.pageCount)
                pdf.openPage(0).use { assertEquals(612 to 792, it.width to it.height) }
            }
        }
    }
}
