package com.stephensookra.isaidduck.core

// The two ways into a room with no server. Use these, and not the constructors: they bring the phone's own system tools.
// Every step gives a new state. Show what it says, and send everything in `send`, in order.

/** A new room on the coach's device, with a new key and new seat codes. */
@Throws(DuckException::class)
fun newCoachRoom(): CoachRoom = CoachRoom(SystemTools)

/** Joins with the text of the scanned code. The phone makes a new key for this room, and sends nothing yet. */
@Throws(DuckException::class)
fun joinRoom(invite: String): PhoneRoom = PhoneRoom(invite, SystemTools)
