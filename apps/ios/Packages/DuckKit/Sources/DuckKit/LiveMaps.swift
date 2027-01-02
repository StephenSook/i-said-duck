import Foundation
import Observation

/// A reveal needs geometry and the reader's limits. Only Content can start a practice.
public protocol PlayingMap: Sendable {
    var world: World { get }
    var constants: Constants { get }
}
extension Content: PlayingMap {}

public struct LiveMap: PlayingMap {
    public let world: World
    public let constants: Constants
    let scene: PublicScene
    public let stored: [Place]?
    private let routes = RoomWalks()
    private let fromSite: Bool

    init(world: World, constants: Constants, scene: PublicScene, stored: [Place]?, fromSite: Bool = false) {
        self.world = world
        self.constants = constants
        self.scene = scene
        self.fromSite = fromSite
        self.stored = fromSite ? stored?.sorted(by: Self.byName) : stored
    }

    private static func byName(_ a: Place, _ b: Place) -> Bool {
        a.name.localizedCompare(b.name) == .orderedAscending
    }

    public func walks() async -> [Place] {
        if let stored { return stored }
        let paths = await routes.places(in: scene, world: world)
        guard fromSite else { return paths }
        return paths.sorted(by: Self.byName)
    }
}

private struct MapKey: Hashable, Sendable {
    let round: String
    let scene: PublicScene

    init(_ value: Round) {
        round = value.id
        scene = value.scene
    }
}

@Observable @MainActor public final class LiveMaps {
    public enum State { case ready, loading, failed }
    public private(set) var state = State.ready
    /// Nothing until the room has shown a round. A page must not call a round made up before it knows.
    public private(set) var madeUp: Bool?
    public private(set) var packedSeat: Seat?
    private let content: Content
    private let invite: Invite
    private let http: any SeasonHTTP
    private let timeout: Duration
    private var keys: [MapKey] = []
    private var floors: [MapKey: LiveMap] = [:]
    @ObservationIgnored private(set) var task: Task<Void, Never>?
    @ObservationIgnored private var completeCard: (() -> Void)?
    public var current: LiveMap? { keys.first.flatMap { floors[$0] } }
    public var packed: Content? { keys.first.flatMap { example($0.scene) } }
    public func map(for round: Round) -> LiveMap? { floors[MapKey(round)] }

    public func waitingForMap(_ player: LiveSeat) -> Bool {
        if player.status == .finished { return false }
        guard state == .ready else { return state == .loading }
        switch player.view {
        case .drawing(let live, _, _), .guessing(let live, _, _):
            return map(for: live.round) == nil
        default: return false
        }
    }

    public convenience init(content: Content, invite: Invite, packedSeat: Seat? = nil) {
        self.init(content: content, invite: invite, http: SeasonConnection())
        self.packedSeat = packedSeat
    }

    init(content: Content, invite: Invite, http: any SeasonHTTP, timeout: Duration = .seconds(8)) {
        self.content = content
        self.invite = invite
        self.http = http
        self.timeout = timeout
    }

    private func example(_ scene: PublicScene) -> Content? {
        // Old made-up rooms omitted the map and used the first floor.
        content.examples.first { $0.world.name == (scene.map ?? content.world.name) && $0.world.madeUp == scene.madeUp }
    }

    public func save(_ draft: Draft, for id: DrawingID, player: LiveSeat, saved: SavedPlay, choice: ToolChoice? = nil) {
        guard packed != nil, id == player.drawingID(in: invite) else { return }
        saved.save(draft, for: id, choice: choice)
    }

    /// Keep season drawings, pending locks and both copies of the last line out of persistent storage.
    public func sync(_ player: inout LiveSeat, saved: SavedPlay, whenLoaded: (() -> Void)? = nil) -> FinishedLine? {
        if player.status == .stopped { end(); return nil }
        if player.coaching {
            madeUp = !player.hasMatch
            if case .writing(let round, _) = player.coachPage { show([MapKey(round)]) }
            if let view = player.view {
                if player.status == .finished { player.finishDisplay(on: current) }
                show(view)
            }
            return nil
        }
        if player.status == .finished {
            madeUp = player.matchSource.map { !$0 }
            if state == .loading, current == nil, let shown = player.finishedRound, keys.first == MapKey(shown.round) {
                completeCard = whenLoaded
                return nil
            }
            // A fresh connection can see the card without ever seeing the floor.
            let recovered = keys.isEmpty && packedSeat != nil && packedSeat == player.seat
            let local = packed ?? (recovered ? content : nil)
            if let local {
                saved.sync(player, in: invite)
                saved.finish(player, content: local)
            }
            player.finishDisplay(on: current)
            end()
            return local == nil ? nil : player.view?.finishedLine
        }
        if let view = player.view {
            show(view)
            packedSeat = packed == nil ? nil : player.seat
        }
        if packed != nil || keys.isEmpty { saved.sync(player, in: invite) }
        else if let seat = player.seat { saved.forgetLock(invite, seat: seat) }
        return nil
    }

    deinit { task?.cancel() }

    public func end() {
        completeCard = nil
        task?.cancel()
        task = nil
        keys = []
        floors = [:]
        state = .ready
    }

    func show(_ view: ServerMsg.View) {
        let next: [MapKey]
        switch view {
        case .drawing(let live, _, _), .guessing(let live, _, _): next = [MapKey(live.round)]
        case .revealed(let now, let before, let control):
            next = [now, before, control].compactMap { $0.map { MapKey($0.round) } }
        case .lobby, .waiting: next = []
        case .finished: end(); return
        }
        show(next)
    }

    private func show(_ next: [MapKey]) {
        guard next != keys else { return }
        task?.cancel()
        task = nil
        keys = next
        if let key = keys.first { madeUp = key.scene.madeUp }
        for key in keys where floors[key] == nil {
            guard let local = example(key.scene) else { continue }
            let walks = local.places[key.scene.id]?.filter { place in
                Seat.allCases.allSatisfy { place.routeFrom[$0]?.first == key.scene.start(of: $0) }
            }
            floors[key] = LiveMap(world: local.world, constants: local.constants, scene: key.scene,
                                  stored: walks?.count == local.world.places.count ? walks : nil)
        }
        loadMissing()
    }

    public func retry() {
        if state == .failed { loadMissing() }
    }

    private func loadMissing() {
        let missing = keys.filter { floors[$0] == nil }
        guard !missing.isEmpty else { state = .ready; return }
        guard let site = invite.site, keys.first.map({ floors[$0] != nil || $0.scene.map?.isEmpty == false }) == true
        else { state = .failed; return }
        state = .loading
        task = Task { [weak self, http, timeout, room = invite.room, constants = content.constants] in
            let maps = try? await http.load(missing.map(\.scene), room: room, at: site, constants: constants, timeout: timeout)
            guard !Task.isCancelled, let self else { return }
            for (key, map) in zip(missing, maps ?? []) { floors[key] = map }
            // An older round only adds a comparison. This round has to be here.
            state = current == nil ? .failed : .ready
            completeCard?()
        }
    }
}
