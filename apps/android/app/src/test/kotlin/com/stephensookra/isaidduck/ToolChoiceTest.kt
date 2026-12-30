package com.stephensookra.isaidduck

import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.nearby.ToolSetting
import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test

class ToolChoiceTest {
    // madeUp: true
    private val dot = Point(70.0, 20.0)
    private val past = Stroke(listOf(dot, Point(32.9, 20.0)))
    private val other = Stroke(listOf(dot, Point(30.0, 20.0)))
    private fun reopen(sketch: Sketch) = Json.decodeFromString<Sketch>(Json.encodeToString(sketch))

    @Test fun aChoiceSurvivesANewPath() {
        for (at in listOf(0.0, 0.65, 0.8, 1.0)) {
            val picked = Sketch(past, ability = "Drone", useAt = at)
            assertEquals(at, reopen(picked).walk(other).draft(dot).stamp?.at)
        }
        assertNull(reopen(Sketch(past, ability = "Drone")).useAt)
        assertNull(savedSketch(draftText(stayOn(dot, "Drone"))).useAt)
    }

    @Test fun nearbyKeepsTheChoiceSeparateFromTheStamp() {
        val text = draftText(Draft(past.path, stamp = Stamp("Drone", 30.0 / 37.1)))
        assertNull(savedSketch(text, ToolSetting("made-up", null)).useAt)
        assertEquals(1.0, savedSketch(text, ToolSetting("made-up", 1.0)).useAt)
        assertEquals(0.5, savedSketch(draftText(Draft(past.path, stamp = Stamp("Drone", 0.5)))).useAt)
    }

    @Test fun oldDrawing() {
        val old = Json.decodeFromString<Sketch>("""{"ability":"Drone","useAt":0.5,"stroke":{"path":[{"x":70,"y":20},{"x":32.9,"y":20}]}}""")
        assertEquals(past, old.stroke)
        assertEquals(0.5, old.walk(other).draft(dot).stamp?.at)
        assertNull(Json.decodeFromString<Sketch>("""{"useAt":1.0}""").useAt)
        assertNull(Json.decodeFromString<Sketch>("""{"leaveAt":1}""").useAt)
    }
}
