package com.stephensookra.isaidduck.nearby

import com.stephensookra.isaidduck.core.*
import java.io.IOException
import java.nio.file.Files
import kotlinx.serialization.json.*
import kotlin.test.*

class RoomsTest {
    init {
        val folder = System.getProperty("jna.library.path")
        check(!folder.isNullOrBlank() && java.io.File(folder, System.mapLibraryName("duck_core")).isFile) {
            "Set DUCK_CORE_LIB to the folder with libduck_core.dylib or libduck_core.so before running the nearby room tests."
        }
    }

    private val loop = TestLoop()
    private val air = MemoryAir(loop)
    private val desk = CoachDesk(loop, air.coach)
    private val folders = List(5) { Files.createTempDirectory("duck").toFile() }
    private val files = folders.map(::RoomFile)
    private val lines = List(5) { air.player() }
    private val phones = MutableList(5) { PlayerRoom(loop, lines[it], files[it]) }
    private val goals = """[{"who":"any","how":"ignore","grade":"best"}]"""
    private fun draft(i: Int) = """{"path":[{"x":2,"y":${2 * i + 2}},{"x":${21 + i}.701,"y":3}],"leaveAt":1,"stamp":null,"endLevel":0}"""

    @AfterTest fun finish() {
        phones.forEach { it.leave() }
        desk.close()
        loop.advance()
        folders.forEach { assertTrue(it.delete()) }
    }

    private fun start(count: Int = 5) {
        for (i in 0 until count) phones[i].join(desk.state.codes[i])
        loop.advance()
        assertEquals(count, desk.state.room!!.phonesIn)
        desk.closeJoining()
        loop.advance()
        val digits = desk.state.room!!.digits
        assertTrue(digits?.length == 6)
        phones.take(count).forEach {
            assertTrue(it.state.room?.digits == digits)
            assertFalse(it.state.digitsConfirmed)
            it.sameDigits()
            assertTrue(it.state.digitsConfirmed)
        }
        desk.startRound(round.toString(), goals)
        loop.advance()
        assertNull(desk.state.fault)
        assertTrue(mayGiveVerdict(round.toString(), desk.state.roundJson))
        assertTrue(phones.take(count).all { it.state.room?.roundJson == desk.state.roundJson })
    }

    private fun play() {
        for (i in 0..3) phones[i].lock(draft(i))
        loop.advance()
        assertEquals(4, desk.state.room!!.lockedCount)
        assertNull(desk.state.room!!.seats)
        phones.last().lock(draft(4), """{"word":"kettle","basis":"chose-it"}""")
        loop.advance()
        val result = desk.state.room!!
        assertEquals(List(5) { SeatState.ANSWERED }, result.seats)
        assertEquals(5, result.reasons.single().seat)
        assertEquals(5, Json.parseToJsonElement(result.answersJson).jsonArray.size)
        assertTrue(phones.all { it.state.room!!.answersJson == result.answersJson && it.state.room!!.warnings.isEmpty() })
    }

    private fun wrongDevice(text: String?) {
        val line = lines.first()
        line.fakeFirst = true
        line.unsigned = text
        val phone = phones.first()
        phone.join(desk.state.codes.first())
        loop.advance(5999)
        assertFalse(phone.state.unsure)
        phone.lookAgain()
        loop.advance(1)
        assertTrue(phone.state.unsure)
        loop.advance(60000)
        assertEquals(1, line.attempts)
        assertNull(desk.state.room)
        phone.lookAgain()
        loop.advance(1000)
        assertFalse(phone.state.unsure)
        assertEquals(10000L, line.avoidedFor)
        assertEquals(1, desk.state.room!!.phonesIn)
        desk.closeJoining()
        loop.advance(70000)
        assertNotNull(phone.state.room?.digits)
        assertEquals(2, line.attempts)
    }

    @Test fun silentDeviceThenCoach() = wrongDevice(null)
    @Test fun unsignedTextDoesNotStopTheClock() = wrongDevice("""{"type":"joined","keyHashes":[]}""")

    @Test fun playersWhoScanEarlyStayUntilEveryoneIsIn() {
        phones.forEachIndexed { i, phone ->
            phone.join(desk.state.codes[i])
            loop.advance(15000)
        }
        assertEquals(5, desk.state.lines)
        assertTrue(phones.all { it.state.unsure })
        desk.closeJoining()
        loop.advance()
        assertEquals(DeskPhase.DIGITS, desk.state.phase)
        assertTrue(phones.all { !it.state.unsure && it.state.room!!.digits == desk.state.room!!.digits })
        assertTrue(lines.all { it.attempts == 1 && it.avoided == 0 })
    }

