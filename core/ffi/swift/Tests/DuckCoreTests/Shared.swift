import Foundation

// These tests read the same files the website and the Rust core read. There is no copy to drift.
let repo = (0..<6).reduce(URL(filePath: #filePath)) { url, _ in url.deletingLastPathComponent() }

typealias Fields = [String: Any]

func read(_ path: String) throws -> Fields {
    let file = try JSONSerialization.jsonObject(with: Data(contentsOf: repo.appending(path: path)))
    guard let fields = file as? Fields else { throw CocoaError(.fileReadCorruptFile) }
    return fields
}
func example(_ name: String) throws -> Fields {
    let file = try read("contracts/fixtures/\(name)")
    guard file["madeUp"] as? Bool == true else { throw CocoaError(.fileReadCorruptFile) }
    return file
}
func text(_ value: Any) throws -> String {
    String(decoding: try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys, .withoutEscapingSlashes]), as: UTF8.self)
}
func parsed(_ text: String) throws -> NSObject {
    guard let value = try JSONSerialization.jsonObject(with: Data(text.utf8), options: .fragmentsAllowed) as? NSObject else { throw CocoaError(.fileReadCorruptFile) }
    return value
}
func base64url(_ data: Data) -> String {
    data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
}
func bytes(_ base64url: String) -> Data? {
    let plain = base64url.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    return Data(base64Encoded: plain + String(repeating: "=", count: (4 - plain.count % 4) % 4))
}
