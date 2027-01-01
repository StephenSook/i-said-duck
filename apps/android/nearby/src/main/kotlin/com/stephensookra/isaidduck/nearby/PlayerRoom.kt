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
    /** Nothing signed came. Only the player can see whether the coach's screen counts them. */
    val unsure: Boolean = false,
    val savedConflict: Boolean = false,
    /** The coach closed the round, so an arrow that is not locked stays out. */
    val closed: Boolean = false,
    /** The coach's list of arrows is here. Before that the core already has seats, but not what they drew. */
    val shown: Boolean = true,
    val card: NearbyCard? = null,
    val tool: ToolSetting? = null,
)

class LeaveTarget internal constructor(internal val saved: SavedRoom?, val seat: Int?)

internal fun DuckException.words(): String = when (this) {
    is DuckException.BadInvite -> "Scan the code for your seat again."
    is DuckException.ToolsFailed -> "This phone could not sign. Start a new room."
    is DuckException.NotSaved -> "Nothing was sent. Free up space and reopen the room."
    is DuckException.CannotComeBack -> when (why) {
        Unusable.OTHER_ROOM, Unusable.OTHER_SEAT -> "Open your saved room or scan its code."
        Unusable.DAMAGED -> "The saved room is damaged. Start a new room."
        Unusable.KEY_GONE -> "This phone lost its key. Start a new room."
    }
    is DuckException.AlreadyJoined -> "This phone is in that room already. Open your saved room."
    is DuckException.RoomOver -> "This room is over. Start a new room."
    is DuckException.Unreadable -> "Check the round and try again."
}

internal fun inviteDetails(invite: String): Pair<String, Int> {
    val data = Json.parseToJsonElement(invite).jsonObject
    val seat = data.getValue("seat").jsonPrimitive
    require(!seat.isString && seat.int in 1..5)
    return data.getValue("room").jsonPrimitive.content to seat.int
}

private class Progress(val closed: Boolean, val shown: Boolean)

/**
 * The core saves the list of the closed round as soon as it comes, before anybody has signed it.
 * If a newer core saves this in another way, the page shows what came. It must not wait forever.
 */
private fun progress(text: String): Progress = try {
    // The core puts its state in the envelope as a text.
    val state = Json.parseToJsonElement(text).jsonObject.getValue("state").jsonPrimitive.content
    val now = Json.parseToJsonElement(state).jsonObject["now"] as? JsonObject
    Progress(
        now?.get("waiting") is JsonArray || (now?.get("signed") as? JsonArray).orEmpty().isNotEmpty(),
        now?.getValue("shown")?.jsonPrimitive?.boolean == true,
    )
} catch (_: IllegalArgumentException) {
    Progress(closed = false, shown = true)
} catch (_: NoSuchElementException) {
    Progress(closed = false, shown = true)
} catch (_: IllegalStateException) {
    Progress(closed = false, shown = true)
}

internal fun keyReply(envelope: String): JsonObject? = runCatching {
    val msg = Json.parseToJsonElement(envelope).jsonObject.getValue("msg").jsonPrimitive.content
    Json.parseToJsonElement(msg).jsonObject.takeIf { it["type"] == JsonPrimitive("key") }
}.getOrNull()

