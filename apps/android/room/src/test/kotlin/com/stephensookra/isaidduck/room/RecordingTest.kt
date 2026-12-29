package com.stephensookra.isaidduck.room

import kotlinx.serialization.json.*
import kotlin.test.*

class RecordingTest {
    private val index = """
        [{"madeUp":true,"group":"Group 1","people":5,"consent":"2030-01-02","scene":0,"kind":"first",
          "wording":"Somebody clear the alarm box before we go in.","recordedOn":"2030-01-02","sawRoundBefore":false}]
    """
    private val rows = "[" + shared("recorded-session.json") + "]"

    @Test fun sharedSession() {
        assertTrue(Recording.list(madeUp, repo.resolve("web/src/source/recordings.json").readText()).isEmpty())
        val run = Recording.list(madeUp, index).single()
        val skip = run.play(rows, null)
        val draft = walk(run.round.scene, Seat(1), "Long gate")
        val result = run.play(rows, draft)
        assertNull(skip.mine)
        assertEquals(draft, result.mine)
        assertEquals("Group 1. 5 people. 2 rounds.", result.heading)
        assertEquals(listOf("Recorded run, 5 people, Jan 2, 2030.", "Recorded run, 5 people, Jan 3, 2030."), result.rounds.map { it.label })
        assertEquals(listOf(Kind.First, Kind.NewWords), result.rounds.map { it.shown.kind })
        assertEquals(listOf(GoalResult.Met, GoalResult.Missed), result.rounds.map { it.shown.result })
        assertTrue(result.rounds.last().seen)
        assertEquals("New words: now", result.rounds.last().title)
        assertEquals("now", result.rounds.last().reasons.single().reason.word)
        assertEquals(skip.rounds.map { it.shown.arrows }, result.rounds.map { it.shown.arrows })
        assertTrue(result.rounds.all { part -> part.shown.arrows.map { it.seat } == Seat.all })
        assertContains(result.rounds.last().shown.goalLine, Sentences.LEFT_OPEN)
    }

    @Test fun onlyTheRetryHasAChoice() {
        val run = Recording.list(madeUp, index).single()
        fun replay(feel: String) = run.play(rows.replace("\"basis\":", "\"feel\":\"$feel\",\"basis\":"), null).rounds
        val rounds = replay("guessing")
        assertNull(rounds.first().shown.details.feelLine)
        val last = rounds.last().shown
        val line = "1 of 5 was guessing. 4 did not say."
        assertEquals(line, last.details.feelLine)
        val counted = rows.replace("\"reasons\":", "\"feelCount\":{\"sure\":0,\"guessing\":1},\"reasons\":")
        assertEquals(line, run.play(counted, null).rounds.last().shown.details.feelLine)
        assertTrue(rounds.last().reasons.all { it.reason.feel == null })
        val card = View.Finished(LastLine(leftOpen = true), madeUp.habits.first(), last.result, last)
        assertContains(card.shareText, line)
        assertNull(replay("maybe").last().shown.details.feelLine)
    }

    @Test fun comparisonIncludesRepeat() {
        val run = Recording.list(madeUp, index).single()
        val session = Json.parseToJsonElement(rows).jsonArray.single().jsonObject
        val rounds = session.getValue("rounds").jsonArray
        val retry = rounds.first().jsonObject + ("kind" to JsonPrimitive("same-words"))
        val parts = JsonArray(listOf(rounds.first(), JsonObject(retry), rounds.last()))
        val result = run.play(JsonArray(listOf(JsonObject(session + ("rounds" to parts)))).toString(), null)
        assertContains(assertNotNull(result.comparison), " Same words again: nobody spent anything here. After:")
    }

    @Test fun sameWordsThenMissingSeat() {
        val run = Recording.list(madeUp, index).single()
        val session = Json.parseToJsonElement(rows).jsonArray.single().jsonObject
        val rounds = session.getValue("rounds").jsonArray
        val retry = rounds.last().jsonObject + ("kind" to JsonPrimitive("same-words"))
        fun withRetry(last: Map<String, JsonElement>): String {
            val parts = JsonArray(rounds + JsonObject(last))
            return JsonArray(listOf(JsonObject(session + ("rounds" to parts)))).toString()
        }
        val result = run.play(withRetry(retry), null)
        assertEquals(listOf("First words", "New words: now", "Same words again"), result.rounds.map { it.title })
        assertFalse("Same words again:" in assertNotNull(result.comparison))
        val partial = JsonArray(retry.getValue("answers").jsonArray.dropLast(1))
        assertFails { run.play(withRetry(retry + ("answers" to partial)), null) }
    }

    @Test fun brokenSession() {
        val run = Recording.list(madeUp, index).single()
        for (bad in listOf(index.replace("Group 1", ""), index.replace("2030-01-02", "2030-04-31"),
            index.replace("\"people\":5", "\"people\":4"))) {
            assertFails { Recording.list(madeUp, bad) }
        }
        for (bad in listOf("[", "[]", rows.replace("2030-01-03", "2030-02-30"),
            rows.replace("new-words", "same-words"), rows.replace("Clear the box now.", "Go."),
            rows.replace("\"x\": 6,", "\"x\": 99,"),
            rows.replace("Group 1", "Group 2"), rows.replace("\"seat\": 5", "\"seat\": 4"),
            rows.replace("\"madeUp\": true", "\"madeUp\": false"),
            rows.replace("\"scene\": 0", "\"scene\": 99"), rows.replace("clear-with-ability", "other"))) {
            assertFails { run.play(bad, null) }
        }
    }
}
