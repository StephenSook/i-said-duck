// The three ways into a room with no server, and the way to forget one. Use these, and not the initialisers: they bring the phone's own system tools.
// Every step gives a new state. Show what it says, and send everything in `send`, in order.

/// A new room on the coach's device, with a new key and new seat codes.
public func newCoachRoom() throws -> CoachRoom { try CoachRoom(tools: SystemTools()) }

/// Joins with the text of the scanned code. The phone makes a new key for this room in its keychain, and sends nothing yet.
public func joinRoom(invite: String, store: RoomStore) throws -> PhoneRoom { try PhoneRoom(invite: invite, tools: SystemTools(), store: store) }

/// Back into a room after the app was closed. `state` is the last text `store` was given, and `invite` is the code it must be for.
public func comeBack(invite: String, state: String, store: RoomStore) throws -> PhoneRoom {
    try PhoneRoom.comeBack(invite: invite, state: state, tools: SystemTools(), store: store)
}

/// For a room that cannot come back, and that no object on this phone has open. Clears `store` and forgets the key, so the phone can join again.
public func forgetRoom(invite: String, store: RoomStore) throws { try forgetRoom(invite: invite, tools: SystemTools(), store: store) }
