package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import java.time.Instant
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*

fun Goal.mark() = buildJsonObject {
    put("who", if (this@mark == Goal.OneClears) "one" else "any")
    put("how", when (this@mark) {
        Goal.OneClears -> "clear-with-ability"
        Goal.GoAround -> "go-around"
        Goal.Ignore -> "ignore"
    })
    put("grade", "best")
}

val RevealDetails.suggestedLine: LastLine get() {
    if (team != null) return LastLine("", "a drone", "when we go in", "they move it")
    val who = if (result == GoalResult.Met) clears.singleOrNull()?.let { "Seat ${it.number}" }.orEmpty() else ""
    return LastLine(who, "a drone", "before anyone goes in", "you see it is not there")
}

sealed class CoachAction(private val type: String, private val id: String? = null) {
    class NewCode(val seat: Seat) : CoachAction("new-code")
    class Pick(val habitId: String) : CoachAction("pick")
    class Seal(id: String, val words: String, val goals: List<Goal>) : CoachAction("seal", id)
    class Reveal(id: String) : CoachAction("reveal", id)
    class Next(id: String) : CoachAction("next", id)
    class ReadRound(id: String, val choice: CoachReading?) : CoachAction("coach-reading", id)
    class Finish(id: String, val line: LastLine) : CoachAction("finish", id)

    internal fun fits(state: SeatState, now: Long): Boolean {
        val page = state.coachPage
        return when (this) {
            is NewCode -> state.coachSeats?.any { it.seat == seat && it.joined } == true
            is Pick -> (page is CoachPage.Lobby && page.habits.any { it.id == habitId }) ||
                (page is CoachPage.Writing && page.before == null && habitId.isNotEmpty())
            is Seal -> page is CoachPage.Writing && page.roundId == id && goals.isNotEmpty()
            is Reveal -> page is CoachPage.Waiting && page.round.id == id && page.ready(now)
            is ReadRound -> state.view is View.Revealed && state.view.now.id == id &&
                state.view.now.answers.isNotEmpty() && choice?.seats.orEmpty().all { seat ->
                    state.view.now.answers.any { it.seat == seat }
                }
            is Next, is Finish -> state.view is View.Revealed && state.view.now.id == id
        }
    }

    internal fun text() = buildJsonObject {
        put("type", type)
        id?.let { put("roundId", it) }
        when (val action = this@CoachAction) {
            is NewCode -> put("seat", action.seat.number)
            is Pick -> put("habitId", action.habitId)
            is Seal -> {
                put("wording", action.words)
                put("goals", JsonArray(action.goals.map { it.mark() }))
            }
            is ReadRound -> put("coachReading", when (val choice = action.choice) {
                null -> JsonNull
                else -> choice.seats?.let { seats -> JsonArray(seats.map { JsonPrimitive(it.number) }) }
                    ?: JsonPrimitive("unsure")
            })
            is Finish -> with(action.line) {
                put("who", who)
                put("when", `when`)
                put("withWhat", withWhat)
                put("skipIf", skipIf)
                put("leftOpen", leftOpen)
            }
            is Reveal, is Next -> Unit
        }
    }.toString()
}

sealed interface CoachPage {
    @Serializable class Choice(val id: String, val team: String, val map: String, val side: String,
        val ability: String, val early: Count)

    class Lobby(val seats: List<View.Lobby.Place>, val habits: List<Choice>) : CoachPage

    @Serializable class Writing(val roundId: String, val scene: PublicScene, val notes: LiveNotes, val before: LiveShown?) : CoachPage {
        init { scene.checkSeats() }
    }

    @Serializable class Waiting(val round: LiveRound, val lockedCount: Int, val reasonCount: Int, val revealFrom: String) : CoachPage {
        init { require(lockedCount in 0..5 && reasonCount in 0..lockedCount) }
        @kotlinx.serialization.Transient var opensAt = Instant.parse(revealFrom).toEpochMilli()
            private set

        /** The room keeps the real time. A slow phone clock must not hold the button longer than the 30 seconds. */
        internal fun openAfter(old: CoachPage?, now: Long) {
            val earlier = (old as? Waiting)?.takeIf { it.round.id == round.id }?.opensAt ?: Long.MAX_VALUE
            opensAt = minOf(opensAt, now + 30_000, earlier)
        }
        fun ready(now: Long) = lockedCount == Seat.all.size || now >= opensAt
    }

    fun includesMatch(packed: Set<String>) = when (this) {
        is Lobby -> habits.any { it.map !in packed }
        is Writing -> !scene.madeUp || before?.scene?.madeUp == false
        is Waiting -> !round.scene.madeUp
    }
}

internal sealed interface CoachReply {
    class Welcome(val token: String) : CoachReply
    class Private(val page: CoachPage, val seats: List<View.Lobby.Place>?, val habits: List<CoachPage.Choice>?) : CoachReply
    class Shared(val message: ServerMsg, val seats: List<View.Lobby.Place>? = null) : CoachReply
}

private val wire = Json { ignoreUnknownKeys = true }

internal fun coachReply(text: String): CoachReply? = runCatching {
    require(text.length <= 2_000_000)
    val raw = Json.parseToJsonElement(text).jsonObject
    when (raw["type"]) {
        JsonPrimitive("welcome") -> {
            require(raw["role"] == JsonPrimitive("coach"))
            CoachReply.Welcome(raw.getValue("token").jsonPrimitive.content)
        }
        JsonPrimitive("refused") -> CoachReply.Shared(wire.decodeFromJsonElement<ServerMsg.Refused>(raw))
        JsonPrimitive("view") -> {
            val view = raw.getValue("view").jsonObject
            val seats = view["seats"]?.let { wire.decodeFromJsonElement<List<View.Lobby.Place>?>(it) }
            val habits = view["habits"]?.let { wire.decodeFromJsonElement<List<CoachPage.Choice>?>(it) }
            if (seats != null) {
                require(seats.map { it.seat }.sortedBy { it.number } == Seat.all)
                require(seats.all { it.joined == (it.code == null) })
            }
            if (habits != null) require(habits.distinctBy { it.id }.size == habits.size)
            val page = when (view["phase"]) {
                JsonPrimitive("lobby") -> CoachPage.Lobby(requireNotNull(seats), requireNotNull(habits))
                JsonPrimitive("writing") -> {
                    val writing = wire.decodeFromJsonElement<CoachPage.Writing>(view)
                    CoachPage.Writing(writing.roundId, writing.scene, writing.notes, writing.before?.counted())
                }
                JsonPrimitive("coach-waiting") -> wire.decodeFromJsonElement<CoachPage.Waiting>(view)
                JsonPrimitive("revealed") -> {
                    // Keep the player decoder strict. Only the coach can read the invite list.
                    val shared = JsonObject(raw + ("view" to JsonObject(view - "seats")))
                    return CoachReply.Shared(serverMsg(shared.toString()) ?: return null, seats)
                }
                JsonPrimitive("finished") -> return CoachReply.Shared(serverMsg(text) ?: return null)
                else -> return null
            }
            CoachReply.Private(page, seats, habits)
        }
        else -> null
    }
}.getOrNull()
