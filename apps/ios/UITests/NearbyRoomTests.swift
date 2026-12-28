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
        press("Show the six digits")
        XCTAssertTrue(app.staticTexts["5 phones are in."].waitForExistence(timeout: 3))
        press("Back")
        press("Start the round")
        XCTAssertTrue(app.buttons["Show the six digits"].waitForExistence(timeout: 3))
        for seat in 1...5 {
            press("Next screen")
            XCTAssertTrue(app.staticTexts["Room with no internet. Your arrow stays on this phone until the round is closed."].waitForExistence(timeout: 4))
            XCTAssertFalse(app.buttons["Lock my arrow"].exists)
            press("They match")
            XCTAssertTrue(app.staticTexts["Seat \(seat) of 5"].waitForExistence(timeout: 4))
            tap(app.switches["Stay here"].firstMatch)
            press("Lock my arrow")
            XCTAssertTrue(app.staticTexts["One question, then it locks"].waitForExistence(timeout: 4))
            XCTAssertFalse(app.staticTexts["Locked in"].exists)
            XCTAssertTrue(app.buttons["Lock without a reason"].exists)
            if seat == 1 {
                press("Back to my arrow")
                press("Lock my arrow")
            }
            press("Word")
            pick("somebody")
            press("I chose this")
            if seat < 5 {
                XCTAssertTrue(app.staticTexts["Waiting for the others."].waitForExistence(timeout: 4))
            }
        }
        XCTAssertTrue(app.staticTexts["Seat 5. Stays put."].waitForExistence(timeout: 5))
        press("Next screen")
        for seat in 1...5 { XCTAssertTrue(app.staticTexts["Seat \(seat). Stays put."].waitForExistence(timeout: 4)) }
        XCTAssertTrue(app.staticTexts["Seat 5, \"somebody\". I chose this."].waitForExistence(timeout: 4))
        XCTAssertTrue(app.buttons["Show the six digits"].exists)
        press("Finish")
        XCTAssertTrue(app.staticTexts["Read this out loud."].waitForExistence(timeout: 4))
        press("Done")
    }

    /// A row in an open menu. The menu grows into place, and a scroll beside it would close it.
    private func pick(_ name: String) {
        let row = app.buttons[name].firstMatch
        let ready = expectation(for: NSPredicate(format: "exists == true AND hittable == true"), evaluatedWith: row)
        wait(for: [ready], timeout: 5)
        row.tap()
    }

    private func press(_ name: String) { tap(app.buttons[name].firstMatch) }

    /// The main button covers the end of the page, and the element below it still counts as one that can be tapped.
    private func underTheMainButton(_ element: XCUIElement) -> Bool {
        for name in ["Lock my arrow", "Change the words", "Start the round"] where element.label != name {
            let main = app.buttons[name].firstMatch
            if main.exists && main.isHittable && element.frame.maxY > main.frame.minY { return true }
        }
        return false
    }

    private func tap(_ element: XCUIElement) {
        XCTAssertTrue(element.waitForExistence(timeout: 5))
        for turn in 0..<40 {
            if element.isHittable && !underTheMainButton(element) { break }
            // Scroll at the very left edge. Near the map a finger still takes your dot, and at the right edge it takes the scroll bar.
            // Far off the page an element has no frame yet. Then the only way is on.
            let back = !element.frame.isEmpty && element.frame.midY < app.frame.minY + 120
            let from = [0.65, 0.45, 0.8][turn % 3]
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.008, dy: back ? 0.35 : from))
            let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.008, dy: back ? 0.65 : from - 0.25))
            start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.05)
        }
        // A tap while the page still glides only stops the page.
        var last = element.frame
        for _ in 0..<20 {
            Thread.sleep(forTimeInterval: 0.15)
            if element.frame == last { break }
            last = element.frame
        }
        XCTAssertTrue(element.isHittable && !underTheMainButton(element))
        // Page ignores taps on the main button for its first 400 ms.
        if ["Everyone is in", "They all match", "They match", "Back", "Lock my arrow", "Start the round", "Done"].contains(element.label) {
            Thread.sleep(forTimeInterval: 0.5)
        }
        element.tap()
    }
}
#endif
