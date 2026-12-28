package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.*

class PhoneChangeTest {
    @Serializable private data class Attempt(val moves: List<String>, val goals: List<String> = listOf("clear-with-ability"), val close: String? = null)
    @Serializable private data class Change(val before: String, val after: String, val line: String, val control: String? = null)
    @Serializable private data class Changes(
        val madeUp: Boolean, val scene: String, val moves: Map<String, Draft>,
        val rounds: Map<String, Attempt>, val changes: List<Change>,
    )

    @Test fun sharedChanges() {
        val sample = Json.decodeFromString<Changes>(shared("phone-change.json"))
        assertTrue(sample.madeUp && sample.changes.isNotEmpty() && sample.rounds.values.any { it.close != null })
        val choices = mapOf("ignore" to Goal.Ignore, "go-around" to Goal.GoAround, "clear-with-ability" to Goal.OneClears)
        val rounds = sample.rounds.mapValues { (name, row) ->
            val answers = row.moves.mapIndexedNotNull { i, move ->
                if (move == "empty") null else Answer(Seat(i + 1), sample.moves.getValue(move))
            }
            val facts = madeUp.shown(name, sample.scene, "Check it.", Kind.First, row.goals.map { choices.getValue(it) }, answers).details
            assertEquals(row.close, facts.closeCall, name)
            if (row.close != null) assertEquals(row.close + " So we do not score it.", facts.goalLine)
            facts
        }
        for (row in sample.changes) {
            assertEquals(row.line, jobChange(rounds.getValue(row.before), rounds.getValue(row.after), row.control?.let { rounds.getValue(it) }))
        }
    }
}
