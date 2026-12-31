package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.json.*
import java.text.BreakIterator
import java.util.Locale

private val feelings = setOf("sure", "guessing")

// A new or malformed choice must not cost the player the saved round.
private object OptionalFeel : KSerializer<String?> by String.serializer().nullable {
    override fun deserialize(decoder: Decoder): String? {
        val value = (decoder as JsonDecoder).decodeJsonElement() as? JsonPrimitive ?: return null
        return value.content.takeIf { value.isString && it in feelings }
    }
}

@Serializable
data class Reason(
    val word: String, val basis: String,
    @Serializable(with = OptionalFeel::class) val feel: String? = null,
) {
    init {
        require(basis == "took-it-this-way" || basis == "chose-it")
        require(feel == null || feel in feelings)
    }
}

@Serializable
data class FeelCount(val sure: Int, val guessing: Int) {
    init { require(sure in 0..5 && guessing in 0..(5 - sure)) }
}

internal fun List<LiveShown.Why>.countFeel(seats: List<Seat>): FeelCount? {
    val choices = seats.mapNotNull { seat -> firstOrNull { it.seat == seat }?.reason?.feel }
    if (choices.isEmpty()) return null
    val guessing = choices.count { it == "guessing" }
    return FeelCount(choices.size - guessing, guessing)
}

internal fun List<LiveShown.Why>.withoutFeel() = map { it.copy(reason = it.reason.copy(feel = null)) }

// A nearby coach receives the reason with the seat.
enum class ReasonRoom(val askFeel: Boolean) {
    Live(true), Solo(true), Nearby(false);

    fun reason(word: String, basis: String, feel: String?) =
        Reason(word, basis, if (askFeel) feel else null)
}

private fun checkMove(path: List<Point>, leaveAt: Double, stamp: Stamp?, endLevel: Int, hold: Boolean) {
    require(path.size in 1..600 && path.all { it.inBounds })
    require(leaveAt in 0.0..600.0 && endLevel in -9..9)
    require(stamp == null || stamp.at in 0.0..1.0 && stamp.ability.length <= 256)
    require(!hold || path.size == 1 && leaveAt == 0.0)
}

/** Required zeroes and nulls go over the line. A false hold must be absent. */
@Serializable
data class Move(
    val path: List<Point>, val leaveAt: Double, val stamp: Stamp?, val endLevel: Int,
    val strokeMs: List<Double>? = null, val hold: Boolean = false,
) {
    fun checkBounds() {
        checkMove(path, leaveAt, stamp, endLevel, hold)
        require(strokeMs == null || strokeMs.size == path.size && strokeMs.all { it in 0.0..600_000.0 })
    }
    constructor(d: Draft) : this(d.path, d.leaveAt, d.stamp, d.endLevel, hold = d.hold)
}

@Serializable
sealed interface ClientMsg {
    @Serializable @SerialName("hello")
    class Hello(val seatCode: String? = null, val token: String? = null) : ClientMsg {
        init { require((seatCode == null) != (token == null)) }
    }

    @Serializable @SerialName("lock")
    data class Lock(val roundId: String, val draft: Move) : ClientMsg

    @Serializable @SerialName("reason")
    data class Say(val roundId: String, val reason: Reason) : ClientMsg

    @Serializable @SerialName("guess")
    data class Guess(val roundId: String, val aboutSeat: Seat, val draft: Move) : ClientMsg

    @Serializable @SerialName("skip-guess")
    data class Skip(val roundId: String) : ClientMsg

    fun text() = Json.encodeToString<ClientMsg>(this)
}

@Serializable
sealed interface ServerMsg {
    @Serializable @SerialName("welcome")
    class Welcome(val role: Seat, val token: String) : ServerMsg {
        init { require(token.isNotBlank()) }
    }

    @Serializable @SerialName("view")
    data class Page(val view: View) : ServerMsg

    @Serializable @SerialName("refused")
    data class Refused(val field: String, val why: String, val fix: String) : ServerMsg
}

@OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
@JsonClassDiscriminator("phase")
@Serializable
sealed interface View {
    @Serializable @SerialName("lobby")
    data class Lobby(val seats: List<Place>, val habits: JsonElement?) : View {
        init { require(habits == null && seats.size == 5 && seats.distinctBy { it.seat }.size == 5 && seats.all { it.code == null }) }
        @Serializable data class Place(val seat: Seat, val joined: Boolean, val code: String?) {
            override fun toString() = "Seat $seat"
        }
    }

    @Serializable @SerialName("waiting-for-coach")
    data object Waiting : View

    @Serializable @SerialName("drawing")
    data class Drawing(val round: LiveRound, val mine: LiveAnswer?, val myReason: Reason?) : View {
        init { require(mine == null || mine.roundId == round.id && mine.leaveAt <= round.roundEndsAt) }
    }

    @Serializable @SerialName("guessing")
    data class Guessing(val round: LiveRound, val aboutSeat: Seat, val myGuess: Move?) : View {
        init {
            myGuess?.checkBounds()
            require(myGuess == null || myGuess.leaveAt <= round.roundEndsAt)
        }
    }

    @Serializable @SerialName("revealed")
    data class Revealed(val now: LiveShown, val before: LiveShown?, val control: LiveShown?) : View

    @Serializable @SerialName("finished")
    data class Finished(
        val line: String, val card: LastLine, val mine: String?, @Transient val feelLine: String? = null,
        @Transient val doneMeans: String? = null,
    ) : View {
        val shareText get() = listOfNotNull(line, doneMeans, feelLine, Sentences.CARD_GUIDE).joinToString("\n")
    }
}

@Serializable
data class LiveNotes(val text: String, val early: Count, val spot: List<Point>, val spotLevel: Int = 0, val habitId: String? = null) {
    init {
        require(text.length <= 2048 && spotLevel in -9..9)
        require(spot.size in 3..512 && spot.all { it.inBounds })
    }
}

internal fun PublicScene.checkSeats() {
    require(!map.isNullOrBlank() && map.length <= 256 && id.length <= 256)
    require(players.size <= 10 && players.all { it.at.inBounds && it.level in -9..9 })
    require(players.mapNotNull { it.seat }.sortedBy { it.number } == Seat.all)
}

private val spaces = Regex("[\\u0009-\\u000D\\p{Z}\\uFEFF]+")
private val dictionary = Regex("[\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\p{sc=Thai}]")
private val edges = Regex("^[^\\p{L}\\p{N}']+|[^\\p{L}\\p{N}\\p{M}']+$")

private fun pieces(part: String): List<String> {
    if (!dictionary.containsMatchIn(part)) return listOf(part)
    val locale = if (part.any { it in '\u0E00'..'\u0E7F' }) Locale.forLanguageTag("th") else Locale.getDefault()
    val breaks = BreakIterator.getWordInstance(locale)
    breaks.setText(part)
    return buildList {
        var start = breaks.first()
        var end = breaks.next()
        while (end != BreakIterator.DONE) {
            add(part.substring(start, end))
            start = end
            end = breaks.next()
        }
    }
}

internal fun wordKeys(wording: String) = wording.split(spaces).flatMap(::pieces)
    .map { it.lowercase().replace(edges, "") }

fun wordChoices(wording: String) = wordKeys(wording).filter { it.length in 1..140 }.distinct()

@Serializable
data class LiveRound(
    val id: String, val scene: PublicScene, val notes: LiveNotes, val wording: String, val roundEndsAt: Double,
    val sealedAt: String? = null, val sealHash: String? = null,
) {
    init {
        scene.checkSeats()
        require(roundEndsAt in 0.0..600.0 && id.length <= 256 && wording.length <= 200)
    }
    fun page() = Round(id, scene, Notes(readable(notes.text), notes.early.share, notes.early.dates, notes.spot, notes.spotLevel), readable(wording), roundEndsAt)
    val choices get() = wordChoices(wording)
}

@Serializable
data class LiveAnswer(
    val seat: Seat, val roundId: String, val path: List<Point>, val leaveAt: Double, val stamp: Stamp?,
    val endLevel: Int, val hold: Boolean = false,
) {
    init { checkMove(path, leaveAt, stamp, endLevel, hold) }
    val draft get() = Draft(path, leaveAt, stamp, hold, endLevel)
}

