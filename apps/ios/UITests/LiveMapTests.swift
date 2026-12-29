import XCTest

#if DEBUG
@MainActor final class LiveMapTests: XCTestCase {
    private let app = XCUIApplication()
    private let site = "https://example.org"
    private let pair = String(repeating: "a", count: 22) + "." + String(repeating: "b", count: 22)
    private var link: String { site + "/play#" + pair }
    private var map: XCUIElement { app.descendants(matching: .any)["map"].firstMatch }
    private let round = """
    "id":"one","wording":"Go","roundEndsAt":20,
    "scene":{"madeUp":true,"id":"only-live","players":[
      {"seat":1,"ours":true,"x":6,"y":6},{"seat":2,"ours":true,"x":18,"y":18},
      {"seat":3,"ours":true,"x":18,"y":18},{"seat":4,"ours":true,"x":15,"y":25},
      {"seat":5,"ours":true,"x":19,"y":34}]},
    "notes":{"text":"Watch here.","early":{"hits":1,"rounds":2,"from":"2030-01-01","to":"2030-01-02"},
      "spotLevel":0,"spot":[{"x":5,"y":18},{"x":7,"y":18},{"x":6,"y":20}]}
    """

    override func setUp() async throws {
        continueAfterFailure = false
        app.launchEnvironment["DUCK_FRESH"] = "1"
        app.launchEnvironment["DUCK_TEST_SITE"] = site
        app.launchEnvironment["DUCK_TEST_OPEN"] = link
        app.launchEnvironment["DUCK_TEST_VIEW"] = """
        {"phase":"drawing","round":{\(round)},"mine":null,"myReason":null}
        """
    }

