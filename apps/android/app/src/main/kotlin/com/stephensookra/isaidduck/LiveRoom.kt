package com.stephensookra.isaidduck

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.Draft
import com.stephensookra.isaidduck.room.Place
import com.stephensookra.isaidduck.room.PublicScene
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Step
import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.room.readable
import com.stephensookra.isaidduck.room.walks
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.*

private val main by lazy { Handler(Looper.getMainLooper()) }
private val client by lazy {
    OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false).build()
}

private fun after(ms: Long, action: () -> Unit): Cancel {
    val task = Runnable(action)
    main.postDelayed(task, ms)
    return { main.removeCallbacks(task) }
}

internal fun Sketch.liveMove(draft: Draft): Move {
    val line = stroke
    if (line == null || place != null || draft.hold || draft.path != line.path) return Move(draft)
    return Move(draft).copy(strokeMs = line.strokes.map { it.toDouble() })
}

internal fun roomRequest(invite: Invite) = Request.Builder().url(invite.socket).build()

private class Socket(invite: Invite, events: Events) : Line {
    private val socket = client.newWebSocket(roomRequest(invite), object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            main.post { events.open() }
        }
        override fun onMessage(webSocket: WebSocket, text: String) {
            main.post { events.message(text) }
        }
        override fun onMessage(webSocket: WebSocket, bytes: okio.ByteString) {
            main.post { events.message("") }
        }
        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            main.post { events.lost(code) }
        }
        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            main.post { events.lost(if (response?.code == 404) 4004 else 0) }
        }
    })

    override fun send(text: String) = socket.send(text)
    override fun close() = socket.cancel()
}

@Serializable
internal class SavedSeat(
    val link: String, val token: String, val seat: Seat, val pending: ClientMsg?,
    val drawing: View.Drawing?, val sketch: Sketch,
)

// Keep writes in order. A drag should not wait for the disk at every point.
private val seatWrites = Dispatchers.IO.limitedParallelism(1).asExecutor()

internal class SeatStore(private val context: Context) {
    private val prefs get() = context.getSharedPreferences("live-seat", Context.MODE_PRIVATE)
    val notices = Notices()
    val readFailed = "Could not restore your seat. You can type the seat code again."
    private val damagedSeat = "damagedSeat"
    private val damagedDrawing = "damagedDrawing"
    private var latest: CompletableFuture<Boolean>? = null
    var failed by mutableStateOf(false)
        private set

    fun read(): SavedSeat? = runCatching {
        val entries = CompletableFuture.supplyAsync({ prefs.all }, seatWrites).join()
        if (damagedSeat in entries) warn(damagedSeat, readFailed)
        if (damagedDrawing in entries) warn(damagedDrawing, DRAWING_LOST)
        val text = entries["seat"]?.toString() ?: return null
        runCatching {
            val seat = Json.decodeFromString<SavedSeat>(text)
            // Only the shape counts here. A whole link that this app may not open is not damaged. Joining says why.
            require(seat.token.isNotBlank() && invite(seat.link, seat.link.substringBefore("/play#"), debug = true) != null)
            seat
        }.getOrElse {
            warn(damagedSeat, readFailed)
            save(null, backup = damagedSeat)
            null
        }
    }.getOrElse {
        notices.show(readFailed)
        null
    }

    @SuppressLint("UseKtx") // The short form does not say whether the save worked.
    private fun warn(key: String, reason: String) {
        notices.show(reason) {
            val removed = runCatching { prefs.edit().remove(key).commit() }.getOrDefault(false)
            if (!removed) result(false)
        }
    }

    fun repairDrawing(seat: SavedSeat) {
        warn(damagedDrawing, DRAWING_LOST)
        val repaired = SavedSeat(seat.link, seat.token, seat.seat, seat.pending, seat.drawing, Sketch())
        save(repaired, backup = damagedDrawing)
    }

    @SuppressLint("UseKtx") // The short form does not say whether the save worked.
    fun save(value: SavedSeat?, dragging: Boolean = false, backup: String? = null) {
        val write = CompletableFuture.supplyAsync({
            runCatching {
                val text = value?.let { Json.encodeToString(it) }
                val edit = prefs.edit()
                if (backup != null) edit.putString(backup, prefs.all["seat"]?.toString())
                edit.putString("seat", text).commit()
            }.getOrDefault(false)
        }, seatWrites)
        latest = write
        if (dragging) {
            write.thenAccept { kept -> main.post { if (latest === write) result(kept) } }
        } else result(write.join())
    }

    private fun result(kept: Boolean) {
        if (!kept && !failed) notices.show("Could not save your seat. You can type the seat code again.")
        failed = !kept
    }
}

