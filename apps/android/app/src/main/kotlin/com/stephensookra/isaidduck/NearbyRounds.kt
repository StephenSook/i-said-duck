package com.stephensookra.isaidduck

import com.stephensookra.isaidduck.nearby.mayGiveVerdict
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.live.LiveAnswer
import com.stephensookra.isaidduck.room.live.LiveRound
import com.stephensookra.isaidduck.room.live.Move
import java.time.Instant
import java.util.UUID
import kotlinx.serialization.json.*

internal val nearbyJson = Json { ignoreUnknownKeys = true }

internal fun draftText(draft: Draft) = Json.encodeToString(Move(draft))

internal fun savedSketch(text: String?): Sketch {
    val move = text?.let { nearbyJson.decodeFromString<Move>(it) } ?: return Sketch()
    return Sketch(
        stroke = if (move.hold) null else Stroke(move.path),
        hold = move.hold, leaveAt = move.leaveAt.toInt(), ability = move.stamp?.ability,
        useAt = if (move.hold) 1.0 else move.stamp?.at ?: 1.0,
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

/** Keep all the scene fields. The drawing pad reads only some of them. */
internal class NearbyRounds(val content: Content, scenes: String) {
    private val records = Json.parseToJsonElement(scenes).jsonArray.associateBy {
        it.jsonObject.getValue("scene").jsonObject.getValue("id").jsonPrimitive.content
    }
    val first get() = content.scenes.first()
    val firstWords = Sentences.firstWords(content.habits.first { it.id == first.habitId }.ability)

    fun checkWords(words: String, goals: List<Goal>): Step.Refused? {
        val room = Room(content)
        return room.apply(Role.Coach, ClientMsg.Seal(room.roundId, words, goals)) as? Step.Refused
    }

    private fun stored(record: SceneRecord): JsonObject {
        val raw = records.getValue(record.scene.id).jsonObject
        val habit = content.habits.first { it.id == record.habitId }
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

    fun read(text: String?): LiveRound? = try {
        text?.let { nearbyJson.decodeFromString<LiveRound>(it) }
    } catch (_: IllegalArgumentException) {
        null
    }

    fun verdict(text: String?, round: LiveRound, goals: List<Goal>, answers: List<LiveAnswer>): RevealDetails? {
        val record = content.scenes.firstOrNull { it.scene.id == round.scene.id } ?: return null
        if (goals.isEmpty() || answers.isEmpty() || !mayGiveVerdict(stored(record).toString(), text)) return null
        return content.shown(round.id, record.scene.id, round.wording, Kind.First, goals,
            answers.map { Answer(it.seat, it.draft) }).details
    }
}