    private func openAndJoin() {
        app.launch()
        let join = app.alerts.buttons["Join"]
        XCTAssertTrue(join.waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Leave room"].exists)
        XCTAssertFalse(app.alerts.firstMatch.label.contains(String(pair.suffix(22))))
        join.tap()
    }

    func testColdInviteAndDetour() {
        openAndJoin()
        XCTAssertTrue(app.staticTexts["Connected"].waitForExistence(timeout: 5))
        XCTAssertTrue(map.waitForExistence(timeout: 5))
        XCTAssertTrue(map.label.contains("seat 1"))
        map.coordinate(withNormalizedOffset: CGVector(dx: 40.0 / 76, dy: 6.0 / 52)).tap()
        let walked = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'You leave at'")).firstMatch
        XCTAssertTrue(walked.waitForExistence(timeout: 3))
    }

    func testDragBesideWall() {
        openAndJoin()
        XCTAssertTrue(map.waitForExistence(timeout: 5))
        let start = map.coordinate(withNormalizedOffset: CGVector(dx: 6.0 / 76, dy: 6.0 / 52))
        let edge = map.coordinate(withNormalizedOffset: CGVector(dx: 25.0 / 76, dy: 12.0 / 52))
        start.press(forDuration: 0.15, thenDragTo: edge.withOffset(CGVector(dx: 4, dy: 0)), withVelocity: .slow, thenHoldForDuration: 0.1)
        XCTAssertTrue(app.staticTexts["You leave at 0 s and get there at 4 s."].waitForExistence(timeout: 3))
    }

    func testCrowdedSeatLeaders() {
        openAndJoin()
        XCTAssertTrue(map.waitForExistence(timeout: 5))
        XCTAssertTrue((map.value as? String ?? "").contains("Lines point to seats 2 and 3."))
        let picture = XCTAttachment(screenshot: map.screenshot())
        picture.lifetime = .keepAlways
        add(picture)
    }

    private func returnToApp() {
        XCUIDevice.shared.press(.home)
        app.activate()
    }

    func testWarmInviteProtectsDrawing() {
        app.launchEnvironment["DUCK_TEST_OPEN"] = nil
        app.launchEnvironment["DUCK_TEST_RETURN"] = link
        app.launch()
        let draw = app.buttons["Draw what you would do"]
        XCTAssertTrue(draw.waitForExistence(timeout: 5))
        draw.tap()
        XCTAssertTrue(map.waitForExistence(timeout: 5))
        returnToApp()
        XCTAssertTrue(app.buttons["Stay"].waitForExistence(timeout: 5))
        app.buttons["Stay"].tap()
        XCTAssertTrue(app.buttons["Lock my arrow"].exists)
        XCTAssertFalse(app.buttons["Leave room"].exists)
        returnToApp()
        XCTAssertTrue(app.buttons["Join"].waitForExistence(timeout: 5))
        app.buttons["Join"].tap()
        XCTAssertTrue(app.buttons["Leave room"].waitForExistence(timeout: 5))
    }

    func testWarmInviteProtectsRoom() {
        app.launchEnvironment["DUCK_TEST_RETURN"] = site + "/play#" + pair.replacingOccurrences(of: "a", with: "c")
        openAndJoin()
        XCTAssertTrue(app.buttons["Leave room"].waitForExistence(timeout: 5))
        returnToApp()
        XCTAssertTrue(app.buttons["Stay"].waitForExistence(timeout: 5))
        app.buttons["Stay"].tap()
        XCTAssertTrue(app.staticTexts["Connected"].waitForExistence(timeout: 5))
    }

    func testBadLinksShowNoCode() {
        for link in ["https://other.test/play#" + pair, site + "/coach#" + pair] {
            app.launchEnvironment["DUCK_TEST_OPEN"] = link
            app.launch()
            XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout: 5))
            XCTAssertFalse(app.alerts.firstMatch.label.contains(String(pair.suffix(22))))
            XCTAssertFalse(app.buttons["Leave room"].exists)
            app.terminate()
        }
    }

    private func reveal(reduced: Bool, corrected: Bool = false) {
        app.launchEnvironment["DUCK_TEST_STILL"] = reduced ? "1" : "0"
        app.launchEnvironment["DUCK_TEST_VIEW"] = """
        {"phase":"revealed","now":{\(round),"entryAt":2,
         "answers":[{"roundId":"one","seat":1,"path":[{"x":6,"y":6},{"x":6,"y":30}],"stamp":null,"leaveAt":1,"endLevel":0}],
         \(corrected ? #""coachReading":[1],"# : "")
         "goals":[],"reasons":[],"reading":{"goalsMet":[],"sure":true,"groups":[],"uncoveredFor":1,"seats":[],
         "arrivals":[{"seat":1,"at":3}]}},"before":null,"control":null}
        """
        openAndJoin()
    }

    func testLiveCorrectionIsReadOnly() {
        reveal(reduced: true, corrected: true)
        XCTAssertTrue(app.staticTexts["Seat 1 cleared it."].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Our reading was that nobody cleared it."].exists)
        XCTAssertTrue((app.sliders["Replay time"].value as? String)?.contains(", Seat 1.") == true)
        XCTAssertFalse(app.buttons["Use our reading"].exists)
        XCTAssertFalse(app.buttons["I read it differently"].exists)
    }

    func testCorrectedFinishAtLargestSize() {
        app.launchArguments = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
        let count = #"{"hits":1,"rounds":2,"from":"2030-01-01","to":"2030-01-02"}"#
        let line = "The coach read it this way. The coach cannot tell. Our reading was that Seat 1 cleared it. Still open: nobody has this job."
        app.launchEnvironment["DUCK_TEST_VIEW"] = """
        {"madeUp":true,"phase":"finished","line":"\(line)","mine":"\(line)",
         "card":{"who":"","withWhat":"","when":"","skipIf":"","leftOpen":true,"early":\(count),"later":\(count),"others":\(count)}}
        """
        openAndJoin()
        let text = app.staticTexts[line]
        XCTAssertTrue(text.waitForExistence(timeout: 5))
        XCTAssertEqual(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'The coach read it this way.'")).count, 1)
        XCTAssertLessThanOrEqual(text.frame.width, app.frame.width)
        let guide = app.staticTexts["Use this card the day before. Keep it out of the match."]
        for _ in 0..<12 where !guide.isHittable { app.swipeUp() }
        XCTAssertTrue(guide.isHittable)
        XCTAssertLessThanOrEqual(text.frame.maxY, guide.frame.minY)
    }

    /// Nobody looks at the Lock Screen while the app is open, so the update has to stay when the app goes away.
    func testLockScreenKeepsTheLastUpdate() throws {
        guard UIDevice.current.userInterfaceIdiom == .phone else { throw XCTSkip("Made for a phone.") }
        openAndJoin()
        let show = app.buttons["Show room on the Lock Screen"]
        XCTAssertTrue(show.waitForExistence(timeout: 5))
        for _ in 0..<4 where !show.isHittable { app.swipeUp() }
        show.tap()
        XCTAssertTrue(app.buttons["Stop showing on the Lock Screen"].waitForExistence(timeout: 5))
        XCUIDevice.shared.press(.home)
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        // Pulling down from the top opens the same list that the Lock Screen shows.
        board.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0))
            .press(forDuration: 0.1, thenDragTo: board.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8)))
        XCTAssertTrue(board.staticTexts["Room open."].waitForExistence(timeout: 10))
        XCTAssertTrue(board.staticTexts["Open the app to see the room now."].waitForExistence(timeout: 10))
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.lifetime = .keepAlways
        add(shot)
        app.activate()
        XCTAssertTrue(app.buttons["Stop showing on the Lock Screen"].waitForExistence(timeout: 5))
        app.buttons["Stop showing on the Lock Screen"].tap()
    }

    func testLiveClockAndEmptySeats() {
        reveal(reduced: false)
        let slider = app.sliders["Replay time"]
        XCTAssertTrue(slider.waitForExistence(timeout: 5))
        let play = app.buttons["Play it back"]
        XCTAssertFalse(app.buttons["I read it differently"].exists)
        if !play.isHittable { app.swipeUp() }
        play.tap()
        XCTAssertTrue(app.buttons["Pause"].waitForExistence(timeout: 2))
        XCTAssertTrue(app.staticTexts["Open"].waitForExistence(timeout: 4))
        XCTAssertTrue(app.staticTexts["Covered"].waitForExistence(timeout: 3))
        app.buttons["Pause"].tap()
        var readings = Set<String>()
        for value in [0.0, 0.5, 1.0] {
            slider.adjust(toNormalizedSliderPosition: CGFloat(value))
            let reading = slider.value as? String ?? ""
            XCTAssertTrue(reading.contains("Seat 1."))
            for seat in 2...5 { XCTAssertFalse(reading.contains("Seat \(seat).")) }
            readings.insert(reading)
        }
        XCTAssertEqual(readings.count, 3)
        XCTAssertTrue(app.staticTexts["Seats 2, 3, 4 and 5: no answer."].exists)
    }

    func testALookAtTheTableKeepsTheReplayPlace() {
        reveal(reduced: false)
        let slider = app.sliders["Replay time"]
        XCTAssertTrue(slider.waitForExistence(timeout: 5))
        slider.adjust(toNormalizedSliderPosition: 0.3)
        let place = slider.value as? String
        let table = app.buttons["Open table"]
        if !table.isHittable { app.swipeUp() }
        table.tap()
        let back = app.buttons["Back to the arrows"]
        XCTAssertTrue(back.waitForExistence(timeout: 5))
        back.tap()
        XCTAssertTrue(slider.waitForExistence(timeout: 5))
        XCTAssertNotNil(place)
        XCTAssertEqual(slider.value as? String, place)
    }

    func testReducedMotionOpensStill() {
        reveal(reduced: true)
        let slider = app.sliders["Replay time"]
        XCTAssertTrue(slider.waitForExistence(timeout: 5))
        let initial = slider.value as? String
        XCTAssertTrue(initial?.contains("Stopped") == true)
        XCTAssertTrue(app.buttons["Play it back"].exists)
        XCTAssertEqual(slider.value as? String, initial)
    }
}
#endif