@Serializable
data class LiveShown(
    val id: String, val scene: PublicScene, val notes: LiveNotes, val wording: String,
    val answers: List<LiveAnswer>, val reading: Reading, val reasons: List<Why>,
    val goals: List<Mark>, val entryAt: Double, val seats: List<Status> = emptyList(),
    val habit: Habit? = null,
    @SerialName("coachReading") private val choice: JsonElement? = null,
    val roundEndsAt: Double = 600.0,
    val feelCount: FeelCount? = null,
) {
    internal fun counted() = if (reasons.none { it.reason.feel != null }) this else
        copy(reasons = reasons.withoutFeel(), feelCount = feelCount ?: reasons.countFeel(answers.map { it.seat }))

    @Transient val coachReading = when (choice) {
        null -> null
        JsonPrimitive("unsure") -> CoachReading(null)
        else -> {
            val picked = choice.jsonArray.map {
                val number = it.jsonPrimitive
                require(!number.isString)
                Seat(number.int)
            }
            require(picked.distinct().size == picked.size && picked.all { seat -> answers.any { it.seat == seat } })
            CoachReading(picked)
        }
    }

    init {
        scene.checkSeats()
        require(roundEndsAt in 0.0..600.0 && entryAt in 0.0..roundEndsAt)
        require(id.length <= 256 && wording.length <= 200)
        require(seats.size <= 5 && reasons.size <= 5)
        require(goals.size <= 8 && reading.goalsMet.size <= 8)
        require(reading.seats.size <= 5 && reading.usedAbility.size <= 5 && reading.arrivals.size <= 5)
        require(reading.arrivals.all { (it.at ?: 0.0) in 0.0..600.0 })
        require(reading.groups.size <= 5 && reading.groups.all { it.size <= 5 })
        require(answers.size <= 5 && answers.all { it.roundId == id && it.leaveAt <= roundEndsAt } && answers.distinctBy { it.seat }.size == answers.size)
    }
    @Serializable data class Reading(
        val seats: List<Seat>, val arrivals: List<Arrival>, val sure: Boolean, val goalsMet: List<Boolean>,
        val usedAbility: List<Seat> = emptyList(), val groups: List<List<Seat>> = emptyList(),
    )
    @Serializable data class Arrival(val at: Double?, val seat: Seat, val cleared: Boolean = false)
    @Serializable data class Status(val seat: Seat, val state: String)
    @Serializable data class Mark(val how: String, val who: String = "one") {
        @Transient val goal = when (how) {
            "clear-with-ability" -> Goal.OneClears
            "go-around" -> Goal.GoAround
            "ignore" -> Goal.Ignore
            else -> error("Unknown goal")
        }
    }
    @Serializable data class Why(val seat: Seat, val reason: Reason)

    private fun steadyClears(c: Constants): Boolean {
        val marks = goals.filter { it.goal == Goal.OneClears }
        if (marks.isEmpty()) return true
        fun met(grow: Double): List<Boolean> {
            val count = answers.count { it.draft.visit(notes.spot, notes.spotLevel, entryAt, c, grow).clears }
            return marks.map { if (it.who == "one") count == 1 else count > 0 }
        }
        val plain = met(0.0)
        return met(c.spotSlack) == plain && met(-c.spotSlack) == plain
    }

    fun details(content: Floor): RevealDetails {
        val arrows = answers.sortedBy { it.seat.number }.map { answer ->
            val at = reading.arrivals.firstOrNull { it.seat == answer.seat }?.at
            content.arrow(answer.seat, answer.draft).timed(at, notes.spot)
        }
        val marked = goals.map { it.goal }
        val clearOne = goals.map { it.who == "one" }
        val answered = arrows.map { it.seat }
        val visits = reading.arrivals.filter { it.seat in answered }.distinctBy { it.seat }.sortedBy { it.seat.number }
        val timely = arrows.filter { a -> visits.any { it.seat == a.seat && it.cleared } }
        val original = timely.filter { it.draft.stamp?.ability?.lowercase() == "drone" }.map { it.seat }
        val met = coachReading?.goalsMet(marked, reading.goalsMet, clearOne) ?: marked.mapIndexed { i, goal ->
            when {
                goal != Goal.OneClears -> reading.goalsMet.getOrNull(i) == true
                clearOne[i] -> original.size == 1
                else -> original.isNotEmpty()
            }
        }
        val steady = coachReading != null || steadyClears(content.constants)
        val [result, why] = if (coachReading?.unsure == true) GoalResult.Uncertain to Sentences.CANNOT_TELL
            else goalResult(marked, met, coachReading != null || reading.sure, arrows, steady)
        val reason = why ?: if (steady && coachReading == null && original.isEmpty() && Goal.OneClears in marked)
            toolReason(timely, habit?.ability) else null
        val used = answered.filter { it in reading.usedAbility }
        val owners = answered.filter { it in reading.seats }
        return RevealDetails(
            wording, arrows, marked, result, owners, reason = reason, spot = notes.spot,
            closeCall = if (result == GoalResult.Uncertain && reason == null) {
                val times = visits.mapNotNull { visit -> visit.at?.let { visit.seat to it } }.toMap()
                closeCall(arrows, notes.spot, notes.spotLevel, entryAt, scene.madeUp, marked, owners, times, content.constants)
            } else null,
            arrivals = visits.filter { it.at != null }.map { it.seat },
            late = visits.filter { it.at != null && it.at > entryAt }.map { it.seat },
            clears = if (coachReading == null) original else coachReading.seats.orEmpty(),
            used = used, goalsMet = met, clearOne = clearOne,
            plans = content.plans(arrows, used, reading.groups, corrected = coachReading != null),
            states = seats.associate { it.seat to it.state }, feelCount = feelCount ?: reasons.countFeel(answered),
            coachReading = coachReading, original = original.takeIf { coachReading != null && reading.sure && steadyClears(content.constants) },
        )
    }
}