    @Test fun aLoneCoachIsFoundAgainAfterTenSeconds() {
        phones.first().join(desk.state.codes.first())
        loop.advance(6000)
        phones.first().lookAgain()
        loop.advance(9999)
        assertEquals(0, desk.state.lines)
        assertEquals(0, desk.state.room!!.phonesIn)
        loop.advance(1)
        assertEquals(1, desk.state.lines)
        assertEquals(1, desk.state.room!!.phonesIn)
        desk.closeJoining()
        loop.advance(65000)
        assertNotNull(phones.first().state.room?.digits)
        assertEquals(1, lines.first().avoided)
    }

    @Test fun onlyTheTakenSeatLosesItsCode() {
        assertTrue(desk.state.taken.isEmpty())
        phones[2].join(desk.state.codes[2])
        loop.advance()
        assertEquals(setOf(3), desk.state.taken)
        phones[2].leave()
        loop.advance()
        assertEquals(setOf(3), desk.state.taken)
    }

    @Test fun aPhoneThatLeftIsNotCounted() {
        phones.first().join(desk.state.codes.first())
        loop.advance()
        phones.first().leave()
        loop.advance()
        assertEquals(0, desk.state.room!!.phonesIn)
        assertEquals(listOf(1), desk.state.room!!.missing)
        desk.closeJoining()
        assertEquals(DeskPhase.JOINING, desk.state.phase)
    }

    @Test fun startingWaitsForAConnectionAndKeepsTheSignedRound() {
        phones[0].join(desk.state.codes[0])
        loop.advance()
        desk.closeJoining()
        loop.advance()
        phones[0].sameDigits()
        phones[0].active(false)
        loop.advance()
        assertEquals(0, desk.state.lines)
        desk.startRound(round.toString(), goals)
        assertEquals("No phone is connected. Wait for one to come back.", desk.state.fault)
        assertEquals(DeskPhase.DIGITS, desk.state.phase)
        phones[0].active(true)
        loop.advance()
        desk.startRound(round.toString(), goals)
        loop.advance()
        assertEquals(DeskPhase.DRAWING, desk.state.phase)
        assertTrue(mayGiveVerdict(round.toString(), desk.state.roundJson))
    }

    @Test fun theAppClosedHalfwayThroughLeaving() {
        // The text went first, so only the key is left.
        phones[0].join(desk.state.codes[0])
        loop.advance()
        phones[0].close()
        files[0].clear()
        phones[0] = PlayerRoom(loop, lines[0], files[0])
        phones[0].join(desk.state.codes[0])
        loop.advance()
        assertNull(phones[0].state.fault)
        assertNotNull(files[0].read())
    }

    @Test fun aSavedRoomWithoutItsKeyJoinsAgainOnlyAfterAScan() {
        phones[1].join(desk.state.codes[1])
        loop.advance()
        val saved = files[1].read()!!
        phones[1].leave()
        files[1].save(saved.invite, saved.text)
        phones[1].comeBack()
        assertEquals("This phone lost its key. Start a new room.", phones[1].state.fault)
        assertTrue(files[1].read()!!.text == saved.text)
        phones[1].join(desk.state.codes[1])
        loop.advance()
        assertNull(phones[1].state.fault)
        assertTrue(files[1].read()!!.text != saved.text)
    }

    @Test fun oldDigitsAndAnUnsignedReplyCannotVouchForANewLine() {
        start(1)
        lines.first().fakeFirst = true
        lines.first().unsigned = "{}"
        lines.first().drop()
        loop.advance(7000)
        assertEquals(1, lines.first().avoided)
        loop.advance(7000)
        assertEquals(LinkState.READY, phones.first().state.link)
        assertEquals(1, lines.first().avoided)
    }

    @Test fun openingHasItsOwnWaitAfterEveryoneLocks() {
        start(2)
        loop.advance(30000)
        for (i in 0..1) phones[i].lock(draft(i))
        loop.advance(29999)
        assertEquals(DeskPhase.OPENING, desk.state.phase)
        assertEquals(1, desk.state.secondsLeft)
        desk.goOn()
        loop.advance(1)
        assertNull(desk.state.room!!.seats)
        assertEquals(0, desk.state.secondsLeft)
        desk.goOn()
        loop.advance()
        assertNotNull(desk.state.room!!.seats)
    }

