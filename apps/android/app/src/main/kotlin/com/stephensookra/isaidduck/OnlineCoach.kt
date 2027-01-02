package com.stephensookra.isaidduck

import androidx.compose.runtime.*
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.Floor
import com.stephensookra.isaidduck.room.Goal
import com.stephensookra.isaidduck.room.LastLine
import com.stephensookra.isaidduck.room.live.*
import java.io.InterruptedIOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.serialization.json.Json
import okhttp3.Call
import okhttp3.RequestBody.Companion.toRequestBody

/** One room across rotations. The ticket and saved links have separate lifetimes. */
internal class OnlineCoach(
    private val store: SeatStore, private val content: Content, private val dial: (Invite, Events) -> Line,
    address: String = BuildConfig.ROOM_SITE,
    private val load: (Invite) -> LoadFloor = { seasonLoader(it, content.constants) },
) {
    private val site = address.removeSuffix("/")
    private var call: Call? = null
    private var live: LiveSeat? = null
    private var active = false
    val sessions = store.sessions(site)
    var ticket by mutableStateOf(store.savedCoach(site)?.takeUnless { sessions.containsRoom(it.invite.room) })
        private set
    var state by mutableStateOf(SeatState())
        private set
    var opening by mutableStateOf(false)
        private set
    var saveFailed by mutableStateOf(false)
        private set
    var mapStatus by mutableStateOf(MapStatus.Ready)
        private set
    var maps by mutableStateOf<LiveMaps?>(null)
        private set
    /** The screen watches this. LiveMaps is a plain class, so a map that arrives there redraws nothing. */
    var floor by mutableStateOf<Floor?>(null)
        private set
    val ready get() = state.status == Status.Online && !state.sending
    val expired get() = live?.matchEnded == true
    val madeUp get() = live?.hasMatch != true
    private var draftId: Pair<String, String>? = null
    var words by mutableStateOf("")
    var goals by mutableStateOf(listOf(Goal.OneClears))
    var finishing by mutableStateOf(false)
    var line by mutableStateOf<LastLine?>(null)

    var finishedSession by mutableStateOf<SessionPanel?>(null)
        private set

    init {
        if (sessions.pending.isNotEmpty()) sessions.retryPending()
        else if (ticket == null && sessions.finished.isEmpty() && sessions.pages.isEmpty() && !sessions.unreadable) create()
    }

    fun create() {
        if (call != null || live != null) return
        opening = true
        state = SeatState()
        val request = seasonRequest("$site/api/rooms").newBuilder().post(ByteArray(0).toRequestBody()).build()
        val post = roomClient.newCall(request)
        call = post
        Dispatchers.IO.asExecutor().execute {
            var refusal: ServerMsg.Refused? = null
            val room = runCatching {
                post.execute().use { response ->
                    val body = requireNotNull(response.body).string()
                    require(body.length <= 8192)
                    if (response.code == 201) CoachTicket.created(site, body, System.currentTimeMillis())
                    else {
                        refusal = Json.decodeFromString<ServerMsg.Refused>(body)
                        null
                    }
                }
            }.getOrNull()
            after(0) {
                if (call !== post) return@after
                call = null
                opening = false
                if (room != null) {
                    save(room)
                    resume()
                } else state = SeatState(status = Status.Failed, fault = refusal ?:
                    ServerMsg.Refused("room", "Could not open a room.", "Check your connection and try again."))
            }
        }
    }

    private var draftSave: Cancel? = null

    private fun save(room: CoachTicket?) {
        draftSave?.invoke()
        draftSave = null
        ticket = room
        saveFailed = !store.saveCoach(room)
    }

    fun resume() {
        val room = ticket ?: return
        if (live != null) return
        val maps = LiveMaps(content, load(room.invite)) {
            mapStatus = it
            floor = this.maps?.floor
        }
        this.maps = maps
        state = SeatState(token = room.coachToken)
        live = LiveSeat("", ::after, { dial(room.invite, it) }, coachToken = room.coachToken,
            packedMaps = content.examples.map { it.world.name }.toSet(), match = room.match,
            elapsedMs = android.os.SystemClock::elapsedRealtime,
            replaceCode = { seat, code -> ticket?.let { save(it.replacing(seat, code)) } },
            changed = ::update, finish = { it.copy(view = it.display(maps.floor ?: content), finishedRound = null) })
        if (active) live?.start()
    }

    private fun update(next: SeatState) {
        val previous = (state.view as? View.Revealed)?.now
        val shown = (next.view as? View.Revealed)?.now
        if (shown != null && (previous == null || previous.id != shown.id || previous.coachReading != shown.coachReading)) {
            line = null
        }
        val seats = next.coachSeats
        if (next.coachPage !== state.coachPage && seats != null) ticket?.let { room ->
            val current = if (live?.hasMatch == true) room.withMatch() else room
            val lobby = next.coachPage as? CoachPage.Lobby
            save(if (lobby != null) current.withSeats(lobby.seats) else current.withTaken(seats))
        }
        state = next
        if (next.token == null) {
            if (next.status == Status.Finished && next.view is View.Finished) {
                ticket?.let { finishedSession = sessions.keepFinished(it.withDraft(null)) }
                if (finishedSession?.stored == false) {
                    saveFailed = true
                    forgetDraft()
                    return
                }
            }
            maps?.clear()
            save(null)
            forgetDraft()
            return
        }
        ticket?.let { if (!it.match && live?.hasMatch == true) save(it.withMatch()) }
        when (val page = next.coachPage) {
            is CoachPage.Lobby -> Unit
            is CoachPage.Writing -> {
                maps?.showWriting(page)
                val key = page.roundId to page.scene.id
                if (key != draftId) {
                    forgetDraft()
                    draftId = key
                    val draft = ticket?.draft?.takeIf { it.round == page.roundId && it.scene == page.scene.id }
                    if (draft == null && ticket?.draft != null) save(ticket?.withDraft(null))
                    words = draft?.words ?: page.before?.wording.orEmpty()
                    goals = draft?.goals ?: page.before?.goals?.map { it.goal } ?: listOf(Goal.OneClears)
                }
            }
            is CoachPage.Waiting -> {
                if (ticket?.draft != null) save(ticket?.withDraft(null))
                forgetDraft()
            }
            else -> maps?.show(next.view)
        }
    }

    private fun forgetDraft() {
        draftId = null
        words = ""
        goals = emptyList()
        finishing = false
        line = null
    }

    val invitations get() = if (state.coachSeats != null) ticket?.available.orEmpty() else ticket?.unused.orEmpty()

    fun offer(number: Int): Boolean {
        val room = ticket ?: return false
        val lobby = state.coachPage is CoachPage.Lobby
        if (invitations.none { it.seat.number == number && room.link(it) != null }) return false
        save(room.offering(number))
        if (!saveFailed || lobby) return true
        ticket = room
        return false
    }

    fun edit(sentence: String, answers: List<Goal>) {
        val current = state.coachPage as? CoachPage.Writing ?: return
        words = sentence
        goals = answers
        if (!madeUp || !current.scene.madeUp) return
        ticket = ticket?.withDraft(CoachDraft(current.roundId, current.scene.id, words, goals))
        // One write after the coach stops typing. Leaving the app writes at once.
        draftSave?.invoke()
        draftSave = after(400) { save(ticket) }
    }

    fun send(action: CoachAction) { live?.command(action) }
    fun rejoin() { live?.rejoin() }
    fun checkTime() { live?.checkTime() }

    fun active(value: Boolean) {
        if (value == active) return
        active = value
        if (!value && draftSave != null) save(ticket)
        if (!value) live?.close()
        else if (state.status in listOf(Status.Joining, Status.Retrying, Status.Online)) live?.start()
        else checkTime()
    }

    fun close() {
        call?.cancel()
        call = null
        active(false)
        maps?.clear()
        forgetDraft()
    }
}

