import ActivityKit
import Foundation
// The widget compiles WidgetFacts.swift itself. canImport would depend on which part was built first.
#if !DUCK_WIDGET
import DuckKit
#endif

struct RoomAttributes: ActivityAttributes {
    typealias ContentState = LockNotice
    var nearbyFile: String?
    var roundURL = URL(string: "isaidduck://round/\(UUID())")
}

enum LastCardFile {
    static let kind = "LastCard"
    static var current: FinishedLine? {
        guard let url, let bytes = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(FinishedLine.self, from: bytes)
    }

    static var url: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.stephensookra.isaidduck")?
            .appending(path: "last-card.json")
    }
}
