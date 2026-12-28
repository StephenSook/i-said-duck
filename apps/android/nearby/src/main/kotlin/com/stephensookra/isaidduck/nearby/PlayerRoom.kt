package com.stephensookra.isaidduck.nearby

import com.stephensookra.isaidduck.core.*
import com.stephensookra.isaidduck.core.comeBack as restorePhone
import kotlinx.serialization.json.*

const val ROOM_NOTICE = "Room with no internet. Your arrow stays on this phone until the round is closed."

class PlayerView(
    val seat: Int?,
    val room: PhoneState?,
    val link: LinkState,
    val fault: String?,
    val stopped: Boolean,
    val digitsConfirmed: Boolean,
)

internal fun DuckException.words(): String = when (this) {
    is DuckException.BadInvite -> "Scan the code for your seat again."
    is DuckException.ToolsFailed -> "This phone could not sign. Start a new room."
    is DuckException.NotSaved -> "Nothing was sent. Free up space and reopen the room."
    is DuckException.CannotComeBack -> when (why) {
        Unusable.OTHER_ROOM, Unusable.OTHER_SEAT -> "Open your saved room or scan its code."
        Unusable.DAMAGED -> "The saved room is damaged. Start a new room."
        Unusable.KEY_GONE -> "This phone lost its key. Start a new room."
    }
    is DuckException.RoomOver -> "This room is over. Start a new room."
    is DuckException.Unreadable -> "Check the round and try again."
}

internal fun inviteDetails(invite: String): Pair<String, Int> {
    val data = Json.parseToJsonElement(invite).jsonObject
    return data.getValue("room").jsonPrimitive.content to data.getValue("seat").jsonPrimitive.int
}

class PlayerRoom(
    private val loop: RoomLoop,
    line: Line,
    private val file: RoomStorage,
    private val show: (PlayerView) -> Unit = {},
) : AutoCloseable {
    private var number: Long? = null
    private val link = RoomLink(loop, line, false, ::publish, ::connected, ::received, { lost() })
    private var core: PhoneRoom? = null
    private var deadline: Cancel? = null
    private var clock: Cancel? = null
    private var seat: Int? = null
    private var phone: PhoneState? = null
    private var fault: String? = null
    private var stopped = false
    private var mustLeave = false
    private var digitsConfirmed = false
    var state = PlayerView(null, null, LinkState.CLOSED, null, false, false)
        private set

    private fun publish() {
        state = PlayerView(seat, phone, link.state, fault ?: link.fault ?: phone?.fault, stopped, digitsConfirmed)
        show(state)
    }

    fun join(code: String) = enter(code)
    fun comeBack() = enter(null)

    private fun enter(code: String?) {
        if (mustLeave || (core != null && !stopped)) return
        val saved = try {
            file.read()
        } catch (_: Exception) {
            fault = "Could not read the saved room. Reopen the app."
            return publish()
        }
        try {
            val invite = code?.let(::readCode) ?: saved?.invite ?: throw BadCode("Scan your seat code to join.")
            val (room, place) = inviteDetails(invite)
            val store = file.store(invite)
            core?.close()
            core = null
            core = if (saved == null) joinRoom(invite, store) else restorePhone(invite, saved.text, store)
            seat = place
            fault = null
            stopped = false
            link.start(serviceId(room))
            // Show the stored drawing even if the coach is still out of reach.
            if (saved != null) step { tick() }
            return
        } catch (bad: BadCode) {
            fault = bad.message
        } catch (error: DuckException) {
            fault = if (error is DuckException.NotSaved && saved == null) {
                "Nothing was sent. Free up space and scan the code again."
            } else error.words()
            stopped = true
            mustLeave = error is DuckException.ToolsFailed
        } catch (_: IllegalArgumentException) {
            fault = BadCode().message
        } catch (_: NoSuchElementException) {
            fault = BadCode().message
        }
        publish()
    }

    private fun connected(id: Long) {
        number = id
        deadline = loop.later(6000) { if (number == id) link.tryAnother(id) }
        step { this.connected() }
    }

    private fun lost() {
        deadline?.cancel()
        deadline = null
        number = null
    }

    private fun received(id: Long, text: String) {
        if (id != number) return
        step {
            val next = got(text)
            // Only a signed list makes the core send our key, including on reconnect.
            // Old digits survive a drop. A clock tick can send other messages.
            if (deadline != null && (next.phonesIn != phone?.phonesIn ||
                    next.warnings.any { it.round == null && it !in phone?.warnings.orEmpty() } ||
                    next.send.any { envelope ->
                        val msg = Json.parseToJsonElement(envelope).jsonObject.getValue("msg").jsonPrimitive.content
                        Json.parseToJsonElement(msg).jsonObject["type"] == JsonPrimitive("key")
                    })) {
                deadline?.cancel()
                deadline = null
            }
            next
        }
    }

    fun active(foreground: Boolean) = link.active(foreground)
    fun sameDigits() = step(confirming = true) { this.sameDigits() }
    fun draw(draft: String) = step { this.draw(draft) }
    fun lock(draft: String) = step { this.lock(draft) }
    fun reason(reason: String) = step { this.reason(reason) }
    fun openAnyway() = step { this.openAnyway() }

    private fun step(confirming: Boolean = false, action: PhoneRoom.() -> PhoneState) {
        if (stopped) return
        val room = core ?: return
        val next = try {
            room.action()
        } catch (error: DuckException) {
            fault = error.words()
            if (error is DuckException.Unreadable) return publish()
            stopped = true
            mustLeave = error !is DuckException.NotSaved
            return disconnect()
        }
        fault = null
        if (confirming && next.fault == null) digitsConfirmed = true
        phone = next.copy(send = emptyList())
        number?.let { id -> next.send.forEach { link.send(id, it) } }
        if (next.roundJson == null || next.seats != null) {
            clock?.cancel()
            clock = null
        } else if (clock == null) {
            clock = loop.later(1000) {
                clock = null
                step { tick() }
            }
        }
        publish()
    }

    private fun disconnect() {
        clock?.cancel()
        clock = null
        lost()
        link.stop()
    }

    // A room that nobody can open again must not keep this phone out of the next one.
    private fun openToEnd() {
        val saved = try {
            file.read() ?: return
        } catch (_: IllegalArgumentException) {
            return file.clear()
        } catch (_: NoSuchElementException) {
            return file.clear()
        } catch (_: java.nio.charset.CharacterCodingException) {
            return file.clear()
        }
        try {
            core = restorePhone(saved.invite, saved.text, file.store(saved.invite))
        } catch (_: DuckException.CannotComeBack) {
            file.clear()
        } catch (_: DuckException.BadInvite) {
            file.clear()
        }
    }

    /** Leave forgets the key, unless the saved room is too damaged to reach it. Closing just releases the handle for a later comeBack. */
    fun leave() {
        try {
            if (core == null) openToEnd()
            core?.end()
        } catch (_: Exception) {
            stopped = true
            mustLeave = true
            fault = "Could not clear the room. Try leaving again."
            return disconnect()
        }
        close()
    }

    override fun close() {
        core?.close()
        core = null
        seat = null
        phone = null
        fault = null
        stopped = false
        mustLeave = false
        digitsConfirmed = false
        disconnect()
    }
}
