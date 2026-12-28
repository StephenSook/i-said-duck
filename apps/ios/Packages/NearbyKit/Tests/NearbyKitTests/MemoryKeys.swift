@testable import DuckCore
import Foundation
import Synchronization

// Only key storage differs. DuckCore still makes and checks every signature.
final class MemoryKeys: DeviceTools {
    private let system = SystemTools()
    private let keys = Mutex<[String: RoomKey]>([:])
    var hasKey: Bool { keys.withLock { !$0.isEmpty } }
    let failForget = Mutex(false)
    let failRead = Mutex(false)
    func newKey() throws -> RoomKey { try system.newKey() }
    func newKeptKey(name: String) throws -> RoomKey {
        let key = try newKey()
        keys.withLock { $0[name] = key }
        return key
    }
    func keptKey(name: String) throws -> RoomKey? {
        if failRead.withLock({ $0 }) { throw ToolError.Failed(why: "Phone locked.") }
        return keys.withLock { $0[name] }
    }
    func forgetKey(name: String) throws {
        if failForget.withLock({ $0 }) { throw ToolError.Failed(why: "Interrupted leave.") }
        keys.withLock { $0[name] = nil }
    }
    func sha256(bytes: Data) throws -> Data { try system.sha256(bytes: bytes) }
    func verify(key: Data, bytes: Data, signature: Data) throws -> Bool {
        try system.verify(key: key, bytes: bytes, signature: signature)
    }
    func random(count: Int32) throws -> Data { try system.random(count: count) }
}
