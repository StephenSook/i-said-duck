import Foundation

/// The caller supplies monotonic seconds, runs effects in order and calls tick at wakeAt.
/// A new line must get both a welcome and a view before a waiting action can leave.
public struct LiveSeat: Sendable {
    public enum Status: Sendable { case paused, joining, retrying, online, stopped, finished }
    public enum Event: Sendable {
        case start, opened, tick, pong, pause, unreadable, rejoin
        case lost(Int), message(ServerMsg), submit(ClientMsg)
    }
    public enum Effect: Equatable, Sendable {
        case connect, disconnect, ping, save(String), forget, send(ClientMsg)
    }

    public private(set) var status = Status.paused
    public private(set) var seat: Seat?
    public private(set) var view: ServerMsg.View?
    private var finishedRound: LiveShown?
    public private(set) var fault: Refusal?
    public var waiting: Bool { pending != nil && status == .online }
    public var held: Bool { pending != nil && status != .online }
    public var wakeAt: Double? { [deadline, pingAt, retryAt].compactMap { $0 }.min() }

    private let code: String
    private var token: String?
    public private(set) var canRejoin = false
    private var missed = false
    private var welcomed = false
    private var tries = 0
    private var deadline: Double?
    private var pingAt: Double?
    private var retryAt: Double?
    // A player can do only one thing at a time. The next step needs the room's reply.
    private var pending: ClientMsg?
    // The view consumes pending before SavedPlay sees the transition.
    private(set) var pendingLockRound: String?
    private var lockSends = 0

    public init(code: String, token: String? = nil) {
        self.code = code
        self.token = token
    }

    public static func frame(_ text: String) -> Event? {
        if text == "pong" { return .pong }
        let bytes = Data(text.utf8)
        do { return .message(try JSONDecoder().decode(ServerMsg.self, from: bytes)) }
        catch {
            struct Header: Decodable { let type: String }
            if let header = try? JSONDecoder().decode(Header.self, from: bytes),
               !header.type.isEmpty, !["welcome", "refused", "view"].contains(header.type) { return nil }
            return .unreadable
        }
    }

    public func display(in content: Content) -> ServerMsg.View? {
        guard case .finished(_, let card, let mine) = view, let shown = finishedRound,
              let habit = shown.habit, let seat else { return view }
        let plan = LastLine(who: card.who, withWhat: card.withWhat, when: card.when, skipIf: card.skipIf, leftOpen: card.leftOpen)
        let facts = shown.reveal(in: content)
        let shared = Card(line: plan, habit: habit, result: facts.result, reason: facts.reason)
        let personal = mine ?? shared.playerLine(seat, shown: shown, world: content.world, called: facts.calledNotClearing)
        let clears = shown.reading.arrivals.isEmpty ? nil : facts.clears
        return .finished(shared.text(clears: clears), card, personal)
    }

    public mutating func step(_ event: Event, at now: Double) -> [Effect] {
        if case .rejoin = event, canRejoin {
            missed = false
            canRejoin = false
            fault = nil
            return connect(now)
        }
        guard status != .stopped && status != .finished else { return [] }
        switch event {
        case .rejoin: return []
        case .unreadable:
            guard status == .joining || status == .online else { return [] }
            guard missed else { missed = true; return [] }
            canRejoin = true
            clearLine()
            status = .stopped
            fault = Refusal(field: "room", why: "Could not read the room.", fix: "Join again.")
            return [.disconnect]
        case .start:
            guard status == .paused else { return [] }
            return connect(now)
        case .pause:
            clearLine()
            status = .paused
            return [.disconnect]
        case .tick:
            if let retryAt, now >= retryAt { return connect(now) }
            if let deadline, now >= deadline { return lost(0, now) }
            if let pingAt, now >= pingAt {
                self.pingAt = now + 15
                if deadline == nil { deadline = now + 5 }
                return [.ping]
            }
        case .opened:
            guard status == .joining, !welcomed else { return [] }
            return [.send(token.map(ClientMsg.key) ?? .seat(code))]
        case .pong:
            if status == .online && !waiting { deadline = nil }
        case .lost(let code):
            guard status == .joining || status == .online else { return [] }
            return lost(code, now)
        case .submit(let action):
            guard seat != nil else { return [] }
            if let pending {
                guard held, case .lock(let old, _) = pending, case .lock(let new, _) = action, old == new else { return [] }
            }
            fault = nil
            pending = action
            lockSends = 0
            if status != .online { return [] }
            if case .lock = action { lockSends = 1 }
            if deadline == nil { deadline = now + 5 }
            return [.send(action)]
        case .message(let message):
            guard status == .joining || status == .online else { return [] }
            switch message {
            case .otherRole:
                return stop(Refusal(field: "seatCode", why: "That code is not for a player.", fix: "Ask for a player link."))
            case .welcome(let role, let key):
                guard !welcomed, seat == nil || seat == role, !key.isEmpty else { return [] }
                seat = role
                token = key
                welcomed = true
                tries = 0
                deadline = now + 5
                pingAt = now + 15
                // This hello is a receipt. The room sends its first view, then no separate reply.
                return [.save(key), .send(.key(key))]
            case .refused(let reply):
                missed = false
                let echoed = [reply.field, reply.why, reply.fix].contains { $0.contains(code) }
                let refusal = echoed ? Refusal(field: "seatCode", why: "This invite did not work.", fix: "Ask for a new link.") : reply
                if !welcomed { return stop(refusal, forget: refusal.field == "token") }
                fault = refusal
                pending = nil
                deadline = nil
            case .view(let next):
                guard welcomed else { return [] }
                if case .drawing(let round, let mine?, _) = next,
                   mine.seat != seat || mine.roundId != round.round.id { return [] }
                missed = false
                let greeting = status == .joining
                if greeting { fault = nil }
                // The finish has no round ID. A reconnect could have missed a new round.
                if !greeting, case .finished = next, case .revealed(let shown, _, _) = view {
                    finishedRound = shown
                }
                status = .online
                view = next
                deadline = nil
                let action = pending
                if case .lock(let round, _) = action { pendingLockRound = round }
                else { pendingLockRound = nil }
                pending = nil
                if case .finished = next {
                    clearLine()
                    status = .finished
                    token = nil
                    return [.forget, .disconnect]
                }
                if greeting, let action {
                    // A drop can hide the reply to a successful lock or reason.
                    if case .lock(let id, _) = action {
                        guard case .drawing(let current, nil, _) = next, id == current.round.id, lockSends < 2 else { return [] }
                        lockSends += 1
                    }
                    if case .reason(let id, _) = action, case .drawing(let current, _, .some) = next,
                       id == current.round.id { return [] }
                    pending = action
                    deadline = now + 5
                    return [.send(action)]
                }
            }
        }
        return []
    }

