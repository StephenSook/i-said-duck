package com.stephensookra.isaidduck

import androidx.compose.runtime.*
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.Goal
import com.stephensookra.isaidduck.room.LastLine
import com.stephensookra.isaidduck.room.live.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.serialization.json.Json
import okhttp3.Call
import okhttp3.RequestBody.Companion.toRequestBody

/** One room across rotations. Only the ticket goes to disk. */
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

    init { if (ticket == null) create() }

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
