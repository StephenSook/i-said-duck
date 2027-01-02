package com.stephensookra.isaidduck.room

import com.stephensookra.isaidduck.room.live.FeelCount
import java.net.URLEncoder
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale
import kotlin.math.roundToInt

// Every sentence that comes from numbers. A count never goes out without its dates.

val Opening.openingRing: String get() = "$ability, ${early.hits} of ${early.rounds}"

object Sentences {
    internal const val OUR_TURRET = "teapots-courtyard-defence-turret"
    const val COACH_CREDIT = "The coach read it this way."
    const val CANNOT_TELL = "The coach cannot tell."
    const val FINISH = "Finish with these words"
    const val WRITE = "Write the last line"
    const val PLAYERS_SAID = "Players said"
    const val UNCHANGED = "The words did not change."
    const val NO_CLAIM = "We cannot tell if the new words helped."
    const val MATCHES = "This matches an answer the coach marked."
    const val LEFT_OPEN = "The words left this open."
    const val CHOOSE_JOB = "Choose who has the job or leave it open."
    const val WHICH_SEAT = "Which seat?"
    const val CHOOSE_SEAT = "Choose one seat"
    /** Why nobody can have the job yet, and what the coach can do. */
    fun unassigned(result: GoalResult, reason: String?) =
        "${reason ?: if (result == GoalResult.Uncertain) TableWords.UNSURE else LEFT_OPEN} Change the words or leave the job open."
    const val LEAVE_OPEN = "Leave this open on purpose."
    const val CARD_GUIDE = "Use this card the day before. Keep it out of the match."
    const val COUNTS = "Do they still do this?"
    const val PLAYERS = "What each player takes away"
    const val MADE_UP = "Made-up teams, map and counts."
    fun firstWords(ability: String) = "Somebody clear the ${ability.lowercase()} before we go in."
    val FIRST = firstWords("Alarm box")
    val behindAWall = "That is behind a wall." to "Drag from your dot and go around it."
    const val STAY = "Stay here"
    const val STAYING = "You stay on your dot."
    const val STAYS = "Stays put"
    const val INTRO = "For VALORANT coaches. Say one sentence. Five players draw their moves. How many plans do you see?"
    const val RULE = "Same place and level, same way in, about the same time and the same choice to use an ability at the spot. Everyone who stays put counts as one plan. Different places can be right. What counts is that somebody takes the job."
    const val HEADER = "There at"
    val seatState = mapOf(
        "answered" to "", "no-answer" to "no answer", "refused" to "arrow refused", "opened-late" to "late arrow accepted",
        "locked-not-opened" to "arrow still locked", "did-not-match" to "arrow did not match the lock",
    )
    val abilities = listOf("Drone", "Flash", "Smoke")
}

data class NamedSeat(val seat: Seat, val words: String)
data class Rewords(val who: List<NamedSeat>, val whenWords: String?, val initial: String)

internal fun rewords(wording: String, habit: Habit, arrows: List<Shown.Arrow>, visits: List<Visit>, clears: List<Seat>, unsure: Boolean): Rewords {
    val thing = habit.ability.lowercase()
    if (habit.id == Sentences.OUR_TURRET || wording != Sentences.firstWords(thing)) {
        return Rewords(emptyList(), null, wording)
    }
    val whenWords = "Somebody clear the $thing right away."
    if (unsure) return Rewords(emptyList(), whenWords, whenWords)
    val who = arrows.zip(visits).mapNotNull { [arrow, visit] ->
        val rank = when {
            arrow.seat in clears -> 0
            visit.reaches -> 1
            arrow.draft.stamp != null -> 2
            visit.arrival != null -> 3
            else -> return@mapNotNull null
        }
        Triple(rank, visit.arrival ?: Double.POSITIVE_INFINITY, arrow.seat)
    }.sortedWith(compareBy({ it.first }, { it.second }, { it.third.number })).map { [_, _, seat] ->
        NamedSeat(seat, "Seat ${seat.number}, clear the $thing before we go in.")
    }
    return Rewords(who, whenWords, who.firstOrNull()?.words ?: whenWords)
}

