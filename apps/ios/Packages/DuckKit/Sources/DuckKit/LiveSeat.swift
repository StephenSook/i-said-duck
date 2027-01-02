import Foundation

/// The caller supplies monotonic seconds, runs effects in order and calls tick at wakeAt.
/// A new line must get both a welcome and a view before a waiting action can leave.
public struct LiveSeat: Sendable, CustomStringConvertible {
    public var description: String { "Live seat (\(status))" }

    private static let MATCH_ENDS = 1_801_695_600_000
    public static let matchEnd = Date(timeIntervalSince1970: Double(MATCH_ENDS) / 1000)
    public static func mayShow(madeUp: Bool, at now: Date) -> Bool {
        madeUp || now < matchEnd
    }

    // A finish has no scene. Keep its source even after the last map goes away.
    public private(set) var matchSource: Bool?
    public var hasMatch: Bool { matchSource ?? (status == .finished) }
    public private(set) var matchEnded = false

    public enum Status: Sendable { case paused, joining, retrying, online, stopped, finished }
    public enum Event: Sendable {
        case start, opened, tick, pong, pause, unreadable, rejoin
        case lost(Int), message(ServerMsg), submit(ClientMsg)
        case command(CoachAction), coachWelcome(String)
        case coachView(CoachPage, Set<Seat>?, [CoachPage.Choice]?)
        case newCode(NewCode)
    }
    public enum Effect: Equatable, Sendable {
        case connect, disconnect, ping, save(String), forget, send(ClientMsg), post(CoachAction)
        case replaceCode(NewCode)
    }

    public private(set) var status = Status.paused
    public private(set) var seat: Seat?
    public private(set) var view: ServerMsg.View?
    public private(set) var coachPage: CoachPage?
    public private(set) var coachSeats: Set<Seat>?
    public private(set) var pendingCode: Seat?
    public private(set) var coachHabits: [CoachPage.Choice]?
    public private(set) var coaching = false
    private(set) var finishedRound: LiveShown?
    public struct Guess: Sendable, Equatable {
        let round: String
        public let about: Seat
        public let draft: Draft

        public func spoken(in world: World) -> String {
            guard let end = draft.path.last else { return "" }
            let move = draft.hold ? Sentences.stays.lowercased() : "ends \(world.location(end))"
            return "Your guess for seat \(about.rawValue) \(move). It does not count toward the result."
        }
    }
    private var guess: Guess?
    public var revealGuess: Guess? {
        guard case .revealed(let now, _, _) = view, let guess, guess.round == now.round.id,
              !now.missing.contains(guess.about) else { return nil }
        return guess
    }
    public private(set) var fault: Refusal?
    private var sending = false
    private var asked: CoachAction?
    private var packedMaps: Set<String> = []
    public var waiting: Bool { (pending != nil || sending) && status == .online }
    public var held: Bool { pending != nil && status != .online }
    public var wakeAt: Double? { [deadline, pingAt, retryAt, beats.first].compactMap { $0 }.min() }

    // Only count a transition seen on this line. A first view is a snapshot, even with a saved drawing.
    private var seenReveals: Set<String> = []
    private var beats: [Double] = []
    public var countdown: Int? { beats.isEmpty ? nil : beats.count }

    private mutating func prepareView(_ next: ServerMsg.View, at now: Double) {
        let previous: String?
        if case .waiting(let round, _, _, _, _) = coachPage { previous = round.id }
        else { previous = view?.roundID }
        let sameRound = status == .online && previous == next.roundID
        // A new connection shows the same round again. The lock still failed.
        if !sameRound && (fault != Self.lockFailed || previous != next.roundID) { fault = nil }
        if fault == Self.lockFailed {
            if case .drawing(_, nil, _) = next { return }
            fault = nil
        }
        if case .revealed(let shown, _, _) = next {
            let first = seenReveals.insert(shown.round.id).inserted
            if sameRound && !first { return } // Keep the original beats through a correction.
            beats = sameRound ? [now + 0.6, now + 1.2, now + 1.8] : []
        } else {
            beats = []
        }
    }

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
    private(set) var pending: ClientMsg?
    private var restoredSeat: Seat?
    private(set) var reasonDraft: Draft?
    // The view consumes pending before SavedPlay sees the transition.
    private(set) var pendingLockRound: String?
    private var lockSends = 0
    private static let lockFailed = Refusal(field: "lock", why: "Your arrow did not lock.", fix: "Tap Lock again.")

