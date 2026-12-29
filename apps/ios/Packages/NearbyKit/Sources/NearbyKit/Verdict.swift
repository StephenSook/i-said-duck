import Foundation

/// Compare the full objects. DuckKit's display models omit some signed fields.
public func allowsVerdict(stored: String?, signed: String?) -> Bool {
    func fields(_ text: String?) -> Data? {
        guard let text,
              let round = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any],
              let scene = round["scene"] as? [String: Any], !scene.isEmpty,
              let notes = round["notes"] as? [String: Any], !notes.isEmpty,
              let end = round["roundEndsAt"] as? NSNumber,
              CFGetTypeID(end) != CFBooleanGetTypeID(), (0...600).contains(end.doubleValue) else { return nil }
        return try? JSONSerialization.data(withJSONObject: [scene, end, notes], options: .sortedKeys)
    }
    guard let local = fields(stored) else { return false }
    return local == fields(signed)
}
