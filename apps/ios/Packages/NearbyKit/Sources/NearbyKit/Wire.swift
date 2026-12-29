import CryptoKit
import DuckKit
import Foundation

public enum CodeFault: String, Error {
    case version = "This code is from another version of the app."
    case invalid = "Scan the seat code on the coach's screen."
}

struct SeatInvite: Decodable {
    let room, roomKey, seatCode: String
    let seat: Seat

    static func parse(_ text: String) throws -> Self {
        guard let invite = try? JSONDecoder().decode(Self.self, from: Data(text.utf8)),
              !invite.room.isEmpty, !invite.roomKey.isEmpty, !invite.seatCode.isEmpty else {
            throw CodeFault.invalid
        }
        return invite
    }
}

public enum NearbyWire {
    static let limit = 262_144

    public static func code(_ invite: String) -> String {
        let payload = Data(invite.utf8).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        return "isaidduck-nearby:1:" + payload
    }

    public static func read(_ input: String) throws -> String {
        let code = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard code.utf8.count <= limit else { throw CodeFault.invalid }
        let parts = code.split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count == 3, parts[0] == "isaidduck-nearby" else { throw CodeFault.invalid }
        guard parts[1] == "1" else { throw CodeFault.version }
        let raw = parts[2].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        let padding = String(repeating: "=", count: (4 - raw.utf8.count % 4) % 4)
        guard let data = Data(base64Encoded: raw + padding),
              let text = String(data: data, encoding: .utf8), Self.code(text) == code else { throw CodeFault.invalid }
        _ = try SeatInvite.parse(text)
        return text
    }

    public static func service(_ room: String) -> UUID {
        var bytes = Array(SHA256.hash(data: Data(("duck-nearby-1:" + room).utf8)).prefix(16))
        bytes[6] = (bytes[6] & 0x0f) | 0x80
        bytes[8] = (bytes[8] & 0x3f) | 0x80
        return bytes.withUnsafeBytes { UUID(uuid: $0.loadUnaligned(as: uuid_t.self)) }
    }

    static func frame(_ message: String) -> Data? {
        let length = message.utf8.count
        guard (1...limit).contains(length) else { return nil }
        var data = withUnsafeBytes(of: UInt32(length).bigEndian) { Data($0) }
        data.append(contentsOf: message.utf8)
        return data
    }
}

struct MessageBuffer {
    private var bytes = Data()
    private var length: Int?
    private(set) var ended = false

    mutating func take(_ piece: Data) -> [String] {
        guard !ended else { return [] }
        var messages: [String] = []
        bytes.append(piece)
        while !ended {
            if length == nil {
                guard bytes.count >= 4 else { break }
                let n = bytes.prefix(4).reduce(0) { ($0 << 8) | Int($1) }
                guard (1...NearbyWire.limit).contains(n) else { ended = true; break }
                length = n
                bytes.removeFirst(4)
            }
            guard let n = length, bytes.count >= n else { break }
            guard let text = String(data: bytes.prefix(n), encoding: .utf8) else { ended = true; break }
            messages.append(text)
            bytes.removeFirst(n)
            length = nil
        }
        return messages
    }
}

/// A busy radio gets the same piece again until it accepts it.
struct Outbox {
    private var bytes = Data()
    private var offered = 0
    private var remaining = 0
    var isEmpty: Bool { bytes.isEmpty }

    mutating func append(_ message: String) -> Bool {
        // Four full payloads, each with its four-byte length.
        guard let framed = NearbyWire.frame(message),
              bytes.count + framed.count <= 4 * (NearbyWire.limit + 4) else { return false }
        bytes.append(framed)
        return true
    }

    mutating func piece(limit: Int) -> Data? {
        guard !bytes.isEmpty, limit > 0 else { return nil }
        if offered == 0 { offered = min(bytes.count, limit) }
        return Data(bytes.prefix(offered))
    }

    mutating func accept() {
        while offered > 0 {
            if remaining == 0 {
                remaining = 4 + bytes.prefix(4).reduce(0) { ($0 << 8) | Int($1) }
            }
            let count = min(remaining, offered)
            remaining -= count
            bytes.removeFirst(count)
            offered -= count
        }
    }

    // A zero length ends the stream. Finish only the frame already started,
    // or the phone would read the zeroes as part of that message.
    mutating func endStream() {
        bytes = Data(bytes.prefix(remaining))
        bytes.append(contentsOf: [0, 0, 0, 0])
        offered = 0
    }
}

struct Retry {
    private var seconds = 1
    mutating func next() -> Int {
        defer { seconds = min(8, seconds * 2) }
        return seconds
    }
}
