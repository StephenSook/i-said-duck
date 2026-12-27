package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*

@Serializable
data class Reason(val word: String, val basis: String) {
    init { require(basis == "took-it-this-way" || basis == "chose-it") }
}

/** Required zeroes and nulls go over the line. A false hold must be absent. */
@Serializable
data class Move(
    val path: List<Point>, val leaveAt: Double, val stamp: Stamp?, val endLevel: Int,
    val strokeMs: List<Double>? = null, val hold: Boolean = false,
) {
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
        init { require(habits == null && seats.size == 5 && seats.all { it.code == null }) }
        @Serializable data class Place(val seat: Seat, val joined: Boolean, val code: String?)
    }

    @Serializable @SerialName("waiting-for-coach")
    data object Waiting : View

    @Serializable @SerialName("drawing")
    data class Drawing(val round: LiveRound, val mine: LiveAnswer?, val myReason: Reason?) : View {
        init { require(mine == null || mine.roundId == round.id) }
    }

    @Serializable @SerialName("guessing")
    data class Guessing(val round: LiveRound, val aboutSeat: Seat, val myGuess: Move?) : View

    @Serializable @SerialName("revealed")
    data class Revealed(val now: LiveShown, val before: LiveShown?, val control: LiveShown?) : View

    @Serializable @SerialName("finished")
    data class Finished(val line: String, val card: JsonObject, val mine: String?) : View
}

@Serializable
data class LiveNotes(val text: String, val early: Count, val spot: List<Point>) {
    init { require(spot.size >= 3) }
}

private fun PublicScene.checkSeats() {
    require(players.mapNotNull { it.seat }.sortedBy { it.number } == Seat.all)
}

@Serializable
data class LiveRound(val id: String, val scene: PublicScene, val notes: LiveNotes, val wording: String, val roundEndsAt: Double) {
    init { scene.checkSeats(); require(roundEndsAt >= 0) }
    fun page() = Round(id, scene, Notes(notes.text, notes.early.share, "${notes.early.from} to ${notes.early.to}", notes.spot), wording, roundEndsAt)
    val choices get() = words(wording).distinct()
}

@Serializable
data class LiveAnswer(
    val seat: Seat, val roundId: String, val path: List<Point>, val leaveAt: Double, val stamp: Stamp?,
    val endLevel: Int, val hold: Boolean = false,
) {
    init { require(path.isNotEmpty() && (!hold || path.size == 1 && leaveAt == 0.0)) }
    val draft get() = Draft(path, leaveAt, stamp, hold, endLevel)
}

@Serializable
data class LiveShown(
    val id: String, val scene: PublicScene, val notes: LiveNotes, val wording: String,
    val answers: List<LiveAnswer>, val reading: Reading, val reasons: List<Why>,
) {
    init {
        scene.checkSeats()
        require(answers.all { it.roundId == id } && answers.distinctBy { it.seat }.size == answers.size)
    }
    @Serializable data class Reading(val groups: List<List<Seat>>, val sure: Boolean, val goalsMet: List<Boolean>)
    @Serializable data class Why(val seat: Seat, val reason: Reason)

    fun arrows(content: Content) = answers.map {
        Shown.Arrow(it.seat, it.draft, it.draft.thereAt(content.constants.runSpeed), content.world.nearestPlace(it.path.last()))
    }
}

// Keep only the fields this seat uses inside shared records. Reject extra fields on the page itself.
private val wire = Json { ignoreUnknownKeys = true }

fun serverMsg(text: String): ServerMsg? = runCatching {
    val raw = Json.parseToJsonElement(text).jsonObject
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
    }
    msg
}.getOrNull()
