package com.stephensookra.isaidduck.core

import kotlinx.serialization.json.*
import java.nio.file.Files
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
        val files = List(count) { RoomFile(Files.createTempDirectory("duck").toFile().apply { deleteOnExit() }) }
        val phones: MutableList<Player> = (0 until count).map(::open).toMutableList()

        private fun open(i: Int) = Player(coach.invites[i], files[i], { text ->
            sent += text
            val line = lineOf[i + 1]
            if (line >= 0) waiting.add { coach.lineSays(line, text) }
        }, { phoneAt[i] = it })

        /** The app is gone, with its line and everything in memory. Then it opens again on a new line. */
        fun closeAndOpen(seat: Int, line: Long) {
            drop(seat)
            phoneAt[seat - 1] = null
            phones[seat - 1] = open(seat - 1)
            back(seat, line)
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
    fun `an app closed before the lock, after it and after the reveal is still in the room`() {
        val t = Table(4)
        t.startDrawing()
        t.run { t.phones[1].drew(draft(2)) }
        t.closeAndOpen(2, 12)
        assertEquals(same(json(draft(2))), same(json(t.phoneAt[1]!!.drawingJson!!)), "the drawing is gone")
        t.run { t.phones[1].lock(t.phoneAt[1]!!.drawingJson!!) }
        val lock = t.sent.last()
        t.closeAndOpen(2, 13)
        assertEquals(lock, t.sent.last(), "another lock went out")
        assertTrue(t.phoneAt[1]!!.locked && t.coachAt.lockedCount == 1)
        t.run { t.phones[1].lock(draft(3)) }
        assertNotNull(t.phoneAt[1]!!.fault)
        assertTrue(t.sent.none { ".701" in it })
        for (seat in listOf(1, 3, 4)) t.run { t.phones[seat - 1].lock(draft(seat)) }
        val before = t.phoneAt[1]!!
        assertEquals(SeatState.ANSWERED, before.seats!![1])
        t.closeAndOpen(2, 14)
        // Its arrow goes out once more, because it cannot know that it arrived. Everything on the screen is the same.
        assertEquals(before, t.phoneAt[1]!!.copy(send = before.send))

        val copy = t.files[1].text()!!
        assertEquals(Unusable.OTHER_SEAT, assertFailsWith<DuckException.CannotComeBack> { comeBack(t.coach.invites[0], copy, t.files[1]) }.why)
        t.phones[1].leave()
        assertNull(t.files[1].text())
        assertFailsWith<DuckException.RoomOver> { t.phones[1].lineIsUp() }
        assertEquals(Unusable.KEY_GONE, assertFailsWith<DuckException.CannotComeBack> { comeBack(t.coach.invites[1], copy, t.files[1]) }.why)
    }

    @Test
    fun `an app closed halfway through leaving starts again`() {
        val folder = Files.createTempDirectory("duck").toFile()
        val file = RoomFile(folder)
        val stored = folder.resolve("room.json")
        val invite = newCoachRoom().invites()[0]
        fun open(): Player {
            var at: PhoneState? = null
            return Player(invite, file, {}, { at = it }).also { it.lineIsUp(); assertFalse(at!!.locked) }
        }
        open()
        // The text was cleared, and the key was not forgotten yet.
        assertTrue(stored.delete())
        open()
        val copy = file.text()!!
        // The key is gone, and the text is still there.
        forgetRoom(invite, file)
        stored.writeText(copy)
        val last = open()
        assertNotEquals(copy, file.text())
        last.leave()
        assertEquals(emptyList(), folder.list()!!.toList())
    }

    @Test
    fun `leaving also takes what a save left that stopped halfway`() {
        val folder = Files.createTempDirectory("duck").toFile()
        val file = RoomFile(folder)
        // Something that cannot be replaced stops the save after the new text was written.
        val inTheWay = folder.resolve("room.json/x").apply { mkdirs() }
        assertFails { file.save(draft(1)) }
        assertTrue(folder.resolve("room.new").readText() == draft(1), "the save did not stop halfway")
        inTheWay.parentFile.deleteRecursively()
        file.clear()
        assertEquals(emptyList(), folder.list()!!.toList(), "the arrow is still on the phone")
        file.save("whole")
        folder.resolve("room.new").writeText(draft(1))
        file.clear()
        assertEquals(emptyList(), folder.list()!!.toList())
        file.clear()
    }

    /** No test here can cut the power. This one shows that a save fails when the folder cannot be synced, so it is not left out. */
    @Test
    fun `a save is not done before its folder is synced`() {
        val folder = Files.createTempDirectory("duck").toFile()
        val file = RoomFile(folder)
        file.save("first")
        // Files can still be made and renamed in it, but nobody can open the folder itself.
        assertTrue(folder.setReadable(false))
        try {
            assertFails { file.save("second") }
            assertFails { file.clear() }
        } finally {
            folder.setReadable(true)
        }
    }

    @Test
    fun `a bad drawing or a bad code is said out loud`() {
        val t = Table(3)
        assertFailsWith<DuckException.BadInvite> { joinRoom("https://example.com", t.files[0]) }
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
