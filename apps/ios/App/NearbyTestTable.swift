#if DEBUG
import NearbyKit
import SwiftUI

/// One process, one coach and two or five players. No Bluetooth managers or production save folder.
@MainActor final class NearbyTestTable {
    let small: Bool
    init(small: Bool) { self.small = small }

    let host = TestLine()
    private(set) var phones: [PlayerRoom] = []

    func connect(_ desk: CoachDesk) {
        let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
        for code in desk.codes.prefix(small ? 2 : 5) {
            let line = TestLine()
            let phone = PlayerRoom(line: line, folder: folder)
            phones.append(phone)
            phone.join(code)
            line.connect(host)
        }
    }

    @MainActor final class TestLine: NearbyLine {
        private var events: ((LineEvent) -> Void)?
        private var peers: [UUID: TestLine] = [:]

        func open(service: UUID, role: LineRole, events: @escaping (LineEvent) -> Void) {
            self.events = events
            events(.status(role == .coach ? .ready : .searching))
        }

        func connect(_ host: TestLine) {
            let id = UUID()
            peers[id] = host
            host.peers[id] = self
            host.events?(.up(id))
            events?(.up(id))
        }

        func send(_ message: String, to peer: UUID) {
            Task { @MainActor in peers[peer]?.events?(.got(peer, message)) }
        }

        func skipDevice(on peer: UUID, for duration: Duration = .zero) {
            let other = peers.removeValue(forKey: peer)
            other?.peers[peer] = nil
            other?.events?(.gone(peer))
            events?(.gone(peer))
        }

        func close() {
            events = nil
            for id in Array(peers.keys) { skipDevice(on: id) }
        }
    }
}

struct TestScreens: View {
    let table: NearbyTestTable
    let desk: CoachDesk
    @State private var index = 0
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        VStack(spacing: 0) {
            if desk.state.page == .codes {
                Button(table.small ? "Connect two test phones" : "Connect five test phones") { table.connect(desk) }
                    .disabled(desk.state.phonesIn > 0)
            } else if desk.state.page == .waiting || desk.state.page == .reveal {
                Button("Next screen") { index = (index + 1) % (table.phones.count + 1) }
            }
            if index == 0 {
                NearbyCoach(desk: desk)
            } else {
                NearbyPlayer(player: table.phones[index - 1]).id(index)
            }
        }
        .buttonStyle(.quiet)
        .transaction { transaction in
            if still || ProcessInfo.processInfo.environment["DUCK_STILL"] == "1" {
                transaction.disablesAnimations = true
                transaction.animation = nil
            }
        }
        .onDisappear { table.phones.forEach { $0.leave() } }
    }
}
#endif
