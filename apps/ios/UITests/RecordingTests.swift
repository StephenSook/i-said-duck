import XCTest

@MainActor final class RecordingTests: XCTestCase {
    private let app = XCUIApplication()

    private func press(_ button: XCUIElement) {
        XCTAssertTrue(button.waitForExistence(timeout: 5))
        for _ in 0..<16 where !button.isHittable { app.swipeUp() }
        XCTAssertGreaterThanOrEqual(button.frame.height, 48)
        button.tap()
    }

    private func open(broken: Bool = false) throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "recorded-session", withExtension: "json"))
        let session = try String(contentsOf: url, encoding: .utf8)
        let rows = broken ? session.replacing("2030-01-03", with: "2030-02-30") : session
        app.launchEnvironment["DUCK_FRESH"] = "1"
        app.launchEnvironment["DUCK_TEST_INDEX"] = """
        [{"madeUp":true,"group":"Group 1","people":5,"consent":"2030-01-02","scene":0,"kind":"first",
          "wording":"Somebody clear the alarm box before we go in.","recordedOn":"2030-01-02","sawRoundBefore":false}]
        """
        app.launchEnvironment["DUCK_TEST_ANSWERS"] = "[\(rows)]"
        app.launch()
        press(app.buttons.element(matching: NSPredicate(format: "label BEGINSWITH 'Group 1. Recorded run'")))
        XCTAssertFalse(app.staticTexts["New words: now"].exists)
    }

    func testDrawAtLargestSize() throws {
        continueAfterFailure = false
        app.launchArguments = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        try open()
        press(app.switches["Stay here"].firstMatch)
        press(app.buttons["Lock my arrow"])
        XCTAssertTrue(app.staticTexts["Group 1. 5 people. 2 rounds."].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["You"].exists)
        let first = app.staticTexts["First words"]
        let next = app.staticTexts["New words: now"]
        XCTAssertTrue(first.exists && next.exists)
        XCTAssertLessThan(first.frame.minY, next.frame.minY)
        XCTAssertTrue(app.staticTexts["This does not match the answer the coach marked. The words left this open."].exists)
    }

    func testNoPartialResult() throws {
        continueAfterFailure = false
        try open(broken: true)
        press(app.buttons["Skip drawing, show the five"])
        XCTAssertTrue(app.staticTexts["We could not read this recording."].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["First words"].exists)
    }

    func testNoRecordings() {
        app.launchEnvironment["DUCK_FRESH"] = "1"
        app.launch()
        XCTAssertTrue(app.buttons["Draw what you would do"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Choose a recording"].exists)
        XCTAssertFalse(app.staticTexts["We could not read this recording."].exists)
    }
}
