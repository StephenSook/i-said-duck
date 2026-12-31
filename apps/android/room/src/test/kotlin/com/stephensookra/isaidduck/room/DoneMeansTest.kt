package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.*

class DoneMeansTest {
    @Serializable private data class Row(
        val scene: String, val goals: List<String>, val moves: List<String>, val line: String, val map: String? = null,
    )
    @Serializable private data class Cases(val madeUp: Boolean, val cases: List<Row>)

    @Test fun sharedDoneMeans() {
        val file = repo.resolve("web/src/reveal/doneMeans.cases.json")
        val table = Json.decodeFromString<Cases>(file.readText())
        assertTrue(table.madeUp && table.cases.isNotEmpty())
        val choices = mapOf("clear-with-ability" to Goal.OneClears, "any" to Goal.OneClears,
            "ignore" to Goal.Ignore, "go-around" to Goal.GoAround)
        for (row in table.cases) {
            val content = madeUp.examples.single { row.scene in it.places }
            val record = content.record(row.scene)
            val answers = row.moves.mapIndexed { i, move ->
                val seat = Seat(i + 1)
                val draft = when (move) {
                    "stay" -> stayOn(record.scene.dot(seat))
                    "clear" -> walk(record.scene, seat, "The corner", stamp = Stamp("Drone", 1.0))
                    else -> walk(record.scene, seat, "Back yard")
                }
                Answer(seat, draft)
            }
            val shown = content.shown("practice", row.scene, "Check it.", Kind.First, row.goals.map { choices.getValue(it) }, answers)
            val world = when (row.map) {
                "Other" -> content.world.copy(name = "Other")
                "empty" -> content.world.copy(places = emptyList())
                else -> content.world
            }
            val facts = shown.details.copy(clearOne = row.goals.map { it != "any" })
            assertEquals(row.line, facts.doneMeans(world, shown.scene.map, record.habitId).orEmpty())
            if (row.map == null && "any" !in row.goals) {
                val card = shown.card(LastLine(leftOpen = true))
                assertEquals(listOf(row.line).filter { it.isNotEmpty() }, card.caption.filter { it.startsWith("Done means") })
                assertTrue(card.shareText.startsWith((listOf(card.text) + card.caption).joinToString("\n")))
            }
        }
    }

    @Test fun savedRoundRebuildsTheLine() {
        val room = Room(madeUp).sealed().lock(1).shown()
        val saved = room.after(Role.Coach, ClientMsg.Finish(room.roundId, LastLine(leftOpen = true))).save()
        assertFalse("Done means" in saved)
        val card = assertIs<View.Finished>(Room.open(madeUp, saved).viewFor(Role.Coach))
        assertEquals("Done means: one person clears the corner with an ability.", card.shareText.lines()[1])
    }
}
