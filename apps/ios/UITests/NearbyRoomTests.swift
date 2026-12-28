#if DEBUG
import XCTest

@MainActor final class NearbyRoomTests: XCTestCase {
    private let app = XCUIApplication()

    func testCoachAndFivePlayers() { play() }

    func testLargeTextAndReducedMotion() {
        app.launchArguments = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        app.launchEnvironment["DUCK_STILL"] = "1"
        play()
    }

    private func play() {
        continueAfterFailure = false
        app.launchEnvironment["DUCK_FRESH"] = "1"
        app.launchEnvironment["DUCK_NEARBY_TEST"] = "1"
        app.launch()
        press("Play with no internet")
        XCTAssertTrue(app.images["Seat 1 QR code"].waitForExistence(timeout: 5))
        press("Next seat")
        XCTAssertTrue(app.images["Seat 2 QR code"].exists)
        XCTAssertFalse(app.images["Seat 1 QR code"].exists)
        press("Back")
        press("Connect five test phones")
        XCTAssertTrue(app.staticTexts["5 phones are in."].waitForExistence(timeout: 3))
        press("Everyone is in")
        press("They all match")
        press("Start the round")
        for seat in 1...5 {
            press("Next screen")
            XCTAssertTrue(app.staticTexts["Room with no internet. Your arrow stays on this phone until the round is closed."].waitForExistence(timeout: 4))
            XCTAssertFalse(app.buttons["Lock my arrow"].exists)
            press("They match")
            XCTAssertTrue(app.staticTexts["Seat \(seat) of 5"].waitForExistence(timeout: 4))
            tap(app.switches["Stay here"].firstMatch)
            press("Lock my arrow")
            if seat < 5 {
                press("Word")
                press("somebody")
                press("I chose this")
                XCTAssertTrue(app.staticTexts["Waiting for the others."].waitForExistence(timeout: 4))
            }
        }
        XCTAssertTrue(app.staticTexts["Seat 5. Stays put."].waitForExistence(timeout: 5))
        press("Next screen")
        for seat in 1...5 { XCTAssertTrue(app.staticTexts["Seat \(seat). Stays put."].waitForExistence(timeout: 4)) }
        press("Finish")
        XCTAssertTrue(app.staticTexts["Read this out loud."].waitForExistence(timeout: 4))
        press("Done")
    }

    private func press(_ name: String) { tap(app.buttons[name].firstMatch) }

    private func tap(_ element: XCUIElement) {
        XCTAssertTrue(element.waitForExistence(timeout: 5))
        for _ in 0..<18 {
            if element.isHittable { break }
            // Scroll beside the map so a swipe cannot draw an arrow.
            let back = element.frame.midY < app.frame.midY
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.025, dy: back ? 0.35 : 0.65))
            let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.025, dy: back ? 0.65 : 0.35))
            start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.05)
        }
        XCTAssertTrue(element.isHittable)
        // Page ignores taps on the main button for its first 400 ms.
        if ["Everyone is in", "They all match", "They match", "Start the round", "Done"].contains(element.label) {
            Thread.sleep(forTimeInterval: 0.5)
        }
        element.tap()
    }
}
#endif