    private mutating func connect(_ now: Double) -> [Effect] {
        retryAt = nil
        deadline = now + 5
        status = .joining
        return [.connect]
    }

    private mutating func clearLine() {
        deadline = nil
        pingAt = nil
        retryAt = nil
        welcomed = false
    }

    private mutating func lost(_ code: Int, _ now: Double) -> [Effect] {
        if code == 4004 {
            return stop(Refusal(field: "room", why: "This room has closed.", fix: "Ask for a new link."), forget: true)
        }
        if code == 4009 && welcomed {
            return stop(Refusal(field: "room", why: "This seat is open on another device.", fix: "Play there."))
        }
        clearLine()
        tries += 1
        if seat == nil && tries >= 6 {
            return stop(Refusal(field: "room", why: "The room did not answer.", fix: "Check your connection and try again."))
        }
        status = .retrying
        retryAt = now + [1.0, 2, 4, 8, 10][min(tries - 1, 4)]
        return [.disconnect]
    }

    private mutating func stop(_ reason: Refusal, forget: Bool = false) -> [Effect] {
        clearLine()
        status = .stopped
        pending = nil
        fault = reason
        if forget { token = nil }
        return forget ? [.forget, .disconnect] : [.disconnect]
    }
}

private extension Card {
    func playerLine(_ seat: Seat, shown: LiveShown, world: World, called: Seat?) -> String? {
        guard shown.map == world.name, !world.places.isEmpty else { return nil }
        func place(_ point: Point) -> String {
            let name = world.nearestPlace(to: point)
            return name.hasPrefix("The ") ? "the " + name.dropFirst(4) : name
        }
        let spot = place(shown.round.notes.middle)
        let draft = shown.answers.first { $0.seat == seat }?.draft
        let end = draft?.path.last.map(place)
        let there = draft?.hold == false && end == spot
        let go: String
        if draft?.hold == true { go = "Stay where you start, as you chose." }
        else if let end { go = "Go to \(end), as you drew it." }
        else if shown.seats.contains(where: { $0.seat == seat && $0.state == "refused" }) { go = "Your arrow was refused." }
        else { go = "You did not draw this one." }
        if habit.state == .dead {
            return there ? "You drew \(spot). Skip that check unless you see it." : "Skip the check at \(spot) unless you see it. \(go)"
        }
        if line.leftOpen { return "Nobody has the job at \(spot) yet. \(go)" }
        guard let assigned = line.assignedSeat else { return "Ask the coach who checks \(spot)." }
        if assigned == seat { return "This is your job. Check \(spot) with \(line.withWhat), \(line.when). Skip it if \(line.skipIf)." }
        if there { return handOff(spot) }
        if shown.reading.arrivals.contains(where: { $0.seat == seat && $0.cleared == true }) { return handOff(spot, go: go) }
        let same = called == seat ? "" : "No change for you. "
        return "\(same)\(go) \(line.who) checks \(spot)."
    }
}
