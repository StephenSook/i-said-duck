package com.stephensookra.isaidduck.room

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DrawingTest {
    // A 20 by 20 room with one wall in the middle, from x 8 to 12, top to y 15.
    private val room = World(true, "Test", World.Size(20.0, 20.0), listOf(listOf(Point(8.0, 0.0), Point(12.0, 0.0), Point(12.0, 15.0), Point(8.0, 15.0))), emptyList())
    private val dot = Point(2.0, 10.0)
    private val limits = Limits(madeUp.constants, roundEndsAt = 18.0)

    @Test fun `a wall stops a line through it and a line into it`() {
        assertTrue(room.blocks(Point(2.0, 5.0), Point(18.0, 5.0)))
        assertTrue(room.blocks(Point(2.0, 5.0), Point(10.0, 5.0)))
        assertFalse(room.blocks(Point(2.0, 18.0), Point(18.0, 18.0)))
        assertFalse(room.blocks(Point(2.0, 2.0), Point(6.0, 12.0)))
    }

    @Test fun `a drag into a wall stops at it, and goes on once the way is clear`() {
        var stroke = Stroke(listOf(dot)).begin(dot, room)
        for (x in 3..18) stroke = stroke.move(Point(x.toDouble(), 10.0), room)
        assertEquals(Point(7.0, 10.0), stroke.path.last())
        assertTrue(stroke.touchedWall)
        for (y in 11..18) stroke = stroke.move(Point(7.0, y.toDouble()), room)
        stroke = stroke.move(Point(18.0, 18.0), room)
        assertEquals(Point(18.0, 18.0), stroke.path.last())
        assertFalse(stroke.touchedWall)
        stroke.path.zipWithNext().forEach { (a, b) -> assertFalse(room.blocks(a, b)) }
    }

    @Test fun `a tap walks straight there unless a wall is in the way`() {
        assertEquals(listOf(dot, Point(3.0, 18.0)), Stroke(listOf(dot)).begin(Point(3.0, 18.0), room).path)
        val blocked = Stroke(listOf(dot)).begin(Point(18.0, 10.0), room)
        assertEquals(listOf(dot), blocked.path)
        assertTrue(blocked.touchedWall)
    }

    @Test fun `a new drag starts again from the dot, and a line never leaves the map`() {
        val drawn = Stroke(listOf(dot)).begin(dot, room).move(Point(5.0, 10.0), room)
        assertEquals(listOf(dot), drawn.begin(Point(2.5, 10.0), room).path)
        assertEquals(listOf(dot), Stroke(listOf(dot)).begin(dot, room).move(Point(-5.0, 10.0), room).path)
    }

    @Test fun `length and points along a path`() {
        val path = listOf(Point(0.0, 0.0), Point(3.0, 4.0), Point(3.0, 9.0))
        assertEquals(10.0, path.metres)
        assertEquals(Point(0.0, 0.0), path.at(0.0))
        assertEquals(Point(3.0, 6.5), path.at(0.75))
        assertEquals(Point(3.0, 9.0), path.at(1.0))
        assertEquals(listOf(Point(0.0, 0.0), Point(3.0, 4.0), Point(3.0, 6.5)), path.upTo(0.75))
    }

    @Test fun `the drawing checks agree with the website at each edge`() {
        fun check(vararg path: Point, leaveAt: Double = 0.0) = faultIn(Draft(path.toList(), leaveAt), limits)
        val a = Point(0.0, 0.0)
        assertEquals(DrawingFault.Empty, check())
        assertEquals(DrawingFault.TooShort, check(a))
        assertEquals(DrawingFault.TooShort, check(a, Point(0.99, 0.0)))
        assertEquals(null, check(a, Point(1.0, 0.0)))
        // Nobody can run further than 6.75 metres a second for the time that is left.
        assertEquals(null, check(a, Point(6.75 * 2, 0.0), leaveAt = 16.0))
        assertEquals(DrawingFault.TooFar, check(a, Point(6.75 * 2 + 0.01, 0.0), leaveAt = 16.0))
        assertEquals(DrawingFault.Empty, check(a, Point(5.0, 0.0), leaveAt = 18.1))
        assertEquals(DrawingFault.Empty, check(a, Point(Double.NaN, 0.0)))
        // A scribble turns a lot and stays in one place. Five straight laps do only one of the two.
        assertEquals(null, check(*Array(6) { Point(if (it % 2 == 0) 0.0 else 10.0, 0.0) }))
        val circle = (0..72).map { Point(kotlin.math.cos(it * 0.3) * 2, kotlin.math.sin(it * 0.3) * 2) }
        assertEquals(DrawingFault.Scribble, check(*circle.toTypedArray()))
        assertEquals(null, check(*circle.take(20).toTypedArray()))
    }

    /** The hold cases of reader/ts/read.test.ts. */
    @Test fun `staying is always allowed, and it is one dot at second 0`() {
        val stay = stayOn(dot, "Smoke")
        assertEquals(Draft(listOf(dot), leaveAt = 0.0, stamp = Stamp("Smoke", 0.0), hold = true), stay)
        assertEquals(null, stayOn(dot).stamp)
        assertEquals(null, faultIn(stay, limits))
        assertEquals(null, faultIn(stay, limits.copy(roundEndsAt = 0.0)))
        assertEquals(DrawingFault.Empty, faultIn(stay.copy(leaveAt = 1.0), limits))
        assertEquals(DrawingFault.Empty, faultIn(stay.copy(path = listOf(dot, Point(5.0, 10.0))), limits))
        assertEquals(DrawingFault.Empty, faultIn(stay.copy(path = emptyList()), limits))
        assertEquals(DrawingFault.TooShort, faultIn(stay.copy(hold = false), limits))
    }

    @Test fun `an arrowhead ends where the path ends, and the line stops under it`() {
        val path = listOf(Point(2.0, 10.0), Point(12.0, 10.0), Point(12.1, 10.1))
        val (tip, left, right) = path.arrowhead(1.5)
        assertEquals(path.last(), tip)
        for (corner in listOf(left, right)) assertTrue(corner.x < tip.x - 2)
        assertTrue(metres(path.shortBy(1.5).last(), tip) in 1.4..1.6)
        assertEquals(1, path.shortBy(50.0).size)
        assertEquals(setOf(Point(3.0, 3.0)), listOf(Point(3.0, 3.0)).arrowhead(1.5).toSet())
    }
}