// Keep only the fields this seat uses inside shared records. Reject extra fields on the page itself.
private val wire = Json { ignoreUnknownKeys = true }

fun serverMsg(text: String, unreadable: () -> Unit = {}): ServerMsg? = runCatching {
    require(text.length <= 2_000_000)
    val raw = Json.parseToJsonElement(text).jsonObject
    val type = raw.getValue("type").jsonPrimitive
    require(type.isString && type.content.isNotEmpty())
    if (type.content !in listOf("welcome", "refused", "view")) return null
    if (raw["type"] == JsonPrimitive("view")) {
        val view = raw.getValue("view").jsonObject
        for (field in listOf("round", "now", "before", "control")) {
            val record = view[field] as? JsonObject ?: continue
            require(record["coachReading"] != JsonNull)
            val scene = record["scene"] as? JsonObject ?: continue
            if (scene["madeUp"] !in listOf(JsonPrimitive(true), JsonPrimitive(false))) {
                return ServerMsg.Refused("scene.madeUp", "This round is not marked as made up.", "Ask the coach for another round.")
            }
        }
    }
    val msg = wire.decodeFromJsonElement<ServerMsg>(raw)
    if (msg is ServerMsg.Page) {
        val fields = when (msg.view) {
            is View.Lobby -> setOf("seats", "habits")
            View.Waiting -> emptySet()
            is View.Drawing -> setOf("round", "mine", "myReason")
            is View.Guessing -> setOf("round", "aboutSeat", "myGuess")
            is View.Revealed -> setOf("now", "before", "control")
            is View.Finished -> setOf("line", "card", "mine")
        }
        require(raw.getValue("view").jsonObject.keys == fields + "phase")
        if (msg.view is View.Revealed) {
            return with(msg.view) { ServerMsg.Page(View.Revealed(now.counted(), before?.counted(), control?.counted())) }
        }
        val drawing = msg.view as? View.Drawing
        if (drawing?.myReason?.feel != null) {
            return ServerMsg.Page(drawing.copy(myReason = drawing.myReason.copy(feel = null)))
        }
    }
    msg
}.getOrElse {
    unreadable()
    null
}