private val gaps = Regex("[^\\p{L}\\p{N}\\p{M}']+")
internal fun words(sentence: String) = sentence.lowercase().split(gaps).filter { it.isNotEmpty() }

/** The words in the new sentence that were not in the old one, as she typed them. */
fun newWords(new: String, since: String): List<String> {
    val had = words(since).toSet()
    return new.split(Regex("\\s+")).filter { word -> words(word).any { it !in had } }.map { word -> word.trim { !it.isLetterOrDigit() } }
}

/** Taking words out or moving them is a change too, so only an equal sentence is called the same. */
fun whatChanged(new: String, since: String): String {
    val added = newWords(new, since)
    return when {
        added.isNotEmpty() -> "New words: ${added.joinToString(" ")}"
        words(new) == words(since) -> "No new words. This is the same sentence."
        else -> "No new words, but the sentence is different."
    }
}

/** The Riot notice, read from NOTICE.md so it is always word for word. */
fun riotNotice(notice: String) = notice.lines().firstOrNull { "isn't endorsed by Riot Games" in it }?.removePrefix("- ")

val Double.whole get() = roundToInt().toString()

private fun seconds(n: Double) = if (n.whole == "1") "1 second" else "${n.whole} seconds"

private val calendar: DateTimeFormatter = DateTimeFormatter.ofPattern("MMM d, uuuu", Locale.US)
private val isoDay = Regex("""\b\d{4}-\d\d-\d\d\b""")

private fun day(iso: String): String = try {
    LocalDate.parse(iso).format(calendar)
} catch (_: DateTimeParseException) {
    iso
}

fun readable(text: String) = isoDay.replace(text) { day(it.value) }

val Count.share get() = "$hits of $rounds ${if (rounds == 1) "round" else "rounds"}"
val Count.dates get() = if (from == to) day(from) else "${day(from)} to ${day(to)}"

/** Are the old notes still true? The state comes with the made-up season, not from these arrows. Show it beside the later count and its dates. */
val Habit.stillTrue get() = when (state) {
    Habit.State.Alive -> "$team still set the ${ability.lowercase()} from this spot."
    Habit.State.Dead -> "$team mostly stopped setting the ${ability.lowercase()} from this spot."
    // The website's rule: 10 later rounds are enough to say, and 40 of 100 is often.
    Habit.State.Unclear -> when {
        later.rounds < 10 -> "Too few rounds to say if $team still do this."
        100L * later.hits >= 40L * later.rounds -> "Not clear. They still do it often, but less than twice as often as other teams."
        else -> "Not clear. They do it less than before, but not rarely."
    }
}

val Habit.estimate get() = range?.takeIf { it.size == 2 }?.let {
    "Our estimate: ${(it[0] * 100).whole}% to ${(it[1] * 100).whole}% of rounds."
}

data class HabitCount(val name: String, val words: String, val dates: String)
val Habit.counts: List<HabitCount> get() {
    val what = "$team set the ${ability.lowercase()} here in "
    return listOf(HabitCount("Early", what + early.share, early.dates), HabitCount("Later", what + later.share, later.dates),
        HabitCount("Other teams", others.share, others.dates))
}
val Habit.countLines get() = counts.map { "${it.name}: ${it.words}, ${it.dates}" }

val Habit.watchLines: List<String> get() {
    val floor = map ?: return emptyList()
    val name = if (floor == floor.lowercase()) floor.replace('-', ' ').replaceFirstChar { it.uppercase() } else floor
    val newest = boxes.filter { it.hit && !it.date.isNullOrEmpty() && !it.opponent.isNullOrBlank() && it.roundNumber != null }
        .sortedWith(compareByDescending<Habit.Example> { it.date }.thenByDescending { it.roundNumber }.thenBy { it.match })
    if (newest.isEmpty()) return emptyList()
    val matches = mutableSetOf<String>()
    // The first round of each match, then the rest of them.
    val rounds = newest.partition { matches.add(it.match) }
    return listOf("Watch:") + (rounds.first + rounds.second).take(3).map {
        "${day(it.date!!)}, ${it.opponent}, $name, Round ${it.roundNumber}"
    }
}

