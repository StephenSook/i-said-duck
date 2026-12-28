package com.stephensookra.isaidduck.room

import kotlin.test.Test
import kotlin.test.assertEquals

class PhoneTest {
    @Test fun longSentenceUsesTheWebsiteHint() {
        val room = Room(madeUp)
        val fault = room.refusal(Role.Coach, ClientMsg.Seal(room.roundId, "Go ".repeat(68), goals))
        assertEquals("Say who, when, and what to do if it changes.", fault.fix)
    }

    @Test fun wordLimitUsesTheWordOnTheButton() {
        val room = Room(madeUp)
        val limit = "a".repeat(140)
        room.sealed("Go $limit!")
        for (long in listOf(limit + "a", "a".repeat(70) + "-" + "b".repeat(70))) {
            val fault = room.refusal(Role.Coach, ClientMsg.Seal(room.roundId, "Go $long.", goals))
            assertEquals(Step.Refused("wording", "One word is longer than 140 characters.",
                "Shorten it or split it into smaller words."), fault)
        }
    }
}
