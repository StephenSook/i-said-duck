package com.stephensookra.isaidduck

import com.stephensookra.isaidduck.nearby.DeskPhase
import com.stephensookra.isaidduck.nearby.NearbyCard
import com.stephensookra.isaidduck.nearby.PlayerView
import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.live.appInvite

internal data class Locks(val locked: Int, val total: Int) {
    override fun toString() = "$locked of $total locked"
}

// This is the entire list of facts the second display can receive. Never pass a room view or notes.
internal sealed interface BigPage {
    data class Waiting(val sentence: String?) : BigPage {
        val status get() = "Getting the answers. Waiting for the others."
    }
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
        add("Somebody clear the $tool right away.")
        for (seat in Seat.all) add("Seat ${seat.number}, clear the $tool before we go in.")
    }
}

private fun publicCall(words: String) = words.takeIf { words in publicCalls }

internal fun waitingPage(view: View.CoachWaiting) =
    BigPage.Waiting(publicCall(view.round.wording))

internal fun waitingPage(phase: DeskPhase, words: String?) =
    if (phase == DeskPhase.DRAWING || phase == DeskPhase.OPENING)
        BigPage.Waiting(words?.let(::publicCall))
    else null

internal fun inkPoint(pen: Boolean, x: Float, y: Float, width: Int, height: Int): Point? {
    if (!pen || width <= 0 || height <= 0) return null
    return Point((x.toDouble() / width).coerceIn(0.0, 1.0), (y.toDouble() / height).coerceIn(0.0, 1.0))
}

/** What a coach says in a call. Without these a phone writes "rent" for "turret". */
internal val gameWords = listOf(
    "turret", "trapwire", "alarm box", "alarmbot", "nanoswarm", "lockdown", "cyber cage",
    "spycam", "sonic sensor", "barrier mesh", "gravnet", "trademark", "rendezvous", "chokehold",
    "shear", "steel garden", "razorvine", "sage wall", "slow orb", "smoke", "flash",
    "molly", "drone", "recon", "Operator", "spike", "site", "mid",
    "main", "heaven", "hell", "long", "short", "lurk", "entry",
    "trade", "rotate", "retake", "post plant", "clear the turret", "clear the trapwire", "before we go in",
    "right away",
)

internal fun canDictate(sdk: Int, local: Boolean) = sdk >= 31 && local

internal fun dictated(start: String, current: String, words: String?) =
    words?.trim()?.lines()?.joinToString(" ")?.takeIf { start == current && it.isNotBlank() }

internal data class RoomProgress(
    val locks: Locks? = null, val opened: Boolean = false, val drawing: String? = null,
    val timeLeft: Long = Long.MAX_VALUE,
)

internal fun PlayerView.progress(): RoomProgress? {
    if (card != null || stopped || savedConflict) return null
    val phone = room
    val drawing = if (seat != null && digitsConfirmed && !closed && phone != null &&
        !phone.locked && phone.seats == null && phone.missing == null
    ) nearbyRound(phone.roundJson)?.id else null
    return RoomProgress(opened = digitsConfirmed && shown && phone?.seats != null, drawing = drawing)
}

internal class RoomNotices {
    var enabled = false
    private var seen = false
    private val rounds = mutableSetOf<String>()
    private var showing: String? = null
    val body get() = if (showing != null) "Draw your arrow." else null
    var text: String? = null
        private set

    fun changed(room: RoomProgress?, background: Boolean): Boolean {
        val previous = showing
        val drawing = room?.drawing
        val fresh = drawing != null && rounds.add(drawing)
        showing = drawing?.takeIf { enabled && background && (fresh || it == previous) }
        val next = message(room, background)
        if (next == text && previous == showing) return false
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
        if (room.drawing != null) return if (showing != null) "A new round is ready" else null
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
internal fun nearbyLine(card: NearbyCard?) = card?.text?.let(::cardLine)

internal enum class PracticeStart { Start, Confirm, Room }

internal fun practiceStart(roomOpen: Boolean, finished: Boolean, fresh: Boolean) = when {
    roomOpen -> PracticeStart.Room
    finished || fresh -> PracticeStart.Start
    else -> PracticeStart.Confirm
}

internal const val WIDGET_PRACTICE_ACTION = "com.stephensookra.isaidduck.action.PRACTICE"

internal fun widgetPracticeTap(action: String?, token: String?) =
    token != null && token.isNotBlank() && action == "$WIDGET_PRACTICE_ACTION.$token"