    @Test fun pausingCancelsTheOldDeadlineAndKeepsTheSameRoom() {
        val player = phones.first()
        val code = desk.state.codes.first()
        player.join(code)
        loop.advance(5000)
        player.active(false)
        desk.active(false)
        loop.advance(10000)
        assertEquals(LinkState.PAUSED, player.state.link)
        assertEquals(0, lines.first().avoided)
        desk.active(true)
        player.active(true)
        loop.advance()
        assertTrue(desk.state.codes.first() == code)
        desk.closeJoining()
        loop.advance()
        assertFalse(player.state.digitsConfirmed)
        player.sameDigits()
        loop.advance(10000)
        assertTrue(player.state.digitsConfirmed)
        assertEquals(LinkState.READY, player.state.link)
        assertEquals(0, lines.first().avoided)
    }

    @Test fun aBluetoothConnectionAloneCannotStartTheNextRound() {
        start()
        play()
        val previous = assertNotNull(desk.state.roundJson)
        phones.forEach { it.active(false) }
        loop.advance()
        lines.first().stallIncoming = true
        phones.first().active(true)
        loop.advance()
        assertEquals(1, desk.state.lines)
        desk.nextRound(round.toString(), goals)
        assertEquals(NO_PHONE, desk.state.fault)
        assertEquals(DeskPhase.SHOWN, desk.state.phase)
        assertEquals(previous, desk.state.roundJson)
    }

    @Test fun twoConnectionsFromOnePhoneCannotStandInForAnother() {
        start()
        play()
        lines[0].losePlayerEnd()
        phones[1].active(false)
        loop.advance(1000)
        assertEquals(5, desk.state.lines)
        assertEquals(4, desk.state.readyPhones)
        desk.finish(NearbyCard("Wait.", List(5) { "Stay where you start." }))
        loop.advance()
        assertTrue(desk.state.cardsPending)
        lines[0].releaseOldEnd()
        loop.advance()
        assertEquals(4, desk.state.readyPhones)
    }

    @Test fun aCopiedKeyReplyCannotTakeAPlayersPlace() {
        var copied: String? = null
        val watched = object : Line by lines[0] {
            override fun send(peer: Pipe, text: String) {
                if (keyReply(text) != null) copied = text
                lines[0].send(peer, text)
            }
        }
        phones[0] = PlayerRoom(loop, watched, files[0])
        start()
        play()
        val stranger = air.player()
        stranger.open(serviceId(inviteDetails(readCode(desk.state.codes.first())).first), object : Line.Events {
            override fun ready() = Unit
            override fun up(peer: Pipe) = stranger.send(peer, assertNotNull(copied))
            override fun got(peer: Pipe, text: String) = Unit
            override fun gone(peer: Pipe) = Unit
            override fun failed(fault: String) = Unit
        })
        loop.advance()
        assertEquals(6, desk.state.lines)
        assertEquals(5, desk.state.readyPhones)
        val card = NearbyCard("Wait.", List(5) { "Stay where you start." })
        desk.finish(card)
        loop.advance()
        assertTrue(phones.all { it.state.card == card })
        loop.advance(3000)
        assertFalse(desk.state.cardsPending)
    }

    @Test fun cardReturnsWithThePhone() {
        start()
        play()
        lines.first().drop()
        val card = NearbyCard("Wait.", List(5) { "Stay where you start." })
        desk.finish(card)
        loop.advance()
        assertNull(phones.first().state.card)
        assertTrue(phones.drop(1).all { it.state.card == card })
        assertTrue(desk.state.cardsPending)
        loop.advance(4000)
        assertFalse(desk.state.cardsPending)
        assertEquals(card, phones.first().state.card)
        lines.forEach { it.drop() }
        loop.advance(1000)
        assertFalse(desk.state.cardsPending) // Every phone has its card, so all of them may hang up.
        phones[0].close()
        phones[0] = PlayerRoom(loop, lines[0], files[0])
        phones[0].comeBack()
        assertEquals(card, phones.first().state.card)
    }

