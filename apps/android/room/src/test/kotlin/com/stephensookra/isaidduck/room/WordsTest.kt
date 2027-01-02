package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.math.roundToInt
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
        for (part in listOf("30 of 50 rounds, Jan 10, 2030 to Apr 10, 2030", "12 of 20 rounds, May 10, 2030 to Jun 10, 2030", "Made-up teams, map and counts.")) assertContains(sent, part)
    }

    @Test fun `arrows are listed with where they end and when`() {
        val now = Room(madeUp).sealed().lock(2, leaveAt = 2.0).lock(1, "The corner", stamp = Stamp("Drone", 1.0)).shown().revealed.now
        assertEquals(listOf(1, 2), now.arrows.map { it.seat.number })
        assertEquals(listOf("The corner", "Long gate"), now.arrows.map { it.endsNear })
        val run = madeUp.places.getValue("pond-1").first { it.name == "Long gate" }.routeFrom.getValue(seat(2)).metres / 5.4
        assertEquals(2 + run, now.arrows[1].thereAt, 0.001)
        assertEquals("Seat 1 leaves at 0 seconds and ends near The corner at ${now.arrows[0].thereAt.whole} seconds, with a drone.", now.arrows[0].spoken)
        val shorter = now.arrows.first().copy(headAt = 0.0)
        assertTrue(shorter.thereAt > 1)
        assertEquals(now.arrows.first().spoken, shorter.spoken)
        assertTrue(now.spoken.startsWith("2 arrows. Seat 1 leaves"))
        assertTrue(now.spoken.endsWith("Seats 3, 4 and 5: no answer."))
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
                "Not clear. They do it less than before, but not rarely.",
            ),
            madeUp.habits.map { it.stillTrue },
        )
    }

    // The website's words and its numbers, so a phone never blames the number of rounds when there are enough.
    @Test fun `a habit that is not clear says why`() {
        val often = "Not clear. They still do it often, but less than twice as often as other teams."
        val less = "Not clear. They do it less than before, but not rarely."
        val habit = madeUp.habits[2]
        for ((count, words) in listOf((4 to 9) to "Too few rounds to say if The Geese still do this.", (4 to 10) to often, (3 to 10) to less, (40 to 100) to often, (39 to 100) to less)) {
            val later = habit.later.copy(hits = count.first, rounds = count.second, series = null)
            assertEquals(words, habit.copy(later = later).stillTrue, "$count")
        }
        val web = repo.resolve("web/src/ui/habitLine.ts").readText()
        assertContains(web, often)
        assertContains(web, less)
        val rule = repo.resolve("web/src/habits/rule.ts").readText()
        assertContains(rule, "LATER_ROUNDS = 10\n")
        assertContains(rule, "OFTEN = 40\n")
    }

    @Test fun `the Riot notice is the website's, word for word`() {
        val notice = riotNotice(repo.resolve("NOTICE.md").readText())!!
        assertContains(repo.resolve("web/src/ui/Shell.tsx").readText(), ">$notice</p>")
        assertNull(riotNotice("nothing here"))
    }

    @Serializable private data class Examples(
        val madeUp: Boolean, val first: String, val abilities: List<String>, val intro: String,
        val rule: String, val header: String, val estimate: String, val counts: List<String>,
        val states: Map<String, String>, val anyClear: AnyClear, val rounds: List<Case>,
    )
    @Serializable private data class AnyClear(val seats: List<Seat>, val title: String, val count: String)
    @Serializable private data class Case(
        val name: String, val moves: List<Move>, val goals: List<Int>, val wording: String? = null, val expected: Expected,
    )
    @Serializable private data class Move(
        val seat: Seat, val place: String? = null, val path: List<Point>? = null,
        val ability: String? = null, val leave: Double = 0.0, val level: Int = 0,
    )
    @Serializable private data class Expected(
        val who: List<String>, val `when`: String?, val initial: String, val title: String, val count: String? = null,
        val request: String, val live: String, val times: List<Int>, val plans: List<Row>, val ring: String? = null,
    )
    @Serializable private data class Row(val seats: List<Seat>, val place: String, val time: String, val detail: String)

    @Test fun ourSentencesMatchTheWebsite() {
        val cases = Json.decodeFromString<Examples>(shared("phone-rounds.json"))
        assertTrue(cases.madeUp && cases.rounds.isNotEmpty())
        assertEquals(cases.first, Sentences.FIRST)
        assertEquals(cases.abilities, Sentences.abilities)
        val record = madeUp.scenes.first()
        val habit = madeUp.habit(record.habitId)
        val card = View.Finished(LastLine(leftOpen = true), habit, GoalResult.Missed)
        for (count in cases.counts) assertContains(card.shareText, count)
        assertEquals(cases.intro, Sentences.INTRO)
        assertEquals(cases.rule, Sentences.RULE)
        assertContains(Sentences.RULE, "Everyone who stays put counts as one plan.")
        assertEquals(cases.header, Sentences.HEADER)
        assertEquals(cases.states, Sentences.seatState)
        assertEquals(cases.estimate, habit.estimate)
        val live = cases.anyClear
        val solo = live.seats.fold(Room(madeUp).sealed()) { room, seat ->
            room.lock(seat.number, "The corner", stamp = Stamp("Drone", 1.0))
        }.shown().revealed.now.details
        assertEquals(live.count, solo.title)
        val any = solo.copy(result = GoalResult.Met, goalsMet = listOf(true), clearOne = listOf(false))
        assertEquals(live.title, any.title)
        assertEquals(live.count, any.countLine)
        for (row in cases.rounds) {
            val arrows = row.moves.map { m ->
                val draft = when {
                    m.path != null -> Draft(m.path)
                    m.place == Sentences.STAY -> stayOn(record.scene.dot(m.seat))
                    else -> walk(record.scene, m.seat, requireNotNull(m.place), m.leave, m.ability?.let { Stamp(it, 1.0) })
                }
                madeUp.arrow(m.seat, draft.copy(endLevel = m.level))
            }
            val goals = row.goals.map { Goal.entries[it] }
            val shown = Shown(row.name, Kind.First, record.scene, Notes("", "", "", record.spot),
                row.wording ?: cases.first, goals, arrows, readSpot(record, madeUp.constants, arrows, goals), madeUp)
            val facts = shown.details
            val want = row.expected
            want.ring?.let {
                assertEquals(it, facts.spotWord)
                assertContains(facts.spoken, it)
            }
            assertEquals(want.title, facts.title, row.name)
            assertEquals(want.count, facts.countLine, row.name)
            assertEquals(want.initial, shown.rewords.initial, row.name)
            assertEquals(want.who, shown.rewords.who.map { it.words }, row.name)
            assertEquals(want.`when`, shown.rewords.whenWords, row.name)
            assertEquals(want.request, facts.requestLine(true), row.name)
            assertEquals(want.live, facts.requestLine(false), row.name)
            assertEquals(want.times, facts.arrows.map { it.headAt.roundToInt() }, row.name)
            assertEquals(want.plans, facts.plans.map { Row(it.seats, it.place, it.time, it.detail) }, row.name)
        }
    }

    @Test fun `drawing and goal labels match the website`() {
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
