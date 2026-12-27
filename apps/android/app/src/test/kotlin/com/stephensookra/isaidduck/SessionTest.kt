package com.stephensookra.isaidduck

import androidx.activity.ComponentActivity
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.screens.LiveView
import kotlinx.serialization.json.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SessionTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private val link = "http://10.0.2.2:8787/play#aaaaaaaaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbb"
    private val invite = requireNotNull(invite(link, "", debug = true))
    private lateinit var events: Events
    private val sent = mutableListOf<String>()

    private fun message(name: String): JsonObject {
        val raw = requireNotNull(javaClass.getResource("/server/$name.json")).readText()
        val fixture = Json.parseToJsonElement(raw).jsonObject
        assertEquals(JsonPrimitive(true), fixture["madeUp"])
        return fixture.getValue("msg").jsonObject
    }

    private fun start() = Session(page.activity.bundled(), SeatStore(page.activity), link, invite) {
        events = it
        object : Line {
            override fun send(text: String) = sent.add(text)
            override fun close() = Unit
        }
    }

    @Test fun aNewSessionRestoresTheDrawingAndSendsTheHeldLock() {
        val first = page.runOnIdle { start() }
        page.runOnIdle {
            events.open()
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString())
            first.pad.sketch { stay(true) }
            events.lost()
            first.player.close()
        }
        val second = page.runOnIdle { start() }
        page.setContent { Look { LiveView(second) } }
        sees("You stay on your dot.")
        press("Lock my arrow")
        assertTrue(second.state.held)
        page.runOnIdle {
            events.open()
            assertTrue("token" in sent.last())
            events.message(message("welcome").toString())
            events.message(message("view-drawing").toString())
            assertEquals(1, sent.count { "\"lock\"" in it })
            val locked = message("view-drawing-locked")
            val view = locked.getValue("view").jsonObject
            events.message(JsonObject(locked + ("view" to JsonObject(view + ("myReason" to JsonNull)))).toString())
        }
        sees("Which word")
        doesNotSee("Seat 1 leaves")
        press("someone")
        press("I chose this")
        assertTrue("chose-it" in sent.last())
        page.runOnIdle { events.message(message("view-drawing-locked").toString()) }
        sees("Waiting for the others.")
        doesNotSee("Seat 1 leaves")
        page.runOnIdle { events.message(message("view-revealed").toString()) }
        sees("No answer from seat 5.")
        page.runOnIdle { events.message(message("view-finished").toString()) }
        sees("Your last line")
        assertNull(SeatStore(page.activity).read())
    }
}