internal class SavedSessions(
    val site: String, private val store: SeatStore,
    val send: (SessionRequest, (Int, Boolean, String) -> Unit) -> Unit = ::sendSession,
) {
    var pages by mutableStateOf(emptyList<SessionPanel>())
        private set
    // Keep each original ticket until its receipt is on disk, even after a successful reply.
    private var entries by mutableStateOf(emptyMap<SessionPanel, WaitingSession>())
    val pending get() = entries.filterValues { !it.unsent }.keys.toList()
    val finished get() = entries.filterValues { it.unsent && it.isFresh(store.now()) }.keys.toList()

    fun label(panel: SessionPanel): String {
        val date = entries[panel]?.savedAt ?: return ""
        return "Room opened " + java.text.DateFormat.getDateTimeInstance(
            java.text.DateFormat.SHORT, java.text.DateFormat.SHORT).format(java.util.Date(date))
    }

    fun keepFinished(ticket: CoachTicket): SessionPanel {
        expire()
        val panel = SessionPanel(CoachSession(ticket), this)
        entries.keys.firstOrNull { it.sameRoom(panel) }?.let { return it }
        val next = entries + (panel to WaitingSession(ticket, ticket.savedAt, unsent = true))
        panel.stored = ticket.valid(site, store.now()) && !waitingUnreadable &&
            store.saveWaitingSession(site, next.values.toList())
        if (panel.stored) entries = next
        return panel
    }

    fun discard(panel: SessionPanel) {
        if (panel !in finished || panel.busy) return
        val next = entries - panel
        if (waitingUnreadable || !removeDuplicate() || !store.saveWaitingSession(site, next.values.toList())) {
            panel.note = "Could not forget this room."
            return
        }
        entries = next
        panel.forgetWaiting()
    }
    private val receiptsUnreadable: Boolean
    private var waitingUnreadable by mutableStateOf(false)
    val unreadable get() = receiptsUnreadable || waitingUnreadable
    private var batch by mutableStateOf<Iterator<SessionPanel>?>(null)
    val busy get() = batch != null || pending.any { it.busy }
    var reason by mutableStateOf("")
        private set

    init {
        val restored = runCatching { store.readSessions(site) }.getOrNull()
        pages = restored.orEmpty().mapNotNull { CoachSession.restore(it, site)?.let { page -> SessionPanel(page, this) } }
        receiptsUnreadable = restored == null || pages.size != restored.size
        val waiting = runCatching { store.readWaitingSession(site) }.getOrNull()
        val now = store.now()
        entries = waiting.orEmpty().mapNotNull { record ->
            CoachSession.restore(record, site, now)?.let { SessionPanel(it, this) to record }
        }.toMap()
        waitingUnreadable = waiting == null || entries.size != waiting.size
        if (!removeDuplicate()) reason = "Could not remove the saved room."
    }

    fun containsRoom(room: String) = entries.values.any { it.ticket.invite.room == room }

    private fun removeDuplicate(): Boolean {
        if (entries.isEmpty()) return true
        return runCatching {
            val active = store.savedCoach(site)
            active == null || !containsRoom(active.invite.room) || store.saveCoach(null)
        }.getOrDefault(false)
    }

    fun forgetWaiting() = store.forgetWaiting(this)

    val recovery get() = entries.filterKeys { it.receipt != null }

    fun clearWaiting(removed: Boolean) {
        for (panel in entries.keys) if (panel.receipt == null) panel.forgetWaiting()
        entries = recovery
        batch = null
        waitingUnreadable = !removed
        reason = if (removed) "" else "Could not forget the waiting rooms."
    }

    private fun expire() {
        val now = store.now()
        val fresh = entries.filterValues { it.isFresh(now) }
        if (fresh.size == entries.size || waitingUnreadable) return
        entries = fresh
        waitingUnreadable = !store.saveWaitingSession(site, fresh.values.toList())
    }

    fun storeWaiting(page: SessionPanel): Boolean {
        expire()
        val record = page.waiting ?: return false
        if (waitingUnreadable || !record.isFresh(store.now())) return false
        // The coach can come back to a room that already waits here. This page then takes the older one's place.
        val older = entries.keys.find { it.sameRoom(page) }
        if (older !== page && older?.busy == true) return false
        if ((older == null || older !in pending) && pending.size >= 4) return false
        val next = (if (older == null) entries else entries - older) + (page to (older?.let { entries[it] }?.takeUnless { it.unsent } ?: record))
        if (!store.saveWaitingSession(site, next.values.toList())) return false
        entries = next
        return true
    }

    fun alreadyWaiting(page: SessionPanel) = pending.any { it.sameRoom(page) }

    fun retryPending() {
        if (busy) return
        expire()
        val queue = pending.iterator()
        val notes = linkedSetOf<String>()
        batch = queue
        reason = ""
        fun next() {
            if (!queue.hasNext()) {
                batch = null
                return
            }
            val panel = queue.next()
            if (panel !in entries) return next()
            panel.save {
                if (batch !== queue) return@save
                val note = if (panel.stored || panel.note.isNotEmpty()) panel.note else CoachSession.RETRY_STORAGE_FAILED
                if (note.isNotEmpty()) notes.add(note)
                reason = notes.joinToString(" ")
                next()
            }
        }
        next()
    }

    fun update(page: SessionPanel): Boolean {
        val writingReceipts = page.gone || page.receipt != null
        if (writingReceipts) {
            val others = pages.filterNot { it === page || it.sameSession(page) }
            pages = if (page.gone) others else listOf(page) + others
            if (receiptsUnreadable || !store.saveSessions(site, pages.mapNotNull { it.receipt })) return false
            for (saved in pages) saved.stored = true
        }
        val next = entries.filterKeys { panel ->
            !(panel === page && page.shouldClearWaiting || writingReceipts && panel in pages)
        }
        if (next.size == entries.size) return true
        if (waitingUnreadable || !store.saveWaitingSession(site, next.values.toList())) return false
        entries = next
        return true
    }
}

