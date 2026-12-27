package com.stephensookra.isaidduck.room

import java.util.Locale

object TableWords {
    const val TITLE = "Table view"
    const val OPEN = "Open table"
    const val GUIDE = "Higher means later. Yellow dots show the same second."
    const val LEFT = "Turn left"
    const val RIGHT = "Turn right"
    const val MISSING = "No answer"
    const val ALL = "All five are you."

    fun seconds(value: Double) = "%.2f".format(Locale.ROOT, value).trimEnd('0').trimEnd('.') + " s"

    fun window(table: Table): String {
        val start = seconds(table.start)
        val open = seconds(table.covered - table.start)
        return if (table.covered > table.start) "The spot stays open for $open after entry at $start."
        else "The spot is covered at entry ($start)."
    }

    /** The ability can cover the spot when the player never gets there, so the words must say so. */
    fun ability(table: Table, ribbon: Ribbon): String? {
        val stamp = ribbon.arrow.draft.stamp ?: return null
        val at = ribbon.usedAt ?: return null
        val used = "Uses ${stamp.ability.lowercase()} at ${seconds(at)}."
        return if (ribbon.reaches && at <= table.start) "$used That covers the spot at entry." else used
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
