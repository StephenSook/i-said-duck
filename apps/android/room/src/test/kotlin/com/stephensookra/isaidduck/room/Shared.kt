package com.stephensookra.isaidduck.room

import java.io.File
import kotlin.test.assertIs
import kotlin.test.fail

// These tests read the same files the website reads. There is no copy to drift.
val repo = File(System.getProperty("repo"))

fun shared(name: String) = repo.resolve(if (name == "constants.json") "contracts/$name" else "content/made-up/$name").readText()
val madeUp = Content.read(::shared)

val goals = listOf(Goal.OneClears)
fun seat(number: Int) = Seat(number)

/** Sends a message that must be taken. */
fun Room.after(role: Role, msg: ClientMsg): Room = when (val step = apply(role, msg)) {
    is Step.Done -> step.room
    is Step.Refused -> fail("${step.field}: ${step.why}")
}

/** Sends a message that must be refused, and says about what. */
fun Room.refusal(role: Role, msg: ClientMsg): Step.Refused = assertIs(apply(role, msg))

fun Room.sealed(wording: String = "Somebody clear it.") = after(Role.Coach, ClientMsg.Seal(roundId, wording, goals))
val Room.drawing get() = assertIs<View.Drawing>(viewFor(Role.Player(seat(1)))).round
val Room.revealed get() = assertIs<View.Revealed>(viewFor(Role.Coach))

/** The stored walk to a named place, ready to lock. */
fun walk(scene: PublicScene, seat: Seat, place: String, leaveAt: Double = 0.0, stamp: Stamp? = null) =
    Draft(madeUp.places.getValue(scene.id).first { it.name == place }.routeFrom.getValue(seat), leaveAt, stamp)

fun Room.lock(number: Int, place: String = "Long gate", leaveAt: Double = 0.0, stamp: Stamp? = null) =
    after(Role.Player(seat(number)), ClientMsg.Lock(roundId, walk(drawing.scene, seat(number), place, leaveAt, stamp)))

fun Room.allLocked(place: String = "Long gate") = (1..5).fold(this) { room, number -> room.lock(number, place) }
fun Room.shown() = after(Role.Coach, ClientMsg.Reveal(roundId))
