package com.stephensookra.isaidduck.room.live

import kotlin.test.*
import kotlinx.serialization.json.Json

// madeUp: true
class CoachSessionTest {
    private val site = "https://example.org"
    private val codes = (0..9).map { it.toString().repeat(22) }
    private val old = CoachTicket(site, codes[0], codes[1], codes.slice(2..6), 1L)
    private val response = """{"id":"${codes[7]}","deleteKey":"${codes[8]}"}"""

    @Test fun saveOnceAndRestoreAfterTheRoomEnds() {
        val page = CoachSession(Json.decodeFromString<CoachTicket>(Json.encodeToString(old)))
        val post = assertNotNull(page.save())
        assertNull(page.save())
        assertEquals("POST", post.method)
        assertEquals("$site/api/sessions", post.url)
        assertEquals("application/json", post.contentType)
        assertEquals("Bearer " + codes[1], post.authorization)
        assertEquals("""{"roomId":"${codes[0]}"}""", post.body)
        page.receive(201, true, response)
        val receipt = assertNotNull(page.receipt)
        assertNull(page.waiting)
        assertTrue(page.shouldClearWaiting)
        val stored = Json.encodeToString(listOf(receipt))
        val restored = Json.decodeFromString<List<SessionReceipt>>(stored).single()
        val later = assertNotNull(CoachSession.restore(restored, site))
        assertNull(CoachSession.restore(restored, "https://other.org"))
        assertEquals("$site/saved#" + codes[7], later.link)
        val get = assertNotNull(later.open())
        assertEquals("$site/api/sessions/" + codes[7], get.url)
        assertEquals("GET", get.method)
        assertNull(get.body)
        assertNull(get.authorization)
        assertNull(later.remove())
        later.receive(404, true)
        val delete = assertNotNull(later.remove())
        assertEquals(get.url, delete.url)
        assertEquals("DELETE", delete.method)
        assertNull(delete.body)
        assertNull(delete.contentType)
        assertEquals("Bearer " + codes[8], delete.authorization)
        assertNull(later.remove())
        for (value in listOf(old, page, receipt, later, post, get, delete, SeatState(token = codes[1]))) {
            for (key in listOf(codes[1], codes[8])) assertFalse(value.toString().contains(key))
        }
        later.receive(204, false)
        assertTrue(later.gone)
        assertNull(later.receipt)
        assertNull(later.link)
    }

    private val earlier = "This phone could not keep the delete key. An earlier try may still have saved this room. Try again."

    @Test fun storageFailureDistinguishesAnEarlierSend() {
        val page = CoachSession(old)
        repeat(2) {
            assertNotNull(page.save())
            page.notSent()
            assertEquals("This phone could not keep the delete key, so we did not save it. Try again.", page.note)
        }
        assertNotNull(page.save())
        page.receive(0, false)
        for (retry in listOf(page, CoachSession(assertNotNull(page.waiting)))) {
            assertNotNull(retry.save())
            retry.notSent()
            assertEquals(earlier, retry.note)
        }
    }

    @Test fun refusedLostAndMalformedSavesCanRetry() {
        val refused = CoachSession(old)
        assertNotNull(refused.save())
        for (wait in listOf(408, 429)) {
            refused.receive(wait, true, response)
            assertNotNull(refused.waiting)
            assertNotNull(refused.save())
        }
        refused.receive(410, true, """{"why":"The match files are switched off."}""")
        assertNotNull(refused.waiting)
        assertFalse(refused.shouldClearWaiting)
        assertEquals("The match files are switched off. Try again later.", refused.note)
        assertNotNull(refused.save())
        refused.notSent()
        assertEquals(earlier, refused.note)
        assertNotNull(refused.save())
        refused.receive(410, true, """{"why":"This session was deleted."}""")
        assertNull(refused.save())
        assertTrue(refused.shouldClearWaiting)

        val page = CoachSession(old)
        val request = assertNotNull(page.save())
        page.receive(503, true, response)
        assertTrue(page.note.contains("The room server could not do that. Try again."))
        assertNull(page.link)
        assertEquals(request.body, assertNotNull(page.save()).body)
        page.receive(0, false)
        assertNotNull(page.waiting)
        assertFalse(page.shouldClearWaiting)
        assertTrue(page.note.contains("The link may still work.") && page.note.contains("Check your connection."))
        assertEquals(request.body, assertNotNull(page.save()).body)
        page.receive(-1, false)
        assertNotNull(page.waiting)
        assertEquals(request.body, assertNotNull(page.save()).body)
        page.receive(201, false, response)
        assertNotNull(page.waiting)
        for (bad in listOf("{}", response.replace(codes[7], codes[1]), response.replace(codes[8], codes[7]))) {
            assertNotNull(page.save())
            page.receive(201, true, bad)
            assertNull(page.link)
            assertFalse(page.note.contains(codes[1]))
        }
        assertNotNull(page.save())
        page.receive(201, true, response)
        assertNull(page.save())
        assertNull(page.waiting)
        assertTrue(page.shouldClearWaiting)
        for (code in listOf(0, 403, 404)) {
            assertNotNull(page.remove())
            page.receive(code, code != 404)
            assertNotNull(page.link)
            assertEquals("The link may still work. Try deleting it again.", page.note)
        }
        assertNotNull(page.remove())
        page.receive(404, true)
        assertTrue(page.gone)
        assertNull(page.receipt)
        assertNull(page.remove())
    }

    @Test fun waitingTicketRetriesTheSameRoomUntilItsDayEnds() {
        val started = 1_000L
        val waiting = WaitingSession(old, started)
        assertTrue(waiting.isFresh(started + 86_399_999L))
        assertFalse(waiting.isFresh(started + 86_400_000L))
        val restored = assertNotNull(CoachSession.restore(waiting, site, started + 1L))
        val post = assertNotNull(restored.save())
        assertEquals("Bearer " + codes[1], post.authorization)
        assertEquals("""{"roomId":"${codes[0]}"}""", post.body)
        assertEquals(started, restored.waiting?.savedAt)
        assertEquals("Waiting session", waiting.toString())
        restored.receive(201, true, response)
        assertTrue(restored.shouldClearWaiting)
        assertNull(restored.waiting)
        assertEquals("$site/saved#${codes[7]}", restored.link)
    }

    @Test fun aSavedSessionIsNamedByItsTime() {
        val receipt = SessionReceipt("https://example.org", codes[7], codes[8], 1_893_456_060_000L)
        assertEquals("Saved Jan 1, 12:01 AM", receipt.name(java.time.ZoneOffset.UTC))
    }
}
