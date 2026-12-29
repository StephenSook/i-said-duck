package com.stephensookra.isaidduck.nearby

import java.io.File
import kotlinx.serialization.json.*
import kotlin.test.*

internal fun sample(path: String): JsonObject =
    Json.parseToJsonElement(File(System.getProperty("repo"), path).readText()).jsonObject.also {
        assertEquals(JsonPrimitive(true), it["madeUp"])
    }

internal val round = sample("contracts/fixtures/nearby/round.json").getValue("msg").jsonObject.getValue("round").jsonObject

class WireTest {
    private val cases = sample("content/made-up/nearby-wire.json")
    private fun cases(name: String) = cases.getValue(name).jsonArray.also { assertTrue(it.isNotEmpty()) }
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

    @Test fun scannedSeats() {
        fun seat(n: Int) = inviteDetails("""{"madeUp":true,"room":"test","seat":$n}""").second
        assertEquals(5, seat(5))
        for (n in listOf(-1, 0, 6, Int.MAX_VALUE)) assertFailsWith<IllegalArgumentException> { seat(n) }
    }

    @Test fun codesAndServices() {
        for (sample in cases("services")) with(sample.jsonObject) {
            assertEquals(text("id"), serviceId(text("room")).toString())
        }
        with(cases.getValue("invite").jsonObject) {
            assertTrue(writeCode(text("text")) == text("code"))
            assertTrue(readCode(" \n" + text("code") + "\n ") == text("text"))
            assertFailsWith<BadCode> { readCode(writeCode("a".repeat(LIMIT))) }
            assertFailsWith<BadCode> { readCode(text("code") + "=") }
        }
        for (bad in cases("badCodes")) assertFailsWith<BadCode> { readCode(bad.jsonPrimitive.content) }
        assertEquals("This code is from another version of the app.",
            assertFailsWith<BadCode> { readCode("isaidduck-nearby:3:e30") }.message)
    }

    private fun JsonObject.pieces() = getValue("pieces").jsonArray.map { it.jsonPrimitive.content.hexToByteArray() }

    @Test fun everySplitAndEveryBrokenStream() {
        for (stream in cases("streams")) with(stream.jsonObject) {
            val buffer = MessageBuffer()
            val messages = mutableListOf<String>()
            for (bytes in pieces()) assertTrue(buffer.take(bytes) { messages.add(it) })
            assertTrue(messages.isNotEmpty() && messages == getValue("messages").jsonArray.map { it.jsonPrimitive.content })
            assertTrue(messages.flatMap { frame(it).toList() } == pieces().flatMap { it.toList() })
        }
        for (stream in cases("badStreams")) {
            val buffer = MessageBuffer()
            assertFalse(stream.jsonObject.pieces().all { buffer.take(it) { fail() } })
            assertFalse(buffer.take(frame("a")) { fail() })
        }
        val large = "a".repeat(262144)
        var seen = false
        assertTrue(MessageBuffer().take(frame(large)) { seen = it == large })
        assertTrue(seen)
        assertFailsWith<IllegalArgumentException> { frame(large + "a") }
        assertFailsWith<IllegalArgumentException> { frame("") }
    }

    @Test fun verdictNeedsAllThreeFieldsInFull() {
        val local = JsonObject(round.filterKeys { it in setOf("scene", "roundEndsAt", "notes") })
        fun matches(stored: JsonObject) = mayGiveVerdict(stored.toString(), round.toString())
        assertTrue(matches(local))
        for (end in listOf(-1.0, 0.0, 600.0, 601.0, 1e300)) {
            val same = JsonObject(round + ("roundEndsAt" to JsonPrimitive(end))).toString()
            assertEquals(end == 0.0 || end == 600.0, mayGiveVerdict(same, same))
        }
        assertFalse(mayGiveVerdict(null, round.toString()))
        assertFalse(mayGiveVerdict("{}", "{}"))
        for (key in listOf("scene", "notes")) {
            val field = local.getValue(key).jsonObject
            val changed = field + if (key == "scene") ("quality" to JsonPrimitive("other")) else ("text" to JsonPrimitive("Other."))
            assertFalse(matches(JsonObject(local + (key to JsonObject(changed)))))
            assertFalse(matches(JsonObject(local - key)))
        }
        assertFalse(matches(JsonObject(local + ("roundEndsAt" to JsonPrimitive(20)))))
        assertTrue(matches(JsonObject(local + ("roundEndsAt" to JsonPrimitive(19.0)))))
    }
}
