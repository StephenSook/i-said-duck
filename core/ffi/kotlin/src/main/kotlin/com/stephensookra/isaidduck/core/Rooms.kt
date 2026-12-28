package com.stephensookra.isaidduck.core

// The three ways into a room with no server, and the way to forget one. Use these, and not the constructors: they bring the phone's own system tools.
// Every step gives a new state. Show what it says, and send everything in `send`, in order.

/** A new room on the coach's device, with a new key and new seat codes. */
@Throws(DuckException::class)
fun newCoachRoom(): CoachRoom = CoachRoom(SystemTools)

/** Joins with the text of the scanned code. The phone makes a new key for this room in its key store, and sends nothing yet. */
@Throws(DuckException::class)
fun joinRoom(invite: String, store: RoomStore): PhoneRoom = PhoneRoom(invite, SystemTools, store)

/** Back into a room after the app was closed. `state` is the last text `store` was given, and `invite` is the code it must be for. */
@Throws(DuckException::class)
fun comeBack(invite: String, state: String, store: RoomStore): PhoneRoom = PhoneRoom.comeBack(invite, state, SystemTools, store)

/** For a room that cannot come back, and that no object on this phone has open. Clears `store` and forgets the key, so the phone can join again. */
@Throws(DuckException::class)
fun forgetRoom(invite: String, store: RoomStore) = forgetRoom(invite, SystemTools, store)
