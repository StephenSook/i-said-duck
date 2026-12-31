package com.stephensookra.isaidduck.room.live

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class InviteTest {
    private val room = "r".repeat(22)
    private val seat = "s".repeat(22)
    private fun read(host: String) = invite("http://$host/play#$room.$seat", "https://duck.example", debug = true)

    @Test fun liveCodesKeepTheirCaseAndUseOnlyTheBuiltInSite() {
        val site = "https://duck.example"
        val id = "R-" + room.drop(2)
        val code = "-S" + seat.drop(2)
        for (separator in listOf(".", " ", "-", " - ", "   ")) {
            val text = "$id$separator$code"
            val ticket = assertNotNull(invite(text, site, false))
            assertEquals(site, ticket.origin)
            assertEquals("$site/play#$id.$code", ticket.playerLink)
            assertEquals(id, ticket.room)
            assertEquals(code, ticket.code)
            assertNull(invite(text, "", true))
            assertNull(appInvite(text, site))
        }
        assertNotNull(invite("#$id.$code", site, false))
        for (bad in listOf("abc23 5678", "$room.${seat.drop(1)}", "$room/$seat", "other#$room.$seat")) {
            assertNull(invite(bad, site, false))
        }
    }

    @Test fun onlyTheExactTagMarkerIsAPlayerLink() {
        val site = "https://duck.example"
        fun url(query: String) = "$site/play?$query#$room.$seat"
        val marked = assertNotNull(invite(url("via=nfc"), site, false))
        assertEquals(seat, marked.code)
        assertEquals("$site/play#$room.$seat", marked.playerLink)
        assertEquals(room, assertNotNull(appInvite(url("via=nfc"), site)).room)
        for (query in listOf("", "via=NFC", "via=nfc&x", "x&via=nfc", "via=nfc?", "via=%6efc")) {
            assertNull(invite(url(query), site, true))
            assertNull(appInvite(url(query), site))
        }
        assertNull(appInvite(url("via=nfc"), "$site.bad"))
    }

    @Test
    fun `the seat code never goes into the address of the room`() {
        val found = assertNotNull(read("localhost:8787"))
        assertEquals("ws://localhost:8787/api/rooms/$room/socket", found.socket)
        assertEquals(seat, found.code)
        assertFalse(seat in found.socket)
    }

    @Test
    fun `only the first two numbers in the right order make a home network`() {
        for (home in listOf("10.1.2.3", "172.16.0.5", "192.168.0.5")) assertNotNull(read(home), home)
        for (away in listOf("16.172.0.5", "168.192.0.5", "172.32.0.5", "8.10.0.5")) assertNull(read(away), away)
    }
}
