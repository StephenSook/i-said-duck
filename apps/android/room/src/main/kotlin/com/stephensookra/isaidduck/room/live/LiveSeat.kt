package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import com.stephensookra.isaidduck.room.View as SoloView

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

val View.waitingForRoom: Boolean
    get() = when (this) {
        is View.Lobby, View.Waiting -> true
        is View.Drawing -> mine != null && myReason != null
        is View.Guessing -> myGuess != null
        is View.Revealed, is View.Finished -> false
    }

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
    val coachPage: CoachPage? = null,
    val sending: Boolean = false,
) {
    val held get() = pending != null && status != Status.Online

    fun display(content: Floor): View? {
        if (view !is View.Finished) return view
        var team = view.line
        var personal = view.mine.takeUnless { view.card.newPlan }
        var feelLine = view.feelLine
        if (finishedRound != null) {
            val facts = finishedRound.details(content)
            feelLine = facts.feelLine
            val habit = finishedRound.habit
            val changedSeat = facts.result == GoalResult.Met && finishedRound.reading.arrivals.isNotEmpty() &&
                view.card.assignedSeat?.let { it !in facts.clears } == true
            // The room already includes any correction the coach made.
            if (finishedRound.coachReading == null && habit != null && habit.id != "teapots-courtyard-defence-turret" &&
                (view.card.newPlan || changedSeat || facts.result == GoalResult.Uncertain || facts.reason != null)
            ) {
                team = SoloView.Finished(view.card, habit, facts.result, reason = facts.reason).text(facts.clears)
            }
            if (personal == null && seat != null) {
                personal = view.card.playerLine(seat, finishedRound, content.world, facts)
            }
        }
        return view.copy(line = team, mine = personal?.takeUnless { it == view.line || it == team }, feelLine = feelLine)
    }
}

private fun LastLine.playerLine(seat: Seat, shown: LiveShown, world: World, facts: RevealDetails): String? {
    if (shown.scene.map != world.name || world.places.isEmpty()) return null
    fun place(point: Point) = world.nearestPlace(point).replaceFirst(Regex("^The "), "the ")
    val spot = place(shown.notes.spot.middle)
    val answer = shown.answers.find { it.seat == seat }
    val end = answer?.path?.last()?.let(world::stop)
    return playerLine(seat, spot, end, answer?.hold == true, shown.habit?.state == Habit.State.Dead, facts.calledNotClearing,
        seat in facts.clears, shown.seats.any { it.seat == seat && it.state == "refused" })
}

typealias Cancel = () -> Unit

internal const val MATCH_ENDS = 1_801_695_600_000L
fun mayShow(madeUp: Boolean, now: Long) = madeUp || now < MATCH_ENDS

private fun View.includesMatch() = when (this) {
    is View.Drawing -> !round.scene.madeUp
    is View.Guessing -> !round.scene.madeUp
    is View.Revealed -> listOfNotNull(now, before, control).any { !it.scene.madeUp }
    else -> false
}