    public init(code: String, token: String? = nil, match: Bool? = nil) {
        self.code = code
        self.token = token
        matchSource = match
    }

    public init(coachToken: String, hasMatch: Bool = false, packedMaps: Set<String> = []) {
        self.init(code: "", token: coachToken)
        coaching = true
        self.packedMaps = packedMaps
        matchSource = hasMatch
    }

    public func event(_ text: String) -> Event? {
        guard coaching, text != "pong" else { return Self.frame(text) }
        guard text.utf8.count <= 2_000_000 else { return .unreadable }
        let decoder = JSONDecoder()
        decoder.userInfo[.liveSocket] = true
        do { return try decoder.decode(CoachReply.self, from: Data(text.utf8)).event }
        catch { return .unreadable }
    }

    mutating func restoreLock(seat: Seat, round: String, draft: Draft, reason: Reason?) {
        restoredSeat = seat
        reasonDraft = reason == nil ? nil : draft
        pending = reason.map { .reason(round, $0) } ?? .lock(round, draft)
        lockSends = 1
    }

    public static func frame(_ text: String) -> Event? {
        if text == "pong" { return .pong }
        guard text.utf8.count <= 2_000_000 else { return .unreadable }
        let bytes = Data(text.utf8)
        let decoder = JSONDecoder()
        decoder.userInfo[.liveSocket] = true
        do { return .message(try decoder.decode(ServerMsg.self, from: bytes)) }
        catch {
            struct Header: Decodable { let type: String }
            if let header = try? JSONDecoder().decode(Header.self, from: bytes),
               !header.type.isEmpty, !["welcome", "refused", "view"].contains(header.type) { return nil }
            return .unreadable
        }
    }

    // Keep the original reply until the map arrives. A repeated team line differs from a missing line.
    public var visibleView: ServerMsg.View? { finishedRound == nil ? view : display(in: nil) }

    public func display(in content: (any PlayingMap)?) -> ServerMsg.View? {
        guard case .finished(let line, var card, let mine) = view else { return view }
        let plan = card.plan
        var team = line
        var personal = plan.newPlan ? nil : mine
        if let shown = finishedRound, let content {
            let facts = shown.reveal(in: content)
            card.feelLine = facts.feelLine
            card.doneMeans = facts.doneMeans(in: content.world, habitID: shown.habit?.id ?? shown.round.notes.habitId, plan: plan)
            let changedSeat = facts.result == .met && !shown.reading.arrivals.isEmpty &&
                plan.assignedSeat.map { !facts.clears.contains($0) } == true
            // The room already includes any correction the coach made.
            if shown.coachReading == nil, let habit = shown.habit, habit.id != Sentences.ourTurret,
               plan.newPlan || changedSeat || facts.result == .uncertain || facts.reason != nil {
                team = Card(line: plan, habit: habit, result: facts.result, reason: facts.reason).text(clears: facts.clears)
            }
            if personal == nil, let seat {
                personal = plan.playerLine(seat, shown: shown, world: content.world, facts: facts)
            }
        }
        return .finished(team, card, personal == line || personal == team ? nil : personal)
    }

    mutating func finishDisplay(on floor: LiveMap?) {
        view = display(in: floor)
        finishedRound = nil
    }

