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
import com.stephensookra.isaidduck.room.Floor
import com.stephensookra.isaidduck.room.PublicScene
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Step
import com.stephensookra.isaidduck.room.live.*
import com.stephensookra.isaidduck.room.readable
import com.stephensookra.isaidduck.room.placesFor
import java.util.concurrent.CompletableFuture
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import okhttp3.*

private val main by lazy { Handler(Looper.getMainLooper()) }
internal val roomClient by lazy {
    OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false).build()
}

internal fun after(ms: Long, action: () -> Unit): Cancel {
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
    private val socket = roomClient.newWebSocket(roomRequest(invite), object : WebSocketListener() {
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
internal data class SavedSeat(
    val link: String, val token: String, val seat: Seat, val pending: ClientMsg?,
    val drawing: View.Drawing?, val sketch: Sketch, val savedAt: Long = 0, val packedRound: Boolean = false,
    val match: Boolean? = null,
) {
    init { require(drawing == null || drawing.round.scene.madeUp) }

    // /play#room.code identifies the seat. Only the part before the last dot counts toward the room limit.
    val room get() = link.substringBeforeLast('.')
}

// Keep writes in order. A drag should not wait for the disk at every point.
private val seatWrites = Dispatchers.IO.limitedParallelism(1).asExecutor()

@Serializable
internal data class Instructions(val seat: Seat, val line: String, val mine: String?, val savedAt: Long)

private const val DAY = 86_400_000L

internal class SeatStore(private val context: Context, val now: () -> Long = System::currentTimeMillis) {
    private data class Backup(val text: String, val savedAt: Long)

    // A new activity can arrive before a failed save has reached disk.
    private class Memory {
        var loaded = false
        var seats = emptyList<SavedSeat>()
        val sessions = mutableMapOf<String, SavedSessions>()
        var last: Instructions? = null
        val backups = mutableMapOf<String, Backup>()
        var latest: CompletableFuture<Boolean>? = null
        var retry: Cancel? = null
        var failed by mutableStateOf(false)
        val notices = Notices()
    }

    private companion object {
        val stores = java.util.WeakHashMap<Context, Memory>()
    }

    private val memory = stores.getOrPut(context.applicationContext) { Memory() }
    private var seats by memory::seats
    private var last by memory::last
    private val backups = memory.backups
    val failed get() = memory.failed

    private val prefs get() = context.getSharedPreferences("live-seat", Context.MODE_PRIVATE)
    val notices = memory.notices
    val readFailed = "Could not restore your seat. Ask the coach for a new link."
    private val writeFailed = "Could not save your seat. Keep the app open. We will try again."
    private val damagedSeat = "damagedSeat"
    private val damagedDrawing = "damagedDrawing"
    private val warnings = mapOf(damagedSeat to readFailed, damagedDrawing to DRAWING_LOST)

    private fun savedAt(text: String) = runCatching {
        Json.parseToJsonElement(text).jsonObject["savedAt"]?.jsonPrimitive?.longOrNull
    }.getOrNull()

    private fun load() {
        if (memory.loaded) return
        val entries = runCatching { CompletableFuture.supplyAsync({ prefs.all }, seatWrites).join() }.getOrElse {
            notices.show(readFailed)
            return
        }
        memory.loaded = true
        val pending = seats
        var changed = pending.isNotEmpty()
        for (key in warnings.keys) {
            val text = entries[key] as? String ?: continue
            val stamp = entries["${key}At"] as? Long
            val date = stamp ?: savedAt(text)
            if (date == null || now() - date >= DAY) {
                changed = true
                continue
            }
            // Older drawing copies also contained the invite and seat key.
            if (key == damagedDrawing && stamp == null) {
                changed = true
                val sketch = Json.parseToJsonElement(text).jsonObject["sketch"] ?: continue
                backup(key, sketch.toString(), date)
            } else backup(key, text, date)
        }
        last = (entries["line"] as? String)?.let {
            runCatching { Json.decodeFromString<Instructions>(it) }.getOrElse {
                changed = true
                notices.show("Could not read your last line.")
                null
            }
        }
        val restored = (0 until 4 * Seat.all.size).mapNotNull { index ->
            val text = entries[slot(index)]?.toString() ?: return@mapNotNull null
            runCatching {
                val seat = Json.decodeFromString<SavedSeat>(text)
                require(seat.token.isNotBlank() && invite(seat.link, seat.link.substringBefore("/play#"), debug = true) != null)
                seat
            }.getOrElse {
                changed = true
                val date = savedAt(text) ?: now()
                if (now() - date < DAY) backup(damagedSeat, text, date)
                null
            }
        }
        seats = recent(pending + restored)
        // The previous version kept one seat without a date. Give it one day on first read.
        if (changed || seats.size != restored.size || seats.any { it.savedAt == 0L }) {
            seats = seats.map { if (it.savedAt == 0L) it.copy(savedAt = now()) else it }
            write()
        }
    }

    private fun slot(index: Int) = if (index == 0) "seat" else "seat$index"

    private fun expire() {
        load()
        val time = now()
        val fresh = seats.filter { time - it.savedAt < DAY }
        val line = last?.takeIf { time - it.savedAt < DAY }
        val expired = backups.filterValues { time - it.savedAt >= DAY }.keys
        if (fresh.size == seats.size && last == line && expired.isEmpty()) return
        for (key in expired) {
            backups.remove(key)
            notices.resolve(warnings.getValue(key))
        }
        seats = fresh
        last = line
        write()
    }

    fun read(link: String? = null): SavedSeat? {
        expire()
        return seats.firstOrNull { link == null || it.link == link }
    }

    fun savedCoach(site: String): CoachTicket? {
        val text = prefs.getString("coach", null) ?: return null
        val ticket = runCatching { Json.decodeFromString<CoachTicket>(text) }.getOrNull()
        if (ticket != null) {
            if (ticket.invite.origin != site.removeSuffix("/")) return null
            if (ticket.valid(site, now())) return ticket
        }
        saveCoach(null)
        return null
    }

    @SuppressLint("UseKtx")
    fun saveCoach(ticket: CoachTicket?): Boolean = CompletableFuture.supplyAsync({
        runCatching {
            val edit = prefs.edit()
            edit.putString("coach", ticket?.let { Json.encodeToString(it) })
            edit.commit()
        }.getOrDefault(false)
    }, seatWrites).join()

    fun sessions(site: String) = memory.sessions.getOrPut(site) { SavedSessions(site, this) }

    fun readSessions(site: String): List<SessionReceipt> {
        val text = prefs.getString("sessions:$site", null) ?: return emptyList()
        return Json.decodeFromString(text)
    }

    @SuppressLint("UseKtx")
    fun saveSessions(site: String, receipts: List<SessionReceipt>): Boolean = CompletableFuture.supplyAsync({
        runCatching {
            val text = receipts.takeIf { it.isNotEmpty() }?.let { Json.encodeToString(it) }
            val edit = prefs.edit()
            edit.putString("sessions:$site", text)
            edit.commit()
        }.getOrDefault(false)
    }, seatWrites).join()

    @SuppressLint("UseKtx")
    fun forgetWaiting(source: SavedSessions) {
        val all = memory.sessions.values.toSet() + source
        val keep = all.associate { "waiting-session:${it.site}" to it.recovery.values.toList() }
        val removed = CompletableFuture.supplyAsync({
            runCatching {
                val edit = prefs.edit()
                for (key in prefs.all.keys) if (key.startsWith("waiting-session:")) {
                    val records = keep[key]
                    if (records.isNullOrEmpty()) edit.remove(key)
                    else edit.putString(key, Json.encodeToString(records))
                }
                edit.commit()
            }.getOrDefault(false)
        }, seatWrites).join()
        for (sessions in all) sessions.clearWaiting(removed)
    }

    fun readWaitingSession(site: String): List<WaitingSession> {
        val text = prefs.getString("waiting-session:$site", null) ?: return emptyList()
        val records = if (text.trimStart().startsWith("{")) listOf(Json.decodeFromString<WaitingSession>(text))
            else Json.decodeFromString<List<WaitingSession>>(text)
        val time = now()
        val fresh = records.filter { it.isFresh(time) }
        if (fresh.size != records.size) check(saveWaitingSession(site, fresh))
        return fresh
    }

    @SuppressLint("UseKtx")
    fun saveWaitingSession(site: String, waiting: List<WaitingSession>): Boolean = CompletableFuture.supplyAsync({
        runCatching {
            require(waiting.count { !it.unsent } <= 4)
            val key = "waiting-session:$site"
            val edit = prefs.edit()
            if (waiting.isEmpty()) edit.remove(key) else edit.putString(key, Json.encodeToString(waiting))
            edit.commit()
        }.getOrDefault(false)
    }, seatWrites).join()

    fun instructions(): Instructions? {
        expire()
        return last
    }

    fun removeInstructions() {
        load()
        last = null
        write()
    }

    private fun backup(key: String, text: String, date: Long) {
        backups[key] = Backup(text, date)
        notices.show(warnings.getValue(key)) {
            if (backups.remove(key) != null) write()
        }
    }

    fun repairDrawing(seat: SavedSeat) {
        backup(damagedDrawing, Json.encodeToString(seat.sketch), seat.savedAt)
        seats = seats.map { if (it == seat) it.copy(sketch = Sketch()) else it }
        write()
    }

    fun forget(link: String, finished: View.Finished? = null) {
        load()
        val seat = seats.find { it.link == link }
        if (finished != null && seat != null) last = Instructions(seat.seat, finished.line, finished.mine, now())
        seats = seats.filterNot { it.link == link }
        write()
    }

    fun save(value: SavedSeat, dragging: Boolean = false) {
        load()
        val time = now()
        seats = recent(listOf(value.copy(savedAt = time)) + seats)
        write(dragging)
    }

    private fun recent(rows: List<SavedSeat>): List<SavedSeat> {
        val time = now()
        val latest = rows.filter { it.savedAt == 0L || time - it.savedAt < DAY }.distinctBy { it.room to it.seat }
        val rooms = latest.map { it.room }.distinct().take(4)
        return latest.filter { it.room in rooms }
    }

    @SuppressLint("UseKtx") // commit reports whether the snapshot made it to disk.
    private fun write(dragging: Boolean = false) {
        if (!memory.loaded) return
        memory.retry?.invoke()
        memory.retry = null
        val copies = backups.toMap()
        val rooms = seats
        val instructions = last
        val write = CompletableFuture.supplyAsync({
            runCatching {
                val edit = prefs.edit()
                for (key in warnings.keys) {
                    val copy = copies[key]
                    edit.putString(key, copy?.text)
                    if (copy == null) edit.remove("${key}At") else edit.putLong("${key}At", copy.savedAt)
                }
                for (index in 0 until 4 * Seat.all.size) edit.putString(slot(index), rooms.getOrNull(index)?.let { Json.encodeToString(it) })
                edit.putString("line", instructions?.let { Json.encodeToString(it) })
                edit.commit()
            }.getOrDefault(false)
        }, seatWrites)
        memory.latest = write
        fun result(kept: Boolean) {
            if (memory.latest !== write) return
            if (!kept) {
                if (!failed) notices.show(if (rooms.isEmpty()) SAVE_FAILED else writeFailed)
                memory.retry = after(2000) { if (memory.latest === write) this.write() }
            } else if (failed) {
                notices.resolve(writeFailed)
                notices.resolve(SAVE_FAILED)
            }
            memory.failed = !kept
        }
        if (dragging) write.thenAccept { kept -> main.post { result(kept) } }
        else result(write.join())
    }
}

internal const val PRACTICE_CODE = "Practice codes only work on the website."
private val practice = Regex("""[\w-]{5}(?:\.|[-\s]+)\w{4}""")

internal fun isPracticeCode(text: String) = practice.matches(text.substringAfter('#').trim())

internal fun linkError(text: String, site: String) = when {
    isPracticeCode(text) -> PRACTICE_CODE
    !text.contains("://") -> "Paste the whole player link."
    text.startsWith("$site/") -> "That is not a player link."
    else -> "That link is for another site."
}

/** Kept on rotation. Only the private save crosses a process restart. */
internal class LiveRoom : ViewModel() {
    private var seats: SeatStore? = null
    fun store(context: Context) = seats ?: SeatStore(context.applicationContext).also { seats = it }

    var coach by mutableStateOf<OnlineCoach?>(null)
        private set

    fun hostOnline(context: Context, content: Content, site: String = BuildConfig.ROOM_SITE) {
        if (coach == null && site.isNotBlank()) {
            coach = OnlineCoach(store(context), content, dial, site)
        }
    }

    var session by mutableStateOf<Session?>(null)
    var link by mutableStateOf("")

    var dial: (Invite, Events) -> Line = ::Socket
    var incoming by mutableStateOf<Incoming?>(null)
    var invalid by mutableStateOf<String?>(null)

    class Incoming(val link: String, val ticket: Invite, val fromTag: Boolean = false)

    // Every link read from a tag waits for Join, even one another app wrote without our mark.
    internal fun receive(opened: Opened, site: String) {
        receive(opened.link, site, opened.tag)
    }

    fun receive(text: String, site: String, fromTag: Boolean = false) {
        incoming = appInvite(text, site)?.let { ticket ->
            Incoming(ticket.playerLink, ticket, fromTag || text != ticket.playerLink)
        }
        invalid = if (incoming != null) null else linkError(text, site)
    }

    fun connect(content: Content, store: SeatStore, next: Incoming) {
        leave()
        session = Session(content, store, next.link, next.ticket) { dial(next.ticket, it) }
    }

    fun leave() {
        coach?.close()
        coach = null
        incoming = null
        session?.close()
        session = null
        link = ""
    }

    override fun onCleared() = leave()
}

internal class Session(
    content: Content, private val store: SeatStore, private val link: String, invite: Invite,
    load: LoadFloor = seasonLoader(invite, content.constants),
    now: () -> Long = System::currentTimeMillis,
    dial: (Events) -> Line = { Socket(invite, it) },
) {
    private val code = invite.code
    val alerts = RoomAlerts()
    val pad = Game(content)
    val notices get() = store.notices
    val saveFailed get() = store.failed
    var mapStatus by mutableStateOf(MapStatus.Ready)
        private set
    val maps = LiveMaps(content, load, ::mapChanged)
    var temporary by mutableStateOf(maps.temporary)
        private set
    var madeUp by mutableStateOf(maps.madeUp)
        private set

    suspend fun places(floor: Floor, scene: PublicScene, seat: Seat) = withContext(Dispatchers.Default) {
        floor.placesFor(scene, seat)
    }

    var state by mutableStateOf(SeatState())
        private set
    val player: LiveSeat

    init {
        val receipt = store.read(link)
        receipt?.let { saved ->
            val drawing = saved.drawing
            if (drawing != null && maps.packedFor(drawing.round.scene) == null) {
                state = SeatState(seat = saved.seat, token = saved.token)
                return@let
            }
            state = SeatState(seat = saved.seat, token = saved.token, view = drawing, pending = saved.pending)
            if (saved.packedRound) maps.resumePackedRound()
            maps.show(drawing)
            temporary = maps.temporary
            madeUp = maps.madeUp
            val dot = drawing?.round?.scene?.dot(saved.seat)
            if (saved.sketch.fits(maps.floor as? Content ?: content, dot)) pad.desk = Desk(sketch = saved.sketch)
            else store.repairDrawing(saved)
        }
        pad.onSketch = { if (state.view is View.Drawing) keep(dragging = true) }
        player = LiveSeat(invite.code, ::after, dial, state, ::finish, ::update, now,
            match = receipt?.match,
            elapsedMs = android.os.SystemClock::elapsedRealtime)
        player.start()
    }

    fun close() {
        alerts.update(null)
        player.close()
        maps.clear()
    }

    private fun mapChanged(status: MapStatus) {
        mapStatus = status
        if (status != MapStatus.Loading && state.finishedRound != null) player.completeCard()
    }

    private fun finish(next: SeatState): SeatState {
        if (next.finishedRound != null && mapStatus == MapStatus.Loading) return next
        return next.copy(view = next.display(maps.floor), finishedRound = null)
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
        // Show the team line while LiveSeat keeps the original reply for the late floor.
        state = if (next.finishedRound == null) next else next.copy(view = next.display(null))
        if (next.token != null) maps.show(next.view)
        else if (next.finishedRound == null) maps.clear()
        temporary = maps.temporary
        madeUp = if (next.status == Status.Finished) player.matchSource == false else maps.madeUp
        alerts.update(when (next.status) {
            Status.Online, Status.Joining, Status.Retrying -> RoomProgress(
                opened = next.view is View.Revealed,
                timeLeft = player.matchTimeLeft,
                drawing = (next.view as? View.Drawing)?.takeIf {
                    next.seat != null && it.mine == null && next.pending == null
                }?.round?.id,
            )
            else -> null
        })
        if (next.token != null) {
            // Repeated connection attempts must not renew an idle seat.
            if (previous.token != next.token || previous.view != next.view || previous.pending != next.pending) keep()
        } else if (previous.token != null) {
            if (next.fault?.field == "token") notices.show(store.readFailed)
            store.forget(link, if (temporary) null else next.view as? View.Finished)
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
        val match = player.matchSource
        if (temporary) {
            // Only the receipt and the source flag survive a site round.
            if (dragging) return
            val old = store.read(link)
            if (old != null && old.token == state.token && old.match == match &&
                !old.packedRound && old.drawing == null && old.pending == null) return
            store.save(SavedSeat(link, state.token ?: return, state.seat ?: return, null, null, Sketch(), match = match))
            return
        }
        val drawing = (state.view as? View.Drawing)?.takeIf { it.mine == null }
        val pending = state.pending.takeUnless { it is ClientMsg.Guess || it is ClientMsg.Skip }
        val sketch = if (drawing != null) pad.desk.sketch else Sketch()
        val save = SavedSeat(link, state.token ?: return, state.seat ?: return, pending, drawing, sketch,
            packedRound = maps.floor is Content, match = match)
        store.save(save, dragging)
    }
}
