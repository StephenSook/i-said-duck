package com.stephensookra.isaidduck

import android.annotation.SuppressLint
import android.content.Context
import android.content.SharedPreferences
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.setValue
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.Constants
import com.stephensookra.isaidduck.room.Content
import com.stephensookra.isaidduck.room.Notes
import com.stephensookra.isaidduck.room.toolAt
import com.stephensookra.isaidduck.room.toolSteps
import com.stephensookra.isaidduck.room.Draft
import com.stephensookra.isaidduck.room.Goal
import com.stephensookra.isaidduck.room.LastLine
import com.stephensookra.isaidduck.room.Point
import com.stephensookra.isaidduck.room.Role
import com.stephensookra.isaidduck.room.Room
import com.stephensookra.isaidduck.room.Seat
import com.stephensookra.isaidduck.room.Sentences
import com.stephensookra.isaidduck.room.Stamp
import com.stephensookra.isaidduck.room.Step
import com.stephensookra.isaidduck.room.Stroke
import com.stephensookra.isaidduck.room.View
import com.stephensookra.isaidduck.room.stayOn
import com.stephensookra.isaidduck.room.contains
import java.util.concurrent.CompletableFuture
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

internal const val SAVE_FAILED = "Could not save your changes."
internal const val ROUND_LOST = "Could not read your saved round."
internal const val DRAWING_LOST = "Could not restore your drawing."

internal class Notices {
    private var lines by mutableStateOf(emptyList<String>())
    val line get() = lines.firstOrNull()
    private val after = mutableMapOf<String, () -> Unit>()
    fun show(text: String, onDismiss: (() -> Unit)? = null) {
        if (text !in lines) lines = lines + text
        if (onDismiss != null) after[text] = onDismiss
    }
    fun resolve(text: String) { lines = lines - text }
    fun dismiss() {
        val shown = line ?: return
        lines = lines.drop(1)
        after.remove(shown)?.invoke()
    }
}

// A new activity must read after the last edit or clear from the old one.
private val wordWrites = Dispatchers.IO.limitedParallelism(1).asExecutor()

internal class WordStore(private val context: Context) {
    private val prefs get() = context.getSharedPreferences("practice", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    private var latest: CompletableFuture<Boolean>? = null
    private var damaged: Map<String, *>? = null
    private var failing = false

    fun read(): Desk = CompletableFuture.supplyAsync({
        val fields = prefs.all
        runCatching {
            val text = fields["sentence"] as String?
            val goals = fields["goals"] as String?
            if (text == null || goals == null) Desk(sentence = text)
            else Desk(sentence = text, goals = Json.decodeFromString<List<Goal>>(goals))
        }.onFailure { damaged = fields }.getOrThrow()
    }, wordWrites).join()

    fun session(): String? = CompletableFuture.supplyAsync({ prefs.getString("session", null) }, wordWrites).join()

    fun write(draft: Desk?, session: String?, reset: Boolean, onFailure: () -> Unit) = enqueue(onFailure) {
        putString("session", session)
        val goals = draft?.let { Json.encodeToString(it.goals) }
        if (reset) {
            remove("damagedSentence")
            remove("damagedGoals")
        } else damaged?.let {
            putString("damagedSentence", it["sentence"]?.toString())
            putString("damagedGoals", it["goals"]?.toString())
        }
        putString("sentence", draft?.sentence).putString("goals", goals)
    }

    @SuppressLint("UseKtx") // The short form does not say whether the save worked.
    private fun enqueue(onFailure: () -> Unit, change: SharedPreferences.Editor.() -> Unit) {
        val write = CompletableFuture.supplyAsync({
            runCatching {
                val kept = prefs.edit().apply(change).commit()
                if (kept) damaged = null
                kept
            }.getOrDefault(false)
        }, wordWrites)
        latest = write
        write.thenAccept { kept ->
            main.post {
                if (latest === write) {
                    // Say it once, not after every letter.
                    if (!kept && !failing) onFailure()
                    failing = !kept
                }
            }
        }
    }

    fun flush() { latest?.join() }
}

/** The arrow a player is drawing now. It is not in the room until it is locked. */
@Serializable
data class Sketch(
    val stroke: Stroke? = null, val place: String? = null, val leaveAt: Int = 0, val ability: String? = null,
    val hold: Boolean = false, val endLevel: Int = 0,
    // Older saves omitted the default end. Ignore a leftover value if there was no tool.
    @SerialName("useAt") private val oldAt: Double? = null,
    @SerialName("chosenAt") val useAt: Double? = if (ability == null) null else oldAt,
) {
    internal fun fits(content: Content, dot: Point?): Boolean {
        if (this == Sketch()) return true
        if (dot == null || leaveAt !in 0..600 || (useAt != null && useAt !in toolSteps)) return false
        if (endLevel !in -9..9 || (ability != null && ability !in Sentences.abilities)) return false
        val line = stroke ?: return true
        return !hold && line.path.size in 1..content.constants.maxPoints && line.path.first() == dot &&
            line.strokes.size == line.path.size && line.path.all { it in content.world }
    }

    fun position(notes: Notes, constants: Constants) =
        useAt ?: constants.toolAt(stroke?.path.orEmpty(), notes.spot, endLevel == notes.spotLevel)

    fun draft(dot: Point, notes: Notes? = null, constants: Constants? = null): Draft {
        if (hold) return stayOn(dot, ability, endLevel)
        val stamp = ability?.let {
            val at = if (notes != null && constants != null) position(notes, constants) else useAt ?: 1.0
            Stamp(it, at)
        }
        return Draft(stroke?.path.orEmpty(), leaveAt.toDouble(), stamp, endLevel = endLevel)
    }

    /** Staying and walking are two answers, so one takes the place of the other. The ability is kept. */
    fun stay(on: Boolean, level: Int = 0) =
        Sketch(ability = ability, useAt = useAt, hold = on, endLevel = if (on) level else 0)
    fun walk(line: Stroke, to: String? = null, level: Int = 0) =
        copy(stroke = line, place = to, hold = false, endLevel = level)
    fun tap(line: Stroke, level: Int = 0) = when {
        hold && line.touchedWall -> this
        line.touchedWall -> copy(stroke = line)
        else -> walk(line, level = level)
    }
}

/** Everything a person has started on this page. It is thrown away when the page is done. */
@Serializable
data class Desk(
    val sentence: String? = null,
    val goals: List<Goal> = listOf(Goal.OneClears),
    val sketch: Sketch = Sketch(),
    val line: LastLine? = null,
    val needsNewCard: Boolean = false,
    /** The arrows have run once, so coming back to them shows them still. */
    val seen: Boolean = false,
    val table: Boolean = false,
)

/** Pages that open on top of the page the room is on. Back closes them. */
@Serializable
enum class Extra { Compare, LastLine, About }

/** The solo game. A live seat shares only the drawing desk. */
class Game private constructor(val first: Content, private var pending: String?, private val words: WordStore?) {
    @Serializable
    private data class Saved(
        val room: String, val desk: Desk = Desk(), val open: List<Extra> = emptyList(), val revealing: Boolean = false,
        val damaged: String? = null, val drawingLost: Boolean = false, val map: String? = null,
        val drafts: Map<String, Desk> = emptyMap(),
    )

