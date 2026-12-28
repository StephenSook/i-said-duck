package com.stephensookra.isaidduck.core

// How to join, lock and open. Copy this. RoundTest plays whole rounds with these two classes, so it cannot go stale.
// Call everything on one thread. `send` is the app's own Bluetooth code. It may not call back in before it returns.

/** One player's phone. */
class Player(invite: String, private val send: (String) -> Unit, private val show: (PhoneState) -> Unit) {
    private val room = joinRoom(invite) // the text of the scanned code

    // Join. Call it each time the line to the coach's device is up, also after a drop.
    fun lineIsUp() = then(room.connected())
    fun lineSays(text: String) = then(room.got(text))

    // The player compares `digits` on the screen with the ones read aloud, and taps "They match".
    fun digitsMatch() = then(room.sameDigits())

    // Lock. If `fault` says something, the arrow is not locked and the player draws again.
    fun lock(draftJson: String) = then(room.lock(draftJson))
    fun because(reasonJson: String) = then(room.reason(reasonJson))

    // Open. There is nothing to call: the arrow leaves by itself once enough phones signed the same list.
    // Only when `missing` names seats, show them, and let the player tap.
    fun everySecond() = then(room.tick())
    fun openAnyway() = then(room.openAnyway())

    private fun then(state: PhoneState) {
        state.send.forEach(send)
        show(state)
    }
}

/** The coach's device. A line is one connection, and each new one gets a new number. */
class CoachDesk(private val send: (Long, String) -> Unit, private val show: (CoachState) -> Unit) {
    private val room = newCoachRoom()
    val invites: List<String> = room.invites() // one code for each seat, seat 1 first

    fun lineSays(line: Long, text: String) = then(room.got(line, text))
    fun lineIsGone(line: Long) = then(room.lost(line))
    fun closeJoining() = then(room.closeJoining())
    fun startRound(roundJson: String, goalsJson: String) = then(room.startRound(roundJson, goalsJson))
    fun closeRound() = then(room.closeRound())
    fun goOn() = then(room.goOn())

    private fun then(state: CoachState) {
        state.send.forEach { send(it.line, it.text) }
        show(state)
    }
}
