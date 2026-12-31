package com.stephensookra.isaidduck.room

import com.stephensookra.isaidduck.room.live.FeelCount
import com.stephensookra.isaidduck.room.live.LiveShown
import com.stephensookra.isaidduck.room.live.Reason
import com.stephensookra.isaidduck.room.live.countFeel
import com.stephensookra.isaidduck.room.live.withoutFeel
import com.stephensookra.isaidduck.room.live.wordKeys
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

sealed interface Role {
    data object Coach : Role
    data class Player(val seat: Seat) : Role
}

/** What a screen may ask for. The names are the ones in contracts/src/types.ts, so a live room can take the same messages. */
sealed interface ClientMsg {
    val roundId: String

    data class Seal(override val roundId: String, val wording: String, val goals: List<Goal>) : ClientMsg
    data class Lock(override val roundId: String, val draft: Draft, val reason: Reason? = null) : ClientMsg
    data class Reveal(override val roundId: String) : ClientMsg
    data class ReadRound(override val roundId: String, val choice: CoachReading?) : ClientMsg
    data class Next(override val roundId: String) : ClientMsg
    data class Finish(override val roundId: String, val line: LastLine) : ClientMsg
}

/** What one screen may see. */
sealed interface View {
    /** `before` is the last round, when these are new words for a similar one. */
    data class Writing(val roundId: String, val scene: PublicScene, val notes: Notes, val before: Shown?, val opening: Opening, val estimate: String?) : View {
        val firstWords get() = opening.words
    }
    data object WaitingForCoach : View
    data class Drawing(val round: Round, val mine: Draft?) : View
    data class CoachWaiting(val round: Round, val lockedCount: Int, val goals: List<Goal>) : View
    data class Revealed(val now: Shown, val before: Shown?) : View
    data class Finished(
        val line: LastLine, val habit: Habit, val result: GoalResult,
        val shown: Shown? = null, val seenBefore: Boolean = false, val reason: String? = null, val lockedAt: String? = null,
    ) : View
}

sealed interface Step {
    data class Done(val room: Room) : Step
    data class Refused(val field: String, val why: String, val fix: String) : Step
}

val leaveOpenFault = Step.Refused("leftOpen", "This plan does not match an answer you marked.",
    "Change the words, or tick \"leave this open on purpose\".")

/** What a player may read before drawing. It holds the early count only. The later one waits for the card. */
data class Notes(val text: String, val early: String, val dates: String, val spot: List<Point>, val spotLevel: Int = 0)

data class Round(val id: String, val scene: PublicScene, val notes: Notes, val wording: String, val endsAt: Double)

enum class Kind(val say: String) { First("First words"), NewWords("New words"), SameWords("Same words again") }

/** No choice uses our reading. A null seat list means unsure, an empty one means nobody. */
@Serializable
data class CoachReading(val seats: List<Seat>?) {
    val unsure get() = seats == null

    internal fun goalsMet(goals: List<Goal>, original: List<Boolean>, clearOne: List<Boolean> = emptyList()) =
        goals.mapIndexed { index, goal ->
            when {
                seats == null -> false
                goal != Goal.OneClears -> seats.isEmpty() && original.getOrNull(index) == true
                clearOne.getOrNull(index) == false -> seats.isNotEmpty()
                else -> seats.size == 1
            }
        }

    internal fun apply(original: SpotReading, goals: List<Goal>, arrows: List<Shown.Arrow>): SpotReading {
        if (seats == null) return original.copy(result = GoalResult.Uncertain, reason = Sentences.CANNOT_TELL,
            canAssign = false, goalsMet = goals.map { false })
        val met = goalsMet(goals, original.goalsMet)
        val [result, reason] = goalResult(goals, met, true, arrows)
        return original.copy(result = result, reason = reason, canAssign = result != GoalResult.Missed && met.any { it }, goalsMet = met)
    }
}

