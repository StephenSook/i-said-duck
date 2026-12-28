package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.View.Finished as Card

interface Line {
    fun send(text: String): Boolean
    fun close()
}

interface Events {
    fun open()
    fun message(text: String)
    fun lost(code: Int = 0)
}

enum class Status { Joining, Online, Retrying, Closed, Elsewhere, Failed, Finished }

data class SeatState(
    val status: Status = Status.Joining,
    val seat: Seat? = null,
    val token: String? = null,
    val view: View? = null,
    val pending: ClientMsg? = null,
    val fault: ServerMsg.Refused? = null,
    val guess: ClientMsg.Guess? = null,
    val canRejoin: Boolean = false,
    val finishedRound: LiveShown? = null,
) {
    val held get() = pending != null && status != Status.Online

    fun display(content: Content): View? {
        val shown = finishedRound ?: return view
        val habit = shown.habit ?: return view
        if (view !is View.Finished || seat == null) return view
        val facts = shown.details(content)
        val shared = Card(view.card, habit, facts.result, reason = facts.reason)
        val mine = view.mine ?: shared.playerLine(seat, shown, content.world, facts.calledNotClearing)
        val clears = facts.clears.takeIf { shown.reading.arrivals.isNotEmpty() }
        return view.copy(line = shared.text(clears), mine = mine)
    }
}

private fun Card.playerLine(seat: Seat, shown: LiveShown, world: World, called: Seat?): String? {
    if (shown.scene.map != world.name || world.places.isEmpty()) return null
    fun place(point: Point) = world.nearestPlace(point).replaceFirst(Regex("^The "), "the ")
    val spot = place(shown.notes.spot.middle)
    val answer = shown.answers.find { it.seat == seat }
    val end = answer?.path?.last()?.let(::place)
    val there = answer?.hold == false && end == spot
    val go = when {
        shown.seats.any { it.seat == seat && it.state == "refused" } -> "Your arrow was refused."
        answer == null -> "You did not draw this one."
        answer.hold -> "Stay where you start, as you chose."
        else -> "Go to $end, as you drew it."
    }
    val same = if (called == seat) "" else "No change for you. "
    return when {
        habit.state == Habit.State.Dead && there -> "You drew $spot. Skip that check unless you see it."
        habit.state == Habit.State.Dead -> "Skip the check at $spot unless you see it. $go"
        line.leftOpen -> "Nobody has the job at $spot yet. $go"
        line.assignedSeat == seat -> "This is your job. Check $spot with ${line.withWhat}, ${line.`when`}. Skip it if ${line.skipIf}."
        line.assignedSeat == null -> "Ask the coach who checks $spot."
        there -> handOff(spot)
        shown.reading.arrivals.any { it.seat == seat && it.cleared } -> handOff(spot, go)
        else -> "$same$go ${line.who} checks $spot."
    }
}

typealias Cancel = () -> Unit

