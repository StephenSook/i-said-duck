// The two ways into a room with no server. Use these, and not the initialisers: they bring the phone's own system tools.
// Every step gives a new state. Show what it says, and send everything in `send`, in order.

/// A new room on the coach's device, with a new key and new seat codes.
public func newCoachRoom() throws -> CoachRoom { try CoachRoom(tools: SystemTools()) }

/// Joins with the text of the scanned code. The phone makes a new key for this room, and sends nothing yet.
public func joinRoom(invite: String) throws -> PhoneRoom { try PhoneRoom(invite: invite, tools: SystemTools()) }
