package com.stephensookra.isaidduck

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
                assertFalse(game.busy)
                assertTrue(game.coach is View.Writing)
                assertTrue(game.open.isEmpty())
            }
        }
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