    @Test fun oldPlayerKeepsTheSentenceWithoutReceivingACard() {
        val line = lines.first()
        val legacy = object : Line by line {
            override fun open(service: java.util.UUID, events: Line.Events) {
                line.open(service, object : Line.Events by events {
                    override fun got(peer: Pipe, text: String) {
                        assertFalse(text.startsWith(CardKey.PREFIX))
                        events.got(peer, text)
                    }
                })
            }
            override fun send(peer: Pipe, text: String) {
                if (!text.startsWith(CardKey.PREFIX)) line.send(peer, text)
            }
        }
        phones[0] = PlayerRoom(loop, legacy, files.first())
        start()
        play()
        val before = phones.first().state.room!!.roundJson
        val card = NearbyCard("Wait.", List(5) { "Stay where you start." })
        desk.finish(card)
        loop.advance()
        assertNotNull(before)
        assertTrue(desk.state.cardsPending)
        assertEquals(before, phones.first().state.room!!.roundJson)
        assertNull(phones.first().state.card)
        assertTrue(phones.drop(1).all { it.state.card == card })
    }

    @Test fun oldCoachGetsOnlyOriginalMessages() {
        desk.close()
        val coach = newCoachRoom()
        lateinit var link: RoomLink
        fun send(step: CoachState) {
            assertNull(step.fault)
            for (out in step.send) link.send(out.line, out.text)
        }
        link = RoomLink(loop, air.coach, true, {}, {}, { id, text ->
            assertFalse(text.startsWith(CardKey.PREFIX))
            send(coach.got(id, text))
        }, {})
        try {
            val invites = coach.invites()
            link.start(serviceId(inviteDetails(invites.first()).first))
            phones.forEachIndexed { index, phone -> phone.join(writeCode(invites[index])) }
            loop.advance()
            send(coach.closeJoining())
            loop.advance()
            phones.forEach { it.sameDigits() }
            val old = JsonObject(round + ("id" to JsonPrimitive(java.util.UUID.randomUUID().toString())))
            send(coach.startRound(old.toString(), goals))
            loop.advance()
            phones.forEachIndexed { index, phone -> phone.lock(draft(index)) }
            loop.advance()
            for (phone in phones) {
                assertTrue(phone.state.shown)
                assertNull(phone.state.card)
                val signed = assertNotNull(phone.state.room?.roundJson)
                assertEquals(old.getValue("wording"), Json.parseToJsonElement(signed).jsonObject["wording"])
            }
        } finally {
            link.stop()
            coach.close()
        }
    }

    @Test fun cardsAreBoundToOneRoundAndVersion() {
        val key = CardKey()
        assertNull(CardKey.request(java.util.UUID.randomUUID().toString()))
        assertNotNull(CardKey.request(key.id))
        val card = NearbyCard("Wait.", List(5) { "Stay where you start." })
        val packet = key.sign(card)
        assertEquals(card, CardKey.read(packet, key.id))
        assertNull(CardKey.read(packet, CardKey().id))
        assertNull(CardKey.read(packet.replace("card:1:", "card:2:"), key.id))
        assertNull(CardKey.read(packet + "AA", key.id))
    }

    @Test fun fivePlayersFinishTwice() {
        air.pieceSize = 1
        start()
        play()
        val next = JsonObject(round + ("id" to JsonPrimitive("made-up-round-2")))
        desk.nextRound(next.toString(), goals)
        loop.advance()
        assertTrue(phones.all { !it.state.room!!.locked })
        play()
    }

    @Test fun beforeLockAfterLockAndDuringOpen() {
        start()
        phones[0].draw(draft(0), ToolSetting("made-up", 0.65))
        assertEquals(ToolSetting("made-up", 0.65), files[0].read()?.tool)
        lines[0].drop()
        loop.advance(999)
        assertEquals(LinkState.RETRYING, phones[0].state.link)
        loop.advance(1)
        assertTrue(phones[0].state.room!!.drawingJson!!.contains(".701"))
        phones[0].lock(draft(0))
        loop.advance()
        phones[0].close()
        loop.advance()
        phones[0] = PlayerRoom(loop, lines[0], RoomFile(folders[0]))
        phones[0].comeBack()
        loop.advance()
        assertTrue(phones[0].state.room!!.locked)
        assertEquals(ToolSetting("made-up", 0.65), phones[0].state.tool)
        assertEquals(1, desk.state.room!!.lockedCount)
        lines[0].cutBefore = { ".701" in it }
        for (i in 1..4) phones[i].lock(draft(i))
        loop.advance()
        assertEquals(SeatState.LOCKED_NOT_OPENED, desk.state.room!!.seats!![0])
        loop.advance(1000)
        assertEquals(SeatState.OPENED_LATE, desk.state.room!!.seats!![0])
        assertTrue(phones.all { it.state.room!!.seats == desk.state.room!!.seats })
    }