    internal constructor(content: Content, words: WordStore? = null) : this(content, runCatching { words?.session() }.getOrElse { SAVE_FAILED }, words)

    internal val notices = Notices()
    private var damaged: String? = null
    private var drawingLost = false
    private val drafts = mutableMapOf<String, Desk>()

    var content by mutableStateOf(first)
        private set

    // Keep the old sentence format only on the original opening page. Replace both keys together.
    internal fun keep() {
        if (words == null || pending != null) return
        val writing = coach as? View.Writing
        val fresh = writing != null && writing.before == null && open.isEmpty() && damaged == null
        val opening = drafts.isEmpty() && content === first && writing?.scene?.id == first.scenes.first().scene.id && fresh
        val draft = desk.takeIf { opening && it.sentence != null }
        val session = if (opening) null else snapshot()
        if (session != SAVE_FAILED) words.write(draft, session, reset = fresh && desk == Desk()) { notices.show(SAVE_FAILED) }
    }

    fun editWords(text: String) {
        desk = desk.copy(sentence = text)
        refusal = null
        keep()
    }

    fun editGoals(goals: List<Goal>) {
        desk = desk.copy(goals = goals)
        refusal = null
        keep()
    }

    var busy by mutableStateOf(pending != null)
        private set
    private var room by mutableStateOf(Room(content))
    // A save has no lock time. Never substitute the time we opened it.
    private var lockedAt: String? = null
    val control get() = room.control
    val canChangeWords get() = room.canChangeWords
    val coach get() = when (val page = room.viewFor(Role.Coach)) {
        is View.Finished -> page.copy(lockedAt = lockedAt)
        else -> page
    }

    /** The next player to draw, and what that player may see. Null when all five have locked. */
    val player: Pair<Seat, View.Drawing>? get() = Seat.all.firstNotNullOfOrNull { seat ->
        (room.viewFor(Role.Player(seat)) as? View.Drawing)?.takeIf { it.mine == null }?.let { seat to it }
    }

    var desk by mutableStateOf(runCatching { if (pending == null) words?.read() else null }
        .onFailure { notices.show(ROUND_LOST) }.getOrNull() ?: Desk(goals = listOf(first.opening(first.scenes.first().scene.id).goal)))
    var open by mutableStateOf(emptyList<Extra>())
        private set
    var refusal by mutableStateOf<Step.Refused?>(null)

    fun reveal() {
        busy = true
        keep()
    }

    /** Only the locked snapshot goes to a worker. Publish the completed step back on the UI thread. */
    suspend fun readPending() {
        if (!busy) return
        val saved = pending
        val revealRequested = saved == null || restoreAndCheckForReveal(saved)
        if (revealRequested) {
            val snapshot = room
            accept(withContext(Dispatchers.Default) {
                snapshot.apply(Role.Coach, ClientMsg.Reveal(snapshot.roundId))
            })
        }
        pending = null
        busy = false
        if (revealRequested) keep()
    }