val Shown.Arrow.spoken: String get() {
    val tool = draft.stamp?.let { ", with a ${it.ability.lowercase()}" }.orEmpty()
    if (draft.hold) return "Seat ${seat.number} ${Sentences.STAYS.lowercase()}$tool."
    return "Seat ${seat.number} leaves at ${seconds(draft.leaveAt)} and ends $end at ${seconds(thereAt)}$tool."
}

// Match JavaScript's ASCII word boundaries, even next to non-English text.
private const val seatStart = "(?<![A-Za-z0-9_])[Ss]eat"
private const val seatEnd = "(?![A-Za-z0-9_])"
private const val seatNumber = "[1-5]$seatEnd(?![.,][0-9]| ?(?:m|meters?|metres?|s|secs?|seconds?)$seatEnd)"
private val oneSeat = Regex("$seatStart ($seatNumber)")
private val moreSeats = Regex("$seatStart(?:s [1-5]$seatEnd| [1-5](?:,? (?:and|or|to) | ?[,&/+-] ?)$seatNumber)")

internal fun calledSeat(wording: String): Seat? {
    if (moreSeats.containsMatchIn(wording)) return null
    return oneSeat.findAll(wording).map { Seat(it.groupValues[1].toInt()) }.distinct().singleOrNull()
}

private fun names(seats: List<Seat>): String {
    if (seats.size == 1) return "Seat ${seats.single().number}"
    return "Seats ${seats.dropLast(1).joinToString { it.number.toString() }} and ${seats.last().number}"
}

internal fun toolReason(timely: List<Shown.Arrow>, device: String?): String? {
    val uses = timely.filter { it.draft.stamp?.ability?.lowercase() in listOf("smoke", "flash") }
    val tool = uses.firstOrNull()?.draft?.stamp?.ability?.lowercase() ?: return null
    val who = names(uses.map { it.seat }.sortedBy { it.number })
    val thing = device?.lowercase() ?: "device"
    if (uses.all { it.draft.stamp?.ability?.lowercase() == tool }) {
        return "$who ${if (uses.size == 1) "uses" else "use"} a $tool. A $tool does not find the $thing."
    }
    return "$who use a smoke or a flash. Neither finds the $thing."
}

internal fun World.spotName(spot: List<Point>, map: String?): String {
    if (map != name || places.isEmpty() || spot.isEmpty()) return "the spot"
    return nearestPlace(spot.middle).replaceFirst(Regex("^The "), "the ")
}