/** A round after the reveal. */
data class Shown(
    val id: String, val kind: Kind, val scene: PublicScene, val notes: Notes, val wording: String,
    val goals: List<Goal>, private val paths: List<Arrow>, private val original: SpotReading, private val content: Content,
    val coachReading: CoachReading? = null, val reasons: List<LiveShown.Why> = emptyList(), val feelCount: FeelCount? = null,
) {
    private val record = content.record(scene.id)
    private val habit = content.habit(record.habitId)
    val lastAction get() = if (reading.canAssign) Sentences.WRITE else Sentences.FINISH
    val reading = coachReading?.apply(original, goals, paths) ?: when {
        !original.steady || original.reason != null || Goal.OneClears !in goals || original.visits.any { it.clears } -> original
        else -> {
            val timely = paths.filterIndexed { i, _ -> original.visits[i].timely(record.entryAt) }
            original.copy(reason = toolReason(timely, habit.ability))
        }
    }
    val arrows = paths.zip(reading.visits) { arrow, visit -> arrow.timed(visit.arrival, notes.spot) }
    private val originalClears = seatsWhere { it.clears }
    private val clears = if (coachReading == null) originalClears else coachReading.seats.orEmpty()
    val rewords = rewords(wording, habit, arrows, reading.visits, clears, coachReading?.unsure == true)
    val result get() = reading.result
    val team: TeamPlan? = run {
        val matches = goals.filterIndexed { i, _ -> reading.goalsMet.getOrNull(i) == true }
        val stayed = arrows.all { it.draft.hold }
        val first = matches.firstOrNull { it != Goal.GoAround || !stayed }
        if (result != GoalResult.Met || Goal.OneClears in matches) null else TeamPlan.entries.find { it.goal == first }
    }
    internal fun finalPlan(line: LastLine) = line.copy(leftOpen = result != GoalResult.Met && line.leftOpen)

    fun finishFault(line: LastLine, nearby: Boolean = false): Step.Refused? {
        val card = finalPlan(line)
        if (card.leftOpen) return null
        if (coachReading?.unsure == true) return Step.Refused("leftOpen", Sentences.CANNOT_TELL, "Leave the job open.")
        if (!reading.canAssign) return leaveOpenFault
        card.planFault(this, habit)?.let { return it }
        if (nearby && card.assignedSeat?.let { it in missing } == true) {
            return Step.Refused("who", "Choose only seats that answered.", "Choose one seat.")
        }
        return null
    }

    fun card(line: LastLine, seenBefore: Boolean = false) =
        View.Finished(finalPlan(line), habit, result, this, seenBefore, reading.reason)

    val suggestedLine: LastLine get() {
        if (team != null) return LastLine("", "a drone", "when we go in", "they move it")
        val who = if (result == GoalResult.Uncertain) "" else clears.singleOrNull()?.let { "Seat ${it.number}" }.orEmpty()
        val cue = "you see it is not there"
        val skip = if (words(wording) == words(cue)) skipExample(habit.ability) else cue
        return LastLine(who, "a drone", "before anyone goes in", skip)
    }

    /** `thereAt` is the second the run ends. It says nothing about who covers the spot. */
    data class Arrow(val seat: Seat, val draft: Draft, val thereAt: Double, val endsNear: String?, val headAt: Double = thereAt) {
        val end get() = position(endsNear)
        internal fun timed(arrival: Double?, spot: List<Point>) =
            if (arrival != null && draft.path.last().insideRing(spot)) copy(headAt = arrival) else this
    }

    private fun seatsWhere(matches: (Visit) -> Boolean) =
        arrows.zip(reading.visits).filter { matches(it.second) }.map { it.first.seat }

    private val used = seatsWhere { it.reaches }
    val details = RevealDetails(
        wording, arrows, goals, result, reading.owners, spot = notes.spot,
        closeCall = if (result == GoalResult.Uncertain && reading.reason == null) {
            val times = arrows.zip(reading.visits).mapNotNull { [arrow, visit] -> visit.arrival?.let { arrow.seat to it } }.toMap()
            closeCall(arrows, notes.spot, record.spotLevel, record.entryAt, scene.madeUp, goals, reading.owners, times, content.constants)
        } else null,
        arrivals = seatsWhere { it.arrival != null },
        late = seatsWhere { it.arrival != null } - reading.owners.toSet(),
        clears = clears, used = used, reason = reading.reason,
        goalsMet = reading.goalsMet, plans = content.plans(arrows, used, corrected = coachReading != null),
        coachReading = coachReading, original = if (coachReading != null && original.sure) originalClears else null,
        feelCount = feelCount,
    )
    fun doneMeans(plan: LastLine) = details.doneMeans(content.world, scene.map, habit.id, plan)

    // A nearby player gets words only. Match the fixed start, never the coach's free text.
    fun nearbyDoneMeans(text: String): String? {
        val open = LastLine(leftOpen = true)
        if (text == open.text || text == View.Finished(open, habit, result, reason = reading.reason).text) {
            return doneMeans(open)
        }
        val fits = when (goals.singleOrNull()) {
            Goal.Ignore -> text.startsWith(TeamPlan.Ignore.line + " ")
            Goal.GoAround -> text.startsWith(TeamPlan.GoAround.line + " ")
            Goal.OneClears -> Regex("""^(The coach chose [Ss]eat [1-5]\. )?[Ss]eat [1-5] checks it with """).containsMatchIn(text)
            null -> false
        }
        return if (fits) doneMeans(open) else null
    }
    val missing get() = details.missing
}

