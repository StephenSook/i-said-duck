import XCTest

@MainActor final class ExampleTests: XCTestCase {
    private let app = XCUIApplication()

    private func press(_ title: String) {
        let button = app.buttons[title]
        XCTAssertTrue(button.waitForExistence(timeout: 3))
        for _ in 0..<12 where !button.isHittable { app.swipeUp() }
        XCTAssertGreaterThanOrEqual(button.frame.height, 44)
        button.tap()
    }

    func testPauseBackgroundReplayAndReturn() {
        continueAfterFailure = false
        app.launchEnvironment["DUCK_FRESH"] = "1"
        app.launch()
        let play = app.buttons["Play the example"]
        XCTAssertTrue(play.waitForExistence(timeout: 5))
        XCTAssertTrue(play.isHittable)
        XCTAssertLessThanOrEqual(app.buttons["Draw what you would do"].frame.maxY, play.frame.minY)
        // Somebody with an invite finds the way in without scrolling.
        let join = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Join '")).firstMatch
        XCTAssertTrue(join.isHittable)
        XCTAssert(play.frame.maxY <= join.frame.minY || play.frame.maxX <= join.frame.minX)
        XCTAssert(app.images.element(matching: NSPredicate(format: "label CONTAINS 'Alarm box, 30 of 50'")).exists)
        press("Play the example")
        press("Close")
        press("Play the example")
        press("Pause")
        XCTAssertFalse(app.buttons["Try it yourself"].exists)
        press("Resume")
        XCUIDevice.shared.press(.home)
        app.activate()
        press("Resume")
        XCTAssertTrue(app.buttons["Play again"].waitForExistence(timeout: 16))
        press("Play again")
        XCTAssertFalse(app.buttons["Try it yourself"].exists)
        press("Close")
        press("Draw what you would do")
        XCTAssertTrue(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 3))
    }

    func testStillExampleAtLargestSize() {
        continueAfterFailure = false
        app.launchEnvironment["DUCK_FRESH"] = "1"
        app.launchEnvironment["DUCK_STILL_EXAMPLE"] = "1"
        app.launchArguments = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        app.launch()
        press("Play the example")
        let story = app.descendants(matching: .any).element(matching: NSPredicate(
            format: "label BEGINSWITH 'Example' AND label CONTAINS '5 arrows, 5 plans.' AND label CONTAINS 'Seat 2 has the job.'"
        ))
        XCTAssertTrue(story.waitForExistence(timeout: 3))
        XCTAssertFalse(app.buttons["I read it differently"].exists)
        XCTAssertFalse(app.buttons["Pause"].exists)
        XCTAssertFalse(app.buttons["Play again"].exists)
        press("Try it yourself")
        XCTAssertTrue(app.buttons["Draw what you would do"].waitForExistence(timeout: 3))
        XCTAssertTrue(app.buttons["Use my words"].exists)
    }
}