/** The room supplies its reading. Solo works it out on the phone. Both show the same facts. */
data class RevealDetails(
    private val wording: String, val arrows: List<Shown.Arrow>, val goals: List<Goal>, val result: GoalResult,
    private val owners: List<Seat>, private val late: List<Seat>, private val arrivals: List<Seat>,
    val clears: List<Seat>, private val used: List<Seat>, internal val reason: String?,
    val plans: List<Plan>, private val goalsMet: List<Boolean>, internal val clearOne: List<Boolean> = goals.map { true },
    private val spot: List<Point>, val closeCall: String?,
    private val states: Map<Seat, String> = emptyMap(),
    val coachReading: CoachReading? = null, private val original: List<Seat>? = null,
    private val feelCount: FeelCount? = null,
) {
    val stayedPut = arrows.isNotEmpty() && arrows.all { it.draft.hold }
    val finishReason get() = reason
    val canAssign get() = arrows.isNotEmpty() && result != GoalResult.Missed && coachReading?.unsure != true && true in goalsMet
    val team: TeamPlan? get() {
        if (!canAssign || result != GoalResult.Met) return null
        val matches = goals.filterIndexed { index, _ -> goalsMet.getOrNull(index) == true }
        if (Goal.OneClears in matches) return null
        val first = matches.firstOrNull { it != Goal.GoAround || !stayedPut }
        return TeamPlan.entries.find { it.goal == first }
    }
    internal fun doneMeans(world: World, map: String?, habitId: String?, plan: LastLine): String? {
        val matched = team?.goal ?: Goal.OneClears
        val met = goals.indices.firstOrNull {
            result == GoalResult.Met && goals[it] == matched && goalsMet.getOrNull(it) == true
        }
        val wanted = if (plan.leftOpen || plan.who.isEmpty() || habitId == Sentences.OUR_TURRET) null
            else plan.team?.goal ?: Goal.OneClears
        val indices = goals.indices.filter { (met == null || met == it) && (wanted == null || wanted == goals[it]) }
        if (indices.isEmpty()) return null
        val place = world.spotName(spot, map)
        val words = indices.joinToString(" or ") { i ->
            val prefix = if (goals[i] == Goal.OneClears && clearOne.getOrNull(i) == false) "at least " else ""
            prefix + Regex("\\bit\\b").replace(goals[i].say.lowercase()) { place }
        }
        val side = if (habitId == Sentences.OUR_TURRET) ", for the attackers" else ""
        return "Done means$side: $words."
    }

    val calledNotClearing = if (result == GoalResult.Met && clears.isNotEmpty() &&
        goals.indices.any { goals[it] == Goal.OneClears && goalsMet.getOrNull(it) == true }
    ) calledSeat(wording)?.takeUnless { it in clears } else null
    val callLine = calledNotClearing?.let { "The call named Seat ${it.number}." }

    private fun jobTitle(): String? {
        if (coachReading?.unsure == true) return Sentences.CANNOT_TELL
        if (coachReading != null) return if (clears.isEmpty()) "Nobody cleared it." else "${names(clears)} cleared it."
        if (result != GoalResult.Met || arrows.isEmpty() || (stayedPut && callLine == null)) return null
        val i = goals.indices.firstOrNull { goalsMet.getOrNull(it) == true } ?: return null
        return when (goals[i]) {
            Goal.Ignore -> "Nobody spent anything here."
            Goal.GoAround -> "Everybody kept clear."
            Goal.OneClears -> {
                if (clears.isEmpty()) return null
                val who = names(clears.sortedBy { it.number })
                if (callLine != null) "$who cleared it." else "$who ${if (clears.size == 1) "has" else "have"} the job."
            }
        }
    }

    internal val jobLine: String get() {
        if (arrows.isEmpty()) return "Nobody answered."
        if (coachReading?.unsure == true) return Sentences.CANNOT_TELL
        if (coachReading != null) return "The coach says ${if (clears.isEmpty()) "nobody" else names(clears)} cleared it."
        if (reason != null) return reason
        if (result == GoalResult.Uncertain) return TableWords.UNSURE
        if (job != null) return job
        if (result == GoalResult.Met && Goal.Ignore in goals && used.isEmpty()) return "Nobody spent anything here."
        if (Goal.OneClears !in goals) {
            if (used.isNotEmpty()) return "${names(used)} used ${if (used.size == 1) "an ability" else "abilities"} here."
            return if (arrivals.isEmpty()) "Nobody went in." else "${names(arrivals)} went in."
        }
        if (clears.isNotEmpty()) return "${names(clears.sortedBy { it.number })} ${if (clears.size == 1) "has" else "have"} the job."
        val stops = owners.filter { seat -> arrows.any { it.seat == seat && it.draft.path.last().insideRing(spot) } }
        if (stops.isNotEmpty()) return "${names(stops)} ${if (stops.size == 1) "goes" else "go"} to the spot without clearing it."
        if (owners.isEmpty() && late.isNotEmpty()) return "${names(late)} ${if (late.size == 1) "gets" else "get"} there late."
        if (used.isNotEmpty()) return "${names(used)} ${if (used.size == 1) "uses an ability" else "use abilities"} late."
        return if (arrows.size == 5) "Nobody has the job." else "Nobody who answered has the job."
    }

    val planCount = when {
        arrows.isEmpty() -> "Nobody answered."
        coachReading == null && stayedPut && callLine == null -> if (arrows.size == 5) "Nobody moved." else "${arrows.size} stayed put."
        else -> "${arrows.size} ${if (arrows.size == 1) "arrow" else "arrows"}, ${plans.size} ${if (plans.size == 1) "plan" else "plans"}."
    }

    private val job = jobTitle()
    val title = job ?: planCount
    val ourLine = when {
        coachReading == null -> null
        original == null -> "Our reading was too close to call."
        else -> "Our reading was that ${if (original.isEmpty()) "nobody" else names(original)} cleared it."
    }
    val feelLine: String? = feelCount?.let {
        val sure = it.sure
        val guessing = it.guessing
        val count = guessing.takeIf { it > 0 } ?: sure
        val missing = arrows.size - guessing - sure
        if (count == 0 || missing < 0) return@let null
        val what = if (guessing == 0) "sure" else "guessing"
        buildString {
            append("$count of ${arrows.size} ${if (count == 1) "was" else "were"} $what.")
            if (missing > 0) append(" $missing did not say.")
            if (guessing > 0 && result == GoalResult.Met) append(" The arrows match, but not everyone was sure.")
        }
    }
    val caption = listOfNotNull(ourLine?.let { "${Sentences.COACH_CREDIT} $title" }, ourLine, feelLine)
    val showVerdict = if (coachReading == null) result != GoalResult.Met else !coachReading.unsure
    val countLine = if (job == null) null else planCount
    private val number = listOf("Nobody", "One", "Two", "Three", "Four", "Five")

    fun headline(alone: Boolean): String {
        if (coachReading?.unsure == true) return ""
        if (coachReading != null) {
            val walkers = arrivals.filter { it !in clears }
            return if (walkers.isEmpty()) "" else "${names(walkers)} went there without clearing it."
        }
        if (closeCall != null) return goalLine
        if (job == null) return requestLine(alone).ifEmpty { spotLine }
        return listOfNotNull(callLine, extraWalkers()).joinToString(" ")
    }

    private fun extraWalkers(): String? {
        val others = arrivals.count { it !in clears }
        if (clears.isEmpty() || others == 0) return null
        return if (others == arrivals.size) "${number[others]} went there." else "${number[others]} more went too."
    }

    fun requestLine(alone: Boolean): String {
        if (coachReading != null) return title
        if (reason != null) return reason
        if (result == GoalResult.Uncertain || goals.isEmpty()) return ""
        val asked = if (alone) "You asked for" else "The coach asked for"
        val i = goals.indices.firstOrNull { goalsMet.getOrNull(it) == true && !(goals[it] == Goal.GoAround && stayedPut) } ?: 0
        return when (goals[i]) {
            Goal.Ignore -> "$asked no abilities here. ${number[used.size]} used one."
            Goal.GoAround -> {
                val what = when {
                    result == GoalResult.Met -> "They kept clear."
                    used.isEmpty() -> "Someone went in."
                    else -> "An ability was used here."
                }
                "$asked a way around. $what"
            }
            Goal.OneClears -> {
                val start = "$asked ${if (clearOne[i]) "one" else "a clear"}."
                val others = arrivals.count { it !in clears }
                if (clears.isNotEmpty()) {
                    return listOfNotNull("$start ${number[clears.size]} cleared it.", extraWalkers(), callLine)
                        .joinToString(" ")
                }
                if (others == 0) return "$start Nobody went there."
                val why = if (used.isEmpty()) "Nobody used an ability there." else "Nobody cleared it in time."
                "$start ${number[others]} went. $why"
            }
        }
    }

    fun groupLine(alone: Boolean): String {
        val n = arrows.size
        if (n == 0) return if (alone) "Nobody answered. 1 round alone." else "Nobody answered. 1 live round."
        val seats = if (n == 1) "1 seat answered." else "$n seats answered."
        if (alone) return if (n == 5) TableWords.ALL else "1 person alone. $seats 1 round."
        return "$seats 1 live round. We do not know how many people played or who saw it before."
    }

    private val covered = (owners + clears).distinct().sortedBy { it.number }
    private val spentWithoutClear = used.isNotEmpty() && (reason != null || Goal.OneClears !in goals)
    val spotWord = when {
        coachReading?.unsure == true -> "Not sure"
        coachReading != null && clears.isEmpty() -> "No clear"
        coachReading != null -> if (clears.size == 1) names(clears) else "${clears.size} cleared"
        arrows.isEmpty() -> title
        result == GoalResult.Uncertain -> TableWords.UNSURE
        covered.size > owners.size -> "Covered"
        owners.size == 1 -> "Seat ${owners.single().number}"
        owners.size > 1 -> "${owners.size} reach it"
        spentWithoutClear -> "No clear"
        late.isNotEmpty() || used.isNotEmpty() -> "Attackers go in first"
        result == GoalResult.Met -> "The spot"
        else -> "Nobody took this job."
    }
    val missing = Seat.all - arrows.map { it.seat }.toSet()
    val missingLine = Seat.all.groupBy { states[it] ?: if (it in missing) "no-answer" else "answered" }
        .mapNotNull { [state, seats] ->
            Sentences.seatState[state]?.takeIf { it.isNotEmpty() }?.let { "${names(seats)}: $it." }
        }.joinToString(" ").ifEmpty { null }

    /** Who gets to the spot, in the website's words. Without it "does not match" looks wrong beside a seat that is there. */
    val spotLine = when {
        coachReading != null -> title
        arrows.isEmpty() -> ""
        result == GoalResult.Uncertain -> TableWords.UNSURE
        covered.size > owners.size -> {
            val walkers = owners - clears.toSet()
            val cover = "${names(clears.sortedBy { it.number })} ${if (clears.size == 1) "covers" else "cover"} the spot with an ability."
            if (walkers.isEmpty()) cover else "$cover ${names(walkers)} ${if (walkers.size == 1) "reaches" else "reach"} the spot in time."
        }
        owners.size == 1 -> "Only seat ${owners.single().number} gets there in time."
        owners.size > 1 -> "${names(owners)} reach the spot in time."
        spentWithoutClear -> jobLine
        late.isNotEmpty() -> "${names(late)} ${if (late.size == 1) "reaches" else "reach"} the spot after the first attacker goes in."
        used.isNotEmpty() -> "${names(used)} ${if (used.size == 1) "uses an ability" else "use abilities"} after the first attacker goes in."
        else -> "Nobody goes to that spot."
    }
    val goalLine = when {
        reason != null -> reason
        arrows.isEmpty() -> ""
        closeCall != null -> "$closeCall So we do not score it."
        coachReading == null && result == GoalResult.Met && goals.indices.any {
            goals[it] == Goal.OneClears && goalsMet.getOrNull(it) == true && clearOne[it]
        } && arrivals.any { it !in clears } -> requestLine(false)
        else -> listOfNotNull(result.goalLine(goals.size), callLine).joinToString(" ")
    }
    private val summary = if (coachReading == null) callLine?.let { "$title $it" }
        else listOfNotNull(Sentences.COACH_CREDIT, title, callLine, ourLine).joinToString(" ")
    val spoken get() = (listOfNotNull(summary, if (arrows.size == 1) "1 arrow." else "${arrows.size} arrows.") +
        arrows.map { it.spoken } + listOfNotNull(feelLine, spotWord, missingLine)).joinToString(" ")
}

