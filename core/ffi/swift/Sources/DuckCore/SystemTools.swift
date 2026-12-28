import CryptoKit
import Foundation
import Security

// Hashing, signing and random bytes from CryptoKit and the system. None of the crypto is ours.
// An app cannot reach any of this. Only the core asks for a signature.

final class SystemTools: DeviceTools {
    func newKey() throws -> RoomKey { SystemKey(P256.Signing.PrivateKey()) }

    func newKeptKey(name: String) throws -> RoomKey {
        let key = P256.Signing.PrivateKey()
        try forgetKey(name: name)
        var item = keychainItem(name)
        item[kSecValueData] = key.rawRepresentation
        // It stays on this phone and out of every backup. The app may be opened again while the phone is locked.
        item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        try done(SecItemAdd(item as CFDictionary, nil))
        return SystemKey(key)
    }

    func keptKey(name: String) throws -> RoomKey? {
        var item = keychainItem(name)
        item[kSecReturnData] = true
        var found: CFTypeRef?
        let status = SecItemCopyMatching(item as CFDictionary, &found)
        if status == errSecItemNotFound { return nil }
        try done(status)
        guard let raw = found as? Data else { throw ToolError.Failed(why: "The keychain gave something else") }
        return SystemKey(try P256.Signing.PrivateKey(rawRepresentation: raw))
    }

    func forgetKey(name: String) throws {
        let status = SecItemDelete(keychainItem(name) as CFDictionary)
        if status != errSecItemNotFound { try done(status) }
    }

    func sha256(bytes: Data) throws -> Data { Data(SHA256.hash(data: bytes)) }

    /// False for anything wrong, also for a key that is not on the curve. A stranger sends these, so nothing here may stop the room.
    func verify(key: Data, bytes: Data, signature: Data) throws -> Bool {
        guard let key = try? P256.Signing.PublicKey(x963Representation: key),
              let signature = try? P256.Signing.ECDSASignature(rawRepresentation: signature) else { return false }
        return key.isValidSignature(signature, for: bytes)
    }

    func random(count: Int32) throws -> Data {
        var system = SystemRandomNumberGenerator()
        return Data((0..<count).map { _ in UInt8.random(in: .min ... .max, using: &system) })
    }
}

/// A key from CryptoKit is kept as a password, the way Apple says to.
private func keychainItem(_ name: String) -> [CFString: Any] {
    [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.stephensookra.isaidduck.room", kSecAttrAccount: name]
}
private func done(_ status: OSStatus) throws {
    if status != errSecSuccess { throw ToolError.Failed(why: "The keychain said \(status)") }
}

/// One room's key pair.
private final class SystemKey: RoomKey {
    private let pair: P256.Signing.PrivateKey
    init(_ pair: P256.Signing.PrivateKey) { self.pair = pair }

    func publicKey() throws -> Data { pair.publicKey.x963Representation }

    /// CryptoKit hashes with SHA-256 first. Its raw form is the 64 bytes the room sends.
    func sign(bytes: Data) throws -> Data { try pair.signature(for: bytes).rawRepresentation }
}
