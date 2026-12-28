package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Read the website's made-up answers without creating a room. */
class PlayExample(content: Content, data: String) {
    @Serializable private class Part(val id: String, val sceneId: String, val wording: String, val answers: List<Answer>)
    @Serializable private class Story(val madeUp: Boolean, val rounds: List<Part>)

    val before: Shown
    val after: Shown

    init {
        val story = Json.decodeFromString<Story>(data)
        require(story.madeUp && story.rounds.size == 2)
        fun read(part: Part, kind: Kind): Shown {
            require(part.answers.map { it.seat } == Seat.all && part.answers.all { it.draft.path.isNotEmpty() })
            return content.shown(part.id, part.sceneId, part.wording, kind, listOf(Goal.OneClears), part.answers)
        }
        before = read(story.rounds.first(), Kind.First)
        after = read(story.rounds.last(), Kind.NewWords)
    }
}

/** Milliseconds from the start, following exampleAt in IdleDemo.tsx. */
class ExampleFrame(milliseconds: Int) {
    val second = milliseconds >= 8000
    private val time = if (second) milliseconds - 8000 else milliseconds
    val changing = second && time < 1500
    val settled = time >= 5800
    val done = second && settled

    fun share(seat: Seat) = ((time - 1500 - (seat.number - 1) * 800) / 800.0).coerceIn(0.0, 1.0)
}
