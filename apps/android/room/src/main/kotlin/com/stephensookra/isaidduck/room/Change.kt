package com.stephensookra.isaidduck.room

import kotlin.math.abs

fun jobChange(before: RevealDetails, after: RevealDetails, control: RevealDetails? = null): String {
    fun clause(facts: RevealDetails) = facts.jobLine.replaceFirstChar { it.lowercaseChar() }
    val first = clause(before)
    val last = clause(after)
    if (control == null && first == last) {
        if (before.arrows.isEmpty()) return "Nobody answered either time."
        val same = before.goals == after.goals && before.clearOne == after.clearOne
        if (same && before.result != GoalResult.Uncertain) return "No change: $last"
        if (same && first == "too close to call." && Goal.OneClears in before.goals) return "Neither round tells us who has the job."
    }
    val past = first.replace(" has the job.", " had the job.").replace(" have the job.", " had the job.")
    fun next(line: String) = if (first.endsWith(" the job.")) line.replace(" the job.", " it.") else line
    val middle = control?.let { " Same words again: " + next(clause(it)) }.orEmpty()
    return "Before: $past$middle After: ${next(last)}"
}

// Compare the two spot sizes against the actual reading, including a live room's arrival times.
internal fun closeCall(
    arrows: List<Shown.Arrow>, spot: List<Point>, level: Int, entry: Double, madeUp: Boolean, goals: List<Goal>,
    owners: List<Seat>, arrivals: Map<Seat, Double>, c: Constants,
): String {
    val paths = arrows.filter { it.draft.endLevel == level }
    val around = Goal.GoAround in goals && paths.none { it.draft.stamp != null }
    val general = "A small wobble could change which arrows reach the spot."
    for (grow in listOf(c.spotSlack, -c.spotSlack)) {
        val visits = paths.mapNotNull { arrow ->
            arrow.draft.path.distanceToRing(spot, grow)?.let { arrow.seat to arrow.draft.leaveAt + it / c.runSpeed }
        }.toMap()
        val timely = visits.filterValues { it <= entry + 1e-9 }
        val timing = minOf(2, timely.size) != minOf(2, owners.size)
        if (!timing && !(around && visits.isEmpty() != arrivals.isEmpty())) continue
        val changed = paths.filter { arrow ->
            val seat = arrow.seat
            if (timing) (seat in timely) != (seat in owners) else (seat in visits) != (seat in arrivals)
        }
        val arrow = changed.singleOrNull() ?: return if (timing) "A small wobble could change who reaches the spot in time." else general
        val seat = arrow.seat.number
        val at = arrivals[arrow.seat]
        if (timing && at != null && abs(at - entry) <= c.spotSlack / c.runSpeed) {
            return "Seat $seat reaches the spot at ${TableWords.seconds(at)}, close to when the first attacker goes in at ${TableWords.entry(entry, madeUp)}."
        }
        if (arrow.draft.hold) return "Seat $seat stands near the edge of the spot."
        val end = arrow.draft.path.last()
        val near = end.insideRing(spot, c.spotSlack) && !end.insideRing(spot, -c.spotSlack)
        return "Seat $seat's arrow ${if (near) "ends" else "passes"} near the edge of the spot."
    }
    val casts = paths.filter { arrow ->
        val draft = arrow.draft
        val stamp = draft.stamp ?: return@filter false
        val point = draft.path.at(stamp.at)
        fun reaches(grow: Double) = point.insideRing(spot, c.abilityReach + grow + 1e-9)
        if (reaches(c.spotSlack) == reaches(-c.spotSlack)) return@filter false
        val inTime = draft.leaveAt + stamp.at * (draft.path.metres / c.runSpeed) <= entry
        goals.any { it == Goal.Ignore || (if (it == Goal.OneClears) inTime else arrivals.isEmpty()) }
    }
    if (casts.size == 1) return "Seat ${casts.single().seat.number}'s ability is near the limit of its reach."
    return if (casts.isEmpty()) general else "A small wobble could change whether an ability reaches the spot."
}
