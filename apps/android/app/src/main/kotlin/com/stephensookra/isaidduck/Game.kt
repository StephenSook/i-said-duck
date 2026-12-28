package com.stephensookra.isaidduck

import android.annotation.SuppressLint
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.setValue
import com.stephensookra.isaidduck.room.ClientMsg
import com.stephensookra.isaidduck.room.Content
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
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
    fun dismiss() {
        val shown = line ?: return
        lines = lines.drop(1)
        after.remove(shown)?.invoke()
    }
}

internal class WordStore(private val context: Context) {
    private val prefs get() = context.getSharedPreferences("practice", Context.MODE_PRIVATE)
    fun read() = prefs.getString("sentence", null)
    @SuppressLint("UseKtx") // The short form does not say whether the save worked.
    fun write(text: String?) = prefs.edit().putString("sentence", text).commit()
}

/** The arrow a player is drawing now. It is not in the room until it is locked. */
@Serializable
data class Sketch(val stroke: Stroke? = null, val place: String? = null, val leaveAt: Int = 0, val ability: String? = null, val useAt: Double = 1.0, val hold: Boolean = false) {
    internal fun fits(content: Content, dot: Point?): Boolean {
        if (this == Sketch()) return true
        if (dot == null || leaveAt !in 0..60 || useAt !in listOf(0.0, 0.5, 0.8, 1.0)) return false
        if (ability != null && ability !in Sentences.abilities) return false
        val line = stroke ?: return true
        return !hold && line.path.size in 1..content.constants.maxPoints && line.path.first() == dot &&
            line.strokes.size == line.path.size && line.path.all { it in content.world }
    }

    fun draft(dot: Point) = if (hold) stayOn(dot, ability) else Draft(stroke?.path.orEmpty(), leaveAt.toDouble(), ability?.let { Stamp(it, useAt) })

    /** Staying and walking are two answers, so one takes the place of the other. The ability is kept. */
    fun stay(on: Boolean) = Sketch(ability = ability, useAt = useAt, hold = on)
    fun walk(line: Stroke, to: String? = null) = copy(stroke = line, place = to, hold = false)
    fun tap(line: Stroke) = when {
        hold && line.touchedWall -> this
        line.touchedWall -> copy(stroke = line)
        else -> walk(line)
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
)

/** Pages that open on top of the page the room is on. Back closes them. */
@Serializable
enum class Extra { Compare, LastLine, About }

/** The solo game. A live seat shares only the drawing desk. */
class Game private constructor(val content: Content, private var pending: String?, private val words: WordStore?) {
    @Serializable
    private data class Saved(
        val room: String, val desk: Desk = Desk(), val open: List<Extra> = emptyList(), val revealing: Boolean = false,
        val damaged: String? = null, val drawingLost: Boolean = false,
    )

    internal constructor(content: Content, words: WordStore? = null) : this(content, null, words)

    internal val notices = Notices()
    private var damaged: String? = null
    private var drawingLost = false
    private var wordSaveFailed = false

    private fun saveWords(text: String?) {
        val store = words ?: return
        val kept = runCatching { store.write(text) }.getOrDefault(false)
        if (!kept && !wordSaveFailed) notices.show(SAVE_FAILED)
        wordSaveFailed = !kept
    }

    fun editWords(text: String) {
        desk = desk.copy(sentence = text)
        refusal = null
        saveWords(text)
    }

    var busy by mutableStateOf(pending != null)
        private set
    private var room by mutableStateOf(Room(content))
    val coach get() = room.viewFor(Role.Coach)

    /** The next player to draw, and what that player may see. Null when all five have locked. */
    val player: Pair<Seat, View.Drawing>? get() = Seat.all.firstNotNullOfOrNull { seat ->
        (room.viewFor(Role.Player(seat)) as? View.Drawing)?.takeIf { it.mine == null }?.let { seat to it }
    }

    var desk by mutableStateOf(Desk(sentence = runCatching { words?.read() }
        .onFailure { notices.show(ROUND_LOST) }.getOrNull()))
    var open by mutableStateOf(emptyList<Extra>())
        private set
    var refusal by mutableStateOf<Step.Refused?>(null)

    fun reveal() { busy = true }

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
    }

    fun send(role: Role, message: (roundId: String) -> ClientMsg): Boolean =
        !busy && accept(room.apply(role, message(room.roundId)))

    private fun accept(step: Step): Boolean = when (step) {
        is Step.Done -> {
            if (coach is View.Writing && desk.sentence != null) saveWords(null)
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

    var onSketch: ((Sketch) -> Unit)? = null

    fun sketch(change: Sketch.() -> Sketch) {
        val old = desk.sketch
        val ready = if (old.stroke?.touchedWall == true) old.copy(stroke = old.stroke.copy(touchedWall = false)) else old
        desk = desk.copy(sketch = ready.change())
        onSketch?.invoke(desk.sketch)
        refusal = null
    }

    fun startAgain() {
        room = Room(content)
        show(emptyList(), Desk())
    }

    private fun show(pages: List<Extra>, newDesk: Desk = desk) {
        open = pages
        desk = newDesk
        refusal = null
    }

    /** Replay saved answers off the UI thread too. A second rotation keeps the original save until replay finishes. */
    private suspend fun restoreAndCheckForReveal(text: String): Boolean {
        val (saved, restored) = withContext(Dispatchers.Default) {
            runCatching {
                val saved = Json.decodeFromString<Saved>(text)
                saved to Room.open(content, saved.room)
            }.getOrNull()
        } ?: return lost(text, ROUND_LOST)
        room = restored
        val valid = runCatching {
            for (page in saved.open) when (page) {
                Extra.Compare -> require((coach as? View.Revealed)?.before != null)
                Extra.LastLine -> require(coach is View.Revealed)
                Extra.About -> Unit
            }
        }.isSuccess
        if (!valid) {
            room = Room(content)
            return lost(text, ROUND_LOST)
        }
        saved.damaged?.let { lost(it, if (saved.drawingLost) DRAWING_LOST else ROUND_LOST) }
        val dot = player?.let { (seat, page) -> page.round.scene.dot(seat) }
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
        return runCatching { Json.encodeToString(Saved(room.save(), desk, open, busy, damaged, drawingLost)) }.getOrElse {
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
