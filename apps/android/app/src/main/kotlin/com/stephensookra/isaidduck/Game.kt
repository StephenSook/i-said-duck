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
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** The arrow a player is drawing now. It is not in the room until it is locked. */
@Serializable
data class Sketch(val stroke: Stroke? = null, val place: String? = null, val leaveAt: Int = 0, val ability: String? = null, val useAt: Double = 1.0, val hold: Boolean = false) {
    fun draft(dot: Point) = if (hold) stayOn(dot, ability) else Draft(stroke?.path.orEmpty(), leaveAt.toDouble(), ability?.let { Stamp(it, useAt) })

    /** Staying and walking are two answers, so one takes the place of the other. The ability is kept. */
    fun stay(on: Boolean) = Sketch(ability = ability, useAt = useAt, hold = on)
    fun walk(line: Stroke, to: String? = null) = copy(stroke = line, place = to, hold = false)
}

/** Everything a person has started on this page. It is thrown away when the page is done. */
@Serializable
data class Desk(
    val sentence: String? = null,
    val goals: List<Goal> = listOf(Goal.OneClears),
    val sketch: Sketch = Sketch(),
    val line: LastLine = LastLine("Seat 2", "a drone", "before anyone goes in", "you see it is not there"),
    /** The arrows have run once, so coming back to them shows them still. */
    val seen: Boolean = false,
)

/** Pages that open on top of the page the room is on. Back closes them. */
@Serializable
enum class Extra { Compare, LastLine, About }

/** One practice round on this phone. A live room can take its place later, because the screens only send messages and read views. */
class Game private constructor(val content: Content, private val saved: Saved) {
    @Serializable
    private data class Saved(val room: String, val desk: Desk = Desk(), val open: List<Extra> = emptyList())

    constructor(content: Content) : this(content, Saved(Room(content).save()))

    private var room by mutableStateOf(Room.open(content, saved.room))
    val coach get() = room.viewFor(Role.Coach)

    /** The next player to draw, and what that player may see. Null when all five have locked. */
    val player: Pair<Seat, View.Drawing>? get() = Seat.all.firstNotNullOfOrNull { seat ->
        (room.viewFor(Role.Player(seat)) as? View.Drawing)?.takeIf { it.mine == null }?.let { seat to it }
    }

    var desk by mutableStateOf(saved.desk)
    var open by mutableStateOf(saved.open)
        private set
    var refusal by mutableStateOf<Step.Refused?>(null)

    /** Every button goes through here. A refused message leaves the room as it was and says why. True when it was taken. */
    fun send(role: Role, message: (roundId: String) -> ClientMsg): Boolean = when (val step = room.apply(role, message(room.roundId))) {
        is Step.Done -> {
            room = step.room
            show(emptyList(), Desk())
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

    fun sketch(change: Sketch.() -> Sketch) {
        desk = desk.copy(sketch = desk.sketch.change())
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

    companion object {
        /** Keeps the round and the half-drawn arrow when the phone turns, or when Android closes the app behind another one. */
        fun saver(content: Content) = Saver<Game, String>(
            save = { Json.encodeToString(Saved(it.room.save(), it.desk, it.open)) },
            restore = { text ->
                runCatching {
                    val saved = Json.decodeFromString<Saved>(text)
                    val game = Game(content, saved)
                    val sketch = saved.desk.sketch
                    require(sketch.useAt in listOf(0.0, 0.5, 0.8, 1.0) && sketch.leaveAt in 0..60)
                    sketch.stroke?.path?.let { path ->
                        require(path.size in 1..content.constants.maxPoints && path.all { it in content.world })
                        require(game.player?.let { (seat, page) -> page.round.scene.dot(seat) } == path.first())
                    }
                    for (page in saved.open) when (page) {
                        Extra.Compare -> require((game.coach as? View.Revealed)?.before != null)
                        Extra.LastLine -> require(game.coach is View.Revealed)
                        Extra.About -> Unit
                    }
                    game
                }.getOrElse { Game(content) }
            },
        )
    }
}