internal fun Floor.arrow(seat: Seat, draft: Draft) =
    Shown.Arrow(seat, draft, draft.thereAt(constants.runSpeed), world.nearby(draft.path.last()))

fun Floor.drawingFault(draft: Draft, dot: Point, endsAt: Double): Step.Refused? {
    val start = draft.path.firstOrNull()
    if (start != null && metres(start, dot) > constants.tolerance) {
        return Step.Refused("path", "The path must start at your dot.", "Drag from your dot.")
    }
    faultIn(draft, Limits(constants, endsAt))?.let { return Step.Refused("path", it.why, it.fix) }
    if (Follow(world).throughWall(draft.path)) {
        return Step.Refused("path", "That is behind a wall.", "Drag from your dot and go around it.")
    }
    return null
}

private fun skipExample(ability: String) = "their ${ability.lowercase()} is gone"

// Match JavaScript trim and its ASCII word boundaries, including next to accents and apostrophes.
private fun String.trimPlan() = trim { Character.isSpaceChar(it) || it in '\t'..'\r' || it == '\uFEFF' }
private val skipCue = Regex("(?<![a-z0-9_])(they|their|theirs|them|enemy|enemies|opponents?|defenders?|attackers?|other team|alarm|box|trap|turret|wire|device|it is)(?![a-z0-9_])")

enum class TeamPlan(val goal: Goal, val withWhat: String, val line: String) {
    Ignore(Goal.Ignore, "no ability here", "Nobody uses an ability here"),
    GoAround(Goal.GoAround, "a way around", "Everybody goes around it"),
}

/** The coach's own last line. */
@Serializable
data class LastLine(
    val who: String = "", val withWhat: String = "", val `when`: String = "", val skipIf: String = "", val leftOpen: Boolean = false,
    val pickOne: Boolean = false,
) {
    val team get() = if (!leftOpen && who == "Everyone") TeamPlan.entries.find { it.withWhat == withWhat } else null
    private val picked get() = if (leftOpen) null else Seat.all.find { who == "Coach's pick: Seat ${it.number}" }
    val newPlan get() = team != null || picked != null
    internal val seatName get() = picked?.let { "Seat ${it.number}" } ?: who

    fun cardJob(team: TeamPlan?, pick: Boolean): LastLine = when {
        team == null -> this
        !pick -> copy(who = "Everyone", withWhat = team.withWhat, leftOpen = false, pickOne = false)
        else -> copy(who = assignedSeat?.let { "Coach's pick: Seat ${it.number}" }.orEmpty(), leftOpen = false, pickOne = false)
    }

    val assignedSeat get() = if (leftOpen) null else picked ?: Seat.all.firstOrNull { who.trimPlan().lowercase() == "seat ${it.number}" }

    // The website reports "who" for all three. The form focuses the first one to fix.
    val missingField: String? get() = when {
        team == null && assignedSeat == null -> "who"
        withWhat.trimPlan().isEmpty() -> "withWhat"
        `when`.trimPlan().isEmpty() -> "when"
        else -> null
    }

    internal fun planFault(shown: Shown, habit: Habit): Step.Refused? {
        if (newPlan && (shown.team == null || (team != null && team != shown.team))) {
            return Step.Refused("who", "That plan does not match this round.", "Choose the plan again.")
        }
        // Older phone saves allowed longer text. Keep them readable.
        if (newPlan) {
            for ([field, value] in listOf("withWhat" to withWhat, "when" to `when`, "skipIf" to skipIf)) {
                if (value.length > 140) return Step.Refused(field, "This is too long.", "Use up to 140 characters.")
            }
        }
        if (team != null && missingField == "when") return Step.Refused("when", "When does this plan apply?", "Give a time.")
        missingField?.let {
            if (it == "who") return Step.Refused("who", "One person needs the job.", "Choose one seat.")
            return Step.Refused("who", "The line needs who, with what, when, and when to skip it.", "Fill in all four.")
        }
        val wording = shown.wording
        val parts = words(skipIf)
        val cue = parts.joinToString(" ")
        val copied = listOf(who, withWhat, `when`, wording).any { words(it) == parts }
        val named = listOf(habit.ability, habit.team).any { " ${words(it).joinToString(" ")} " in " $cue " }
        if (cue.isNotEmpty() && !copied && (named || skipCue.containsMatchIn(cue))) return null
        val label = if (team == null) "Skip it if" else "Change this if"
        return Step.Refused("skipIf", "For \"$label\", name one thing you can see about the other team.",
            "Try \"${skipExample(habit.ability)}\".")
    }

    val text: String get() {
        if (leftOpen) return "Still open: nobody has this job."
        team?.let { return "${it.line} ${`when`.trimPlan()} unless ${skipIf.trimPlan()}." }
        val choice = if (picked == null) "" else "The coach chose $seatName. "
        return "$choice$seatName checks it with $withWhat, ${`when`}. Skip it if $skipIf."
    }
}

