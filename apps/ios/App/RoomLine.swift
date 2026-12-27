import DuckKit
import Foundation
import Observation
import Security

/// The account names the server and room. Keep the one-use code inside the protected value too.
private struct SeatKey {
    let invite: Invite
    private var item: Locked { Locked(name: invite.socket.absoluteString) }

    func load() -> String? {
        guard let pair = item.read(), pair.count == 2, pair[0] == invite.code else { return nil }
        return pair[1]
    }

    func save(_ token: String) -> Bool { item.write([invite.code, token]) }
    func forget() -> Bool { item.remove() }
}

/// The link of the last room with a seat on this phone. It holds a seat code, so it stays in the keychain too.
enum LastRoom {
    private static let item = Locked(name: "last room")
    static var link: String? { item.read()?.first }
    static func save(_ link: String) { _ = item.write([link]) }
    static func forget(_ link: String) { if self.link == link { _ = item.remove() } }
}

private struct Locked {
    let name: String
    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.stephensookra.isaidduck.room",
         kSecAttrAccount as String: name]
    }

    func read() -> [String]? {
        var find = query
        find[kSecReturnData as String] = true
        var value: CFTypeRef?
        guard SecItemCopyMatching(find as CFDictionary, &value) == errSecSuccess, let data = value as? Data else { return nil }
        return try? JSONDecoder().decode([String].self, from: data)
    }

    func write(_ words: [String]) -> Bool {
        guard let data = try? JSONEncoder().encode(words) else { return false }
        let values = [kSecValueData as String: data as Any,
                      kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let result = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if result != errSecItemNotFound { return result == errSecSuccess }
        return SecItemAdd(query.merging(values) { _, new in new } as CFDictionary, nil) == errSecSuccess
    }

    func remove() -> Bool {
        let result = SecItemDelete(query as CFDictionary)
        return result == errSecSuccess || result == errSecItemNotFound
    }
}

@MainActor @Observable final class RoomLine: NSObject, URLSessionWebSocketDelegate {
    let walks = RoomWalks()
    private(set) var player: LiveSeat
    private(set) var keyNotice: String?
    private let saved: SavedPlay
    private let key: SeatKey
    var invite: Invite { key.invite }
    private var left = false
    var drawingID: DrawingID? { left ? nil : player.drawingID(in: key.invite) }

    func leave() {
        left = true
        handle(.pause)
        saved.leave(key.invite)
    }

    private let link: String
    private var session: URLSession?
    private var socket: URLSessionWebSocketTask?
    private var timer: Task<Void, Never>?
    private let start = ContinuousClock.now
    private var now: Double {
        let elapsed = start.duration(to: .now).components
        return Double(elapsed.seconds) + Double(elapsed.attoseconds) / 1e18
    }

    /// Throws an `Invite.Fault` when the link is not for one of our rooms.
    convenience init(_ link: String, site: RoomSite, saved: SavedPlay) throws(Invite.Fault) {
        let invite = try Invite(link, site: site.origin, local: site.local)
        self.init(invite, link: link, saved: saved)
    }

    init(_ invite: Invite, link: String, saved: SavedPlay) {
        self.saved = saved
        let key = SeatKey(invite: invite)
        self.link = link
        self.key = key
        player = LiveSeat(code: invite.code, token: key.load())
        super.init()
    }

    func handle(_ event: LiveSeat.Event) {
        timer?.cancel()
        #if DEBUG
        if case .start = event, let json = ProcessInfo.processInfo.environment["DUCK_TEST_VIEW"],
           let view = try? JSONDecoder().decode(ServerMsg.View.self, from: Data(json.utf8)) {
            _ = player.step(.start, at: now)
            _ = player.step(.message(.welcome(.one, "made-up")), at: now)
            _ = player.step(.message(.view(view)), at: now)
            saved.sync(player, in: key.invite)
            return
        }
        #endif
        let effects = player.step(event, at: now)
        if case .message(.view) = event { saved.sync(player, in: key.invite) }
        for effect in effects {
            switch effect {
            case .connect:
                let session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)
                self.session = session
                let task = session.webSocketTask(with: URLRequest(url: key.invite.socket))
                socket = task
                task.resume()
            case .disconnect:
                let old = socket
                socket = nil
                old?.cancel(with: .goingAway, reason: nil)
                session?.invalidateAndCancel()
                session = nil
            case .save(let token):
                let saved = key.save(token)
                if saved { LastRoom.save(link) }
                keyNotice = saved ? nil : "Could not save your seat. Keep the app open."
            case .forget:
                saved.leave(key.invite)
                LastRoom.forget(link)
                keyNotice = key.forget() ? nil : "Could not remove the old seat key."
            case .ping: send("ping")
            case .send(let message):
                if let data = try? JSONEncoder().encode(message) { send(String(decoding: data, as: UTF8.self)) }
            }
        }
        if let wake = player.wakeAt {
            let delay = max(0, wake - now)
            timer = Task { [weak self] in
                try? await Task.sleep(for: .seconds(delay))
                if !Task.isCancelled { self?.handle(.tick) }
            }
        }
    }

    private func send(_ text: String) {
        guard let socket else { return }
        socket.send(.string(text)) { [weak self] error in
            guard error != nil else { return }
            Task { @MainActor in self?.lost(socket, socket.closeCode.rawValue) }
        }
    }

    private func receive(_ task: URLSessionWebSocketTask) {
        guard task === socket else { return }
        task.receive { [weak self] result in
            Task { @MainActor in
                guard let self, task === self.socket else { return }
                // The delegate gets the close code, even if receive failed first.
                guard case .success(let frame) = result else { return }
                if case .string(let text) = frame {
                    if text == "pong" { self.handle(.pong) }
                    else if let message = try? JSONDecoder().decode(ServerMsg.self, from: Data(text.utf8)) {
                        self.handle(.message(message))
                    }
                }
                self.receive(task)
            }
        }
    }

    private func lost(_ task: URLSessionTask, _ code: Int) {
        if task === socket { handle(.lost(code)) }
    }

    nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                                newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    nonisolated func urlSession(_ session: URLSession, webSocketTask task: URLSessionWebSocketTask, didOpenWithProtocol protocolName: String?) {
        Task { @MainActor in
            guard task === socket, task.currentRequest?.url == key.invite.socket else { return }
            handle(.opened)
            receive(task)
        }
    }

    nonisolated func urlSession(_ session: URLSession, webSocketTask task: URLSessionWebSocketTask,
                                didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        Task { @MainActor in lost(task, closeCode.rawValue) }
    }

    nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        // A room that is gone may answer 404 instead of opening a line. No later try can help.
        let gone = (task.response as? HTTPURLResponse)?.statusCode == 404
        let code = gone ? 4004 : (task as? URLSessionWebSocketTask)?.closeCode.rawValue ?? 0
        Task { @MainActor in lost(task, code) }
    }
}
