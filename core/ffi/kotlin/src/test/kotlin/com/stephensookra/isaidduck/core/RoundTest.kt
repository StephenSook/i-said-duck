package com.stephensookra.isaidduck.core

import kotlinx.serialization.json.*
import kotlin.test.*

/** Whole rounds with no server, with the system's real hashing and signing, played by the classes in Example.kt. */
class RoundTest {
    private val round = example("nearby/round.json").getValue("msg").jsonObject.getValue("round").jsonObject
    private val goals = """[{"who":"any","how":"ignore","grade":"best"}]"""

    /** Only an arrow holds .701. A hash or a signature never has a dot, so a test can look for it in what was sent. */
    private fun draft(seat: Int) = """{"path":[{"x":2,"y":${2 * seat}},{"x":${20 + seat}.701,"y":3}],"leaveAt":1,"stamp":null,"endLevel":0}"""

    /** The table: a coach's device and some phones. Texts wait in line, because no real line calls back at once. */
    private inner class Table(count: Int) {
        val sent = mutableListOf<String>()
        val phoneAt = arrayOfNulls<PhoneState>(5)
        lateinit var coachAt: CoachState
        private val waiting = ArrayDeque<() -> Unit>()
        private val lineOf = LongArray(6) { it.toLong() }
        val coach = CoachDesk({ line, text ->
            val seat = lineOf.indexOf(line)
            if (seat > 0) waiting.add { phones[seat - 1].lineSays(text) }
        }, { coachAt = it })
        val phones: List<Player> = coach.invites.take(count).mapIndexed { i, invite ->
            Player(invite, { text ->
                sent += text
                val line = lineOf[i + 1]
                if (line >= 0) waiting.add { coach.lineSays(line, text) }
            }, { phoneAt[i] = it })
        }

        fun run(step: () -> Unit) {
            step()
            while (waiting.isNotEmpty()) waiting.removeFirst()()
        }
        fun drop(seat: Int) {
            val line = lineOf[seat]
            lineOf[seat] = -1
            run { coach.lineIsGone(line) }
        }
        fun back(seat: Int, line: Long) {
            lineOf[seat] = line
            run { phones[seat - 1].lineIsUp() }
        }
        fun startDrawing() {
            phones.forEach { run(it::lineIsUp) }
            assertTrue(sent.none { "signature" in it }, "a join is not signed, or it gives the key away")
            run(coach::closeJoining)
            phones.forEach { run(it::digitsMatch) }
            run { coach.startRound(round.toString(), goals) }
            assertNull(coachAt.fault)
        }
    }

    @Test
    fun `five phones play one round and every arrow stays home until the end`() {
        val t = Table(5)
        t.startDrawing()
        assertTrue(Regex("\\d{6}").matches(t.coachAt.digits!!))
        assertTrue(t.phoneAt.all { it!!.digits == t.coachAt.digits && it.phonesIn == 5 })
        for (seat in 1..4) t.run { t.phones[seat - 1].lock(draft(seat)) }
        t.run { t.phones[0].because("""{"word":"kettle","basis":"chose-it"}""") }
        assertEquals(4, t.coachAt.lockedCount)
        assertTrue(t.sent.none { ".701" in it || "kettle" in it }, "an arrow or a reason left before the round was closed")
        assertTrue(t.phoneAt.all { it!!.seats == null && it.goals == CoachGoals.NotOpened })
        t.run { t.phones[4].lock(draft(5)) }
        for (state in t.phoneAt.map { it!! }) {
            assertEquals(List(5) { SeatState.ANSWERED }, state.seats)
            assertEquals(OwnArrow.FINE, state.own)
            assertEquals(CoachGoals.Opened(goals), state.goals)
            assertEquals(t.coachAt.answersJson, state.answersJson)
            assertTrue(state.warnings.isEmpty() && state.fault == null)
        }
        val ends = json(t.coachAt.answersJson).jsonArray.map { it.jsonObject.getValue("path").jsonArray[1].jsonObject.text("x") }
        assertEquals((1..5).map { "${20 + it}.701" }, ends)
        assertEquals(1, t.coachAt.reasons.single().seat)
    }

    @Test
    fun `a phone that drops after its lock comes back and opens late`() {
        val t = Table(4)
        t.startDrawing()
        t.run { t.phones[1].lock(draft(2)) }
        t.drop(2)
        for (seat in listOf(1, 3, 4)) t.run { t.phones[seat - 1].lock(draft(seat)) }
        assertEquals(SeatState.LOCKED_NOT_OPENED, t.coachAt.seats!![1])
        t.back(2, 12)
        val wanted = listOf(SeatState.ANSWERED, SeatState.OPENED_LATE, SeatState.ANSWERED, SeatState.ANSWERED, SeatState.NO_ANSWER)
        assertEquals(wanted, t.coachAt.seats)
        assertTrue(t.phoneAt.take(4).all { it!!.seats == wanted })
    }

    @Test
    fun `a bad drawing or a bad code is said out loud`() {
        assertFailsWith<DuckException.BadInvite> { joinRoom("https://example.com") }
        val t = Table(3)
        t.run { t.phones[0].lock(draft(1)) }
        assertNotNull(t.phoneAt[0]!!.fault, "locked before the digits were compared")
        t.startDrawing()
        t.run { t.phones[0].lock("""{"path":[{"x":2,"y":2}],"leaveAt":1,"stamp":null,"endLevel":0}""") }
        assertEquals("That path is too short to read.", t.phoneAt[0]!!.fault)
        assertFalse(t.phoneAt[0]!!.locked)
        t.run { t.phones[0].lock(draft(1)) }
        assertTrue(t.phoneAt[0]!!.locked)
    }
}
