package com.stephensookra.isaidduck

import androidx.compose.runtime.saveable.SaverScope
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.*
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class RestoreTest : Hands<MainActivity>(MainActivity::class.java) {
    private val cases = Json.parseToJsonElement(requireNotNull(javaClass.getResource("/round.json")).readText()).jsonObject

    @Test fun invalidSavesReturnToWriting() {
        val saver = Game.saver(page.activity.bundled())
        val inputs = cases.getValue("restore").jsonObject.getValue("android").jsonArray
        for (input in inputs) {
            val text = input.jsonPrimitive.content
            val envelope = buildJsonObject { put("room", text) }.toString()
            for (saved in listOf(text, envelope)) {
                val game = requireNotNull(saver.restore(saved))
                runBlocking { game.readPending() }
                assertEquals("Could not read your saved round.", game.notices.line)
                game.notices.dismiss()
                assertNull(game.notices.line)
                assertFalse(game.busy)
                assertTrue(game.coach is View.Writing)
                assertTrue(game.open.isEmpty())
            }
        }
    }

    @Test fun wordsSurviveANewGameUntilSent() {
        val content = page.activity.bundled()
        val words = WordStore(page.activity)
        Game(content, words).editWords("Wait here.")
        val game = Game(content, words)
        assertEquals("Wait here.", game.desk.sentence)
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Wait here.", listOf(Goal.OneClears)) })
        assertNull(Game(content, words).desk.sentence)
    }

    @Test fun damagedSeatIsNotAnEmptySeat() {
        val prefs = page.activity.getSharedPreferences("live-seat", 0)
        assertTrue(prefs.edit().putString("seat", "broken").commit())
        val store = SeatStore(page.activity)
        assertNull(store.read())
        assertEquals("Could not restore your seat. You can type the seat code again.", store.notices.line)
        store.save(null)
        assertEquals("broken", prefs.getString("seat", null))
        store.notices.dismiss()
        assertFalse(prefs.contains("seat"))
    }

    @Test fun aBadDrawingKeepsTheRoundAndAnEncodingFailureIsVisible() {
        val content = page.activity.bundled()
        val saver = Game.saver(content)
        val scope = object : SaverScope { override fun canBeSaved(value: Any) = true }
        val game = Game(content)
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Go", listOf(Goal.OneClears)) })
        game.desk = Desk(sketch = Sketch(leaveAt = -1))
        val raw = requireNotNull(with(saver) { scope.save(game) })
        val restored = requireNotNull(saver.restore(raw))
        runBlocking { restored.readPending() }
        assertEquals(DRAWING_LOST, restored.notices.line)
        assertEquals(Sketch(), restored.desk.sketch)
        assertNotNull(restored.player)
        assertEquals(raw, with(saver) { scope.save(restored) })
        restored.notices.dismiss()
        assertNotEquals(raw, with(saver) { scope.save(restored) })
        game.desk = Desk(sketch = Sketch(useAt = Double.NaN))
        assertEquals(SAVE_FAILED, with(saver) { scope.save(game) })
        assertEquals(SAVE_FAILED, game.notices.line)
    }

    @Test fun untouchedSketchClearsTheCorner() {
        val content = page.activity.bundled()
        val a = cases.getValue("ability").jsonObject
        val scene = cases.getValue("scene").jsonPrimitive.content
        val seat = Seat(1)
        val path = content.places.getValue(scene).first { it.name == a.getValue("place").jsonPrimitive.content }.routeFrom.getValue(seat)
        val draft = Sketch(ability = a.getValue("ability").jsonPrimitive.content).walk(Stroke(path)).draft(path.first())
        assertEquals(a.getValue("at").jsonPrimitive.double, draft.stamp!!.at, 0.0)
        val game = Game(content)
        assertTrue(game.send(Role.Coach) { ClientMsg.Seal(it, "Go", listOf(Goal.OneClears)) })
        assertTrue(game.send(Role.Player(seat)) { ClientMsg.Lock(it, draft) })
        game.reveal()
        runBlocking { game.readPending() }
        assertFalse(game.busy)
        assertEquals(a.getValue("cleared").jsonPrimitive.boolean, (game.coach as View.Revealed).now.result == GoalResult.Met)
    }
}