fun Content.notes(record: SceneRecord): Notes {
    val habit = habit(record.habitId)
    return Notes("${habit.team} set the ${habit.ability.lowercase()} here in ${habit.early.share}.", habit.early.share, habit.early.dates, record.spot, record.spotLevel)
}

fun Content.shown(
    id: String, sceneId: String, wording: String, kind: Kind, goals: List<Goal>, answers: List<Answer>,
    reasons: List<LiveShown.Why> = emptyList(), feelCount: FeelCount? = null,
): Shown {
    val record = record(sceneId)
    val arrows = answers.map { arrow(it.seat, it.draft) }
    return Shown(id, kind, record.scene, notes(record), wording, goals, arrows, readSpot(record, constants, arrows, goals), this,
        reasons = reasons.withoutFeel(), feelCount = feelCount ?: reasons.countFeel(answers.map { it.seat }))
}

/** Reveals are kept in memory. Opening a save rebuilds them from the locked answers. */
class Room private constructor(private val content: Content, private val state: State, private val shown: List<Shown> = emptyList(), val redo: LastLine? = null) {
    @Serializable
    private enum class Phase { Writing, Drawing, Revealed, Finished }

    @Serializable
    private data class Play(
        val id: String, val sceneId: String, val wording: String = "", val goals: List<Goal> = emptyList(),
        val answers: List<Answer> = emptyList(), val coachReading: CoachReading? = null,
        val reasons: List<LiveShown.Why> = emptyList(), val feelCount: FeelCount? = null,
    ) {
        fun counted() = copy(reasons = reasons.withoutFeel(), feelCount = feelCount ?: reasons.countFeel(answers.map { it.seat }))
    }

    /** `plays` holds every round so far. The last one is the round on screen. */
    @Serializable
    private data class State(val phase: Phase, val plays: List<Play>, val line: LastLine? = null, val coachReads: Int = 0)

    constructor(content: Content, sceneId: String = content.scenes.first().scene.id) :
        this(content, State(Phase.Writing, listOf(Play("round-1", content.record(sceneId).scene.id))))

    private val now get() = state.plays.last()
    val roundId get() = now.id
    val canChangeWords get() = state.plays.size < MAX_ROUNDS
    val coachReads get() = state.coachReads

    fun save(): String = Json.encodeToString(state)

    fun apply(role: Role, msg: ClientMsg): Step {
        if (role != Role.Coach && msg !is ClientMsg.Lock) return Step.Refused("role", "Only the coach can do that.", "Wait for the coach.")
        if (msg.roundId != now.id) return Step.Refused("roundId", "The words changed while you were drawing.", "Look at the new sentence and draw again.")
        return when (msg) {
            is ClientMsg.Seal -> seal(msg)
            is ClientMsg.Lock -> if (role is Role.Player) lock(role.seat, msg.draft, msg.reason) else Step.Refused("role", "Only a player can lock an arrow.", "Open a player seat.")
            is ClientMsg.Reveal -> reveal()
            is ClientMsg.ReadRound -> correct(msg.choice)
            is ClientMsg.Next -> next()
            is ClientMsg.Finish -> finish(msg.line)
        }
    }

