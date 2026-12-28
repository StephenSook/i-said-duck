package com.stephensookra.isaidduck.nearby

import com.stephensookra.isaidduck.core.*
import kotlinx.serialization.json.*

enum class DeskPhase { JOINING, KEYS, DIGITS, DRAWING, OPENING, SHOWN, CLOSED }

class DeskView(
    val codes: List<String>,
    val lines: Int,
    val link: LinkState,
    val phase: DeskPhase,
    val room: CoachState?,
    val roundJson: String?,
    val secondsLeft: Int,
    val fault: String?,
)

class CoachDesk(
    private val loop: RoomLoop,
    line: Line,
    private val show: (DeskView) -> Unit = {},
) : AutoCloseable {
    private val link = RoomLink(loop, line, true, ::publish, {}, ::received, ::lost)
    private var core: CoachRoom? = null
    private var codes = emptyList<String>()
    private var phase = DeskPhase.JOINING
    private var coach: CoachState? = null
    private var signedRound: String? = null
    private var fault: String? = null
    private var secondsLeft = 0
    private var clock: Cancel? = null
    private val joiningDrops = mutableMapOf<Long, Cancel>()
    var state = DeskView(codes, 0, LinkState.CLOSED, phase, null, null, 0, null)
        private set

    init {
        try {
            val room = newCoachRoom()
            core = room
            val invites = room.invites()
            codes = invites.map(::writeCode)
            link.start(serviceId(inviteDetails(invites.first()).first))
        } catch (error: DuckException) {
            fault = error.words()
            close()
        }
    }

    private fun publish() {
        state = DeskView(codes, link.count, link.state, phase, coach, signedRound, secondsLeft,
            fault ?: link.fault ?: coach?.fault)
        show(state)
    }

    fun active(foreground: Boolean) = link.active(foreground)
    private fun received(id: Long, text: String) = step { got(id, text) }
    private fun lost(id: Long) {
        if (phase != DeskPhase.JOINING) return step { this.lost(id) }
        // The first signed reply waits for closeJoining. Hold a join through one
        // search window while the coach shows the other codes. No pipe stays open.
        joiningDrops[id] = loop.later(75000) {
            joiningDrops.remove(id)
            step { this.lost(id) }
        }
    }

    fun closeJoining() {
        step(DeskPhase.KEYS) { this.closeJoining() }
        // Once the list is sealed, a returning phone must still supply its own key.
        for ((id, timer) in joiningDrops.toMap()) {
            timer.cancel()
            step { this.lost(id) }
        }
        joiningDrops.clear()
    }
    fun startRound(round: String, goals: String) = step(DeskPhase.DRAWING) { this.startRound(round, goals) }
    fun nextRound(round: String, goals: String) = startRound(round, goals)
    fun closeRound() = step(DeskPhase.OPENING) { this.closeRound() }
    fun goOn() {
        if (phase == DeskPhase.OPENING && secondsLeft == 0) step { this.goOn() }
    }

    private fun step(change: DeskPhase? = null, action: CoachRoom.() -> CoachState) {
        val room = core ?: return
        val next = try {
            room.action()
        } catch (error: DuckException) {
            fault = error.words()
            if (error is DuckException.Unreadable) return publish()
            return close()
        }
        fault = null
        val previous = phase
        coach = next.copy(send = emptyList())
        if (next.fault == null && change != null) {
            if (change == DeskPhase.DRAWING) {
                secondsLeft = 30
                signedRound = null
                phase = change
                countdown()
            } else if (change != DeskPhase.KEYS || phase == DeskPhase.JOINING) phase = change
        }
        if (phase == DeskPhase.KEYS && next.digits != null) phase = DeskPhase.DIGITS
        if (phase == DeskPhase.DRAWING && next.lockedCount == next.phonesIn) phase = DeskPhase.OPENING
        if (next.seats != null) phase = DeskPhase.SHOWN
        if (phase == DeskPhase.OPENING && previous != phase) {
            secondsLeft = 30
            countdown()
        } else if (phase != DeskPhase.DRAWING && phase != DeskPhase.OPENING) {
            clock?.cancel()
            secondsLeft = 0
        }
        for (out in next.send) {
            // CoachState has no roundJson. Take the sealed round from the core's own envelope.
            if (signedRound == null && phase == DeskPhase.DRAWING) {
                val msg = Json.parseToJsonElement(out.text).jsonObject.getValue("msg").jsonPrimitive.content
                signedRound = Json.parseToJsonElement(msg).jsonObject["round"]?.toString()
            }
            link.send(out.line, out.text)
        }
        publish()
    }

    private fun countdown() {
        clock?.cancel()
        if (secondsLeft > 0) clock = loop.later(1000) {
            secondsLeft--
            publish()
            countdown()
        }
    }

    override fun close() {
        joiningDrops.values.forEach { it.cancel() }
        joiningDrops.clear()
        clock?.cancel()
        core?.close()
        core = null
        phase = DeskPhase.CLOSED
        codes = emptyList()
        coach = null
        signedRound = null
        secondsLeft = 0
        link.stop()
    }
}
