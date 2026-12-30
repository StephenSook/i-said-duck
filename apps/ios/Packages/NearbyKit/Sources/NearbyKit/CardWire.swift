import CryptoKit
import Foundation

public struct NearbyCard: Codable, Equatable, Sendable {
    public let text: String
    public let personal: [String]
    private let madeUp: Bool

    init(text: String, personal: [String]) {
        self.text = text
        self.personal = personal
        madeUp = true
    }

    var valid: Bool { madeUp && !text.isEmpty && personal.count == 5 }
}

// The core signs the round ID. Bind a fresh card key to it so another
// broadcaster cannot replace the decision, even on a reconnect.
struct CardKey {
    static let prefix = "isaidduck-card:"
    private static let version = prefix + "1:"
    private let key = P256.Signing.PrivateKey()

    private static func id(_ bytes: Data) -> String {
        "card1-" + Data(SHA256.hash(data: bytes)).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    var id: String { Self.id(key.publicKey.derRepresentation) }

    static func request(_ round: String) -> String? {
        round.hasPrefix("card1-") && round.utf8.count == 49 ? version + round : nil
    }

    func sign(_ card: NearbyCard) throws -> String {
        let data = try JSONEncoder().encode(card)
        let signature = try key.signature(for: data)
        return Self.version + [key.publicKey.derRepresentation, signature.derRepresentation, data]
            .map { $0.base64EncodedString() }.joined(separator: ":")
    }

    static func read(_ packet: String, round: String) -> NearbyCard? {
        guard packet.hasPrefix(version), packet.utf8.count <= 32768 else { return nil }
        let parts = packet.dropFirst(version.count).split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count == 3, let bytes = Data(base64Encoded: String(parts[0])), id(bytes) == round,
              let key = try? P256.Signing.PublicKey(derRepresentation: bytes),
              let der = Data(base64Encoded: String(parts[1])),
              let signature = try? P256.Signing.ECDSASignature(derRepresentation: der),
              let data = Data(base64Encoded: String(parts[2])), key.isValidSignature(signature, for: data),
              let card = try? JSONDecoder().decode(NearbyCard.self, from: data), card.valid else { return nil }
        return card
    }
}