class PlayerRoom(
    private val loop: RoomLoop,
    line: Line,
    private val file: RoomStorage,
    private val show: (PlayerView) -> Unit = {},
) : AutoCloseable {
    private var requested: String? = null
    private var packet: String? = null
    private var card: NearbyCard? = null
    private var tool: ToolSetting? = null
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
    private var unsure = false
    private var savedConflict = false
    private var progress = Progress(closed = false, shown = false)
    var state = PlayerView(null, null, LinkState.CLOSED, null, false, false)
        private set

    private fun publish() {
        state = PlayerView(seat, phone, link.state, fault ?: link.fault ?: phone?.fault, stopped, digitsConfirmed, unsure, savedConflict, progress.closed, progress.shown, card, tool)
        show(state)
    }

    fun join(code: String) = enter(code)
    fun comeBack() = enter(null)

    private fun enter(code: String?) {
        if (mustLeave || (core != null && !stopped)) return
        savedConflict = false
        val saved = try {
            file.read()
        } catch (_: Exception) {
            fault = "Could not read the saved room. Reopen the app."
            return publish()
        }
        try {
            val invite = code?.let(::readCode) ?: saved?.invite ?: throw BadCode("Scan your seat code to join.")
            val [room, place] = inviteDetails(invite)
            if (saved != null && code != null && saved.invite != invite) {
                savedConflict = true
                fault = "This phone has a different room or seat saved."
                return publish()
            }
            tool = saved?.tool
            packet = saved?.packet
            val disk = file.store(invite, { packet }) { tool }
            val store = object : RoomStore {
                override fun save(state: String) = disk.save(state).also { progress = progress(state) }
                override fun clear() = disk.clear().also { progress = Progress(closed = false, shown = false) }
            }
            progress = saved?.let { progress(it.text) } ?: Progress(closed = false, shown = false)
            core?.close()
            core = null
            core = saved?.let {
                try {
                    restorePhone(invite, it.text, store)
                } catch (gone: DuckException.CannotComeBack) {
                    if (code == null || gone.why != Unusable.KEY_GONE) throw gone
                    null
                }
            } ?: joinAgain(invite, store)
            seat = place
            fault = null
            stopped = false
            // Show the stored drawing even if the coach is still out of reach.
            if (saved != null) {
                step { tick() }
                val signed = phone?.roundJson
                if (signed != null && saved.packet != null && !stopped) {
                    val id = Json.parseToJsonElement(signed).jsonObject.getValue("id").jsonPrimitive.content
                    card = CardKey.read(saved.packet, id)
                    if (card != null) return publish()
                }
            }
            if (!stopped) link.start(serviceId(room))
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

    // The app may have been closed halfway through leaving, or before the first save. Then a key or a text is still here.
    private fun joinAgain(invite: String, store: RoomStore): PhoneRoom {
        tool = null
        forgetRoom(invite, store)
        return joinRoom(invite, store)
    }

    private fun connected(id: Long) {
        requested = null
        number = id
        // An honest coach answers a phone that has the list at once. Before that she signs nothing until everyone is in.
        val listed = phone?.phonesIn != null
        deadline = loop.later(6000) {
            if (number != id) return@later
            if (listed) return@later link.tryAnother(id, 60000)
            unsure = true
            publish()
        }
        step { this.connected() }
    }

    /** The player says the coach's screen does not count this phone, so it is on the wrong device. */
    fun lookAgain() {
        if (unsure) number?.let { link.tryAnother(it, 10000) }
    }

    private fun lost() {
        coachAnswered()
        number = null
    }

    private fun coachAnswered() {
        deadline?.cancel()
        deadline = null
        unsure = false
    }

    private fun received(id: Long, text: String) {
        if (id != number) return
        if (text.startsWith(CardKey.PREFIX)) {
            val round = requested ?: return
            if (card == null && progress.shown && phone?.seats != null) {
                card = CardKey.read(text, round) ?: return
                packet = text
                try {
                    val saved = requireNotNull(file.read())
                    file.save(saved.invite, saved.text, saved.tool, text)
                } catch (_: Exception) {
                    fault = "Could not save your last line."
                }
                publish()
            }
            return
        }
        step {
            val next = got(text)
            // Only a signed list makes the core send our key, including on reconnect.
            // Old digits survive a drop. A clock tick can send other messages.
            if (deadline != null && (next.phonesIn != phone?.phonesIn ||
                    next.warnings.any { it.round == null && it !in phone?.warnings.orEmpty() } ||
                    next.send.any { keyReply(it) != null })) coachAnswered()
            next
        }
    }

    fun active(foreground: Boolean) = link.active(foreground)
    fun sameDigits() = step(confirming = true) { this.sameDigits() }
    fun draw(draft: String, choice: ToolSetting? = null) = step {
        tool = choice
        this.draw(draft)
    }
    fun lock(draft: String, reason: String? = null) {
        val current = phone ?: return
        if (current.locked || current.seats != null || current.missing != null) return
        step {
            val locked = this.lock(draft)
            if (reason == null || !locked.locked || locked.fault != null) return@step locked
            val answered = this.reason(reason)
            answered.copy(send = locked.send + answered.send)
        }
    }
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
        if (phone?.roundJson != next.roundJson) {
            requested = null
            card = null
        }
        phone = next.copy(send = emptyList())
        number?.let { id ->
            next.send.forEach { link.send(id, it) }
            val signed = next.roundJson
            if (deadline == null && card == null && requested == null && signed != null && digitsConfirmed &&
                next.seats != null && next.missing == null && progress.shown) {
                val round = Json.parseToJsonElement(signed).jsonObject.getValue("id").jsonPrimitive.content
                CardKey.request(round)?.let {
                    requested = round
                    link.send(id, it)
                }
            }
        }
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

    fun savedToLeave(): LeaveTarget {
        val saved = try {
            file.read()
        } catch (_: IllegalArgumentException) {
            null
        } catch (_: NoSuchElementException) {
            null
        } catch (_: java.nio.charset.CharacterCodingException) {
            null
        }
        val place = saved?.let { runCatching { inviteDetails(it.invite).second }.getOrNull() }
        return LeaveTarget(saved, place)
    }

    // Only the separate confirmation page can discard an unopened save.
    fun discard(target: LeaveTarget) = erase {
        check(core == null)
        val saved = savedToLeave().saved
        check(saved?.invite == target.saved?.invite && saved?.text == target.saved?.text)
        if (saved == null) return@erase file.clear()
        try {
            forgetRoom(saved.invite, file.store(saved.invite))
        } catch (_: DuckException.BadInvite) {
            file.clear()
        }
    }

    fun leave() {
        if (savedConflict) return
        val room = core ?: return
        erase { room.end() }
    }

    private fun erase(action: () -> Unit) {
        try {
            action()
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
        requested = null
        card = null
        fault = null
        stopped = false
        mustLeave = false
        savedConflict = false
        digitsConfirmed = false
        disconnect()
    }
}
