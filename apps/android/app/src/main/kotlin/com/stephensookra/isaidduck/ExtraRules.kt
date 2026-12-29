package com.stephensookra.isaidduck

import com.stephensookra.isaidduck.nearby.DeskPhase
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.live.appInvite

internal data class Locks(val locked: Int, val total: Int) {
    override fun toString() = "$locked of $total locked"
}

// This is the entire list of facts the second display can receive. Never pass a room view or notes.
internal sealed interface BigPage {
    data class Waiting(val sentence: String?, val locks: Locks) : BigPage
    data class Open(
        val sentence: String, val count: String, val world: World, val scene: PublicScene,
        val spot: List<Point>, val arrows: List<MapArrow>, val timing: List<Shown.Arrow>,
        val spotWord: String,
    ) : BigPage
    data class Last(val line: String) : BigPage
}

// A familiar word can also be a name. Only complete built-in calls are safe before the reveal.
private val publicCalls = buildSet {
    for (tool in listOf("alarm box", "turret", "alarmbot", "nanoswarm", "spycam", "trapwire")) {
        add(Sentences.firstWords(tool))
        add("Somebody clear the $tool in the first five seconds.")
        for (seat in Seat.all) add("Seat ${seat.number}, clear the $tool before we go in.")
    }
}

private fun publicCall(words: String) = words.takeIf { words in publicCalls }

internal fun waitingPage(view: View.CoachWaiting) =
    BigPage.Waiting(publicCall(view.round.wording), Locks(view.lockedCount, Seat.all.size))

internal fun waitingPage(phase: DeskPhase, words: String?, locked: Int, total: Int) =
    if (phase == DeskPhase.DRAWING || phase == DeskPhase.OPENING)
        BigPage.Waiting(words?.let(::publicCall), Locks(locked, total))
    else null

internal fun inkPoint(pen: Boolean, x: Float, y: Float, width: Int, height: Int): Point? {
    if (!pen || width <= 0 || height <= 0) return null
    return Point((x.toDouble() / width).coerceIn(0.0, 1.0), (y.toDouble() / height).coerceIn(0.0, 1.0))
}

internal fun canDictate(sdk: Int, local: Boolean) = sdk >= 31 && local

internal fun dictated(start: String, current: String, words: String?) =
    words?.trim()?.lines()?.joinToString(" ")?.takeIf { start == current && it.isNotBlank() }

internal data class RoomProgress(val locks: Locks? = null, val opened: Boolean = false)

internal class RoomNotices {
    var enabled = false
    private var seen = false
    var text: String? = null
        private set

    fun changed(room: RoomProgress?, background: Boolean): Boolean {
        val next = message(room, background)
        if (next == text) return false
        text = next
        return true
    }

    private fun message(room: RoomProgress?, background: Boolean): String? {
        if (room == null) enabled = false
        if (!enabled || room == null) return null
        if (!room.opened) seen = false
        if (!background) {
            seen = room.opened
            return null
        }
        if (room.opened) return if (seen) null else "The arrows are open."
        return room.locks?.let { "Room open. $it." } ?: "Room open."
    }
}

/** A link another app or a tag handed to us. */
internal data class Opened(val link: String, val tag: Boolean)

// HTTPS tags can arrive as ordinary app links. Mark the transport outside the private fragment.
internal fun tagLink(link: String, site: String): String? =
    if (appInvite(link, site) != null) link.replace("/play#", "/play?via=nfc#") else null

internal fun fromTag(link: String, site: String): String? {
    val invite = link.replace("/play?via=nfc#", "/play#")
    return invite.takeIf { tagLink(it, site) == link }
}

internal fun canWriteTag(blank: Boolean, writable: Boolean, capacity: Int, bytes: Int) =
    blank && writable && bytes in 1..capacity

private fun cardLine(text: String) = text.takeUnless {
    it.isBlank() || "isaidduck-nearby:" in it.lowercase() || "/play" in it.lowercase() ||
        Regex("[a-zA-Z0-9_-]{22}|(?:[0-9]\\s*){6}").containsMatchIn(it)
}

internal fun finishedLine(view: View) = (view as? View.Finished)?.text?.let(::cardLine)
internal fun nearbyLine(phase: DeskPhase, words: String) = if (phase == DeskPhase.CLOSED) cardLine(words) else null
