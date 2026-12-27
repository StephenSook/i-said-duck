package com.stephensookra.isaidduck.room

import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals

class TableWordsTest {
    @Test fun tableWordsMatchTheWebsite() = with(TableWords) {
        val practice = repo.resolve("web/src/table/Practice.tsx").readText()
        for (words in listOf(TITLE, OPEN, GUIDE, ALL)) assertContains(practice, words)
        val page = repo.resolve("web/src/table/TableView.tsx").readText()
        val table = Table(madeUp, Room(madeUp).sealed().lock(1).shown().revealed.now)
        for (words in listOf(LEFT, RIGHT, MISSING, UNSURE)) assertContains(page, words)
        val rule = repo.resolve("web/src/table/model.ts").readText()
        for (words in listOf(table.status(0.0), table.status(table.limit), "Open", "Covered")) assertContains(rule, "'$words'")
        assertEquals("3.4 s", seconds(3.403))
        assertEquals("10 s", seconds(10.0))
        for (name in listOf("The corner", "Back yard")) {
            val sample = Table(madeUp, Room(madeUp).sealed().lock(2, name).shown().revealed.now)
            val sentence = window(sample).replace(seconds(sample.start), "\${seconds(start)}")
                .replace(seconds(sample.covered - sample.start), "\${seconds(open)}")
            assertContains(page, sentence)
        }
    }
}
