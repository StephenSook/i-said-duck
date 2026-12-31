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

    internal fun entry(value: Double, madeUp: Boolean) = (if (madeUp) "" else "about ") + seconds(value)

    fun window(table: Table): String {
        if (table.coachWord != null) return "Times follow the drawn paths."
        if (!table.timed) return table.reason ?: UNSURE
        val start = entry(table.start, table.madeUp)
        val gap = table.covered - table.start
        return when {
            gap <= 0 -> "The spot is covered when the first attacker goes in at $start."
            !table.madeUp && gap < 1 -> "The spot gets covered around when the first attacker goes in at $start."
            else -> "The spot stays open for ${seconds(gap)} after the first attacker goes in at $start."
        }
    }

    /** The ability can cover the spot when the player never gets there, so the words must say so. */
    fun ability(ribbon: Ribbon, close: Boolean = false): String? {
        val stamp = ribbon.arrow.draft.stamp ?: return null
        val at = ribbon.usedAt ?: return null
        val used = "Uses ${stamp.ability.lowercase()} at ${seconds(at)}."
        return if (ribbon.clears && !close) "$used That covers the spot when the first attacker goes in." else used
    }

    fun position(world: World, ribbon: Ribbon, second: Double): String {
        val draft = ribbon.arrow.draft
        val action = when {
            draft.hold -> Sentences.STAYS
            second < draft.leaveAt -> "Waiting"
            second >= ribbon.arrow.thereAt -> "Stopped"
            else -> "Moving"
        }
        return "$action ${world.location(ribbon.at(second).point)}"
    }
}
