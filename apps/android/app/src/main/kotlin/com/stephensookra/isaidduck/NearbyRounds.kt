package com.stephensookra.isaidduck

import com.stephensookra.isaidduck.core.SeatState
import com.stephensookra.isaidduck.nearby.NearbyCard
import com.stephensookra.isaidduck.nearby.mayGiveVerdict
import com.stephensookra.isaidduck.nearby.readCode
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.live.LiveAnswer
import com.stephensookra.isaidduck.room.live.LiveRound
import com.stephensookra.isaidduck.room.live.Move
import java.time.Instant
import java.util.UUID
import kotlinx.serialization.json.*

internal val nearbyJson = Json { ignoreUnknownKeys = true }

internal fun nearbyRound(text: String?): LiveRound? = try {
    text?.let { nearbyJson.decodeFromString<LiveRound>(it) }?.takeIf { it.scene.madeUp }
} catch (_: IllegalArgumentException) {
    null
}

internal fun draftText(draft: Draft) = Json.encodeToString(Move(draft))

internal fun savedSketch(text: String?): Sketch {
    if (text == null) return Sketch()
    val move = try {
        nearbyJson.decodeFromString<Move>(text).also { it.checkBounds() }
    } catch (_: IllegalArgumentException) {
        return Sketch()
    }
    return Sketch(
        stroke = if (move.hold) null else Stroke(move.path),
        hold = move.hold, leaveAt = move.leaveAt.toInt(), ability = move.stamp?.ability,
        useAt = if (move.hold) 1.0 else move.stamp?.at ?: 1.0, endLevel = move.endLevel,
    )
}

private val marks = Goal.entries.associateWith { goal ->
    buildJsonObject {
        put("who", if (goal == Goal.OneClears) "one" else "any")
        put("how", when (goal) {
            Goal.OneClears -> "clear-with-ability"
            Goal.GoAround -> "go-around"
            Goal.Ignore -> "ignore"
        })
        put("grade", "best")
    }
}

internal fun goalText(goals: List<Goal>) = JsonArray(goals.map { marks.getValue(it) }).toString()

internal fun openedGoals(text: String): List<Goal> {
    return Json.parseToJsonElement(text).jsonArray.map { item ->
        marks.entries.firstOrNull { it.value == item }?.key ?: return emptyList()
    }.distinct()
}

internal fun openedMoves(id: String, answers: String, seats: List<SeatState>) =
    nearbyJson.parseToJsonElement(answers).jsonArray.mapNotNull { row ->
        try {
            nearbyJson.decodeFromJsonElement<LiveAnswer>(row)
        } catch (_: IllegalArgumentException) {
            null
        }
    }.filter {
        val state = seats.getOrNull(it.seat.number - 1)
        it.roundId == id && (state == SeatState.ANSWERED || state == SeatState.OPENED_LATE)
    }.distinctBy { it.seat }.sortedBy { it.seat.number }

internal fun countTogether(phones: Int, seats: List<SeatState>, moves: List<LiveAnswer>) =
    phones >= 3 && moves.size == phones && moves.all { seats.getOrNull(it.seat.number - 1) == SeatState.ANSWERED }

internal fun countNumber(elapsedMs: Long) = (3 - elapsedMs / 600).coerceAtLeast(0).toInt()

internal fun NearbyCard.safeToShare(round: String, digits: String?, codes: List<String>): Boolean {
    val privateValues = buildList {
        add("isaidduck-nearby:")
        add(round)
        if (!digits.isNullOrEmpty()) add(digits)
        for (code in codes) {
            val invite = Json.parseToJsonElement(readCode(code)).jsonObject
            for (name in listOf("seatCode", "roomKey", "room")) add(invite.getValue(name).jsonPrimitive.content)
        }
    }
    return (personal + text).all { line ->
        val compact = line.filterNot { it.isWhitespace() }
        privateValues.none { it in compact }
    }
}

/** Keep all the scene fields. The drawing pad reads only some of them. */
internal class NearbyRounds(val content: Content, scenes: String, selected: String? = null) {
    private val file = Json.parseToJsonElement(scenes)
    private val records = (if (file is JsonObject) file.getValue("scenes") else file).jsonArray.associateBy {
        it.jsonObject.getValue("scene").jsonObject.getValue("id").jsonPrimitive.content
    }
    val first = content.scenes.firstOrNull { it.scene.id == selected } ?: content.scenes.first()
    val firstWords = content.opening(first.scene.id).words

    fun habit(record: SceneRecord) = content.habits.first { it.id == record.habitId }

    fun remaining(played: Set<String>, after: SceneRecord? = null) = content.choices(played, after)

    fun checkWords(words: String, goals: List<Goal>, digits: String? = null): Step.Refused? {
        if ("isaidduck-nearby:" in words || (!digits.isNullOrEmpty() && digits in words.filterNot { it.isWhitespace() })) {
            return Step.Refused("wording", "Keep the room code off the card.", "Take it out of your sentence.")
        }
        val room = Room(content)
        return room.apply(Role.Coach, ClientMsg.Seal(room.roundId, words, goals)) as? Step.Refused
    }

    private fun stored(record: SceneRecord): JsonObject {
        val raw = records.getValue(record.scene.id).jsonObject
        val habit = habit(record)
        return buildJsonObject {
            put("scene", raw.getValue("scene"))
            put("roundEndsAt", raw.getValue("roundEndsAt"))
            putJsonObject("notes") {
                put("habitId", habit.id)
                put("text", content.notes(record).text)
                put("early", Json.encodeToJsonElement(habit.early))
                put("spot", raw.getValue("spot"))
                put("spotLevel", record.spotLevel)
            }
        }
    }

    fun make(record: SceneRecord, words: String): String = buildJsonObject {
        stored(record).forEach { (key, value) -> put(key, value) }
        put("id", UUID.randomUUID().toString())
        put("wording", words.trim())
        put("sealHash", "")
        put("sealedAt", Instant.now().toString())
    }.toString()

    fun read(text: String?) = nearbyRound(text)

    fun verdict(text: String?, round: LiveRound, goals: List<Goal>, answers: List<LiveAnswer>): Shown? {
        val record = content.scenes.firstOrNull { it.scene.id == round.scene.id } ?: return null
        if (goals.isEmpty() || answers.isEmpty() || !mayGiveVerdict(stored(record).toString(), text)) return null
        return content.shown(round.id, record.scene.id, round.wording, Kind.First, goals,
            answers.map { Answer(it.seat, it.draft) })
    }
}