    public mutating func step(_ event: Event, at now: Double, wall: Date = .now) -> [Effect] {
        if matchEnded { return [] }
        if case .coachView(let page, _, let choices) = event, coaching, welcomed,
           page.includesMatch(packed: packedMaps) || choices?.contains(where: { !packedMaps.contains($0.map) }) == true {
            matchSource = true
        }
        if !Self.mayShow(madeUp: !hasMatch, at: wall) { return endMatch() }
        defer {
            if pending == nil { reasonDraft = nil }
            if fault != nil || status != .online || view == nil { beats = [] }
            else { beats.removeAll { $0 <= now } }
        }
        if case .rejoin = event, canRejoin {
            missed = false
            canRejoin = false
            fault = nil
            return connect(now)
        }
        guard status != .stopped && status != .finished else { return [] }
        switch event {
        case .coachWelcome(let key):
            guard coaching, status == .joining, !welcomed, token == key else { return [] }
            welcomed = true
            tries = 0
            deadline = now + 5
            pingAt = now + 15
        case .newCode(let reply):
            guard coaching, welcomed, status == .online, pendingCode == reply.seat else { return [] }
            pendingCode = nil
            sending = false
            deadline = nil
            coachSeats?.remove(reply.seat)
            return [.replaceCode(reply)]
        case .coachView(let page, let seats, let choices):
            guard coaching, welcomed else { return [] }
            coachSeats = seats
            coachHabits = choices
            if status == .joining { fault = nil }
            missed = false
            status = .online
            view = nil
            coachPage = page.opening(after: coachPage, at: wall)
            if pendingCode == nil, !sending || asked?.answered(by: page) != false { deadline = nil; sending = false }
        case .command(let action):
            guard coaching, status == .online, !sending, action.fits(coachPage, view, habits: coachHabits, at: wall) else { return [] }
            if case .newCode(let seat) = action { pendingCode = seat }
            asked = action
            sending = true
            fault = nil
            deadline = now + 5
            return [.post(action)]
        case .rejoin: return []
        case .unreadable:
            guard status == .joining || status == .online else { return [] }
            if !missed {
                missed = true
                clearLine()
                return [.disconnect] + connect(now)
            }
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
            if case .reason(let id, _) = action, case .drawing(_, let mine?, nil) = view, mine.roundId == id {
                reasonDraft = mine.draft
            }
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
                guard !coaching, !welcomed, seat == nil || seat == role, !key.isEmpty else { return [] }
                // A saved arrow can predate the current seat key for this room.
                if let restoredSeat, restoredSeat != role { pending = nil }
                restoredSeat = nil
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
                sending = false
                pendingCode = nil
                let echoed = !coaching && [reply.field, reply.why, reply.fix].contains { $0.contains(code) }
                let refusal = echoed ? Refusal(field: "seatCode", why: "This invite did not work.", fix: "Ask for a new link.") : reply
                if !welcomed { return stop(refusal, forget: refusal.field == "token") }
                fault = refusal
                pending = nil
                deadline = nil
            case .view(let next):
                guard welcomed else { return [] }
                if case .drawing(let round, let mine?, _) = next,
                   mine.seat != seat || mine.roundId != round.round.id { return [] }
                if let match = next.includesMatch, matchSource != true { matchSource = match }
                if case .finished = next, matchSource != false, wall >= Self.matchEnd { return endMatch() }
                if hasMatch && wall >= Self.matchEnd { return endMatch() }
                prepareView(next, at: now)
                coachPage = nil
                coachSeats = nil
                coachHabits = nil
                sending = pendingCode != nil
                missed = false
                let greeting = status == .joining
                // The finish has no round ID. A reconnect could have missed a new round.
                if !greeting, case .finished = next, case .revealed(let shown, _, _) = view {
                    finishedRound = shown
                }
                status = .online
                // Only this seat receives its confirmed guess. Never add it to the shared arrows.
                switch next {
                case .guessing(let round, let about, let draft?):
                    guess = Guess(round: round.round.id, about: about, draft: draft)
                case .revealed(let now, _, _) where guess?.round == now.round.id: break
                default: guess = nil
                }
                view = next
                if pendingCode == nil { deadline = nil }
                let action = pending
                if case .lock(let round, _) = action { pendingLockRound = round }
                else { pendingLockRound = nil }
                pending = nil
                if let action { fault = late(action, in: next) }
                if case .finished = next {
                    clearLine()
                    status = .finished
                    token = nil
                    return [.forget, .disconnect]
                }
                if case .reason = action, case .drawing(_, let mine?, nil) = next,
                   fault == nil, mine.draft == reasonDraft {
                    pending = action
                    deadline = now + 5
                    if greeting, let action { return [.send(action)] }
                    return []
                }
                if greeting, let action, fault == nil {
                    switch (action, next) {
                    case (.lock, .drawing(_, nil, _)) where lockSends < 2: lockSends += 1
                    case (.guess(let id, let seat, _), .guessing(let round, let about, nil))
                        where id == round.round.id && seat == about: break
                    case (.skipGuess(let id), .guessing(let round, _, nil)) where id == round.round.id: break
                    default: return []
                    }
                    pending = action
                    deadline = now + 5
                    return [.send(action)]
                }
            }
        }
        return []
    }

    private func late(_ action: ClientMsg, in page: ServerMsg.View) -> Refusal? {
        let id: String
        switch action {
        case .lock(let round, _), .reason(let round, _): id = round
        default: return nil
        }
        switch page {
        case .drawing(let current, nil, _) where id == current.round.id && lockSends >= 2:
            return Self.lockFailed
        case .drawing(let current, _, _), .guessing(let current, _, _):
            if id == current.round.id { return nil }
            return Refusal(field: "roundId", why: "The words changed.", fix: "Read the new words and draw again.")
        case .finished:
            if case .lock = action {
                return Refusal(field: "phase", why: "We could not confirm your arrow.", fix: "Ask the coach if it counted.")
            }
        case .revealed(let now, let before, let control):
            if case .lock = action, [now, before, control].contains(where: { shown in
                shown?.answers.contains { $0.roundId == id && $0.seat == seat } == true
            }) { return nil }
        default: break
        }
        return Refusal(field: "phase", why: "The round moved on.", fix: "Check the reveal for your answer.")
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
        pendingCode = nil
        sending = false
    }

    private mutating func lost(_ code: Int, _ now: Double) -> [Effect] {
        if code == 4004 {
            // Closed early is only closed. The rounds are over when their time is up.
            if hasMatch { dropRound() }
            let fix = coaching ? "Open a new room." : "Ask for a new link."
            return stop(Refusal(field: "room", why: "This room has closed.", fix: fix), forget: true)
        }
        if code == 4009 && welcomed {
            if coaching { return stop(Refusal(field: "room", why: "This room is open on another device.", fix: "Coach there.")) }
            return stop(Refusal(field: "room", why: "This seat is open on another device.", fix: "Play there."))
        }
        clearLine()
        tries += 1
        if !coaching && seat == nil && restoredSeat == nil && tries >= 6 {
            return stop(Refusal(field: "room", why: "The room did not answer.", fix: "Check your connection and try again."))
        }
        status = .retrying
        retryAt = now + [1.0, 2, 4, 8, 10][min(tries - 1, 4)]
        return [.disconnect]
    }

    private mutating func dropRound() {
        beats = []
        seenReveals.removeAll()
        canRejoin = false
        coachPage = nil
        coachSeats = nil
        coachHabits = nil
        view = nil
        guess = nil
        finishedRound = nil
        reasonDraft = nil
        pendingLockRound = nil
    }

    private mutating func endMatch() -> [Effect] {
        matchEnded = true
        dropRound()
        return stop(Refusal(field: "room", why: "These match rounds are over.", fix: "Try the made-up rounds."), forget: true)
    }

    private mutating func stop(_ reason: Refusal, forget: Bool = false) -> [Effect] {
        clearLine()
        if coaching { dropRound() }
        status = .stopped
        pending = nil
        fault = reason
        if forget { token = nil }
        return forget ? [.forget, .disconnect] : [.disconnect]
    }
}

