package com.stephensookra.isaidduck.room

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale
import kotlin.math.roundToInt

// Every sentence that comes from numbers. A count never goes out without its dates.

/** The website keeps these in web/src/routes/Solo.tsx. A test fails if the two stop matching. */
object Sentences {
    const val WOBBLE = "A small wobble in one arrow would change this, so we do not score it."
    const val PLAYERS_SAID = "Players said"
    const val UNCHANGED = "The words did not change."
    const val NO_CLAIM = "You can see if the plans changed. We cannot tell if the new words helped."
    const val MATCHES = "This matches an answer the coach marked."
    const val LEFT_OPEN = "The words left this open."
    const val CHOOSE_JOB = "Choose who has the job or leave it open."
    const val WHICH_SEAT = "Which seat?"
    const val CHOOSE_SEAT = "Choose one seat"
    const val LEAVE_OPEN = "Leave this open on purpose."
    const val CARD_GUIDE = "One line for the day before. Players may not bring it into an official match."
    const val FIRST = "Somebody clear the alarm box before we go in."
    val behindAWall = "That is behind a wall." to "Drag from your dot and go around it."
    const val STAY = "Stay here"
    const val STAYING = "You stay on your dot."
    const val STAYS = "Stays put"
    val rewords = listOf(
        "Say who" to "Seat 2, clear the alarm box before we go in.",
        "Say when" to "Somebody clear the alarm box in the first five seconds.",
    )
    val abilities = listOf("Drone", "Flash", "Smoke")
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

private val calendar = DateTimeFormatter.ofPattern("MMM d, uuuu", Locale.US)
private val isoDay = Regex("""\b\d{4}-\d\d-\d\d\b""")

private fun day(iso: String) = try {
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
    Habit.State.Unclear -> "Too few rounds to say if $team still do this."
}

val Shown.Arrow.spoken: String get() {
    val tool = draft.stamp?.let { ", with a ${it.ability.lowercase()}" }.orEmpty()
    if (draft.hold) return "Seat ${seat.number} ${Sentences.STAYS.lowercase()}$tool."
    return "Seat ${seat.number} leaves at ${seconds(draft.leaveAt)} and ends near $endsNear at ${seconds(thereAt)}$tool."
}

/** The room supplies its reading. Solo works it out on the phone. Both show the same facts. */
data class RevealDetails(
    val arrows: List<Shown.Arrow>, val goals: List<Goal>, val result: GoalResult,
    private val owners: List<Seat>, private val late: List<Seat>,
    private val clears: List<Seat>, private val used: List<Seat>, private val reason: String?,
) {
    val title = when (arrows.size) {
        0 -> "Nobody answered"
        1 -> "One arrow"
        5 -> "All five arrows"
        else -> "${arrows.size} arrows"
    }
    fun groupLine(alone: Boolean): String {
        val n = arrows.size
        if (n == 0) return if (alone) "Nobody answered. 1 round alone." else "Nobody answered. 1 live round."
        val seats = if (n == 1) "1 seat answered." else "$n seats answered."
        if (alone) return if (n == 5) TableWords.ALL else "1 person alone. $seats 1 round."
        return "$seats 1 live round. We do not know how many people played or who saw it before."
    }

    private fun names(seats: List<Seat>): String {
        if (seats.size == 1) return "Seat ${seats.single().number}"
        return "Seats ${seats.dropLast(1).joinToString { it.number.toString() }} and ${seats.last().number}"
    }

    private val covered = (owners + clears).distinct().sortedBy { it.number }
    val spotWord = when {
        arrows.isEmpty() -> title
        result == GoalResult.Uncertain -> TableWords.UNSURE
        covered.size > owners.size -> "Covered"
        owners.size == 1 -> "Seat ${owners.single().number}"
        owners.size > 1 -> "${owners.size} arrows"
        late.isNotEmpty() || used.isNotEmpty() -> "Attackers go in first"
        else -> "Nobody took this job."
    }
    val missing = Seat.all - arrows.map { it.seat }.toSet()
    val missingLine = missing.takeIf { it.isNotEmpty() }?.joinToString(prefix = "No answer from ", postfix = ".") { "seat ${it.number}" }
    /** Who gets to the spot, in the website's words. Without it "does not match" looks wrong beside a seat that is there. */
    val spotLine = when {
        arrows.isEmpty() -> ""
        result == GoalResult.Uncertain -> TableWords.UNSURE
        covered.size > owners.size -> {
            val how = if (owners.isEmpty()) "with an ability" else "by moving there or using an ability"
            "${names(covered)} ${if (covered.size == 1) "covers" else "cover"} the spot $how."
        }
        owners.size == 1 -> "Only seat ${owners.single().number} gets there in time."
        owners.size > 1 -> "${names(owners)} reach the spot in time."
        late.isNotEmpty() -> "${names(late)} ${if (late.size == 1) "reaches" else "reach"} the spot after the first attacker goes in."
        used.isNotEmpty() -> "${names(used)} ${if (used.size == 1) "uses an ability" else "use abilities"} after the first attacker goes in."
        else -> "Nobody goes to that spot."
    }
    val goalLine = reason ?: result.goalLine(goals.size)
    val spoken get() = (listOf(if (arrows.size == 1) "1 arrow." else "${arrows.size} arrows.") +
        arrows.map { it.spoken } + listOfNotNull(spotWord, missingLine)).joinToString(" ")
}

val Shown.missingLine get() = details.missingLine
val Shown.spoken get() = details.spoken

internal fun GoalResult.goalLine(count: Int) = when (this) {
    GoalResult.Uncertain -> Sentences.WOBBLE
    GoalResult.Met -> Sentences.MATCHES
    GoalResult.Missed -> "This does not match ${if (count == 1) "the answer" else "any answer"} the coach marked. ${Sentences.LEFT_OPEN}"
}

val Shown.goalLine get() = details.goalLine

val View.Finished.text: String get() {
    val body = if (habit.state == Habit.State.Dead) {
        "We rarely saw it set from this spot: ${habit.later.share}, ${habit.later.dates}. Skip this check unless you see it."
    } else line.text
    if (reason != null && result == GoalResult.Missed) return "$reason $body"
    if (result != GoalResult.Uncertain) return body
    val choice = if (line.leftOpen) "The coach left the job open." else "The coach chose ${line.who}."
    if (reason != null) return "$reason $choice $body"
    return "$choice The drawing did not settle it. $body"
}

val View.Finished.shareText get() =
    "$text ${habit.team}: ${habit.early.share}, ${habit.early.dates}. Then ${habit.later.share}, ${habit.later.dates}. This is a practice round. The team and the counts are made up."
