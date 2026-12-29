package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.repo
import com.stephensookra.isaidduck.room.shared
import com.stephensookra.isaidduck.room.words
import kotlinx.serialization.json.*
import kotlin.test.*

fun fixture(name: String, side: String = "server"): String {
    val file = repo.resolve("contracts/fixtures/$side/$name.json")
    val data = Json.parseToJsonElement(file.readText()).jsonObject
    assertEquals(JsonPrimitive(true), data["madeUp"])
    return data.getValue("msg").toString()
}

class MessagesTest {
    private fun view(phase: String) = assertIs<ServerMsg.Page>(serverMsg(fixture("view-$phase"))).view

    @Test fun alertsWaitForTheCoachOrOtherSeats() {
        val locked = assertIs<View.Drawing>(view("drawing-locked"))
        val guessing = assertIs<View.Guessing>(view("guessing"))
        assertTrue(View.Waiting.waitingForRoom)
        assertTrue(view("lobby-player").waitingForRoom)
        assertFalse(view("drawing").waitingForRoom)
        assertFalse(locked.copy(myReason = null).waitingForRoom)
        assertTrue(locked.waitingForRoom)
        assertFalse(guessing.waitingForRoom)
        assertTrue(guessing.copy(myGuess = Move(checkNotNull(locked.mine).path, 0.0, null, 0)).waitingForRoom)
        assertFalse(view("revealed").waitingForRoom)
        assertFalse(view("finished").waitingForRoom)
    }

    @Test fun phoneRoundBounds() {
        val page = Json.parseToJsonElement(fixture("view-drawing")).jsonObject
        val view = page.getValue("view").jsonObject
        val round = view.getValue("round").jsonObject
        for (end in listOf(-1.0, 0.0, 600.0, 601.0, 1e300)) {
            val changed = JsonObject(round + ("roundEndsAt" to JsonPrimitive(end)))
            val message = JsonObject(page + ("view" to JsonObject(view + ("round" to changed))))
            assertEquals(end == 0.0 || end == 600.0, serverMsg(message.toString()) is ServerMsg.Page)
        }
    }

    @Test fun revealReadsUpToEightGoalsAndResults() {
        val raw = Json.parseToJsonElement(fixture("view-revealed")).jsonObject
        val view = raw.getValue("view").jsonObject
        val now = view.getValue("now").jsonObject
        val reading = now.getValue("reading").jsonObject
        val mark = now.getValue("goals").jsonArray.first()
        fun decode(goals: Int, results: Int): ServerMsg? {
            val updated = JsonObject(reading + ("goalsMet" to JsonArray(List(results) { JsonPrimitive(it == 0) })))
            val shown = JsonObject(now + ("goals" to JsonArray(List(goals) { mark })) + ("reading" to updated))
            return serverMsg(JsonObject(raw + ("view" to JsonObject(view + ("now" to shown)))).toString())
        }
        for (size in 6..8) {
            val page = assertIs<ServerMsg.Page>(decode(size, size))
            val shown = assertIs<View.Revealed>(page.view).now
            assertEquals(size, shown.goals.size)
            assertEquals(size, shown.reading.goalsMet.size)
        }
        assertNull(decode(9, 8))
        assertNull(decode(8, 9))
    }

    @Test fun revealedBounds() {
        val shown = assertIs<View.Revealed>(view("revealed")).now
        val answer = shown.answers.first()
        val point = answer.path.first()
        val notes = shown.notes
        assertFailsWith<IllegalArgumentException> { answer.copy(path = listOf(point.copy(x = 1e300))) }
        assertFailsWith<IllegalArgumentException> { answer.copy(path = listOf(point.copy(y = -1.0))) }
        assertFailsWith<IllegalArgumentException> { shown.copy(entryAt = 1e300) }
        assertFailsWith<IllegalArgumentException> { answer.copy(leaveAt = 601.0) }
        val late = LiveShown.Arrival(1e300, answer.seat)
        assertFailsWith<IllegalArgumentException> { shown.copy(reading = shown.reading.copy(arrivals = listOf(late))) }
        assertEquals(-9, answer.copy(endLevel = -9).endLevel)
        assertEquals(-1, notes.copy(spotLevel = -1).spotLevel)
        assertFailsWith<IllegalArgumentException> { answer.copy(endLevel = 10) }
        assertFailsWith<IllegalArgumentException> { notes.copy(spotLevel = -10) }
        assertFailsWith<IllegalArgumentException> { notes.early.copy(hits = -1) }
        assertFailsWith<IllegalArgumentException> { notes.early.copy(rounds = 10_000_001) }
    }

    @Test fun liveWordButtons() {
        val round = assertIs<View.Drawing>(view("drawing")).round
        val samples = Json.parseToJsonElement(shared("reason-words.json")).jsonObject
        assertTrue(samples.getValue("madeUp").jsonPrimitive.boolean)
        val cases = samples.getValue("cases").jsonArray
        assertTrue(cases.isNotEmpty())
        for (item in cases) {
            val row = item.jsonObject
            val sentence = row.getValue("sentence").jsonPrimitive.content
            val keys = round.copy(wording = sentence).choices
            assertEquals(row.getValue("words").jsonArray.map { it.jsonPrimitive.content }, words(sentence))
            if (row.getValue("flexible").jsonPrimitive.boolean) {
                assertTrue(keys.isNotEmpty() && keys == keys.distinct())
                assertTrue(keys.all { it.isNotEmpty() && it in sentence })
            } else {
                assertEquals(row.getValue("keys").jsonArray.map { it.jsonPrimitive.content }, keys, sentence)
            }
        }
    }