val Shown.missingLine get() = details.missingLine
val Shown.spoken get() = details.spoken

internal fun GoalResult.goalLine(count: Int) = when (this) {
    GoalResult.Uncertain -> TableWords.UNSURE
    GoalResult.Met -> Sentences.MATCHES
    GoalResult.Missed -> "This does not match ${if (count == 1) "the answer" else "any answer"} the coach marked. ${Sentences.LEFT_OPEN}"
}

val Shown.goalLine get() = details.goalLine

val View.Finished.title get() = when {
    habit.state == Habit.State.Dead -> "These notes are old"
    line.leftOpen -> "Round recap"
    line.team != null -> "Team plan"
    else -> "One job. One person."
}

val View.Finished.caption: List<String> get() {
    val now = shown ?: return emptyList()
    val group = if (now.missing.isEmpty()) "1 person alone. ${TableWords.ALL} 1 round." else now.details.groupLine(alone = true)
    val seen = when {
        seenBefore -> "You saw this round before."
        now.kind == Kind.First -> "Your first look in this session."
        else -> "A different round."
    }
    return listOfNotNull(now.doneMeans(line)) + now.details.caption + "$group $seen"
}

val View.Finished.oldPlan get() = if (habit.state == Habit.State.Dead && !line.newPlan && !line.leftOpen) "The plan was: ${line.text}" else null

