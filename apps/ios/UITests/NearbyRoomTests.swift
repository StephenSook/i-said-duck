#if DEBUG
import XCTest

@MainActor final class NearbyRoomTests: XCTestCase {
    private let app = XCUIApplication()

    func testCoachAndFivePlayers() { play() }

    func testTwoPlayersChooseWhenToOpen() {
        continueAfterFailure = false
        app.launchEnvironment["DUCK_FRESH"] = "1"
        app.launchEnvironment["DUCK_NEARBY_TEST"] = "2"
        app.launch()
        press("Play with no internet")
        XCTAssertTrue(app.buttons["Send this code"].waitForExistence(timeout: 5))
        press("Connect two test phones")
        XCTAssertTrue(app.staticTexts["2 phones are in."].waitForExistence(timeout: 3))
        XCTAssertFalse(app.buttons["Send this code"].exists)
        XCTAssertFalse(app.images["Seat 1 QR code"].exists)
        press("Next seat")
        XCTAssertFalse(app.buttons["Send this code"].exists)
        press("Next seat")
        XCTAssertTrue(app.images["Seat 3 QR code"].exists)
        XCTAssertEqual(app.buttons.matching(identifier: "Send this code").count, 1)
        press("Everyone is in")
        press("They all match")
        XCTAssertTrue(app.staticTexts["With fewer than three players, each player opens their own arrow."].waitForExistence(timeout: 3))
        let around = app.switches["Everyone goes around it"].firstMatch
        tap(around)
        XCTAssertEqual(around.value as? String, "1")
        press("Start the round")
        for _ in 1...2 {
            press("Next screen")
            press("They match")
            tap(app.switches["Stay here"].firstMatch)
            press("Lock my arrow")
            press("Lock without a reason")
        }
        // Seat two, then seat one. The coach is between them in the test switcher.
        XCTAssertTrue(app.staticTexts["Fewer than three phones signed."].waitForExistence(timeout: 4))
        XCTAssertFalse(app.buttons["Open table"].exists)
        press("Open my arrow")
        press("Next screen")
        press("Next screen")
        XCTAssertTrue(app.staticTexts["Fewer than three phones signed."].waitForExistence(timeout: 4))
        press("Open my arrow")
        press("Next screen")
        press("Next screen")
        XCTAssertFalse(app.buttons["Pick up your phones"].exists)
        XCTAssertTrue(app.staticTexts["Seat 3. Did not lock."].waitForExistence(timeout: 3))
        press("Open table")
        XCTAssertTrue(app.staticTexts["Seat 3. Did not lock."].waitForExistence(timeout: 3))
        press("Back to the arrows")
        // Going back keeps the answers for the next try.
        for _ in 1...2 {
            press("Change the words")
            XCTAssertTrue(around.waitForExistence(timeout: 3))
            XCTAssertEqual(around.value as? String, "1")
            press("Back to the arrows")
        }
        press("Finish")
        let open = app.switches["Leave this open on purpose."].firstMatch
        if open.waitForExistence(timeout: 2) { tap(open) }
        press("Make the card")
        press("Done")
    }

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
        let reminder = app.staticTexts["Keep the app open to see the arrows."]
        XCTAssertFalse(reminder.exists)
        press("Show the six digits")
        XCTAssertTrue(app.staticTexts["5 phones are in."].waitForExistence(timeout: 3))
        press("Back")
        press("Opponent")
        pick("The Swans")
        press("Start the round")
        XCTAssertTrue(app.buttons["Show the six digits"].waitForExistence(timeout: 3))
        for seat in 1...5 {
            press("Next screen")
            XCTAssertTrue(app.staticTexts["Room with no internet. Your arrow stays on this phone until the round is closed."].waitForExistence(timeout: 4))
            XCTAssertFalse(app.buttons["Lock my arrow"].exists)
            press("They match")
            XCTAssertTrue(app.staticTexts["Seat \(seat) of 5"].waitForExistence(timeout: 4))
            if seat == 1 && app.launchEnvironment["DUCK_STILL"] == "1" {
                // Nothing is drawn yet. The whole reason must be on the screen without a scroll.
                press("Lock my arrow")
                let why = app.staticTexts["There is no path yet. Drag from your dot to where you would go."]
                XCTAssertTrue(why.waitForExistence(timeout: 3))
                Thread.sleep(forTimeInterval: 0.6)
                XCTAssertTrue(app.frame.contains(why.frame), "\(why.frame)")
            }
            tap(app.switches["Stay here"].firstMatch)
            press("Lock my arrow")
            XCTAssertTrue(app.staticTexts["One question, then it locks"].waitForExistence(timeout: 4))
            XCTAssertFalse(reminder.exists)
            XCTAssertFalse(app.staticTexts["Locked in"].exists)
            XCTAssertTrue(app.buttons["Lock without a reason"].exists)
            if seat == 1 {
                press("Back to my arrow")
                press("Lock my arrow")
            }
            press("Word")
            pick("stairs")
            press("I chose this")
            if seat < 5 {
                XCTAssertTrue(app.staticTexts["Waiting for the others."].waitForExistence(timeout: 4))
                XCTAssertTrue(reminder.waitForExistence(timeout: 3))
            }
        }
        let pickup = app.buttons["Pick up your phones"]
        if app.launchEnvironment["DUCK_STILL"] == "1" {
            XCTAssertFalse(pickup.exists)
        } else {
            XCTAssertTrue(pickup.waitForExistence(timeout: 1))
            pickup.tap()
        }
        func held(_ seat: Int) -> XCUIElement {
            app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Seat \(seat). Stays put ")).firstMatch
        }
        XCTAssertTrue(held(5).waitForExistence(timeout: 5))
        replay()
        press("Next screen")
        for seat in 1...5 { XCTAssertTrue(held(seat).waitForExistence(timeout: 4)) }
        XCTAssertTrue(app.staticTexts["Seat 5, \"stairs\". I chose this."].waitForExistence(timeout: 4))
        XCTAssertTrue(app.buttons["Show the six digits"].exists)
        replay()
        press("Finish")
        let open = app.switches["Leave this open on purpose."].firstMatch
        if open.waitForExistence(timeout: 2) { tap(open) }
        press("Make the card")
        XCTAssertTrue(app.staticTexts["Read this out loud."].waitForExistence(timeout: 4))
        XCTAssertTrue(app.buttons["Share this card"].exists)
        XCTAssertTrue(app.buttons["Share as picture"].exists)
        press("Copy for team chat")
        XCTAssertTrue(app.staticTexts["Copied."].waitForExistence(timeout: 3))
        press("Done")
    }

    private func replay() {
        XCTAssertTrue(app.sliders["Replay time"].waitForExistence(timeout: 4))
        press("Play it back")
        press("Pause")
        press("Open table")
        XCTAssertTrue(app.staticTexts["Table view"].waitForExistence(timeout: 4))
        press("Back to the arrows")
    }

    /// A row in an open menu. The menu grows into place, and a scroll beside it would close it.
    private func pick(_ name: String) {
        let row = app.buttons[name].firstMatch
        _ = row.waitForExistence(timeout: 2)
        // With very large text a long menu shows only a few rows and makes the rest later, so scroll inside it, as a person would.
        for _ in 0..<12 {
            Thread.sleep(forTimeInterval: 0.5)
            if row.exists && row.isHittable { break }
            let menu = app.collectionViews.firstMatch
            if menu.exists { menu.swipeUp(velocity: .slow) }
        }
        XCTAssertTrue(row.exists && row.isHittable, "\(name) \(app.collectionViews.count)")
        row.tap()
    }

    private func press(_ name: String) { tap(app.buttons[name].firstMatch) }

    /// The main button covers the end of the page, and the element below it still counts as one that can be tapped.
    private func underTheMainButton(_ element: XCUIElement) -> Bool {
        for name in ["Draw what you would do", "Lock my arrow", "Change the words", "Start the round", "Copy for team chat"] where element.label != name {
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
        if ["Everyone is in", "They all match", "They match", "Back", "Lock my arrow", "Start the round", "Open my arrow", "Back to the arrows", "Copy for team chat", "Done"].contains(element.label) {
            Thread.sleep(forTimeInterval: 0.5)
        }
        element.tap()
    }
}
#endif