    @Test fun onePlayerNeverLocksOrSigns() {
        start()
        lines.last().stallIncoming = true
        for (i in 0..3) phones[i].lock(draft(i))
        loop.advance()
        // The bridge measures this on its own monotonic clock. Advancing TestLoop alone cannot close a round.
        Thread.sleep(30000)
        loop.advance(30000)
        desk.closeRound()
        loop.advance()
        assertEquals(DeskPhase.OPENING, desk.state.phase)
        loop.advance(30000)
        desk.goOn()
        loop.advance()
        val seats = List(4) { SeatState.ANSWERED } + SeatState.NO_ANSWER
        assertEquals(seats, desk.state.room!!.seats)
        assertTrue(phones.take(4).all { it.state.room!!.seats == seats })
    }

    @Test fun aPlayerWhoDidNotLockSeesThatTheRoundIsClosed() {
        start()
        lines.first().stallIncoming = true
        for (i in 0..3) phones[i].lock(draft(i))
        loop.advance()
        assertFalse(phones.last().state.closed)
        Thread.sleep(30000)
        loop.advance(30000)
        desk.closeRound()
        loop.advance()
        assertEquals(DeskPhase.OPENING, desk.state.phase)
        val late = phones.last().state
        assertTrue(late.closed && !late.room!!.locked && late.room.seats == null)
        phones.last().close()
        phones[4] = PlayerRoom(loop, lines[4], files[4])
        phones.last().comeBack()
        assertTrue(phones.last().state.closed)
    }

    @Test fun silentPhoneDoesNotBlockTheOtherFour() {
        start()
        phones.forEachIndexed { i, phone -> phone.lock(draft(i)) }
        lines.last().stallIncoming = true
        loop.advance()
        assertEquals(5, desk.state.room!!.lockedCount)
        assertNull(desk.state.room!!.seats)
        loop.advance(30000)
        desk.goOn()
        loop.advance()
        val seats = desk.state.room!!.seats!!
        assertEquals(List(4) { SeatState.ANSWERED }, seats.take(4))
        assertEquals(SeatState.LOCKED_NOT_OPENED, seats.last())
        assertTrue(phones.take(4).all { it.state.room!!.seats == seats })
    }

    @Test fun onlyThePlayerCanOpenWithTwoSignatures() {
        start(2)
        desk.closeRound()
        assertNotNull(desk.state.fault)
        for (i in 0..1) phones[i].lock(draft(i))
        loop.advance()
        assertTrue(phones.take(2).all { it.state.room!!.missing != null })
        assertNull(desk.state.room!!.seats)
        phones[0].openAnyway()
        loop.advance()
        // This phone opened. The coach still waits for the other one, so there is nothing to show.
        assertNotNull(phones[0].state.room!!.seats)
        assertFalse(phones[0].state.shown)
        phones[1].openAnyway()
        loop.advance()
        assertTrue(phones.take(2).all { it.state.shown })
        assertEquals(List(2) { SeatState.ANSWERED } + List(3) { SeatState.NO_ANSWER }, desk.state.room!!.seats)
    }

    @Test fun oldLineAndNewLineCanOverlap() {
        start()
        lines[0].losePlayerEnd()
        loop.advance(1000)
        assertEquals(6, desk.state.lines)
        lines[0].releaseOldEnd()
        loop.advance()
        assertEquals(5, desk.state.lines)
        play()
    }

    @Test fun aSecondPhoneCannotTakeTheSeat() {
        phones[0].join(desk.state.codes[0])
        loop.advance()
        phones[1].join(desk.state.codes[0])
        loop.advance()
        assertEquals("Another phone tried a seat code that was used already. If a player lost their place, start a new room.", desk.state.fault)
        lines[1].drop()
        loop.advance(1000)
        assertNull(desk.state.fault)
        assertEquals(1, desk.state.room!!.phonesIn)
        desk.closeJoining()
        loop.advance()
        assertTrue(phones[0].state.room!!.digits != null && phones[1].state.room!!.digits == null)
    }