val View.Finished.lockLine get() = "Answers you would be happy with were locked" +
    lockedAt?.let { " at $it," }.orEmpty() + " before anyone drew."

val View.Finished.text: String get() = text(shown?.details?.clears)

fun View.Finished.handOff(spot: String, go: String? = null) = line.handOff(spot, go)

internal fun LastLine.handOff(spot: String, go: String? = null) =
    if (go == null) "You drew $spot. Leave the check to $seatName."
    else "Leave the check at $spot to $seatName. $go"

internal fun LastLine.playerLine(seat: Seat, spot: String, end: String?, hold: Boolean, dead: Boolean, called: Seat?,
                        cleared: Boolean, refused: Boolean = false): String {
    val there = !hold && end == spot
    val move = if (end?.startsWith("near ") == true) "Go $end" else "Go to $end"
    val go = when {
        end == null -> if (refused) "Your arrow was refused." else "No arrow from you in this one."
        hold -> "Stay where you start, as you chose."
        else -> "$move, as you drew it."
    }
    val same = if (called == seat) "" else "No change for you. "
    return when {
        leftOpen && end == null -> go
        leftOpen && hold -> "Stay where you start."
        leftOpen -> "$move."
        team == TeamPlan.Ignore -> "Save your abilities at $spot. $go"
        team == TeamPlan.GoAround -> "Stay clear of $spot. ${if (there) "Follow the path you drew." else go}"
        dead && !newPlan && there -> "You drew $spot. Skip that check unless you see it."
        dead && !newPlan -> "Skip the check at $spot unless you see it. $go"
        assignedSeat == seat -> {
            val missing = if (end != null) "" else if (refused) "$go " else "No answer. "
            "${missing}This is your job. Check $spot with $withWhat, ${`when`}. Skip it if $skipIf."
        }
        assignedSeat == null -> "Ask the coach who checks $spot."
        there -> handOff(spot)
        cleared -> handOff(spot, go)
        else -> "$same$go $seatName checks $spot."
    }
}

