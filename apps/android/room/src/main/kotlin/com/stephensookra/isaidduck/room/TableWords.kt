package com.stephensookra.isaidduck.room

import kotlin.math.roundToInt

object TableWords {
    const val UNSURE = "Too close to call."
    const val TITLE = "Table view"
    const val OPEN = "Open table"
    const val GUIDE = "Higher means later. Yellow dots show the same second."
    const val LEFT = "Turn left"
    const val RIGHT = "Turn right"
    const val MISSING = "No answer"
    const val ALL = "All five are you."

    fun seconds(value: Double): String {
        val rounded = ((value + 1e-9) * 100).roundToInt() / 100.0
        return rounded.toString().removeSuffix(".0") + " s"
    }

    fun window(table: Table): String {
        if (table.coachWord != null) return "Times follow the drawn paths."
        val start = seconds(table.start)
        val open = seconds(table.covered - table.start)
        val said = if (table.covered > table.start) "The spot stays open for $open after the first attacker goes in at $start."
        else "The spot is covered when the first attacker goes in at $start."
        return if (table.result == GoalResult.Uncertain) "$UNSURE $said" else said
    }

    /** The ability can cover the spot when the player never gets there, so the words must say so. */
    fun ability(ribbon: Ribbon): String? {
        val stamp = ribbon.arrow.draft.stamp ?: return null
        val at = ribbon.usedAt ?: return null
        val used = "Uses ${stamp.ability.lowercase()} at ${seconds(at)}."
        return if (ribbon.clears) "$used That covers the spot when the first attacker goes in." else used
    }

    fun position(world: World, ribbon: Ribbon, second: Double): String {
        val draft = ribbon.arrow.draft
        val place = world.nearestPlace(ribbon.at(second).point)
        return when {
            draft.hold -> "${Sentences.STAYS} near $place"
            second < draft.leaveAt -> "Waiting near $place"
            second >= ribbon.arrow.thereAt -> "Stopped near $place"
            else -> "Moving near $place"
        }
    }
}
