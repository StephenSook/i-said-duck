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

sealed class CoachAction(private val type: String, private val id: String? = null) {
    class Pick(val habitId: String) : CoachAction("pick")
    class Seal(id: String, val words: String, val goals: List<Goal>) : CoachAction("seal", id)
    class Reveal(id: String) : CoachAction("reveal", id)
    class Next(id: String) : CoachAction("next", id)
    class Finish(id: String, val line: LastLine) : CoachAction("finish", id)

    internal fun fits(state: SeatState, now: Long): Boolean {
        val page = state.coachPage
        return when (this) {
            is Pick -> page is CoachPage.Lobby && page.habits.any { it.id == habitId }
            is Seal -> page is CoachPage.Writing && page.roundId == id && goals.isNotEmpty()
            is Reveal -> page is CoachPage.Waiting && page.round.id == id && page.ready(now)
            is Next, is Finish -> state.view is View.Revealed && state.view.now.id == id
        }
    }

    internal fun text() = buildJsonObject {
        put("type", type)
        id?.let { put("roundId", it) }
        when (val action = this@CoachAction) {
            is Pick -> put("habitId", action.habitId)
            is Seal -> {
                put("wording", action.words)
                put("goals", JsonArray(action.goals.map { it.mark() }))
            }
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

    @Serializable class Lobby(val seats: List<View.Lobby.Place>, val habits: List<Choice>) : CoachPage {
        init {
            require(seats.map { it.seat }.sortedBy { it.number } == Seat.all)
            require(seats.all { it.joined == (it.code == null) })
            require(habits.distinctBy { it.id }.size == habits.size)
        }
    }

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
    class Private(val page: CoachPage) : CoachReply
    class Shared(val message: ServerMsg) : CoachReply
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
            val page = when (view["phase"]) {
                JsonPrimitive("lobby") -> wire.decodeFromJsonElement<CoachPage.Lobby>(view)
                JsonPrimitive("writing") -> {
                    val writing = wire.decodeFromJsonElement<CoachPage.Writing>(view)
                    CoachPage.Writing(writing.roundId, writing.scene, writing.notes, writing.before?.counted())
                }
                JsonPrimitive("coach-waiting") -> wire.decodeFromJsonElement<CoachPage.Waiting>(view)
                JsonPrimitive("revealed"), JsonPrimitive("finished") -> return CoachReply.Shared(serverMsg(text) ?: return null)
                else -> return null
            }
            CoachReply.Private(page)
        }
        else -> null
    }
}.getOrNull()
