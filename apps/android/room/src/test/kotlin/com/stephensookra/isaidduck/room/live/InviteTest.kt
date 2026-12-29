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
