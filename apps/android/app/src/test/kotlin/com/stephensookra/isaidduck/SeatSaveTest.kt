package com.stephensookra.isaidduck

import com.stephensookra.isaidduck.room.Point
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Stroke
import com.stephensookra.isaidduck.room.live.*
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test

class SeatSaveTest {
    private val site = "https://duck.example"
    private val link = "$site/play#aaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb"

    @Test fun seasonRequestsHaveNoCookiesCacheOrRedirects() {
        val request = seasonRequest("$site/solo/toy/maps.json")
        assertEquals("GET", request.method)
        assertEquals("no-store", request.header("Cache-Control"))
        assertNull(request.header("Cookie"))
        assertSame(okhttp3.CookieJar.NO_COOKIES, roomClient.cookieJar)
        assertNull(roomClient.cache)
        assertFalse(roomClient.followRedirects)
        assertFalse(roomClient.followSslRedirects)
    }

    @Test fun requestContainsOnlyTheRoomAddress() {
        val ticket = requireNotNull(invite(link, site, false))
        val request = roomRequest(ticket)
        assertEquals("$site/api/rooms/aaaaaaaaaaaaaaaaaaaaaa/socket", request.url.toString())
        assertNull(request.header("Origin"))
        assertFalse(ticket.code in request.toString())
    }

    @Test fun aDraftAndItsQueuedLockSurviveThePrivateSaveFormat() {
        val raw = requireNotNull(javaClass.getResource("/server/view-drawing.json")).readText()
        val data = Json.parseToJsonElement(raw).jsonObject
        assertEquals(JsonPrimitive(true), data["madeUp"])
        val view = (serverMsg(data.getValue("msg").toString()) as ServerMsg.Page).view as View.Drawing
        val seat = Seat(3)
        val dot = view.round.scene.dot(seat)
        val sketch = Sketch(stroke = Stroke(listOf(dot, Point(7.0, 6.0))), leaveAt = 2, ability = "Drone")
        val lock = ClientMsg.Lock(view.round.id, Move(sketch.draft(dot)))
        val save = SavedSeat(link, "made-up-key", seat, lock, view, sketch)
        val text = Json.encodeToString(save)
        val restored = Json.decodeFromString<SavedSeat>(text)
        val unmarked = text.replace("\"madeUp\":true", "\"madeUp\":false")
        assertNotEquals(text, unmarked)
        assertTrue(runCatching { Json.decodeFromString<SavedSeat>(unmarked) }.isFailure)
        assertEquals(sketch, restored.sketch)
        assertEquals(view, restored.drawing)
        assertEquals(lock.text(), restored.pending?.text())
        assertEquals(save.token, restored.token)
        assertEquals(link, restored.link)
    }
}