    fun send(role: Role, message: (roundId: String) -> ClientMsg): Boolean =
        !busy && accept(room.apply(role, message(room.roundId)))

    private fun accept(step: Step): Boolean = when (step) {
        is Step.Done -> {
            if (coach is View.Writing && step.room.viewFor(Role.Coach) is View.CoachWaiting) {
                lockedAt = java.time.LocalTime.now().format(java.time.format.DateTimeFormatter.ofPattern("h:mm a", java.util.Locale.US))
            }
            room = step.room
            val before = (coach as? View.Writing)?.before
            show(emptyList(), if (before == null) Desk() else Desk(goals = before.goals))
            true
        }
        is Step.Refused -> {
            refusal = step
            false
        }
    }

    fun open(page: Extra) = show(open + page)
    fun back() = show(open.dropLast(1))
    fun backToArrows() = show(emptyList())

    fun cancelRewrite() {
        if (!busy) accept(Step.Done(room.cancelRewrite()))
    }

    var onLift: ((Sketch) -> Unit)? = null
    var onSketch: ((Sketch) -> Unit)? = null

    fun sketch(dragging: Boolean = false, change: Sketch.() -> Sketch) {
        val old = desk.sketch
        val ready = if (old.stroke?.touchedWall == true) old.copy(stroke = old.stroke.copy(touchedWall = false)) else old
        desk = desk.copy(sketch = ready.change())
        onSketch?.invoke(desk.sketch)
        refusal = null
        if (!dragging) lifted()
    }

    fun lifted() {
        onLift?.invoke(desk.sketch)
        keep()
    }

    val canSwitch get() = coach is View.Finished && first.examples.size > 1

    fun anotherTeam() {
        if (!canSwitch) return
        val examples = first.examples
        start(examples[(examples.indexOf(content) + 1) % examples.size])
    }

    fun startAgain() {
        drafts.clear()
        start(content)
    }

    fun choose(map: Content, id: String = map.scenes.first().scene.id) {
        val writing = coach as? View.Writing ?: return
        if (busy || writing.before != null || id == writing.scene.id) return
        if (desk.sentence != null || desk.goals != listOf(writing.opening.goal)) {
            drafts[writing.opening.first] = desk
        }
        start(map, id)
    }

    private fun start(map: Content, id: String = map.scenes.first().scene.id) {
        content = map
        damaged = null
        drawingLost = false
        room = Room(content, id)
        val opening = map.opening(id)
        show(emptyList(), drafts.remove(opening.first) ?: Desk(goals = listOf(opening.goal)))
    }

    private fun show(pages: List<Extra>, newDesk: Desk = desk) {
        open = pages
        desk = newDesk
        refusal = null
        if (!busy) keep()
    }

    /** Replay saved answers off the UI thread too. A second rotation keeps the original save until replay finishes. */
    private suspend fun restoreAndCheckForReveal(text: String): Boolean {
        val [saved, example, restored] = withContext(Dispatchers.Default) {
            runCatching {
                val saved = Json.decodeFromString<Saved>(text)
                val example = first.examples.single { it.world.name == (saved.map ?: first.world.name) }
                Triple(saved, example, Room.open(example, saved.room))
            }.getOrNull()
        } ?: return lost(text, ROUND_LOST)
        content = example
        room = restored
        val valid = runCatching {
            for (page in saved.open) when (page) {
                Extra.Compare -> require((coach as? View.Revealed)?.before != null)
                Extra.LastLine -> require(coach is View.Revealed)
                Extra.About -> Unit
            }
        }.isSuccess
        if (!valid) {
            content = first
            room = Room(content)
            return lost(text, ROUND_LOST)
        }
        drafts.putAll(saved.drafts)
        saved.damaged?.let { lost(it, if (saved.drawingLost) DRAWING_LOST else ROUND_LOST) }
        val dot = player?.let { [seat, page] -> page.round.scene.dot(seat) }
        val restoredDesk = if (saved.desk.sketch.fits(content, dot)) saved.desk else {
            lost(text, DRAWING_LOST)
            saved.desk.copy(sketch = Sketch())
        }
        val redo = restored.redo
        if (redo != null) show(listOf(Extra.LastLine), restoredDesk.copy(line = redo, needsNewCard = true))
        else show(saved.open, restoredDesk)
        return saved.revealing && coach is View.CoachWaiting
    }

    private fun lost(text: String, reason: String): Boolean {
        damaged = text
        drawingLost = reason == DRAWING_LOST
        notices.show(if (text == SAVE_FAILED) SAVE_FAILED else reason) {
            damaged = null
            drawingLost = false
        }
        return false
    }

    private fun snapshot(): String {
        pending?.let { return it }
        return runCatching {
            Json.encodeToString(Saved(room.save(), desk, open, busy, damaged, drawingLost, content.world.name, drafts))
        }.getOrElse {
            notices.show(SAVE_FAILED)
            SAVE_FAILED
        }
    }

    companion object {
        internal fun saver(content: Content, words: WordStore? = null) = Saver<Game, String>(
            save = { it.snapshot() },
            restore = { Game(content, it, words) },
        )
    }
}