/** One caller thread. The line and timer both call back on it, after returning. */
class LiveSeat(
    private val code: String,
    private val after: (Long, () -> Unit) -> Cancel,
    private val dial: (Events) -> Line,
    initial: SeatState = SeatState(),
    private val changed: (SeatState) -> Unit = {},
) {
    var state = initial
        private set(value) {
            field = value
            changed(value)
        }
    private var missed = false
    private var tries = 0
    private var lockSends = if (initial.pending is ClientMsg.Lock) 1 else 0
    private var current: Attempt? = null
    private var retry: Cancel? = null

    fun rejoin() {
        if (!state.canRejoin) return
        missed = false
        state = state.copy(status = Status.Joining, fault = null, canRejoin = false)
        start()
    }

    fun start() {
        close()
        val attempt = Attempt()
        current = attempt
        attempt.line = dial(attempt)
        attempt.expectAnswer()
    }

    fun close() {
        retry?.invoke()
        retry = null
        val old = current
        current = null
        old?.stop()
    }

    // Each player step needs the previous answer first. Keep one action until the room confirms it.
    fun submit(action: ClientMsg) {
        val replace = state.held && state.pending is ClientMsg.Lock && action is ClientMsg.Lock
        if ((state.pending != null && !replace) || !action.fits(state.view)) return
        lockSends = 0
        state = state.copy(pending = action, fault = null)
        if (state.status == Status.Online) current?.send(action)
    }

    private fun ClientMsg.fits(view: View?) = when (this) {
        is ClientMsg.Lock -> view is View.Drawing && view.round.id == roundId && view.mine == null
        is ClientMsg.Say -> view is View.Drawing && view.round.id == roundId && view.mine != null && view.myReason == null
        is ClientMsg.Guess -> view is View.Guessing && view.round.id == roundId && view.aboutSeat == aboutSeat && view.myGuess == null
        is ClientMsg.Skip -> view is View.Guessing && view.round.id == roundId && view.myGuess == null
        is ClientMsg.Hello -> false
    }

    private fun end(status: Status, fault: ServerMsg.Refused? = null) {
        close()
        state = SeatState(status, state.seat, fault = fault)
    }

    private inner class Attempt : Events {
        lateinit var line: Line
        private var silence: Cancel? = null
        private var ping: Cancel? = null
        private var welcomed = false

        fun stop() {
            silence?.invoke()
            ping?.invoke()
            line.close()
        }

        fun expectAnswer() {
            if (silence == null) silence = after(5000) { lost() }
        }

        private fun answered() {
            silence?.invoke()
            silence = null
        }

        fun say(text: String): Boolean {
            if (!line.send(text)) {
                lost()
                return false
            }
            expectAnswer()
            return true
        }

        fun send(action: ClientMsg) {
            if (say(action.text()) && action is ClientMsg.Lock) lockSends++
        }

        private fun pingLater() {
            ping = after(15000) {
                if (current === this) {
                    pingLater()
                    say("ping")
                }
            }
        }

        override fun open() {
            if (current !== this) return
            val key = state.token
            say((if (key == null) ClientMsg.Hello(seatCode = code) else ClientMsg.Hello(token = key)).text())
        }

        override fun lost(code: Int) {
            if (current !== this) return
            close()
            when {
                code == 4004 -> end(Status.Closed)
                code == 4009 -> end(Status.Elsewhere)
                ++tries >= 6 && state.token == null -> end(Status.Failed)
                else -> {
                    state = state.copy(status = Status.Retrying, fault = null)
                    retry = after(listOf(1000L, 2000L, 4000L, 8000L, 10000L)[minOf(tries - 1, 4)], ::start)
                }
            }
        }

        private fun unreadable() {
            if (missed) {
                close()
                val fault = ServerMsg.Refused("room", "Could not read the room.", "Join again.")
                state = state.copy(status = Status.Failed, fault = fault, canRejoin = true)
            }
            missed = true
        }

        override fun message(text: String) {
            if (current !== this) return
            if (text == "pong") {
                if (state.status == Status.Online && state.pending == null) answered()
                return
            }
            when (val msg = serverMsg(text, ::unreadable) ?: return) {
                is ServerMsg.Welcome -> {
                    if (welcomed || (state.seat != null && state.seat != msg.role)) return
                    answered()
                    welcomed = true
                    tries = 0
                    state = state.copy(token = msg.token, seat = msg.role)
                    // This receipt spends the code. The server sends no reply to it.
                    if (!line.send(ClientMsg.Hello(token = msg.token).text())) return lost()
                    expectAnswer()
                    pingLater()
                }
                is ServerMsg.Refused -> {
                    missed = false
                    answered()
                    if (!welcomed) return end(Status.Failed, msg)
                    state = if (msg.field == "scene.madeUp") {
                        state.copy(view = null, pending = null, guess = null, fault = msg)
                    } else state.copy(fault = msg, pending = null)
                }
                is ServerMsg.Page -> {
                    val page = msg.view
                    if (!welcomed || (page is View.Drawing && page.mine != null && page.mine.seat != state.seat)) return
                    missed = false
                    answered()
                    val greeting = state.status != Status.Online
                    if (page is View.Finished) {
                        // A finish received on reconnect could belong to another round.
                        val shown = if (greeting) null else (state.view as? View.Revealed)?.now
                        close()
                        state = SeatState(Status.Finished, state.seat, view = page, finishedRound = shown)
                        return
                    }
                    val action = state.pending
                    val pending = action?.takeIf { it.fits(page) && (it !is ClientMsg.Lock || (greeting && lockSends < 2)) }
                    val fault = when {
                        page is View.Drawing && (action is ClientMsg.Lock && action.roundId != page.round.id ||
                            action is ClientMsg.Say && action.roundId != page.round.id) ->
                            ServerMsg.Refused("roundId", "The words changed.", "Read the new words and draw again.")
                        (action is ClientMsg.Lock || action is ClientMsg.Say) && page !is View.Drawing && page !is View.Guessing ->
                            ServerMsg.Refused("phase", "The round moved on.", "Check the reveal for your answer.")
                        greeting || page != state.view -> null
                        else -> state.fault
                    }
                    // The reveal contains only answers. Carry the room's confirmation in memory for this round.
                    val guess = when (page) {
                        is View.Guessing -> page.myGuess?.takeIf { it.path.isNotEmpty() }?.let {
                            ClientMsg.Guess(page.round.id, page.aboutSeat, it)
                        }
                        is View.Revealed -> state.guess?.takeIf { it.roundId == page.now.id }
                        else -> null
                    }
                    state = state.copy(view = page, status = Status.Online, pending = pending, fault = fault, guess = guess)
                    if (greeting && pending != null) send(pending)
                }
            }
        }
    }
}
