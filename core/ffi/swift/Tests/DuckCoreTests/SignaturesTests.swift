@testable import DuckCore
import Foundation
import Testing

/// Android and Apple pack a signature in different ways. Between phones it is 64 raw bytes, and each must take the other's.
private let message = Data("A made-up message. Ein Kessel, 茶壺, 🦆.".utf8)
private let tools = SystemTools()

/// True for the short ones: a number that starts with a zero byte is where packing goes wrong.
private func short(_ raw: Data) -> Bool { raw[raw.startIndex] == 0 || raw[raw.startIndex + 32] == 0 }

@Test func ourOwnSignaturesAre64RawBytesAndPass() throws {
    let key = try tools.newKey()
    var tries = 0, shortOnes = 0
    // About one in 128 is short. A fixed 1,000 finds none once in 2,500 runs, so go on until one comes.
    while tries < 1_000 || (shortOnes == 0 && tries < 20_000) {
        tries += 1
        let signature = try key.sign(bytes: message)
        #expect(signature.count == 64)
        #expect(try tools.verify(key: key.publicKey(), bytes: message, signature: signature))
        if short(signature) { shortOnes += 1 }
    }
    #expect(shortOnes > 0, "no signature had a short number, so this proves too little")
}

@Test func aKeptKeyIsTheSameOneUntilItIsForgotten() throws {
    let name = "duck-test-\(UUID().uuidString)"
    defer { try? tools.forgetKey(name: name) }
    #expect(try tools.keptKey(name: name) == nil)
    let first = try tools.newKeptKey(name: name)
    let again = try #require(try tools.keptKey(name: name))
    #expect(try again.publicKey() == first.publicKey())
    #expect(try tools.verify(key: first.publicKey(), bytes: message, signature: again.sign(bytes: message)))
    let next = try tools.newKeptKey(name: name)
    #expect(try next.publicKey() != first.publicKey())
    #expect(try tools.keptKey(name: name)?.publicKey() == next.publicKey(), "a new one takes its place")
    try tools.forgetKey(name: name)
    try tools.forgetKey(name: name)
    #expect(try tools.keptKey(name: name) == nil)
}

@Test func anythingWrongIsANoAndNeverAnError() throws {
    let key = try tools.newKey()
    let (publicKey, good) = (try key.publicKey(), try key.sign(bytes: message))
    func with(_ data: Data, _ at: Int) -> Data { var copy = data; copy[at] &+= 1; return copy }
    #expect(publicKey.count == 65 && publicKey[0] == 4)
    #expect(try !tools.verify(key: publicKey, bytes: with(message, 0), signature: good))
    #expect(try !tools.verify(key: publicKey, bytes: message, signature: with(good, 63)))
    #expect(try !tools.verify(key: tools.newKey().publicKey(), bytes: message, signature: good))
    #expect(try !tools.verify(key: with(publicKey, 64), bytes: message, signature: good), "a key that is not on the curve")
    #expect(try !tools.verify(key: Data(count: 65), bytes: message, signature: good))
    #expect(try !tools.verify(key: publicKey, bytes: message, signature: Data(count: 64)))
    #expect(try !tools.verify(key: publicKey, bytes: message, signature: Data(repeating: 255, count: 64)))
    #expect(try !tools.verify(key: publicKey, bytes: message, signature: good.prefix(63)))
}

/// The files hold signatures that a real Mac and a real Java made. Each system reads both.
@Test(arguments: ["signatures-kotlin.json", "signatures-swift.json"])
func signaturesFromBothSystemsPass(_ name: String) throws {
    let file = try read("core/ffi/cases/\(name)")
    #expect(file["madeUp"] as? Bool == true)
    let signer = try #require((file["signer"] as? String).flatMap(bytes))
    let said = Data(try #require(file["message"] as? String).utf8)
    let signatures = try #require(file["signatures"] as? [String]).compactMap(bytes)
    #expect(signatures.count >= 10 && signatures.contains(where: short), "too few, or none with a short number")
    for signature in signatures {
        #expect(signature.count == 64)
        #expect(try tools.verify(key: signer, bytes: said, signature: signature))
        #expect(try !tools.verify(key: signer, bytes: Data("another message".utf8), signature: signature))
    }
}

private let folder = ProcessInfo.processInfo.environment["DUCK_SIGNATURES_TO"]

/// Writes signatures-swift.json into the folder DUCK_SIGNATURES_TO names. Does nothing without it.
@Test(.enabled(if: folder != nil)) func writeNewSamplesWhenAsked() throws {
    let folder = try #require(folder)
    let key = try tools.newKey()
    var all = try (0..<8).map { _ in try key.sign(bytes: message) }
    while all.count < 12 {
        let next = try key.sign(bytes: message)
        if short(next) { all.append(next) }
    }
    let file: Fields = [
        "madeUp": true,
        "about": "Made by SystemTools.swift on a Mac, with a key that is gone. The last four have a number that starts with a zero byte.",
        "message": String(decoding: message, as: UTF8.self),
        "signer": base64url(try key.publicKey()),
        "signatures": all.map(base64url),
    ]
    let data = try JSONSerialization.data(withJSONObject: file, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
    try (data + Data("\n".utf8)).write(to: URL(filePath: folder).appending(path: "signatures-swift.json"))
}