    @Test fun leavingForgetsTheFileAndKey() {
        start()
        val saved = files[0].read()!!
        phones[0].leave()
        loop.advance()
        assertTrue(folders[0].listFiles()!!.isEmpty())
        val error = assertFailsWith<DuckException.CannotComeBack> {
            comeBack(saved.invite, saved.text, files[0].store(saved.invite))
        }
        assertEquals(Unusable.KEY_GONE, error.why)
    }

    @Test fun reopeningWithTheWrongCodeKeepsTheSavedRoom() {
        start()
        phones[0].close()
        loop.advance()
        val before = files[0].read()!!
        CoachDesk(loop, MemoryAir(loop).coach).use { other ->
            for (code in listOf(desk.state.codes[1], other.state.codes[0])) {
                phones[0].join(code)
                assertTrue(phones[0].state.savedConflict)
                phones[0].leave()
                assertTrue(before.text == files[0].read()!!.text)
            }
        }
        phones[0].comeBack()
        loop.advance()
        assertFalse(phones[0].state.savedConflict)
        assertEquals(1, phones[0].state.seat)
        assertEquals(desk.state.roundJson, phones[0].state.room!!.roundJson)
    }

    @Test fun confirmingOneSavedSeatCannotEraseAnother() {
        start(2)
        phones[0].close()
        loop.advance()
        val first = files[0].read()!!
        val target = phones[0].savedToLeave()
        assertEquals(1, target.seat)
        val second = files[1].read()!!
        files[0].save(second.invite, second.text)
        phones[0].discard(target)
        assertTrue(files[0].read()!!.invite == second.invite)
        files[0].save(first.invite, first.text)
        phones[0].discard(target)
        assertNull(files[0].read())
        val error = assertFailsWith<DuckException.CannotComeBack> {
            comeBack(first.invite, first.text, files[0].store(first.invite))
        }
        assertEquals(Unusable.KEY_GONE, error.why)
    }

    @Test fun aDamagedRoomCanBeLeftAndThePhoneJoinsAgain() {
        fun damage(how: String) = java.io.File(folders[0], "nearby.json").run {
            if (how == "file") writeText("{") else files[0].save(files[0].read()!!.invite, "{}")
        }
        phones[0].join(desk.state.codes[0])
        loop.advance()
        for ((i, how) in listOf("file", "state").withIndex()) {
            phones[0].close()
            damage(how)
            phones[0] = PlayerRoom(loop, lines[0], files[0])
            phones[0].comeBack()
            assertNotNull(phones[0].state.fault, how)
            phones[0].discard(phones[0].savedToLeave())
            assertNull(phones[0].state.fault, how)
            assertNull(files[0].read(), how)
            phones[0].join(desk.state.codes[i + 1])
            loop.advance()
            assertNull(phones[0].state.fault, how)
            assertEquals(i + 2, phones[0].state.seat, how)
        }
    }

    @Test fun firstSaveFailsBeforeTheLineOpens() {
        val file = files[0]
        phones[0] = PlayerRoom(loop, lines[0], object : RoomStorage by file {
            override fun save(invite: String, text: String, tool: ToolSetting?, packet: String?) = throw IOException()
        })
        phones[0].join(desk.state.codes[0])
        loop.advance()
        assertEquals(0, lines[0].attempts)
        assertEquals(0, lines[0].sent)
        assertTrue(phones[0].state.stopped)
        assertContains(phones[0].state.fault!!, "Free up space")
    }

    @Test fun failureBeforeSendingStopsUntilRestored() {
        var full = false
        val file = files[0]
        phones[0] = PlayerRoom(loop, lines[0], object : RoomStorage by file {
            override fun save(invite: String, text: String, tool: ToolSetting?, packet: String?) {
                if (full) throw IOException()
                file.save(invite, text, tool, packet)
            }
        })
        start()
        val before = lines[0].sent
        full = true
        phones[0].lock(draft(0))
        loop.advance(16000)
        assertEquals(before, lines[0].sent)
        assertEquals(0, desk.state.room!!.lockedCount)
        assertContains(phones[0].state.fault!!, "Free up space")
        full = false
        phones[0].comeBack()
        loop.advance()
        assertFalse(phones[0].state.room!!.locked)
        phones[0].lock(draft(0))
        loop.advance()
        assertEquals(1, desk.state.room!!.lockedCount)
    }
}

