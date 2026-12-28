package com.stephensookra.isaidduck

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

/** The arrow a player is drawing now. It is not in the room until it is locked. */
@Serializable
data class Sketch(val stroke: Stroke? = null, val place: String? = null, val leaveAt: Int = 0, val ability: String? = null, val useAt: Double = 1.0, val hold: Boolean = false) {
    fun draft(dot: Point) = if (hold) stayOn(dot, ability) else Draft(stroke?.path.orEmpty(), leaveAt.toDouble(), ability?.let { Stamp(it, useAt) })

    /** Staying and walking are two answers, so one takes the place of the other. The ability is kept. */
    fun stay(on: Boolean) = Sketch(ability = ability, useAt = useAt, hold = on)
    fun walk(line: Stroke, to: String? = null) = copy(stroke = line, place = to, hold = false)
    fun tap(line: Stroke) = if (line.touchedWall) copy(stroke = line) else walk(line)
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
class Game private constructor(val content: Content, private var pending: String?) {
    @Serializable
    private data class Saved(val room: String, val desk: Desk = Desk(), val open: List<Extra> = emptyList(), val revealing: Boolean = false)

    constructor(content: Content) : this(content, null)

    var busy by mutableStateOf(pending != null)
        private set
    private var room by mutableStateOf(Room(content))
    val coach get() = room.viewFor(Role.Coach)

    /** The next player to draw, and what that player may see. Null when all five have locked. */
    val player: Pair<Seat, View.Drawing>? get() = Seat.all.firstNotNullOfOrNull { seat ->
        (room.viewFor(Role.Player(seat)) as? View.Drawing)?.takeIf { it.mine == null }?.let { seat to it }
    }

    var desk by mutableStateOf(Desk())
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
        } ?: return false
        room = restored
        val sketch = saved.desk.sketch
        val valid = runCatching {
            require(sketch.useAt in listOf(0.0, 0.5, 0.8, 1.0) && sketch.leaveAt in 0..60)
            sketch.stroke?.path?.let { path ->
                require(path.size in 1..content.constants.maxPoints && path.all { it in content.world })
                require(player?.let { (seat, page) -> page.round.scene.dot(seat) } == path.first())
            }
            for (page in saved.open) when (page) {
                Extra.Compare -> require((coach as? View.Revealed)?.before != null)
                Extra.LastLine -> require(coach is View.Revealed)
                Extra.About -> Unit
            }
        }.isSuccess
        if (!valid) {
            startAgain()
            return false
        }
        val redo = restored.redo
        if (redo != null) show(listOf(Extra.LastLine), saved.desk.copy(line = redo, needsNewCard = true))
        else show(saved.open, saved.desk)
        return saved.revealing && coach is View.CoachWaiting
    }

    companion object {
        fun saver(content: Content) = Saver<Game, String>(
            save = { it.pending ?: Json.encodeToString(Saved(it.room.save(), it.desk, it.open, it.busy)) },
            restore = { Game(content, it) },
        )
    }
}
