package com.stephensookra.isaidduck

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.print.PrintAttributes
import androidx.activity.ComponentActivity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.FontScale
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.screens.NearbyCardPage
import java.io.File
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
class PrintCardTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private val content get() = page.activity.bundled()

    private fun finish(sentence: String, line: LastLine, all: Boolean, choice: CoachReading? = null): View.Finished {
        val data = content
        var room = Room(data)
        fun send(msg: ClientMsg, role: Role = Role.Coach) {
            room = (room.apply(role, msg) as Step.Done).room
        }
        val scene = data.scenes.first().scene
        send(ClientMsg.Seal(room.roundId, sentence, listOf(if (all) Goal.Ignore else Goal.OneClears)))
        if (all) {
            val gate = data.places.getValue(scene.id).first { it.name == "Long gate" }
            for (seat in Seat.all) send(ClientMsg.Lock(room.roundId, Draft(gate.routeFrom.getValue(seat))), Role.Player(seat))
        } else {
            send(ClientMsg.Lock(room.roundId, stayOn(scene.dot(Seat(1)))), Role.Player(Seat(1)))
        }
        send(ClientMsg.Reveal(room.roundId))
        if (choice != null) send(ClientMsg.ReadRound(room.roundId, choice))
        send(ClientMsg.Finish(room.roundId, line))
        return room.viewFor(Role.Coach) as View.Finished
    }

    private fun printPage(card: View.Finished, size: PrintAttributes.MediaSize): String {
        val paper = Paper(PrintAttributes.Builder().setMediaSize(size).build())
        val letter = size == PrintAttributes.MediaSize.NA_LETTER
        assertEquals(if (letter) 612 else 595, paper.width)
        assertEquals(if (letter) 792 else 842, paper.height)
        val image = Bitmap.createBitmap(paper.width * 2, paper.height * 2, Bitmap.Config.ARGB_8888)
        image.eraseColor(Color.WHITE)
        val sheet = drawCard(Canvas(image).apply { scale(2f, 2f) }, paper.area, CardCopy(card), content.world)
        System.getenv("PRINT_PICTURES")?.let { folder ->
            File(folder, "card-${paper.width}-${card.text.length}.png").outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
        assertTrue(sheet.bounds.left >= 35 && sheet.bounds.top >= 35)
        assertTrue(sheet.bounds.right <= paper.width - 35 && sheet.bounds.bottom <= paper.height - 35)
        return sheet.blocks.joinToString("\n") { block ->
            assertEquals(block.text.length, block.getLineEnd(block.lineCount - 1))
            for (i in 0 until block.lineCount) assertTrue(block.getLineMax(i) <= block.width + 1)
            block.text
        }
    }

    private fun checkMap(card: View.Finished, answered: List<Seat>) {
        val world = content.world
        val shown = requireNotNull(card.shown)
        val image = Bitmap.createBitmap((world.size.w * 4).toInt(), (world.size.h * 4).toInt(), Bitmap.Config.ARGB_8888)
        Canvas(image).drawCardMap(shown, 4.0, world)
        for (seat in Seat.all) {
            val dot = shown.scene.dot(seat)
            val pixel = image.getPixel((dot.x * 4).toInt(), (dot.y * 4).toInt())
            assertEquals(seat in answered, Color.alpha(pixel) > 0)
        }
    }

    @Test fun nearbyPaperAndChatUseOnlyTheLineAndDatedNotes() {
        val data = content
        val habit = data.habits.first { it.id == data.scenes.last().habitId }
        val card = CardCopy("Wait at the gate.", habit)
        val paper = Paper(PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
        val sheet = drawCard(Canvas(), paper.area, card, data.world)
        val print = sheet.blocks.joinToString("\n") { it.text }
        for (text in listOf(print, card.shareText)) {
            for (line in listOf(card.text, "Room with no internet", Sentences.MADE_UP) + habit.countLines) {
                assertTrue(line in text)
            }
            assertFalse("isaidduck-nearby:" in text || "Seat " in text || "023456" in text)
        }
    }

    @Config(qualifiers = "w320dp-h568dp-mdpi")
    @Test fun goalWrapsAtDoubleTextSize() {
        val data = content
        val record = data.scenes.first()
        val shown = data.shown("practice", record.scene.id, "Check it.", Kind.First,
            listOf(Goal.Ignore, Goal.OneClears, Goal.GoAround),
            listOf(Answer(Seat(1), stayOn(record.scene.dot(Seat(1))))))
        val done = requireNotNull(shown.doneMeans(LastLine(leftOpen = true)))
        val habit = data.habits.first { it.id == record.habitId }
        val card = CardCopy("Wait at the gate.", habit, doneMeans = done)
        page.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.FontScale(2f)) {
                Look { NearbyCardPage(card, data.world, exit = {}, mine = "") }
            }
        }
        val layouts = mutableListOf<TextLayoutResult>()
        page.onNodeWithText(done).performScrollTo().performSemanticsAction(SemanticsActions.GetTextLayoutResult) { assertTrue(it(layouts)) }
        assertTrue(layouts.single().lineCount > 1)
        assertFalse(layouts.single().hasVisualOverflow)
    }

    @Test fun coachReadingOnPaper() {
        val card = finish(Sentences.FIRST, LastLine(leftOpen = true), false, CoachReading(null))
        val words = printPage(card, PrintAttributes.MediaSize.NA_LETTER)
        assertTrue("The coach read it this way. The coach cannot tell." in words)
        assertTrue("Our reading was that nobody cleared it." in words)
        assertFalse("Too close to call" in words)
    }

    @Test fun teamAndCoachChoice() {
        val draft = LastLine("seat 2", "a drone", "now", "they move it")
        for (pick in listOf(false, true)) {
            val card = finish("Keep watch.", draft.cardJob(TeamPlan.Ignore, pick), true)
            val words = printPage(card, PrintAttributes.MediaSize.NA_LETTER)
            val done = "Done means: nobody spends anything on the corner."
            val nearby = CardCopy(card.text, card.habit, doneMeans = card.shown?.nearbyDoneMeans(card.text))
            val paper = Paper(PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
            val print = drawCard(Canvas(), paper.area, nearby, content.world).blocks.joinToString("\n") { it.text }
            for (text in listOf(words, card.shareText, print, nearby.shareText)) {
                assertEquals(!pick, "${card.text}\n$done\n" in text)
                assertEquals(if (pick) 0 else 1, text.lines().count { it.startsWith("Done means") })
            }
            val picture = cardPicture(page.activity, CardCopy(card), content.world)
            assertEquals("image/png", picture.type)
            val uri = requireNotNull(picture.clipData).getItemAt(0).uri
            page.activity.contentResolver.openInputStream(requireNotNull(uri)).use { stream ->
                val header = ByteArray(8)
                assertEquals(8, requireNotNull(stream).read(header))
                assertArrayEquals(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10), header)
            }
            if (pick) {
                assertTrue("Seat 2. This is your job. Check the corner with a drone, now. Skip it if they move it." in words)
                assertTrue("Seat 2 checks the corner." in words)
                assertFalse("Coach's pick" in words)
            } else {
                assertTrue("Team plan" in words)
                assertFalse("drone" in words)
                for (seat in Seat.all) assertTrue("Seat ${seat.number}. Save your abilities at the corner. Go to Long gate, as you drew it." in words)
            }
        }
    }

    @Test fun handOffAfterClearingOnTheWay() {
        var room = Room(content)
        fun send(msg: ClientMsg, role: Role = Role.Coach) {
            room = (room.apply(role, msg) as Step.Done).room
        }
        send(ClientMsg.Seal(room.roundId, "Seat 3, clear it.", listOf(Goal.OneClears)))
        for (seat in listOf(Seat(3), Seat(4))) {
            send(ClientMsg.Lock(room.roundId, stayOn(content.scenes.first().scene.dot(seat))), Role.Player(seat))
        }
        val path = listOf(Point(7.0, 21.0), Point(40.0, 19.0), Point(50.0, 19.0))
        send(ClientMsg.Lock(room.roundId, Draft(path, stamp = Stamp("Drone", 0.75))), Role.Player(Seat(2)))
        send(ClientMsg.Reveal(room.roundId))
        send(ClientMsg.Finish(room.roundId, LastLine("Seat 1", "a drone", "now", "their box is gone")))
        val card = room.viewFor(Role.Coach) as View.Finished
        assertEquals("You drew the corner. Leave the check to Seat 1.", card.handOff("the corner"))
        val words = printPage(card, PrintAttributes.MediaSize.NA_LETTER)
        assertTrue("Seat 2. Leave the check at the corner to Seat 1. Go near Middle gap, as you drew it." in words)
        assertTrue("Seat 3. Stay where you start, as you chose." in words)
        assertTrue("Seat 4. No change for you. Stay where you start, as you chose." in words)
    }

    @Test fun allFiveAndLongestWords() {
        val sentence = "M".repeat(140) + " " + "M".repeat(59)
        val line = LastLine("Seat 2", "W".repeat(140), "N".repeat(140), "their " + "X".repeat(134))
        val card = finish(sentence, line, true)
        assertEquals(5, card.shown?.arrows?.size)
        checkMap(card, Seat.all)
        for (size in listOf(PrintAttributes.MediaSize.NA_LETTER, PrintAttributes.MediaSize.ISO_A4)) {
            val words = printPage(card, size)
            val h = card.habit
            for (fact in listOf(card.text, sentence, h.stillTrue, "Made-up", "All five are you.", "Long gate",
                "Early: The Geese set the alarm box here in", "Later: The Geese set the alarm box here in", "Other teams", Sentences.CARD_GUIDE, "Do they still do this?")) assertTrue(fact, fact in words)
            for (seat in Seat.all) assertTrue("Seat ${seat.number}." in words)
            for (count in listOf(h.early, h.later, h.others)) assertTrue("${count.share}, ${count.dates}" in words)
            assertFalse("No answer" in words)
            assertTrue("1 person alone. All five are you. 1 round." in words)

            // Stress the layout even beyond the seat labels that the form accepts.
            val longest = line.copy(who = "W".repeat(140))
            val full = printPage(card.copy(line = longest, result = GoalResult.Met), size)
            assertTrue(longest.text in full && sentence in full)
        }
    }

    @Test fun heldMissingAndLeftOpen() {
        val card = finish("Keep watch.", LastLine("Seat 4", "unused", leftOpen = true), false)
        assertTrue(card.shown!!.arrows.single().draft.hold)
        checkMap(card, listOf(Seat(1)))
        val words = printPage(card, PrintAttributes.MediaSize.NA_LETTER)
        assertTrue("Still open: nobody has this job." in words)
        assertTrue("Seat 1. Stay where you start." in words)
        for (n in 2..5) assertTrue("Seat $n. No arrow from you in this one." in words)
        assertFalse("unused" in words)
        val close = printPage(card.copy(result = GoalResult.Uncertain), PrintAttributes.MediaSize.ISO_A4)
        assertTrue("The drawing did not settle it. Still open: nobody has this job." in close)
        assertTrue("Round recap" in words)
        assertFalse("locked at" in words)
        assertTrue(card.playerLines(content.world).all { it in words })
        // The coach may give the job to somebody who drew nothing. The assignment is separate from their arrow.
        val job = LastLine("Seat 2", "a drone", "before anyone goes in", "their alarm box is gone")
        val given = printPage(card.copy(line = job, result = GoalResult.Met), PrintAttributes.MediaSize.NA_LETTER)
        assertTrue("Seat 2. No answer. This is your job. Check the corner with a drone".lowercase() in given.lowercase())
        assertTrue("Seat 3. No change for you. No arrow from you in this one." in given)
        assertFalse("Seat 3. No change for you. No arrow from you in this one. Check" in given)
        val gone = content.habits.first { it.state == Habit.State.Dead }
        val old = printPage(card.copy(habit = gone, seenBefore = true), PrintAttributes.MediaSize.NA_LETTER)
        assertTrue("Still open: nobody has this job." in old)
        assertTrue("Skip this check unless you see it." in old)
        assertTrue("You saw this round before." in old)
    }
}