internal fun linkError(text: String, site: String) = when {
    !text.contains("://") -> "Paste the whole player link."
    text.startsWith("$site/") -> "That is not a player link."
    else -> "That link is for another site."
}

/** Kept on rotation. Only the private save crosses a process restart. */
internal class LiveRoom : ViewModel() {
    var session by mutableStateOf<Session?>(null)
    var link by mutableStateOf("")

    var dial: (Invite, Events) -> Line = ::Socket
    var incoming by mutableStateOf<Incoming?>(null)
    var invalid by mutableStateOf<String?>(null)

    class Incoming(val link: String, val ticket: Invite)

    fun receive(text: String, site: String) {
        incoming = appInvite(text, site)?.let { Incoming(text, it) }
        invalid = if (incoming != null) null else linkError(text, site)
    }

    fun connect(content: Content, store: SeatStore, next: Incoming) {
        leave()
        session = Session(content, store, next.link, next.ticket) { dial(next.ticket, it) }
    }

    fun leave() {
        incoming = null
        session?.player?.close()
        session = null
        link = ""
    }

    override fun onCleared() = leave()
}

internal class Session(
    content: Content, private val store: SeatStore, private val link: String, invite: Invite,
    dial: (Events) -> Line = { Socket(invite, it) },
) {
    private val code = invite.code
    val pad = Game(content)
    val notices get() = store.notices
    val saveFailed get() = store.failed
    private val walks = ConcurrentHashMap<Pair<PublicScene, Seat>, List<Place>>()

    suspend fun places(scene: PublicScene, seat: Seat) = withContext(Dispatchers.Default) {
        walks.computeIfAbsent(scene to seat) {
            val stored = pad.content.places[scene.id]
            if (!stored.isNullOrEmpty() && stored.all { it.routeFrom[seat]?.firstOrNull() == scene.dot(seat) }) stored
            else pad.content.world.walks(scene, seat)
        }
    }

    var state by mutableStateOf(SeatState())
        private set
    val player: LiveSeat

    init {
        store.read()?.takeIf { it.link == link }?.let { saved ->
            state = SeatState(seat = saved.seat, token = saved.token, view = saved.drawing, pending = saved.pending)
            val dot = saved.drawing?.round?.scene?.dot(saved.seat)
            if (saved.sketch.fits(content, dot)) pad.desk = Desk(sketch = saved.sketch)
            else store.repairDrawing(saved)
        }
        pad.onSketch = { if (state.view is View.Drawing) keep(dragging = true) }
        player = LiveSeat(invite.code, ::after, dial, state, ::update)
        player.start()
    }

    private fun update(next: SeatState) {
        val previous = state
        if (previous.view != next.view) {
            val old = previous.view as? View.Drawing
            val drawing = next.view as? View.Drawing
            val sameTurn = old != null && drawing != null && drawing.round == old.round && drawing.mine == null
            if (!sameTurn) {
                val page = next.view
                if (page != null && pad.desk.sketch != Sketch() && lostDraft(previous, page)) {
                    notices.show(DRAWING_LOST)
                }
                pad.desk = Desk()
            }
        }
        pad.refusal = next.fault?.let {
            if (code in it.why || code in it.fix || code in it.field) {
                Step.Refused("invite", "Could not join.", "Ask the coach for a player link.")
            } else Step.Refused(it.field, readable(it.why), readable(it.fix))
        }
        state = next
        if (next.token != null) keep()
        else if (previous.token != null) {
            if (next.fault?.field == "token") notices.show(store.readFailed)
            store.save(null)
        }
    }

    private fun lostDraft(previous: SeatState, page: View): Boolean = when (val old = previous.view) {
        is View.Drawing -> old.mine == null && previous.pending !is ClientMsg.Lock && when (page) {
            is View.Drawing -> page.mine == null || page.round.id != old.round.id
            is View.Revealed -> listOfNotNull(page.now, page.before, page.control).none { shown ->
                shown.id == old.round.id && shown.answers.any { it.seat == previous.seat }
            }
            else -> true
        }
        is View.Guessing -> old.myGuess == null && page is View.Revealed && previous.pending !is ClientMsg.Skip
        else -> false
    }

    private fun keep(dragging: Boolean = false) {
        val drawing = (state.view as? View.Drawing)?.takeIf { it.mine == null }
        val pending = state.pending.takeUnless { it is ClientMsg.Guess || it is ClientMsg.Skip }
        val sketch = if (drawing != null) pad.desk.sketch else Sketch()
        val save = SavedSeat(link, state.token ?: return, state.seat ?: return, pending, drawing, sketch)
        store.save(save, dragging)
    }
}
