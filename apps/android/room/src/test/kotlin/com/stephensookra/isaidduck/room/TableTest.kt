package com.stephensookra.isaidduck.room

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class TableTest {
    private fun table(record: SceneRecord, drafts: List<Draft>): Table {
        val arrows = drafts.mapIndexed { i, draft ->
            Shown.Arrow(seat(i + 1), draft, draft.thereAt(madeUp.constants.runSpeed), madeUp.world.nearestPlace(draft.path.last()))
        }
        val notes = Notes("", "", "", record.spot)
        return Table(madeUp, Shown("test", Kind.First, record.scene, notes, "", goals, arrows, readSpot(record, madeUp.constants, arrows, goals), madeUp.habit(record.habitId).ability))
    }

    @Test fun fiveSecondsOnEveryRouteAgreeWithTheFlatMap() {
        for (record in madeUp.scenes) for (place in madeUp.places.getValue(record.scene.id)) {
            val table = table(record, Seat.all.map { walk(record.scene, it, place.name, it.number.toDouble()) })
            assertEquals(5, table.ribbons.size)
            val picture = TableProjection(table, 320.0, 340.0, -0.2)
            for ((index, ribbon) in table.ribbons.withIndex()) {
                val draft = ribbon.arrow.draft
                assertEquals(ribbon.arrow.thereAt, ribbon.vertices.last().second, 1e-9)
                assertEquals(ribbon.arrow.seat, picture.hit(picture.labels[index].middle))
                for (second in listOf(0.0, 3.25, 6.5, 9.0, 18.0)) {
                    val distance = (second - draft.leaveAt) * madeUp.constants.runSpeed
                    val flat = draft.path.at(distance / draft.path.metres)
                    val dot = ribbon.at(second)
                    assertEquals(second, dot.second)
                    assertEquals(0.0, metres(flat, dot.point), 1e-8, "${record.scene.id} ${place.name} ${ribbon.arrow.seat} at $second")
                    val floor = picture.project(flat)
                    assertEquals(floor.x, picture.project(dot).x, 1e-8)
                    assertEquals(floor.y - second * picture.perSecond, picture.project(dot).y, 1e-8)
                }
            }
        }
    }

    @Test fun anAbilityThatCoversTheSpotIsSaidInWords() {
        val record = madeUp.scenes.first()
        val near = record.spot.first()
        fun said(draft: Draft) = table(record, listOf(draft)).let { it to TableWords.ability(it.ribbons.single()) }

        val (covered, words) = said(stayOn(near, "Drone"))
        assertEquals(covered.start, covered.covered)
        assertEquals("Uses drone at 0 s. That covers the spot when the first attacker goes in.", words)

        val late = Draft(listOf(near), leaveAt = covered.start + 1, stamp = Stamp("Drone", 0.0))
        assertEquals("Uses drone at ${TableWords.seconds(covered.start + 1)}.", said(late).second)

        val corner = listOf(Point(0.0, 0.0), Point(madeUp.world.size.w, 0.0), Point(0.0, madeUp.world.size.h), Point(madeUp.world.size.w, madeUp.world.size.h))
            .maxBy { p -> record.spot.minOf { metres(it, p) } }
        assertTrue(record.spot.minOf { metres(it, corner) } > madeUp.constants.abilityReach)
        val (open, far) = said(stayOn(corner, "Drone"))
        assertTrue(open.covered > open.start)
        assertEquals("Uses drone at 0 s.", far)
        assertEquals(null, said(stayOn(near)).second)
    }

    @Test fun webPracticeChoicesGiveTheSameWindowAndPost() {
        // web/e2e/table.spec.ts choices, evaluated with reader/ts/read.ts on each scene.
        val open = listOf(0.5932423151819926, 3.7682900555374914, 10.0, 10.0)
        for ((i, record) in madeUp.scenes.withIndex()) {
            val scene = record.scene
            val table = table(record, listOf(
                walk(scene, seat(1), "Back yard"), walk(scene, seat(2), "The corner", 6.0),
                walk(scene, seat(3), "Low road", 2.0), walk(scene, seat(4), "Middle gap", 4.0), stayOn(scene.dot(seat(5))),
            ))
            assertEquals(i == 1, table.result == GoalResult.Uncertain)
            assertEquals(open[i], table.covered - table.start, 1e-8)
            val view = TableProjection(table, 328.0, 264.0, -0.55, (table.start + table.covered) / 2)
            for (dot in view.dots) {
                val radius = if (view.dots.count { metres(it, dot) < 12 } > 1) 20.0 else 8.0
                assertTrue(view.labels.none { it.grow(radius).holds(dot) }, "A number covers a time marker")
            }
            assertEquals("Before they go in", table.status(0.0))
            assertEquals("Open", table.status(table.start))
            assertEquals(if (table.covered == table.limit) "After the check" else "Covered", table.status(table.covered))
            val post = table.ribbons.last()
            assertEquals(listOf(0.0, table.end), post.vertices.map { it.second })
            for (second in listOf(0.0, 3.25, 6.5, 9.0, 18.0)) assertEquals(Moment(scene.dot(seat(5)), second), post.at(second))
        }
    }

    @Test fun aLateFinishExtendsTheTableAndOnlyAnswersHaveRibbons() {
        val record = madeUp.scenes.first()
        val p = record.spot.middle
        val q = record.scene.dot(seat(1))
        val late = table(record, listOf(Draft(listOf(q, p), 18.0)))
        assertTrue(late.end > late.limit)
        assertEquals(late.end, late.ribbons.single().arrow.thereAt)
        val view = TableProjection(late, 300.0, 300.0, 0.0)
        assertEquals(seat(1), view.hit(view.project(q, 4.0)))
        assertEquals(1.4, TableProjection.turn(90.0))
        assertEquals(-1.4, TableProjection.turn(-90.0))
        assertEquals(view.project(q).x, view.project(q, late.end).x)
        assertTrue(view.project(q).y > view.project(q, late.end).y)
        assertEquals(late.start, table(record, listOf(stayOn(p))).covered)
        val pass = Draft(listOf(p, q))
        assertEquals(late.limit, table(record, listOf(pass)).covered)
        assertEquals(late.start, table(record, listOf(pass.copy(stamp = Stamp("Drone", 0.0)))).covered)
    }
}
