package com.stephensookra.isaidduck.room

import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals

class TableWordsTest {
    @Test fun aPlaceNineMetresAwayIsNotNear() {
        val run = Table(madeUp, Room(madeUp).sealed().lock(1).shown().revealed.now).ribbons.single()
        val end = run.arrow.draft.path.last()
        fun at(distance: Double): String {
            val place = Place("Gate", end.copy(x = end.x + distance))
            return TableWords.position(madeUp.world.copy(places = listOf(place)), run, run.arrow.thereAt + 1)
        }
        assertEquals("Stopped near Gate", at(8.9))
        assertEquals("Stopped on open ground", at(9.0))
    }

    @Test fun tableWordsMatchTheWebsite() = with(TableWords) {
        val practice = repo.resolve("web/src/table/Practice.tsx").readText()
        for (words in listOf(TITLE, OPEN, ALL)) assertContains(practice, words)
        val page = repo.resolve("web/src/table/TableView.tsx").readText()
        val table = Table(madeUp, Room(madeUp).sealed().lock(1).shown().revealed.now)
        for (words in listOf(GUIDE, LEFT, RIGHT, MISSING)) assertContains(page, words)
        assertContains(page, "{open === null ? spotResult(shown).line")
        assertContains(repo.resolve("web/src/reveal/say.ts").readText(), "reason ?? '$UNSURE'")
        val rule = repo.resolve("web/src/table/model.ts").readText()
        for (words in listOf(table.status(0.0), table.status(table.limit), "Open", "Covered")) assertContains(rule, "'$words'")
        assertEquals("3.4 s", seconds(3.403))
        assertEquals("10 s", seconds(10.0))
        for (name in listOf("The corner", "Back yard")) {
            val sample = Table(madeUp, Room(madeUp).sealed().lock(2, name).shown().revealed.now)
            val sentence = window(sample).replace(seconds(sample.start), "\${about(shown.scene)}\${seconds(start)}")
                .replace(seconds(sample.covered - sample.start), "\${seconds(open)}")
            assertContains(page, sentence)
        }
    }
}