private extension ServerMsg.View {
    var includesMatch: Bool? {
        switch self {
        case .drawing(let live, _, _), .guessing(let live, _, _): !live.round.scene.madeUp
        case .revealed(let now, let before, let control):
            [now, before, control].contains { $0?.round.scene.madeUp == false }
        case .lobby, .waiting, .finished: nil
        }
    }

    var roundID: String? {
        switch self {
        case .drawing(let current, _, _), .guessing(let current, _, _): current.round.id
        case .revealed(let now, _, _): now.round.id
        case .lobby, .waiting, .finished: nil
        }
    }
}

private extension LastLine {
    func playerLine(_ seat: Seat, shown: LiveShown, world: World, facts: RevealFacts) -> String? {
        guard shown.map == world.name, !world.places.isEmpty else { return nil }
        let spot = world.spotName(shown.round.notes.spot, map: shown.map)
        let draft = shown.answers.first { $0.seat == seat }?.draft
        return playerLine(seat, spot: spot, end: draft?.path.last.map(world.stop),
                          hold: draft?.hold == true, refused: shown.seats.contains { $0.seat == seat && $0.state == "refused" },
                          dead: shown.habit?.state == .dead, called: facts.calledNotClearing,
                          cleared: facts.clears.contains(seat))
    }
}