class LineTest {
    @Test fun aFullQueueDropsOnlyThatLineAndItComesBack() {
        val loop = TestLoop()
        val air = MemoryAir(loop)
        val service = serviceId("made-up-room")
        val desk = RoomLink(loop, air.coach, true, {}, {}, { _, _ -> }, {})
        val slow = air.player().apply { stallIncoming = true }
        val player = RoomLink(loop, slow, false, {}, {}, { _, _ -> }, {})
        val received = mutableListOf<String>()
        val other = RoomLink(loop, air.player(), false, {}, {}, { _, text -> received.add(text) }, {})
        desk.start(service)
        player.start(service)
        other.start(service)
        loop.advance()
        repeat(4) { desk.send(1, "é".repeat(131072)) }
        loop.advance()
        assertEquals(2, desk.count)
        desk.send(1, "a")
        desk.send(2, "ok")
        loop.advance()
        assertEquals(listOf("ok"), received)
        assertEquals(1, desk.count)
        assertEquals(LinkState.RETRYING, player.state)
        loop.advance(1000)
        assertEquals(2, desk.count)
        desk.send(3, "stuck")
        loop.advance(9999)
        assertEquals(2, desk.count)
        loop.advance(1)
        assertEquals(1, desk.count)
        assertEquals(LinkState.READY, other.state)
        loop.advance(1000)
        assertEquals(LinkState.READY, player.state)
    }

    @Test fun aStuckWriteEndsOnlyItsOwnLine() {
        val loop = TestLoop()
        var gone = 0
        var attempts = 0
        val stuck = Pipe(loop, 1, { attempts++; true }, { fail() }, { gone++ })
        val working = Pipe(loop, 20, { true }, { fail() }, { fail() })
        stuck.send("a")
        stuck.send("b")
        working.send("a")
        working.sent(true)
        loop.advance(10000)
        stuck.sent(true)
        assertEquals(1, gone)
        assertEquals(1, attempts)
    }

    @Test fun eachReplyFreesOnlyThePayloadSentAndRestartsTheClock() {
        val loop = TestLoop()
        var gone = false
        val pipe = Pipe(loop, 5, { true }, { fail() }, { gone = true })
        repeat(4) { pipe.send("a".repeat(262144)) }
        loop.advance(9999)
        pipe.sent(true) // Four length bytes and one payload byte.
        pipe.send("b")
        loop.advance(9999)
        assertFalse(gone)
        pipe.send("c")
        loop.advance()
        assertTrue(gone)
    }

    @Test fun retriesUntilLeaveAndPausesWithTheApp() {
        val loop = TestLoop()
        val air = MemoryAir(loop)
        val player = air.player()
        val link = RoomLink(loop, player, false, {}, {}, { _, _ -> }, {})
        link.start(serviceId("made-up-room"))
        loop.advance()
        for ((i, delay) in listOf(1, 2, 4, 8, 8).withIndex()) {
            loop.advance(delay * 1000L - 1)
            assertEquals(i + 1, player.attempts)
            loop.advance(1)
        }
        assertEquals(6, player.attempts)
        link.active(false)
        loop.advance(16000)
        assertEquals(6, player.attempts)
        link.active(true)
        loop.advance()
        assertEquals(7, player.attempts)
        link.stop()
        loop.advance(16000)
        assertEquals(7, player.attempts)
    }

    @Test fun oneByteWaitsForEachReply() {
        val loop = TestLoop()
        val pieces = mutableListOf<ByteArray>()
        val messages = mutableListOf<String>()
        var gone = false
        val pipe = Pipe(loop, 1, { pieces.add(it) }, { messages.add(it) }, { gone = true })
        pipe.send("a")
        pipe.send("é")
        val bytes = frame("a") + frame("é")
        for (i in bytes.indices) {
            assertEquals(i + 1, pieces.size)
            assertEquals(bytes[i], pieces[i].single())
            pipe.receive(pieces[i])
            pipe.sent(true)
        }
        assertEquals(listOf("a", "é"), messages)
        assertFalse(gone)
        pipe.receive(ByteArray(4))
        loop.advance()
        assertTrue(gone)
    }
}