internal class SessionPanel(private val page: CoachSession, private val sessions: SavedSessions) {
    val receipt get() = page.receipt
    val screenLink get() = if (unsent) page.screenLink else null
    fun sameSession(other: SessionPanel) = page.link == other.page.link
    fun sameRoom(other: SessionPanel) = page.room != null && page.room == other.page.room
    var confirm by mutableStateOf(false)
    var busy by mutableStateOf(false)
        private set
    var stored by mutableStateOf(true)
    var note by mutableStateOf("")
    var link by mutableStateOf(page.link)
        private set
    var gone by mutableStateOf(false)
        private set

    val waiting get() = page.waiting
    val shouldClearWaiting get() = page.shouldClearWaiting

    var discarded by mutableStateOf(false)
        private set
    val unsent get() = this in sessions.finished
    fun discard() = sessions.discard(this)
    fun forgetWaiting() {
        page.forgetWaiting()
        discarded = true
    }

    fun saveFromTap() {
        save {
            if (waiting != null && this in sessions.pending && page.lostReply) save()
        }
    }

    fun save(done: () -> Unit = {}) {
        if (page.shouldClearWaiting) {
            stored = sessions.update(this)
            return done()
        }
        val request = page.save() ?: return done()
        if (sessions.storeWaiting(this)) return send(request, done)
        val earlier = sessions.alreadyWaiting(this)
        page.notSent(full = !earlier && sessions.pending.size >= 4, earlier = earlier)
        note = page.note
        done()
    }

