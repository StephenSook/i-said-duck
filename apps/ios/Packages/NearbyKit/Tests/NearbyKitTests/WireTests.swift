import Foundation
import Testing
@testable import NearbyKit

let repo = (0..<7).reduce(URL(filePath: #filePath)) { url, _ in url.deletingLastPathComponent() }

private struct Samples: Decodable {
    struct Service: Decodable { let room, id: String }
    struct Invite: Decodable { let text, code: String }
    struct Stream: Decodable { let pieces, messages: [String] }
    struct Bad: Decodable { let pieces: [String] }
    let madeUp: Bool
    let services: [Service]
    let invite: Invite
    let badCodes: [String]
    let streams: [Stream]
    let badStreams: [Bad]
}

private func bytes(_ hex: String) throws -> Data {
    var source = hex[...]
    var data = Data()
    while !source.isEmpty {
        data.append(try #require(UInt8(source.prefix(2), radix: 16)))
        source = source.dropFirst(2)
    }
    return data
}

@Test func sharedWireExamples() throws {
    let file = repo.appending(path: "content/made-up/nearby-wire.json")
    let s = try JSONDecoder().decode(Samples.self, from: Data(contentsOf: file))
    try #require(s.madeUp && !s.services.isEmpty && !s.streams.isEmpty && !s.badStreams.isEmpty && !s.badCodes.isEmpty)
    for service in s.services {
        #expect(NearbyWire.service(service.room).uuidString.lowercased() == service.id)
    }
    let code = NearbyWire.code(s.invite.text)
    let decoded = try NearbyWire.read(" \n" + s.invite.code + "\n ")
    let huge = s.invite.text + String(repeating: " ", count: NearbyWire.limit)
    #expect(throws: CodeFault.self) { _ = try NearbyWire.read(NearbyWire.code(huge)) }
    #expect(code == s.invite.code && decoded == s.invite.text)
    for bad in s.badCodes + [code + "=", "isaidduck-nearby:1:_w"] {
        #expect(throws: CodeFault.self) { try NearbyWire.read(bad) }
    }
    #expect(throws: CodeFault.version) { try NearbyWire.read("isaidduck-nearby:3:e30") }
    for stream in s.streams {
        var buffer = MessageBuffer()
        let pieces = try stream.pieces.map(bytes)
        #expect(pieces.flatMap { buffer.take($0) } == stream.messages)
        #expect(!buffer.ended)
        let encoded = try stream.messages.map { try #require(NearbyWire.frame($0)) }
        #expect(encoded.flatMap(Array.init) == pieces.flatMap(Array.init))
    }
    for bad in s.badStreams {
        var buffer = MessageBuffer()
        for piece in bad.pieces { #expect(try buffer.take(bytes(piece)).isEmpty) }
        #expect(buffer.ended)
        #expect(buffer.take(try bytes("0000000161")).isEmpty)
    }
}

@Test func wholeMessagesAndQueuePressure() throws {
    let largest = String(repeating: "é", count: 131_072)
    var input = MessageBuffer()
    let full = try #require(NearbyWire.frame(largest))
    let matches = input.take(full) == [largest]
    #expect(matches)
    #expect(NearbyWire.frame("") == nil && NearbyWire.frame(largest + "a") == nil)
    #expect(input.take(try bytes("000000016100000000")) == ["a"])
    #expect(input.ended)

    var out = Outbox()
    let queued = out.append("a") && out.append("🦆")
    #expect(queued)
    var fresh = MessageBuffer()
    var messages: [String] = []
    while let piece = out.piece(limit: 2) {
        #expect(out.piece(limit: 2) == piece)
        messages += fresh.take(piece)
        out.accept()
    }
    #expect(messages == ["a", "🦆"])
    var retry = Retry()
    #expect((0..<7).map { _ in retry.next() } == [1, 2, 4, 8, 8, 8, 8])
}

typealias Fields = [String: Any]

func json(_ object: Fields) throws -> String {
    String(decoding: try JSONSerialization.data(withJSONObject: object), as: UTF8.self)
}

func roundFields() throws -> Fields {
    let file = repo.appending(path: "contracts/fixtures/nearby/round.json")
    let fixture = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? Fields)
    try #require(fixture["madeUp"] as? Bool == true)
    return try #require((fixture["msg"] as? Fields)?["round"] as? Fields)
}

@Test func onlyTheExactRoundAllowsAVerdict() throws {
    let signed = try roundFields()
    for end in [-1.0, 0, 600, 601, 1e300] {
        var changed = signed
        changed["roundEndsAt"] = end
        let same = try json(changed)
        #expect(allowsVerdict(stored: same, signed: same) == (end == 0 || end == 600))
    }
    let text = try json(signed)
    var stored = signed.filter { ["scene", "roundEndsAt", "notes"].contains($0.key) }
    #expect(try allowsVerdict(stored: json(stored), signed: text))
    for key in stored.keys {
        var missing = stored
        missing[key] = nil
        #expect(try !allowsVerdict(stored: json(missing), signed: text))
    }
    for (key, field) in [("scene", "quality"), ("notes", "spotLevel")] {
        var changed = stored
        var inner = try #require(stored[key] as? Fields)
        inner[field] = key == "scene" ? "different" as Any : 1
        changed[key] = inner
        #expect(try !allowsVerdict(stored: json(changed), signed: text))
    }
    stored["roundEndsAt"] = 18
    #expect(try !allowsVerdict(stored: json(stored), signed: text))
    #expect(!allowsVerdict(stored: nil, signed: text))
    #expect(!allowsVerdict(stored: "{}", signed: "{}"))
}
