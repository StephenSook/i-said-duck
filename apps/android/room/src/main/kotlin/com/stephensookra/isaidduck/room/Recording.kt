package com.stephensookra.isaidduck.room

import com.stephensookra.isaidduck.room.live.FeelCount
import com.stephensookra.isaidduck.room.live.LiveShown
import com.stephensookra.isaidduck.room.live.wordKeys
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate

private fun dayIsValid(day: String) = day.length == 10 && LocalDate.parse(day).year in 1000..9999

@Serializable
private data class Header(
    val madeUp: Boolean, val group: String, val consent: String, val people: Int,
    val scene: Int, val recordedOn: String, val wording: String, val kind: String, val sawRoundBefore: Boolean,
    val later: List<Later> = emptyList(),
) {
    @Serializable
    class Later(
        val madeUp: Boolean, val scene: Int, val recordedOn: String, val wording: String, val kind: String, val sawRoundBefore: Boolean,
    )
}

@Serializable
private data class Session(
    val madeUp: Boolean, val group: String, val consent: String, val people: Int, val rounds: List<Part>,
) {
    @Serializable
    data class Part(
        val madeUp: Boolean, val scene: Int, val recordedOn: String, val wording: String, val kind: String,
        val sawRoundBefore: Boolean, val goals: List<Mark>, val answers: List<Move>, val reasons: List<LiveShown.Why>,
        val feelCount: FeelCount? = null,
    )

    @Serializable
    data class Mark(val who: String, val how: String, val grade: String) {
        fun goal(): Goal {
            require(grade == "best")
            return when (who to how) {
                "one" to "clear-with-ability" -> Goal.OneClears
                "any" to "go-around" -> Goal.GoAround
                "any" to "ignore" -> Goal.Ignore
                else -> error(Recording.REFUSAL)
            }
        }
    }

    @Serializable
    data class Move(
        val seat: Seat, val path: List<Point>, val leaveAt: Double, val stamp: Stamp?, val endLevel: Int, val hold: Boolean = false,
        val strokeMs: List<Double>? = null, // the web replay shows these pauses, this one only has to open
    ) {
        fun answer() = Answer(seat, Draft(path, leaveAt, stamp, hold, endLevel))
    }
}

data class RecordedResult(val heading: String, val rounds: List<Part>, val mine: Draft?) {
    data class Part(val shown: Shown, val title: String, val label: String, val seen: Boolean) {
        val reasons get() = shown.reasons
    }

    val comparison: String? get() {
        val older = rounds.dropLast(1)
        val before = older.lastOrNull { it.shown.kind != Kind.SameWords }?.shown ?: return null
        val now = rounds.last().shown
        val control = older.last().shown.takeIf { now.kind == Kind.NewWords && it.kind == Kind.SameWords }
        return jobChange(before.details, now.details, control?.details)
    }
}

/** Only the index is needed to choose a group and draw. The answers wait for lock or skip. */
class Recording private constructor(
    private val content: Content, private val header: Header, private val count: Int, private val index: Int, val round: Round,
) {
    val label = "${header.group}. Recorded run, ${header.people} people, ${readable(header.recordedOn)}."

    val places get() = content.places.getValue(round.scene.id)

    companion object {
        const val REFUSAL = "We could not read this recording."

        fun list(base: Content, index: String, released: String? = null): List<Recording> {
            val content = released?.let { runCatching { base.withRecordings(it) }.getOrNull() } ?: base
            val list = Json.decodeFromString<List<Header>>(index)
            return list.mapIndexedNotNull { i, h ->
                require(h.madeUp && h.people == Seat.all.size && h.group.matches(Regex("Group [1-9][0-9]*")))
                require(dayIsValid(h.consent) && dayIsValid(h.recordedOn) && h.kind == "first")
                // Keep the original answer index when another recording needs a missing scene.
                val record = content.scenes.getOrNull(h.scene) ?: return@mapIndexedNotNull null
                if (h.later.any { !it.madeUp || it.scene !in content.scenes.indices }) return@mapIndexedNotNull null
                checkWords(h.wording)
                val round = Round("round-1", record.scene, content.notes(record), h.wording, record.roundEndsAt)
                Recording(content, h, list.size, i, round)
            }
        }

        private fun checkWords(wording: String) {
            require(wording.length <= 200 && words(wording).isNotEmpty() && wordKeys(wording).none { it.length > 140 })
        }
    }

    fun play(data: String, mine: Draft?): RecordedResult {
        if (mine != null) require(content.drawingFault(mine, round.scene.dot(Seat(1)), round.endsAt) == null)
        val sessions = Json.decodeFromString<List<Session>>(data)
        require(sessions.size == count)
        val session = sessions[index]
        require(session.madeUp && session.people == header.people && session.group == header.group && session.consent == header.consent)
        val first = session.rounds.first()
        require(first.scene == header.scene && first.wording == header.wording && first.kind == header.kind &&
            first.recordedOn == header.recordedOn && first.sawRoundBefore == header.sawRoundBefore)
        val rounds = session.rounds.mapIndexed { i, part -> replay(i, part, session.rounds.getOrNull(i - 1)?.wording) }
        val heading = "${header.group}. ${header.people} people. ${rounds.size} ${if (rounds.size == 1) "round" else "rounds"}."
        return RecordedResult(heading, rounds, mine)
    }

    private fun replay(i: Int, part: Session.Part, previous: String?): RecordedResult.Part {
        require(part.madeUp && dayIsValid(part.recordedOn))
        checkWords(part.wording)
        val record = content.scenes[part.scene]
        val kind = when (part.kind) {
            "first" -> Kind.First
            "new-words" -> Kind.NewWords
            "same-words" -> Kind.SameWords
            else -> error(REFUSAL)
        }
        require((i == 0) == (kind == Kind.First))
        if (previous != null) require((words(previous) == words(part.wording)) == (kind == Kind.SameWords))
        val title = if (previous != null && kind == Kind.NewWords) whatChanged(part.wording, previous) else kind.say
        val goals = part.goals.map { it.goal() }
        require(goals.isNotEmpty() && goals.distinct().size == goals.size)
        val answers = part.answers.map { it.answer() }.sortedBy { it.seat.number }
        require(answers.map { it.seat } == Seat.all)
        val keys = wordKeys(part.wording).filter { it.isNotEmpty() }
        require(part.reasons.distinctBy { it.seat }.size == part.reasons.size)
        require(part.reasons.all { it.reason.word.lowercase() in keys })
        for ([seat, draft] in answers) {
            require(content.drawingFault(draft, record.scene.dot(seat), record.roundEndsAt) == null)
            require(draft.endLevel == 0 && draft.path.all { it in content.world })
            require(draft.stamp == null || draft.stamp.ability in Sentences.abilities)
        }
        val shown = content.shown("round-${i + 1}", record.scene.id, part.wording, kind, goals, answers, part.reasons, part.feelCount)
        return RecordedResult.Part(shown, title, "Recorded run, ${header.people} people, ${readable(part.recordedOn)}.", part.sawRoundBefore)
    }
}