    fun open() {
        confirm = false
        send(page.open())
    }
    fun remove() = send(page.remove())

    private fun send(request: SessionRequest?, done: () -> Unit = {}) {
        if (request == null) return
        busy = true
        note = ""
        sessions.send(request) { status, json, body ->
            page.receive(status, json, body)
            confirm = false
            link = page.link
            gone = page.gone
            note = page.note
            if (gone || (request.method == "POST" && page.shouldClearWaiting)) {
                stored = sessions.update(this)
                if (gone && !stored) note = "Could not remove the saved link from this phone."
            }
            busy = false
            done()
        }
    }
}

private fun sendSession(request: SessionRequest, receive: (Int, Boolean, String) -> Unit) {
    val builder = seasonRequest(request.url).newBuilder()
    request.authorization?.let { builder.header("Authorization", it) }
    request.contentType?.let { builder.header("Content-Type", it) }
    val call = roomClient.newCall(builder.method(request.method, request.body?.encodeToByteArray()?.toRequestBody()).build())
    call.timeout().timeout(5, TimeUnit.SECONDS)
    // Finish saving the key even if the coach leaves this screen.
    Dispatchers.IO.asExecutor().execute {
        var json = false
        var body = ""
        val status = try {
            call.execute().use { reply ->
                json = reply.header("Content-Type")?.substringBefore(';')?.trim() == "application/json"
                if (json && request.method == "POST" && (reply.isSuccessful || reply.code == 410)) {
                    val source = requireNotNull(reply.body).source()
                    if (!source.request(8193L)) body = source.readUtf8()
                }
                reply.code
            }
        } catch (_: InterruptedIOException) { -1 }
        catch (_: java.io.IOException) { 0 }
        after(0) { receive(status, json, body) }
    }
}
