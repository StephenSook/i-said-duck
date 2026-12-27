import Foundation
import DuckKit

// These tests read the same files the website reads. There is no copy to drift.
let repo = (0..<7).reduce(URL(filePath: #filePath)) { url, _ in url.deletingLastPathComponent() }
let madeUpFolder = repo.appending(path: "content/made-up")
let constantsFile = repo.appending(path: "contracts/constants.json")

func madeUp() throws -> Content { try Content(folder: madeUpFolder, constants: constantsFile) }

extension Content {
    /// The stored walk to a named place, ready to lock.
    func walk(_ seat: Seat, to place: String, in scene: String, leaveAt: Double = 0) throws -> Draft {
        let found = places[scene]?.first { $0.name == place }?.routeFrom[seat]
        guard let found else { throw CocoaError(.fileNoSuchFile) }
        return Draft(path: found, leaveAt: leaveAt)
    }
}
