package com.stephensookra.isaidduck.room

import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class WordsTest {
    @Test fun `a count never goes out without its dates`() {
        val habit = madeUp.habits.first()
        assertEquals("30 of 50 rounds", habit.early.share)
        assertEquals("Jan 10, 2030 to Apr 10, 2030", habit.early.dates)
        assertEquals("1 of 1 round", Count(1, 1, "2030-01-10", "2030-01-10").share)
        val sent = View.Finished(LastLine(leftOpen = true), habit, GoalResult.Missed).shareText
        for (part in listOf("30 of 50 rounds, Jan 10, 2030 to Apr 10, 2030", "12 of 20 rounds, May 10, 2030 to Jun 10, 2030", "made up")) assertContains(sent, part)
    }

    @Test fun `arrows are listed with where they end and when`() {
        val now = Room(madeUp).sealed().lock(2, leaveAt = 2.0).lock(1, "The corner", stamp = Stamp("Drone", 1.0)).shown().revealed.now
        assertEquals(listOf(1, 2), now.arrows.map { it.seat.number })
        assertEquals(listOf("The corner", "Long gate"), now.arrows.map { it.endsNear })
        val run = madeUp.places.getValue("pond-1").first { it.name == "Long gate" }.routeFrom.getValue(seat(2)).metres / 5.4
        assertEquals(2 + run, now.arrows[1].thereAt, 0.001)
        assertEquals("Seat 1 leaves at 0 seconds and ends near The corner at ${now.arrows[0].thereAt.whole} seconds, with a drone.", now.arrows[0].spoken)
        assertTrue(now.spoken.startsWith("2 arrows. Seat 1 leaves"))
        assertTrue(now.spoken.endsWith("No answer from seat 3, seat 4, seat 5."))
    }

    @Test fun `somebody who stays is not said to leave`() {
        val room = Room(madeUp).sealed()
        val dot = room.drawing.scene.dot(seat(1))
        fun said(ability: String?) = room.after(Role.Player(seat(1)), ClientMsg.Lock(room.roundId, stayOn(dot, ability))).shown().revealed.now.arrows.single().spoken
        assertEquals("Seat 1 stays put.", said(null))
        assertEquals("Seat 1 stays put, with a smoke.", said("Smoke"))
    }

    @Test fun `new words are the ones that were not there`() {
        assertEquals(listOf("Seat", "2", "clears"), newWords("Seat 2 clears the box.", since = "Somebody clear the box."))
        assertEquals(emptyList(), newWords("somebody CLEAR the box", since = "Somebody clear the box."))
    }

    @Test fun `the line about the old notes follows the state`() {
        assertEquals(
            listOf(
                "The Geese still set the alarm box from this spot.",
                "The Swans mostly stopped setting the alarm box from this spot.",
                "Too few rounds to say if The Geese still do this.",
            ),
            madeUp.habits.map { it.stillTrue },
        )
    }

    @Test fun `the Riot notice is the website's, word for word`() {
        val notice = riotNotice(repo.resolve("NOTICE.md").readText())!!
        assertContains(repo.resolve("web/src/ui/Shell.tsx").readText(), ">$notice</p>")
        assertNull(riotNotice("nothing here"))
    }

    /** These sentences live in the website's code, not in a shared file. This catches a drift. */
    @Test fun `our sentences match the website`() {
        val page = repo.resolve("web/src/ui/CoachForms.tsx").readText()
        // The website fills in the ability. Every round in the app is about the alarm box.
        fun filled(text: String, name: String) = text.replace("alarm box", "\${$name}").also { assertTrue(it != text) }
        assertContains(repo.resolve("web/src/ui/Sentence.tsx").readText(), "`${filled(Sentences.FIRST, "ability.toLowerCase()")}`")
        for ((say, text) in Sentences.rewords) assertContains(page, "say: '$say', text: `${filled(text, "thing")}`")
        assertContains(repo.resolve("web/src/ground.ts").readText(), "ABILITIES = [${Sentences.abilities.joinToString { "'$it'" }}]")
        val pad = repo.resolve("web/src/draw/DrawPad.tsx").readText()
        for (said in listOf(Sentences.behindAWall.toList().joinToString(" "), Sentences.STAY, Sentences.STAYING)) assertContains(pad, "'$said'")
        assertContains(repo.resolve("web/src/table/TableView.tsx").readText(), ">${Sentences.STAYS}<")
        val words = repo.resolve("web/src/ui/words.ts").readText()
        for (goal in Goal.entries) assertContains(words, "say: '${goal.say}'")
    }

    /** Every reason a drawing is refused, read out of the website's file. A new or changed one there fails here. */
    @Test fun `a refused drawing says what the website says`() {
        val line = Regex("^ *'?([a-z-]+)'?: \\['(.+)', '(.+)'],$", RegexOption.MULTILINE)
        val website = line.findAll(repo.resolve("web/src/draw/faults.ts").readText()).associate { it.destructured.let { (name, why, fix) -> name to "$why $fix" } }
        assertEquals(website, DrawingFault.entries.associate { it.name.replace(Regex("(?<=.)[A-Z]"), "-$0").lowercase() to "${it.why} ${it.fix}" })
    }

    /** The repo's own word check does not read Kotlin, so this one does. */
    @Test fun `no banned dash, quote or claim in the app`() {
        val dashes = Regex("[\u2013\u2014\u2018\u2019\u201c\u201d]")
        val claims = Regex("""\b(scouting tool|prov${"ed"}|was wr${"ong"}|was${"ted"}|land${"ed"}|hea${"rd"}|impro${"ved"})\b""", RegexOption.IGNORE_CASE)
        assertTrue(dashes.containsMatchIn("the plan \u2014 here") && claims.containsMatchIn("it lan" + "ded"))
        val files = repo.resolve("apps/android").walk().onEnter { it.name !in setOf("build", ".gradle", ".kotlin") }
            .filter { it.extension in setOf("kt", "kts", "xml", "toml", "py", "pro") }.toList()
        assertTrue(files.size >= 15, "only ${files.size} files read, so this check says nothing")
        for (file in files) file.readLines().forEachIndexed { i, line ->
            assertFalse(dashes.containsMatchIn(line), "${file.name}:${i + 1} banned dash or curly quote")
            assertFalse(claims.containsMatchIn(line) && "Regex(" !in line, "${file.name}:${i + 1} claims too much: $line")
        }
    }

    @Test
    fun `a sentence with words taken out or moved is not called the same`() {
        val first = "Somebody clear the box."
        assertEquals("No new words. This is the same sentence.", whatChanged("somebody clear the box", first))
        assertEquals("No new words, but the sentence is different.", whatChanged("Clear the box.", first))
        assertEquals("No new words, but the sentence is different.", whatChanged("Clear the box somebody.", first))
        assertEquals("New words: One", whatChanged("One clear the box.", first))
    }
}
