package com.stephensookra.isaidduck.room.live

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val sessionTime = DateTimeFormatter.ofPattern("MMM d, h:mm a", Locale.US)

@Serializable
class SessionReceipt internal constructor(internal val origin: String, internal val id: String, internal val deleteKey: String, val savedAt: Long) {
    /** A list of links looks the same on every line. The time tells them apart. */
    fun name(zone: ZoneId = ZoneId.systemDefault()): String =
        "Saved " + sessionTime.format(Instant.ofEpochMilli(savedAt).atZone(zone))

    init {
        require(id != deleteKey && ticketCode.matches(id) && ticketCode.matches(deleteKey))
        require(origin.startsWith("https://"))
    }
}

class SessionRequest internal constructor(
    val method: String, val url: String, key: String? = null, val body: String? = null,
) {
    val authorization = key?.let { "Bearer $it" }
    val contentType = body?.let { "application/json" }
}

@Serializable
class WaitingSession(val ticket: CoachTicket, val savedAt: Long, val unsent: Boolean = false) {
    fun isFresh(now: Long) = now - savedAt in 0L until 86_400_000L

    override fun toString() = "Waiting session"
}

/** All transitions run on the UI thread, including the guard before dispatch to IO. */
class CoachSession private constructor(
    private val origin: String, private var ticket: CoachTicket?, saved: SessionReceipt?, waiting: WaitingSession?,
) {
    constructor(ticket: CoachTicket) : this(ticket.invite.origin, ticket, null, null)
    constructor(waiting: WaitingSession) : this(waiting.ticket.invite.origin, waiting.ticket, null, waiting)

    companion object {
        const val RETRY_STORAGE_FAILED = "This phone could not keep the delete key. An earlier try may still have saved this room. Try again."

        fun restore(saved: SessionReceipt, site: String): CoachSession? =
            if (saved.origin == site.removeSuffix("/")) CoachSession(saved.origin, null, saved, null) else null

        fun restore(waiting: WaitingSession, site: String, now: Long): CoachSession? =
            if (waiting.ticket.invite.origin != site.removeSuffix("/") || !waiting.isFresh(now)) null
            else if (waiting.unsent) CoachSession(waiting.ticket) else CoachSession(waiting)
    }

    private var triedBefore = waiting != null
    /** The room this page saves. It stays the same after the ticket is gone. */
    val room = ticket?.invite?.room
    var waiting = waiting
        private set
    var shouldClearWaiting = false
        private set
    var receipt = saved
        private set
    val screenLink get() = ticket?.screenLink
    val link get() = receipt?.let { "$origin/saved#${it.id}" }
    var gone = false
        private set
    var note = ""
        private set
    private var pending: String? = null
    var lostReply = false
        private set
    private val path = "$origin/api/sessions"

    fun save(): SessionRequest? {
        val room = ticket ?: return null
        lostReply = false
        waiting = waiting ?: WaitingSession(room, System.currentTimeMillis())
        shouldClearWaiting = false
        return begin(SessionRequest("POST", path, room.coachToken, """{"roomId":"${room.invite.room}"}"""))
    }

    fun open() = receipt?.let { begin(SessionRequest("GET", "$path/${it.id}")) }
    fun remove() = receipt?.let { begin(SessionRequest("DELETE", "$path/${it.id}", it.deleteKey)) }

    private fun begin(request: SessionRequest): SessionRequest? {
        if (pending != null) return null
        pending = request.method
        note = ""
        return request
    }

    fun notSent(full: Boolean = false, earlier: Boolean = false) {
        if (pending != "POST") return
        pending = null
        if (!triedBefore) waiting = null
        note = when {
            full -> "Four rooms still wait for an answer. Try those again first."
            triedBefore || earlier -> RETRY_STORAGE_FAILED
            else -> "This phone could not keep the delete key, so we did not save it. Try again."
        }
    }

    fun forgetWaiting() {
        if (pending == "POST") pending = null
        ticket = null
        waiting = null
    }

    fun receive(status: Int, json: Boolean, body: String = "") {
        val method = pending ?: return
        pending = null
        if (method == "POST") triedBefore = true
        if (method == "DELETE") {
            if (status == 204 || (status == 404 && json)) {
                receipt = null
                gone = true
            } else note = "The link may still work. Try deleting it again."
            return
        }
        // An earlier try may have saved the room before the files went off. The other 410 says the session was deleted.
        val off = method == "POST" && status == 410 && json && body.contains("The match files are closed now.")
        // 408 and 429 only ask us to wait. The room may still be saved later.
        if (method == "POST" && status in 400..499 && status != 408 && status != 429 && !off && json) {
            ticket = null
            waiting = null
            shouldClearWaiting = true
        }
        note = when {
            status == 0 -> "Check your connection."
            status == -1 -> "The room server took too long to answer."
            !json -> "There is no room server here."
            off -> "The match files are closed now. Try again later."
            status == 404 -> "This session is missing or was deleted."
            status !in 200..299 -> "The room server could not do that. Try again."
            method == "GET" -> return
            else -> {
                val saved = runCatching {
                    val fields = Json.decodeFromString<Map<String, String>>(body)
                    require(fields.size == 2)
                    val id = fields.getValue("id")
                    val key = fields.getValue("deleteKey")
                    val room = requireNotNull(ticket)
                    require(!room.containsCode(id) && !room.containsCode(key))
                    SessionReceipt(origin, id, key, System.currentTimeMillis())
                }.getOrNull()
                if (saved != null) {
                    receipt = saved
                    ticket = null
                    waiting = null
                    shouldClearWaiting = true
                    return
                }
                "We could not read the room server reply."
            }
        }
        if (method == "POST" && (status <= 0 || status >= 500 || status in 200..299)) {
            lostReply = true
            note += " The link may still work. Try again."
        }
    }
}
