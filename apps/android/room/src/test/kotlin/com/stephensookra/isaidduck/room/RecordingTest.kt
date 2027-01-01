package com.stephensookra.isaidduck.room

import kotlinx.serialization.json.*
import kotlin.test.*

class RecordingTest {
    private val index = """
        [{"madeUp":true,"group":"Group 1","people":5,"consent":"2030-01-02","scene":0,"kind":"first",
          "wording":"Somebody clear the alarm box before we go in.","recordedOn":"2030-01-02","sawRoundBefore":false}]
    """
    private val rows = "[" + shared("recorded-session.json") + "]"

    @Test fun missingReleaseKeepsOriginalAnswerIndex() {
        val extra = index.replace("\"scene\":0", "\"scene\":" + madeUp.scenes.size)
        val headers = extra.replace("Group 1", "Group 2").substringBeforeLast("]") + "," + index.substringAfter("[")
        val answers = rows.replace("Group 1", "Group 2").dropLast(1) + "," + rows.drop(1)
        val run = Recording.list(madeUp, headers).single()
        assertEquals(2, run.play(answers, null).rounds.size)
    }

    @Test fun releasedRecording() {
        val record = madeUp.scenes.first()
        val walks = madeUp.places.getValue(record.scene.id)
        val scene = record.copy(scene = record.scene.copy(id = "released"), similarId = "released", habitId = "released-habit")
        val habit = madeUp.habit(record.habitId).copy(id = scene.habitId)
        val file = """
            {"madeUp":true,"scenes":[${Json.encodeToString(scene)}],"habits":[${Json.encodeToString(habit)}],
             "places":{"released":${Json.encodeToString(walks)}}}
        """
        val position = madeUp.scenes.size
        val later = """"later":[{"madeUp":true,"scene":$position,"kind":"new-words","wording":"Clear the box now.","recordedOn":"2030-01-03","sawRoundBefore":true}]"""
        val header = index.replace("\"scene\":0", "\"scene\":$position,$later")
        val answers = rows.replace("\"scene\": 0", "\"scene\": $position")
        val run = Recording.list(madeUp, header, file).single()
        assertEquals(walks, run.places)
        assertEquals(listOf("released", "released"), run.play(answers, null).rounds.map { it.shown.scene.id })
        val retryOnly = index.replace("\"scene\":0", "\"scene\":0,$later")
        val mixed = retryOnly.substringBeforeLast("]") + "," + index.substringAfter("[")
        val retry = answers.replaceFirst("\"scene\": $position", "\"scene\": 0")
        val both = retry.dropLast(1) + "," + rows.drop(1)
        val first = Recording.list(madeUp, mixed, file).first()
        assertEquals(listOf(record.scene.id, "released"), first.play(both, null).rounds.map { it.shown.scene.id })
        for (bad in listOf("[", file.replace("true", "false"), file.replace("players", "missing"))) {
            val other = Recording.list(madeUp, mixed, bad).single()
            assertEquals(record.scene, other.round.scene)
            assertEquals(2, other.play(both, null).rounds.size)
        }
    }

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

    @Test fun drawingPausesOpenToo() {
        val run = Recording.list(madeUp, index).single()
        val timed = rows.replace("\"leaveAt\":", "\"strokeMs\":[0,120],\"leaveAt\":")
        assertTrue(timed != rows)
        assertEquals(run.play(rows, null), run.play(timed, null))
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
