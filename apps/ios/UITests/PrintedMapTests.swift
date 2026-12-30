import ARKit
import DuckKit
import XCTest

final class PrintedMapTests: XCTestCase {
    func testPrintedMapPassesImageValidation() async throws {
        let folder = try XCTUnwrap(Bundle(for: Self.self).resourceURL)
        let card = try PrintedMap(folder: folder)
        let image = try XCTUnwrap(card.picture(in: folder))
        let reference = ARReferenceImage(image, orientation: .up, physicalWidth: card.width)
        XCTAssertEqual(reference.physicalSize.width, 0.25, accuracy: 0.00001)
        #if targetEnvironment(simulator)
        throw XCTSkip("A simulator has no ARKit. Run this on a real iPhone before each release.")
        #else
        try await reference.validate()
        #endif
    }
}
