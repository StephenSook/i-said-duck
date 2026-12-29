import ActivityKit
import Foundation
#if canImport(DuckKit)
import DuckKit
#endif

struct RoomAttributes: ActivityAttributes {
    typealias ContentState = LockNotice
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
