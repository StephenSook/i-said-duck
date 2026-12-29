package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.*

class ChatTest {
    @Serializable private class Sample(val madeUp: Boolean, val origin: String, val cases: List<Row>)
    @Serializable private class Row(val scene: String, val words: String, val solo: Boolean, val ending: List<String>)

    @Test fun sharedEndings() {
        val sample = Json.decodeFromString<Sample>(shared("chat-cases.json"))
        assertTrue(sample.madeUp && sample.cases.size >= 3)
        for (row in sample.cases) {
            val map = madeUp.examples.single { it.scenes.any { r -> r.scene.id == row.scene } }
            val room = Room(map, row.scene).sealed(row.words)
            val seat = Seat(1)
            val draft = stayOn(room.drawing.scene.dot(seat))
            val shown = room.after(Role.Player(seat), ClientMsg.Lock(room.roundId, draft)).shown().revealed.now
            val habit = map.habit(map.record(row.scene).habitId)
            val card = View.Finished(LastLine(leftOpen = true), habit, shown.result, shown.takeIf { row.solo })
            assertTrue(card.shareText.endsWith((listOf(Sentences.MADE_UP) + row.ending).joinToString("\n")), row.scene)
        }
    }
}
