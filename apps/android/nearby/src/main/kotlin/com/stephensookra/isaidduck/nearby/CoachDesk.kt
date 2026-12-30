package com.stephensookra.isaidduck.nearby

import com.stephensookra.isaidduck.core.*
import kotlinx.serialization.json.*

enum class DeskPhase { JOINING, KEYS, DIGITS, DRAWING, OPENING, SHOWN, CLOSED }

const val NO_PHONE = "No phone is connected. Wait for one to come back."

class DeskView(
    val codes: List<String>,
    val lines: Int,
    val link: LinkState,
    val phase: DeskPhase,
    val room: CoachState?,
    val roundJson: String?,
    val secondsLeft: Int,
    val fault: String?,
    val played: Set<String> = emptySet(),
    val taken: Set<Int> = emptySet(),
    val card: NearbyCard? = null,
)

class CoachDesk(
    private val loop: RoomLoop,
    line: Line,
    private val show: (DeskView) -> Unit = {},
) : AutoCloseable {
    private val link = RoomLink(loop, line, true, ::publish, {}, ::received, ::lost)
    private var core: CoachRoom? = null
    private var codes = emptyList<String>()
    private var taken = emptySet<Int>()
    private var seatCodes = emptyList<JsonElement>()
    private var phase = DeskPhase.JOINING
    private var coach: CoachState? = null
    private var played = emptySet<String>()
    private val ready = mutableSetOf<Long>()
    private val subscribers = mutableSetOf<Long>()
    private var key: CardKey? = null
    private var card: NearbyCard? = null
    private var packet: String? = null
    private var signedRound: String? = null
    private var fault: String? = null
    private var warned = false
    private var secondsLeft = 0
    private var clock: Cancel? = null
    var state = DeskView(codes, 0, LinkState.CLOSED, phase, null, null, 0, null)
        private set

    init {
        try {
            val room = newCoachRoom()
            core = room
            val invites = room.invites()
            codes = invites.map(::writeCode)
            seatCodes = invites.map { Json.parseToJsonElement(it).jsonObject.getValue("seatCode") }
            link.start(serviceId(inviteDetails(invites.first()).first))
        } catch (error: DuckException) {
            fault = error.words()
            close()
        }
    }

    private fun publish() {
        state = DeskView(codes, link.count, link.state, phase, coach, signedRound, secondsLeft,
            fault ?: link.fault ?: coach?.fault, played, taken, card)
        show(state)
    }

    fun active(foreground: Boolean) = link.active(foreground)
    private fun received(id: Long, text: String) {
        if (text.startsWith(CardKey.PREFIX)) {
            if (id in ready && text == key?.let { CardKey.request(it.id) } && subscribers.add(id)) {
                packet?.let { link.send(id, it) }
            }
            return
        }
        accept(id, text)
    }

    private fun accept(id: Long, text: String) = step {
        val next = got(id, text)
        if (next.fault == null && keyReply(text)) ready.add(id)
        // A seat stays reserved if its phone drops. Only count joins the room accepted.
        if (phase == DeskPhase.JOINING && next.fault == null && next.phonesIn > (coach?.phonesIn ?: 0)) {
            val message = Json.parseToJsonElement(text).jsonObject["msg"]?.jsonPrimitive?.content
            val code = message?.let { Json.parseToJsonElement(it).jsonObject["seatCode"] }
            if (code != null) {
                val index = seatCodes.indexOf(code)
                if (index >= 0) taken = taken + (index + 1)
            }
        }
        next
    }
    private fun lost(id: Long) {
        ready.remove(id)
        subscribers.remove(id)
        step { this.lost(id) }
    }

    fun finish(decision: NearbyCard) {
        if (phase != DeskPhase.SHOWN || card != null) return
        val signer = key ?: return
        val message = try {
            signer.sign(decision)
        } catch (_: java.security.GeneralSecurityException) {
            fault = "This phone could not sign. Start a new room."
            return publish()
        }
        packet = message
        card = decision
        for (id in subscribers) link.send(id, message)
        publish()
    }

    fun closeJoining() = step(DeskPhase.KEYS) { this.closeJoining() }
    fun startRound(round: String, goals: String) {
        if (link.count == 0) {
            fault = NO_PHONE
            return publish()
        }
        if (card != null) return
        val signer = try {
            CardKey()
        } catch (_: java.security.GeneralSecurityException) {
            fault = "This phone could not sign. Start a new room."
            return publish()
        }
        val fields = Json.parseToJsonElement(round).jsonObject
        val marked = JsonObject(fields + ("id" to JsonPrimitive(signer.id)))
        step(DeskPhase.DRAWING) {
            val result = this.startRound(marked.toString(), goals)
            if (result.fault == null) {
                this@CoachDesk.key = signer
                subscribers.clear()
            }
            result
        }
    }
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
        val problem = if (next.fault == "That seat code was used already.") {
            val first = !warned
            warned = true
            if (first) "Another phone tried a seat code that was used already. If a player lost their place, start a new room." else null
        } else next.fault
        coach = next.copy(send = emptyList(), fault = problem, digits = next.digits ?: coach?.digits)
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
        if ((phase == DeskPhase.OPENING || phase == DeskPhase.KEYS) && previous != phase) {
            secondsLeft = 30
            countdown()
        } else if (phase != DeskPhase.DRAWING && phase != DeskPhase.OPENING && phase != DeskPhase.KEYS) {
            clock?.cancel()
            secondsLeft = 0
        }
        for (out in next.send) {
            // CoachState has no roundJson. Take the sealed round from the core's own envelope.
            if (signedRound == null && phase == DeskPhase.DRAWING) {
                val msg = Json.parseToJsonElement(out.text).jsonObject.getValue("msg").jsonPrimitive.content
                val round = Json.parseToJsonElement(msg).jsonObject["round"]?.jsonObject
                signedRound = round?.toString()
                round?.get("scene")?.jsonObject?.get("id")?.jsonPrimitive?.content?.let { played = played + it }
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
        clock?.cancel()
        core?.close()
        core = null
        key = null
        card = null
        packet = null
        ready.clear()
        subscribers.clear()
        phase = DeskPhase.CLOSED
        codes = emptyList()
        seatCodes = emptyList()
        coach = null
        signedRound = null
        secondsLeft = 0
        link.stop()
    }
}
