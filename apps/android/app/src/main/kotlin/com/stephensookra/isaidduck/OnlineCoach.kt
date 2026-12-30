package com.stephensookra.isaidduck

import androidx.compose.runtime.*
import com.stephensookra.isaidduck.room.Content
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
) {
    private val site = address.removeSuffix("/")
    private var call: Call? = null
    private var live: LiveSeat? = null
    private var active = false
    var ticket by mutableStateOf(store.savedCoach(site))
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
    val ready get() = state.status == Status.Online && !state.sending
    val expired get() = live?.matchEnded == true
    val madeUp get() = live?.hasMatch != true
    private var draftId: String? = null
    var words by mutableStateOf("")
    var goals by mutableStateOf(listOf(Goal.OneClears))
    var finishing by mutableStateOf(false)
    var line by mutableStateOf<LastLine?>(null)

    val sessions = store.sessions(site)
    var finishedSession by mutableStateOf<SessionPanel?>(null)
        private set

    init {
        if (sessions.pending != null) sessions.pending?.save()
        else if (ticket == null && sessions.pages.isEmpty() && !sessions.unreadable) create()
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

    private fun save(room: CoachTicket?) {
        ticket = room
        saveFailed = !store.saveCoach(room)
    }

    fun resume() {
        val room = ticket ?: return
        if (live != null) return
        val maps = LiveMaps(content, seasonLoader(room.invite, content.constants)) { mapStatus = it }
        this.maps = maps
        state = SeatState(token = room.coachToken)
        live = LiveSeat("", ::after, { dial(room.invite, it) }, coachToken = room.coachToken,
            packedMaps = content.examples.map { it.world.name }.toSet(), match = room.match,
            elapsedMs = android.os.SystemClock::elapsedRealtime,
            changed = ::update, finish = { it.copy(view = it.display(maps.floor ?: content), finishedRound = null) })
        if (active) live?.start()
    }

    private fun update(next: SeatState) {
        val previous = (state.view as? View.Revealed)?.now
        val shown = (next.view as? View.Revealed)?.now
        if (shown != null && (previous == null || previous.id != shown.id || previous.coachReading != shown.coachReading)) {
            line = null
        }
        state = next
        if (next.token == null) {
            if (next.status == Status.Finished && next.view is View.Finished) {
                ticket?.let { finishedSession = SessionPanel(CoachSession(it), sessions) }
            }
            maps?.clear()
            save(null)
            forgetDraft()
            return
        }
        ticket?.let { if (!it.match && live?.hasMatch == true) save(it.withMatch()) }
        when (val page = next.coachPage) {
            is CoachPage.Writing -> {
                maps?.showWriting(page)
                if (page.roundId != draftId) {
                    forgetDraft()
                    draftId = page.roundId
                    words = page.before?.wording.orEmpty()
                    goals = page.before?.goals?.map { it.goal } ?: listOf(Goal.OneClears)
                }
            }
            is CoachPage.Waiting -> forgetDraft()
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

    fun send(action: CoachAction) { live?.command(action) }
    fun rejoin() { live?.rejoin() }
    fun checkTime() { live?.checkTime() }

    fun active(value: Boolean) {
        if (value == active) return
        active = value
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

internal class SavedSessions(private val site: String, private val store: SeatStore) {
    var pages by mutableStateOf(emptyList<SessionPanel>())
        private set
    var pending by mutableStateOf<SessionPanel?>(null)
        private set
    val unreadable: Boolean

    init {
        val restored = runCatching { store.readSessions(site) }.getOrNull()
        pages = restored.orEmpty().mapNotNull { CoachSession.restore(it, site)?.let { page -> SessionPanel(page, this) } }
        val waiting = runCatching { store.readWaitingSession(site) }
        pending = waiting.getOrNull()?.let { CoachSession.restore(it, site, System.currentTimeMillis())?.let { page -> SessionPanel(page, this) } }
        unreadable = restored == null || pages.size != restored.size || waiting.isFailure || (waiting.getOrNull() != null && pending == null)
    }

    fun storeWaiting(page: SessionPanel): Boolean {
        val record = page.waiting ?: return false
        if (!store.saveWaitingSession(site, record)) return false
        pending = page
        return true
    }

    fun update(page: SessionPanel): Boolean {
        val others = pages.filterNot { it === page || it.link == page.link }
        pages = if (page.gone) others else listOf(page) + others
        val stored = if (page.receipt != null || page.gone) !unreadable && store.saveSessions(site, pages.mapNotNull { it.receipt }) else true
        if (!stored || !page.shouldClearWaiting || pending !== page) return stored
        val removed = store.saveWaitingSession(site, null)
        if (removed) pending = null
        return removed
    }
}

internal class SessionPanel(private val page: CoachSession, private val sessions: SavedSessions) {
    val receipt get() = page.receipt
    var confirm by mutableStateOf(false)
    var busy by mutableStateOf(false)
        private set
    var stored by mutableStateOf(true)
        private set
    var note by mutableStateOf("")
    var link by mutableStateOf(page.link)
        private set
    var gone by mutableStateOf(false)
        private set

    val waiting get() = page.waiting
    val shouldClearWaiting get() = page.shouldClearWaiting

    fun save() {
        if (page.receipt != null) {
            stored = sessions.update(this)
            return
        }
        val request = page.save() ?: return
        if (sessions.storeWaiting(this)) return send(request)
        page.notSent()
        note = page.note
    }
    fun open() {
        confirm = false
        send(page.open())
    }
    fun remove() = send(page.remove())

    private fun send(request: SessionRequest?) {
        if (request == null) return
        busy = true
        note = ""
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
            after(0) {
                page.receive(status, json, body)
                confirm = false
                link = page.link
                gone = page.gone
                note = page.note
                if (gone || (request.method == "POST" && (link != null || page.shouldClearWaiting))) {
                    stored = sessions.update(this)
                    if (gone && !stored) note = "Could not remove the saved link from this phone."
                }
                busy = false
            }
        }
    }
}
