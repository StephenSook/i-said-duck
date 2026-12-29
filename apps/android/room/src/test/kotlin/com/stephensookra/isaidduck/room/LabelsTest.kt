package com.stephensookra.isaidduck.room

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class LabelsTest {
    private val map = Box(0.0, 0.0, 360.0, 246.0)

    private operator fun Box.contains(other: Box) = other.left >= left && other.top >= top && other.right <= right && other.bottom <= bottom

    @Test fun largeSetupLabelFitsEveryMap() {
        assertEquals(3, madeUp.examples.size)
        for (example in madeUp.examples) for (width in listOf(320.0, 390.0, 768.0, 1366.0)) {
            val unit = (width - 80) / example.world.size.w
            val bounds = Box(0.0, 0.0, width - 80, example.world.size.h * unit).grow(-4.0)
            for (round in example.scenes.take(2)) {
                val people = round.scene.players.map {
                    Box(it.x * unit - 26, it.y * unit - 17, it.x * unit + 26, it.y * unit + 17)
                }
                val ring = Box(round.spot.minOf { it.x }, round.spot.minOf { it.y },
                    round.spot.maxOf { it.x }, round.spot.maxOf { it.y }).let {
                    Box(it.left * unit, it.top * unit, it.right * unit, it.bottom * unit)
                }
                for ((w, h) in listOf(176.0 to 28.0, 340.0 to 46.0)) {
                    val box = spotLabel(ring, w, h, bounds, people)
                    assertTrue(box.width > 0)
                    assertTrue(box in bounds)
                    assertFalse(people.any(box::overlaps))
                }
            }
        }
    }

    @Test fun `five arrows to one place still get five labels that can be read`() {
        val word = Box(130.0, 113.0, 246.0, 133.0)
        val boxes = placeLabels(List(5) { Point(188.0, 91.0) }, 52.0, 24.0, map, avoiding = listOf(word))
        assertEquals(5, boxes.size)
        boxes.forEachIndexed { i, a ->
            assertTrue(a in map)
            (boxes.drop(i + 1) + word).forEach { b -> assertFalse(a.overlaps(b)) }
        }
    }

    @Test fun `a label moves off a line when there is room, and stays on the map`() {
        val line = (20..180 step 5).map { Point(it.toDouble(), 120.0) }
        val box = placeLabels(listOf(Point(180.0, 120.0)), 52.0, 24.0, map, trails = line).single()
        assertFalse(line.any(box::holds))
        val corners = listOf(Point(1.0, 1.0), Point(359.0, 1.0), Point(1.0, 245.0), Point(359.0, 245.0))
        placeLabels(corners, 52.0, 24.0, map).forEach { assertTrue(it in map) }
    }

    /** Very large text on a phone: every round, with all five arrows ending at the same place. */
    @Test fun `very large labels cover no person and no other label`() {
        val unit = 338 / madeUp.world.size.w
        val phone = Box(0.0, 0.0, 338.0, madeUp.world.size.h * unit)
        fun at(p: Point) = Point(p.x * unit, p.y * unit)
        for (scene in madeUp.scenes.map { it.scene }) {
            val people = scene.players.map { at(it.at) }.map { Box(it.x - 16, it.y - 16, it.x + 16, it.y + 16) }
            for (place in madeUp.places.getValue(scene.id)) {
                val walks = Seat.all.map(place.routeFrom::getValue)
                val trails = walks.flatMap { walk -> (0..40).map { at(walk.at(it / 40.0)) } }
                val boxes = placeLabels(walks.map { at(it.last()) }, 71.0, 29.0, phone, people, trails)
                boxes.forEachIndexed { i, a ->
                    assertTrue(a in phone)
                    (people + boxes.drop(i + 1)).forEach { b -> assertFalse(a.overlaps(b), "${scene.id}, ${place.name}, seat ${i + 1}") }
                }
            }
        }
    }
}
