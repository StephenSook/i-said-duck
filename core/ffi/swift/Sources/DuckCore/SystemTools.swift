import CryptoKit
import Foundation

// Hashing, signing and random bytes from CryptoKit and the system. None of the crypto is ours.
// An app cannot reach any of this. Only the core asks for a signature.

final class SystemTools: DeviceTools {
    func newKey() throws -> RoomKey { SystemKey() }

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

/// One room's key pair. It lives in memory only, and is gone when the room is.
private final class SystemKey: RoomKey {
    private let key = P256.Signing.PrivateKey()

    func publicKey() throws -> Data { key.publicKey.x963Representation }

    /// CryptoKit hashes with SHA-256 first. Its raw form is the 64 bytes the room sends.
    func sign(bytes: Data) throws -> Data { try key.signature(for: bytes).rawRepresentation }
}