    private fun with(phase: Phase, play: Play = now, line: LastLine? = null) = Step.Done(Room(content, state.copy(phase = phase, plays = state.plays.dropLast(1) + play, line = line), shown))

    private fun seal(msg: ClientMsg.Seal): Step {
        val wording = msg.wording.trim()
        return when {
            state.phase != Phase.Writing -> Step.Refused("phase", "The words are already locked.", "Show this round first.")
            words(wording).isEmpty() || wording.length > 200 -> Step.Refused("wording", "Write one sentence first.", "Say who, when, and what to do if it changes.")
            wordKeys(wording).any { it.length > 140 } -> Step.Refused("wording", "One word is longer than 140 characters.", "Shorten it or split it into smaller words.")
            msg.goals.isEmpty() -> Step.Refused("goals", "Mark at least one answer you would be happy with.", "Tick one below the sentence.")
            else -> with(Phase.Drawing, now.copy(wording = wording, goals = msg.goals))
        }
    }

    private fun lock(seat: Seat, draft: Draft, reason: Reason?): Step {
        if (state.phase != Phase.Drawing) return Step.Refused("phase", "The coach has not sent the words yet.", "Wait for the sentence.")
        // The first lock stands. A second one changes nothing.
        if (now.answers.any { it.seat == seat }) return Step.Done(this)
        val record = content.record(now.sceneId)
        content.drawingFault(draft, record.scene.dot(seat), record.roundEndsAt)?.let { return it }
        val reasons = if (reason != null && reason.word in wordKeys(now.wording)) {
            (now.reasons + LiveShown.Why(seat, reason)).sortedBy { it.seat.number }
        } else now.reasons
        return with(Phase.Drawing, now.copy(answers = (now.answers + Answer(seat, draft)).sortedBy { it.seat.number }, reasons = reasons))
    }

    private fun reveal(): Step = when {
        state.phase != Phase.Drawing -> Step.Refused("phase", "There is nothing to show yet.", "Send the words first.")
        now.answers.isEmpty() -> Step.Refused("time", "Nobody has drawn yet.", "Lock one arrow first.")
        else -> {
            val play = now.counted()
            val revealed = state.copy(phase = Phase.Revealed, plays = state.plays.dropLast(1) + play)
            Step.Done(Room(content, revealed, shown + readRound(play)))
        }
    }

    private fun correct(choice: CoachReading?): Step {
        if (state.phase != Phase.Revealed || now.answers.isEmpty()) {
            return Step.Refused("phase", "That round is not showing.", "Check the round again.")
        }
        if (choice == null && now.coachReading == null) return Step.Done(this)
        val seats = choice?.seats.orEmpty()
        if (seats.distinct().size != seats.size || !now.answers.map { it.seat }.containsAll(seats)) {
            return Step.Refused("seat", "Choose only seats that answered.", "Pick each seat once.")
        }
        val checked = choice?.copy(seats = choice.seats?.sortedBy { it.number })
        val plays = state.plays.dropLast(1) + now.copy(coachReading = checked)
        val rounds = shown.dropLast(1) + shown.last().copy(coachReading = checked)
        return Step.Done(Room(content, state.copy(plays = plays, coachReads = if (choice == null) coachReads else coachReads + 1), rounds))
    }

    fun cancelRewrite(): Room {
        if (state.phase != Phase.Writing || shown.isEmpty()) return this
        return Room(content, state.copy(phase = Phase.Revealed, plays = state.plays.dropLast(1)), shown)
    }

    private fun next(): Step {
        if (state.phase != Phase.Revealed) return Step.Refused("phase", "Show this round first.", "Then change the words.")
        if (!canChangeWords) return Step.Refused("phase", "This room has used all its rounds.", "Write the last line, or open a new room.")
        val similar = Play("round-${state.plays.size + 1}", content.record(now.sceneId).similarId)
        return Step.Done(Room(content, state.copy(phase = Phase.Writing, plays = state.plays + similar), shown))
    }

