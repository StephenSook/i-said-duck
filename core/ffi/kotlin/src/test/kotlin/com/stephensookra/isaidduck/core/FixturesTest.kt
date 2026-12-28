package com.stephensookra.isaidduck.core

import kotlinx.serialization.json.*
import kotlin.test.*

class FixturesTest {
    @Test
    fun `a fingerprint is the same bytes as everywhere else`() {
        val cases = example("commit.json").getValue("cases").jsonArray.map { it.jsonObject }
        assertTrue(cases.size >= 3)
        for (c in cases) {
            val bytes = commitBytes(c.text("room"), c.text("round"), c.text("wording"), c.getValue("seat").jsonPrimitive.int, c.text("key"), c.getValue("draft").toString(), c.text("secret"))
            assertEquals(c.text("hex"), hex(bytes), c.text("about"))
        }
        val c = cases[0]
        assertFailsWith<DuckException.Unreadable> { commitBytes("r", "r", "w", 6, "k", c.getValue("draft").toString(), "s") }
    }

    @Test
    fun `every example message reads back the same and an extra field is refused`() {
        for ((folder, read) in listOf("server" to ::parseServerMsg, "client" to ::encodeClientMsg, "nearby" to ::parseNearbyMsg)) {
            val files = repo.resolve("contracts/fixtures/$folder").listFiles().orEmpty()
            assertTrue(files.size > 10, folder)
            for (file in files) {
                val msg = example("$folder/${file.name}").getValue("msg").jsonObject
                assertEquals(same(msg), same(json(read(msg.toString()))), file.name)
                assertFailsWith<DuckException.Unreadable>(file.name) { read(JsonObject(msg + ("isCoach" to JsonPrimitive(true))).toString()) }
            }
        }
    }

    @Test
    fun `a server room says hello by itself and shows what the room says`() {
        val room = ServerRoom("code-1", null)
        assertEquals(listOf("""{"type":"hello","seatCode":"code-1"}"""), room.opened().send)
        val welcome = room.heard(example("server/welcome.json").getValue("msg").toString())
        assertEquals(At.OPEN, welcome.at)
        assertNotNull(welcome.token)
        val msg = example("server/view-drawing.json").getValue("msg").jsonObject
        assertEquals(same(msg.getValue("view")), same(json(room.heard(msg.toString()).viewJson!!)))
        val lock = example("client/lock.json").getValue("msg")
        assertEquals(same(lock), same(json(room.act(lock.toString()).send.single())))
        assertTrue(room.dropped().at == At.LEFT && room.act(lock.toString()).held)
        assertFailsWith<DuckException.Unreadable> { room.act("""{"type":"hello","token":"x"}""") }
    }

    @Test
    fun `the reader gives the answers in the examples`() {
        val shown = example("server/view-revealed.json").getValue("msg").jsonObject.getValue("view").jsonObject.getValue("now").jsonObject
        val asked = buildJsonObject {
            put("answers", shown.getValue("answers"))
            put("spot", shown.getValue("notes").jsonObject.getValue("spot"))
            put("goals", shown.getValue("goals"))
            put("deadline", shown.getValue("entryAt"))
        }
        val (wanted, got) = shown.getValue("reading").jsonObject to json(readArrows(asked.toString())).jsonObject
        for (part in listOf("owner", "seats", "usedAbility", "groups", "goalsMet", "sure")) assertEquals(same(wanted.getValue(part)), same(got.getValue(part)), part)
        val constants = json(repo.resolve("contracts/constants.json").readText()).jsonObject
        val limits = """{"topSpeed":${constants["topSpeed"]},"roundEndsAt":30}"""
        fun draft(path: String) = """{"path":$path,"leaveAt":0,"stamp":null,"endLevel":0}"""
        assertEquals("ok", checkDraft(draft("""[{"x":0,"y":0},{"x":50,"y":0}]"""), limits))
        assertEquals("too-short", checkDraft(draft("""[{"x":0,"y":0}]"""), limits))
        assertEquals("empty", checkDraft(draft("[]"), limits))
        val ring = json(reachRing("""{"x":3,"y":4}""", 0.0, limits)).jsonArray
        assertEquals(constants.getValue("ringPoints").jsonPrimitive.int, ring.size)
        assertEquals(3 + 30 * constants.getValue("topSpeed").jsonPrimitive.double, ring[0].jsonObject.getValue("x").jsonPrimitive.double, 1e-9)
    }
}