fun View.Finished.playerLines(world: World): List<String> =
    Seat.all.zip(personalLines(world)) { seat, action -> "Seat ${seat.number}. $action" }

fun View.Finished.personalLines(world: World, refused: Set<Seat> = emptySet()): List<String> {
    val now = shown ?: return emptyList()
    val spot = world.spotName(now.notes.spot, now.scene.map)
    return Seat.all.map { seat ->
        val arrow = now.arrows.find { it.seat == seat }
        line.playerLine(seat, spot, arrow?.let { world.stop(it.draft.path.last()) }, arrow?.draft?.hold == true,
            habit.state == Habit.State.Dead, now.details.calledNotClearing, seat in now.details.clears, seat in refused)
    }
}

internal fun View.Finished.text(clears: List<Seat>?): String {
    if (line.newPlan) return line.text
    val body = if (habit.state == Habit.State.Dead) {
        (if (line.leftOpen) "${line.text} " else "") + "We rarely saw it set from this spot: ${habit.later.share}, ${habit.later.dates}. Skip this check unless you see it."
    } else line.text
    if (line.leftOpen) {
        val why = reason ?: if (result == GoalResult.Uncertain) "The drawing did not settle it." else null
        return if (why == null) body else "$why $body"
    }
    if (reason != null && result == GoalResult.Missed) return "$reason $body"
    val choice = "The coach chose ${line.who}."
    val seat = line.assignedSeat
    if (result == GoalResult.Met && seat != null && clears != null && seat !in clears) return "$choice $body"
    if (result != GoalResult.Uncertain) return body
    if (reason != null) return "$reason $choice $body"
    return "$choice The drawing did not settle it. $body"
}

val View.Finished.shareText: String get() {
    val lines = listOf(text) + caption + Sentences.COUNTS + habit.countLines + Sentences.CARD_GUIDE + Sentences.MADE_UP + habit.watchLines
    val round = shown?.takeIf { it.scene.madeUp } ?: return lines.joinToString("\n")
    fun encode(value: String) = URLEncoder.encode(value, "UTF-8")
    val link = "https://i-said-duck.stephensookra.workers.dev/?practice#round=${encode(round.scene.id)}&step=draw&words=${encode(round.wording)}"
    return (lines + "Try it yourself: $link").joinToString("\n")
}