/** One caller thread. The line and timer both call back on it, after returning. */
class LiveSeat(
    private val code: String,
    private val after: (Long, () -> Unit) -> Cancel,
    private val dial: (Events) -> Line,
    initial: SeatState = SeatState(),
    private val finish: (SeatState) -> SeatState = { it },
    private val changed: (SeatState) -> Unit = {},
    private val now: () -> Long = System::currentTimeMillis,
    coachToken: String? = null,
    private val packedMaps: Set<String> = emptySet(),
    match: Boolean = false,
) {
    private val coaching = coachToken != null
    var state = if (coaching) SeatState(token = coachToken) else initial
        private set(value) {
            field = value
            changed(value)
        }
    private var missed = false
    private var tries = 0
    private var lockSends = if (initial.pending is ClientMsg.Lock) 1 else 0
    private var current: Attempt? = null
    private var retry: Cancel? = null

    // The socket can stop before the screen does, including on the final card.
    var hasMatch = match || initial.view?.includesMatch() == true
        private set
    private var cutoff: Cancel? = null
    val matchEnded get() = hasMatch && !mayShow(false, now())
    val matchTimeLeft get() = if (hasMatch) MATCH_ENDS - now() else Long.MAX_VALUE

    fun checkTime() {
        cutoff?.invoke()
        cutoff = null
        if (!hasMatch || state.status == Status.Closed) return
        val time = now()
        if (!mayShow(false, time)) end(Status.Closed)
        else cutoff = after(minOf(60_000L, MATCH_ENDS - time), ::checkTime)
    }

    fun rejoin() {
        if (!state.canRejoin) return
        missed = false
        state = state.copy(status = Status.Joining, fault = null, canRejoin = false)
        start()
    }

    fun start() {
        checkTime()
        if (state.status == Status.Closed || state.status == Status.Finished) return
        if (coaching && state.status == Status.Online) state = state.copy(status = Status.Joining, sending = false)
        disconnect()
        val attempt = Attempt()
        current = attempt
        attempt.line = dial(attempt)
        attempt.expectAnswer()
    }

    fun close() {
        cutoff?.invoke()
        cutoff = null
        disconnect()
    }

    private fun disconnect() {
        retry?.invoke()
        retry = null
        val old = current
        current = null
        old?.stop()
    }

    fun command(action: CoachAction) {
        if (!coaching || state.status != Status.Online || state.sending || current == null) return
        checkTime()
        if (!action.fits(state, now())) return
        state = state.copy(sending = true, fault = null)
        current?.say(action.text())
    }

    // Each player step needs the previous answer first. Keep one action until the room confirms it.
    fun submit(action: ClientMsg) {
        if (coaching) return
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
            disconnect()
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
                disconnect()
                val fault = ServerMsg.Refused("room", "Could not read the room.", "Join again.")
                state = state.copy(status = Status.Failed, fault = fault, canRejoin = true)
            } else {
                // A new connection gets a fresh view. Another hello on this one only confirms the key.
                missed = true
                state = state.copy(status = Status.Retrying, fault = null)
                start()
            }
        }

        override fun message(text: String) {
            if (current !== this) return
            if (text == "pong") {
                if (state.status == Status.Online && state.pending == null && !state.sending) answered()
                return
            }
            val response = if (!coaching) serverMsg(text, ::unreadable) else {
                when (val reply = coachReply(text) ?: return unreadable()) {
                    is CoachReply.Welcome -> {
                        if (welcomed || reply.token != state.token) return unreadable()
                        answered()
                        welcomed = true
                        tries = 0
                        expectAnswer()
                        pingLater()
                        return
                    }
                    is CoachReply.Private -> {
                        if (!welcomed) return
                        if (reply.page.includesMatch(packedMaps)) hasMatch = true
                        checkTime()
                        if (current !== this) return
                        answered()
                        missed = false
                        if (reply.page is CoachPage.Waiting) reply.page.openAfter(state.coachPage, now())
                        state = state.copy(status = Status.Online, coachPage = reply.page, view = null,
                            sending = false, fault = state.fault.takeIf { state.status == Status.Online })
                        return
                    }
                    is CoachReply.Shared -> reply.message
                }
            }
            when (val msg = response ?: return) {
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
                    } else state.copy(fault = msg, pending = null, sending = false)
                }
                is ServerMsg.Page -> {
                    val page = msg.view
                    if (!welcomed || (page is View.Drawing && page.mine != null && page.mine.seat != state.seat)) return
                    if (page.includesMatch()) hasMatch = true
                    checkTime()
                    if (current !== this) return
                    missed = false
                    answered()
                    val greeting = state.status != Status.Online
                    if (page is View.Finished) {
                        // A finish received on reconnect could belong to another round.
                        val shown = if (greeting) null else (state.view as? View.Revealed)?.now
                        val fault = if (state.pending is ClientMsg.Lock) {
                            ServerMsg.Refused("phase", "We could not confirm your arrow.", "Ask the coach if it counted.")
                        } else null
                        disconnect()
                        state = finish(SeatState(Status.Finished, state.seat, view = page, fault = fault, finishedRound = shown))
                        return
                    }
                    val action = state.pending
                    val old = state.view
                    val changedScene = old is View.Drawing && page is View.Drawing && old.round.scene != page.round.scene
                    val pending = action?.takeIf {
                        !changedScene && it.fits(page) && (it !is ClientMsg.Lock || (greeting && lockSends < 2))
                    }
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
                    state = state.copy(view = page, status = Status.Online, pending = pending, fault = fault, guess = guess,
                        coachPage = null, sending = false)
                    if (greeting && pending != null) send(pending)
                }
            }
        }
    }
}