    private fun finish(line: LastLine): Step {
        if (state.phase != Phase.Revealed) return Step.Refused("phase", "Reveal this round first.", "Then write the last line.")
        val last = shown.last()
        last.finishFault(line)?.let { return it }
        val card = last.finalPlan(line)
        return with(Phase.Finished, line = card)
    }

    private val habit get() = content.habit(content.record(now.sceneId).habitId)

    private fun round(): Round {
        val record = content.record(now.sceneId)
        return Round(now.id, record.scene, content.notes(record), now.wording, content.limits(record).roundEndsAt)
    }

    val control: Shown? get() {
        if (shown.lastOrNull()?.kind != Kind.NewWords) return null
        return shown.getOrNull(shown.size - 2)?.takeIf { it.kind == Kind.SameWords }
    }

    private val before get() = shown.lastOrNull { it.id != now.id && it.kind != Kind.SameWords }

    private fun readRound(play: Play): Shown {
        val base = before
        val kind = if (base == null) Kind.First else if (words(play.wording) == words(base.wording)) Kind.SameWords else Kind.NewWords
        return content.shown(play.id, play.sceneId, play.wording, kind, play.goals, play.answers, play.reasons, play.feelCount)
    }

    /** The only code that decides what a screen may see. */
    fun viewFor(role: Role): View = when (state.phase) {
        Phase.Writing -> if (role == Role.Coach) round().run {
            View.Writing(id, scene, notes, before, content.opening(scene.id), habit.estimate)
        } else View.WaitingForCoach
        Phase.Drawing -> when (role) {
            is Role.Coach -> View.CoachWaiting(round(), now.answers.size, now.goals)
            is Role.Player -> View.Drawing(round(), now.answers.find { it.seat == role.seat }?.draft)
        }
        Phase.Revealed -> View.Revealed(shown.last(), before)
        Phase.Finished -> shown.last().let { last ->
            val seenBefore = shown.dropLast(1).any { it.scene.id == last.scene.id }
            last.card(state.line!!, seenBefore)
        }
    }

    companion object {
        const val MAX_ROUNDS = 6

        /** Replay through the same guards as live input before a saved room can reach a screen. */
        fun open(content: Content, saved: String): Room {
            val raw = Json.decodeFromString<State>(saved)
            require(raw.plays.size in 1..MAX_ROUNDS)
            val state = raw.copy(plays = raw.plays.mapIndexed { index, play ->
                if (index < raw.plays.lastIndex || raw.phase == Phase.Revealed || raw.phase == Phase.Finished) play.counted() else play
            })
            var room = Room(content, state.plays.first().sceneId)
            fun send(msg: ClientMsg, role: Role = Role.Coach) {
                room = (room.apply(role, msg) as? Step.Done)?.room ?: error("Invalid saved turn")
            }
            for ([index, play] in state.plays.withIndex()) {
                if (index > 0) send(ClientMsg.Next(room.roundId))
                val last = index == state.plays.lastIndex
                if (last && state.phase == Phase.Writing) break
                send(ClientMsg.Seal(play.id, play.wording, play.goals))
                for (answer in play.answers) {
                    val reason = play.reasons.firstOrNull { it.seat == answer.seat }?.reason
                    send(ClientMsg.Lock(play.id, answer.draft, reason), Role.Player(answer.seat))
                }
                if (!last || state.phase != Phase.Drawing) {
                    play.feelCount?.let {
                        require(it.sure + it.guessing <= play.answers.size)
                        room = room.with(Phase.Drawing, room.now.copy(feelCount = it)).room
                    }
                    send(ClientMsg.Reveal(play.id))
                }
                play.coachReading?.let { send(ClientMsg.ReadRound(play.id, it)) }
            }
            require(state.coachReads in room.coachReads until Int.MAX_VALUE)
            room = Room(content, room.state.copy(coachReads = state.coachReads), room.shown)
            state.line?.let { line ->
                require(state.phase == Phase.Finished && room.state == state.copy(phase = Phase.Revealed, line = null))
                when (val step = room.finish(line)) {
                    is Step.Done -> room = step.room
                    is Step.Refused -> return Room(content, room.state, room.shown, redo = line)
                }
            }
            require(room.state == state)
            return room
        }
    }
}