    @Test fun everyPlayerPage() {
        assertEquals(Seat(3), assertIs<ServerMsg.Welcome>(serverMsg(fixture("welcome"))).role)
        assertEquals("roundId", assertIs<ServerMsg.Refused>(serverMsg(fixture("refused"))).field)
        assertEquals(5, assertIs<View.Lobby>(view("lobby-player")).seats.size)
        assertIs<View.Waiting>(view("waiting-for-coach"))
        assertNull(assertIs<View.Drawing>(view("drawing")).mine)
        val locked = assertIs<View.Drawing>(view("drawing-locked"))
        assertEquals(Seat(3), locked.mine?.seat)
        assertEquals("Someone", locked.myReason?.word)
        assertEquals(Seat(2), assertIs<View.Guessing>(view("guessing")).aboutSeat)
        val now = assertIs<View.Revealed>(view("revealed")).now
        assertEquals(listOf(Seat(5)), Seat.all - now.answers.map { it.seat }.toSet())
        assertEquals(now.id, assertIs<View.Revealed>(view("revealed-compare")).before?.id)
        assertTrue(assertIs<View.Finished>(view("finished")).line.isNotBlank())
    }

    @Test fun livePagesRequireAnExplicitBooleanOnEveryScene() {
        for (phase in listOf("drawing", "guessing", "revealed", "revealed-compare")) {
            val page = fixture("view-$phase")
            assertIs<ServerMsg.Page>(serverMsg(page))
            val raw = Json.parseToJsonElement(page).jsonObject
            val view = raw.getValue("view").jsonObject
            val fields = if (phase.startsWith("revealed")) listOf("now", "before", "control") else listOf("round")
            var checked = 0
            for (field in fields) {
                val round = view[field] as? JsonObject ?: continue
                val scene = round.getValue("scene").jsonObject
                assertEquals(JsonPrimitive(true), scene["madeUp"])
                for (flag in listOf(null, JsonPrimitive(false), JsonPrimitive("true"), JsonPrimitive("false"))) {
                    val bad = if (flag == null) scene - "madeUp" else scene + ("madeUp" to flag)
                    val changed = JsonObject(round + ("scene" to JsonObject(bad)))
                    val message = JsonObject(raw + ("view" to JsonObject(view + (field to changed))))
                    val result = serverMsg(message.toString())
                    if (flag == JsonPrimitive(false)) assertIs<ServerMsg.Page>(result, "$phase.$field")
                    else assertIs<ServerMsg.Refused>(result, "$phase.$field")
                }
                checked++
            }
            assertTrue(checked >= if (phase == "revealed-compare") 2 else 1)
        }
    }

    @Test fun unknownOrPrivatePagesAreIgnored() {
        for (name in listOf("lobby-coach", "writing", "writing-again", "coach-waiting")) {
            assertNull(serverMsg(fixture("view-$name")))
        }
        for (bad in listOf("{", "{}", """{"type":"view","view":{"phase":"future"}}""",
            fixture("view-drawing").replace("\"mine\":", "\"answers\":[],\"mine\":"),
            fixture("welcome").replace("\"role\":3", "\"role\":9"))) assertNull(serverMsg(bad))
    }

    // JSON numbers may be written as either 2 or 2.0.
    private fun normalized(value: JsonElement): JsonElement = when (value) {
        is JsonArray -> JsonArray(value.map(::normalized))
        is JsonObject -> JsonObject(value.mapValues { normalized(it.value) })
        is JsonPrimitive -> if (value.isString) value else value.doubleOrNull?.let { JsonPrimitive(it) } ?: value
    }

    @Test fun everyPlayerMessageGoesBackWithoutExtraFields() {
        val names = listOf("hello-seat", "hello-token", "lock", "lock-hold", "reason", "guess", "skip-guess")
        for (name in names) {
            val raw = fixture(name, "client")
            val msg = Json.decodeFromString<ClientMsg>(raw)
            assertEquals(normalized(Json.parseToJsonElement(raw)), normalized(Json.parseToJsonElement(msg.text())), name)
        }
    }

    @Test fun linksKeepCaseAndBindSecretsToOneOrigin() {
        val site = "https://duck.example"
        val id = "abCD_-".repeat(3) + "wxyz"
        val end = "/play#$id.${"A".repeat(22)}"
        fun read(origin: String, debug: Boolean = false) = invite(origin + end, site, debug)
        assertEquals("wss://duck.example/api/rooms/$id/socket", read(site)?.socket)
        assertNull(invite(site + end, "", false))
        for (port in listOf("0", "65536", "9".repeat(26))) assertNull(read("$site:$port"))
        assertNull(invite(site + end.replace("play", "screen"), site, true))
        assertNull(invite("$site/play#abcd2.1234", site, false))
        for (origin in listOf("http://duck.example", "$site:444", "$site.evil", "$site@other.invalid", "http://10.0.0.1.evil",
            "http://192.168.001.1", "http://172.32.0.1", "http://10.0.0.256", "http://192.168.1.5:99999", "http://127.1")) {
            assertNull(read(origin, true), origin)
        }
        for (origin in listOf("http://10.0.2.2:8787", "http://localhost", "http://192.168.1.10", "http://172.31.0.2")) {
            assertNull(read(origin))
            assertNotNull(invite(origin + end, "", true))
        }
    }
}
