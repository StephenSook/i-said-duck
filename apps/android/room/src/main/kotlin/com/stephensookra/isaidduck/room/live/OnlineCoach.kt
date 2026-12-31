package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*

private val sealAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
private val lockClock = DateTimeFormatter.ofPattern("h:mm a", Locale.US)

private fun sealCode(hash: String?): String? {
    if (hash?.matches(Regex("[0-9a-fA-F]{64}")) != true) return null
    var value = hash.take(12).toLong(16)
    val code = CharArray(8)
    for (index in 7 downTo 0) {
        code[index] = sealAlphabet[(value % sealAlphabet.length).toInt()]
        value /= sealAlphabet.length
    }
    return "${code.concatToString().take(4)} ${code.concatToString().takeLast(4)}"
}

private fun lockLine(round: LiveRound, goals: List<LiveShown.Mark>): String? {
    if (goals.isEmpty()) return null
    val sealedAt = round.sealedAt ?: return null
    val time = runCatching { Instant.parse(sealedAt).atZone(ZoneId.systemDefault()) }.getOrNull() ?: return null
    val words = goals.joinToString(". ") { goal ->
        when (goal.how to goal.who) {
            "clear-with-ability" to "one" -> Goal.OneClears.say
            "go-around" to "any" -> Goal.GoAround.say
            "ignore" to "any" -> Goal.Ignore.say
            else -> goal.how
        }
    }
    val code = sealCode(round.sealHash)?.let { " Code $it" }.orEmpty()
    return "Locked at ${lockClock.format(time)}, before anyone drew: $words.$code"
}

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
            is NewCode -> true
            is Pick -> (page is CoachPage.Lobby && page.habits.any { it.id == habitId }) ||
                (page is CoachPage.Writing && page.notes.habitId != habitId && state.coachHabits?.any { it.id == habitId } == true)
            is Seal -> page is CoachPage.Writing && page.roundId == id && goals.isNotEmpty()
            is Reveal -> page is CoachPage.Waiting && page.round.id == id && page.ready(now)
            is ReadRound -> state.view is View.Revealed && state.view.now.id == id &&
                state.view.now.answers.isNotEmpty() && choice?.seats.orEmpty().all { seat ->
                    state.view.now.answers.any { it.seat == seat }
                }
            is Next, is Finish -> state.view is View.Revealed && state.view.now.id == id
        }
    }

    /** Another person's news may come first. The coach waits for the page that answers their own message. */
    internal fun answeredBy(page: CoachPage) = when (this) {
        is Pick -> page is CoachPage.Waiting || (page is CoachPage.Writing && page.notes.habitId == habitId)
        is Seal -> page !is CoachPage.Writing
        else -> true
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

    @Serializable class Waiting(
        val round: LiveRound, val lockedCount: Int, val reasonCount: Int, val revealFrom: String,
        val goals: List<LiveShown.Mark> = emptyList(),
    ) : CoachPage {
        init { require(lockedCount in 0..5 && reasonCount in 0..lockedCount) }
        @kotlinx.serialization.Transient var opensAt = Instant.parse(revealFrom).toEpochMilli()
            private set
        val lockLine get() = lockLine(round, goals)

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
    class NewCode(val seat: Seat, val code: String) : CoachReply
    class Private(val page: CoachPage, val seats: Set<Int>? = null, val habits: List<CoachPage.Choice>? = null) : CoachReply
    class Shared(val message: ServerMsg) : CoachReply
    object Other : CoachReply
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
        JsonPrimitive("new-code") -> {
            if (raw.size != 3) return CoachReply.Other
            val code = raw.getValue("code").jsonPrimitive
            require(code.isString)
            CoachReply.NewCode(wire.decodeFromJsonElement<Seat>(raw.getValue("seat")), code.content)
        }
        JsonPrimitive("refused") -> CoachReply.Shared(wire.decodeFromJsonElement<ServerMsg.Refused>(raw))
        JsonPrimitive("view") -> {
            val view = raw.getValue("view").jsonObject
            val habits = view["habits"]?.let { wire.decodeFromJsonElement<List<CoachPage.Choice>?>(it) }
            if (habits != null) require(habits.distinctBy { it.id }.size == habits.size)
            when (view["phase"]) {
                JsonPrimitive("lobby") -> {
                    val seats = wire.decodeFromJsonElement<List<View.Lobby.Place>>(view.getValue("seats"))
                    require(seats.map { it.seat }.sortedBy { it.number } == Seat.all)
                    require(seats.none { it.joined && it.code != null })
                    CoachReply.Private(CoachPage.Lobby(seats, requireNotNull(habits)),
                        seats.filter { it.joined }.map { it.seat.number }.toSet(), habits)
                }
                JsonPrimitive("writing") -> {
                    val seats = view["seats"]?.let { wire.decodeFromJsonElement<List<Seat>>(it) }
                    if (seats != null) require(seats.distinct().size == seats.size)
                    val writing = wire.decodeFromJsonElement<CoachPage.Writing>(view)
                    CoachReply.Private(CoachPage.Writing(writing.roundId, writing.scene, writing.notes, writing.before?.counted()),
                        seats?.map { it.number }?.toSet(), habits)
                }
                JsonPrimitive("coach-waiting") -> CoachReply.Private(wire.decodeFromJsonElement<CoachPage.Waiting>(view))
                JsonPrimitive("revealed"), JsonPrimitive("finished") -> CoachReply.Shared(serverMsg(text) ?: return null)
                else -> null
            }
        }
        else -> {
            val type = raw.getValue("type").jsonPrimitive
            require(type.isString && type.content.isNotEmpty())
            CoachReply.Other
        }
    }
}.getOrNull()
