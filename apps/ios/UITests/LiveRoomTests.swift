import XCTest

#if DEBUG
@MainActor final class LiveRoomTests: XCTestCase {
    func testJoinLiveRoom() throws {
        guard let invite = ProcessInfo.processInfo.environment["DUCK_INVITE"], !invite.isEmpty else {
            throw XCTSkip("Set DUCK_INVITE to a fresh player link from the local server.")
        }
        let app = XCUIApplication()
        app.launchEnvironment["DUCK_FRESH"] = "1"
        app.launchEnvironment["DUCK_INVITE"] = invite
        app.launch()
        XCTAssertTrue(app.staticTexts["Live room"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Connected"].waitForExistence(timeout: 15))
    }
}
#endif
