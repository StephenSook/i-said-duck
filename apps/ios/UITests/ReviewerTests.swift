import XCTest

#if DEBUG
@MainActor final class ReviewerTests: XCTestCase {
    private let app = XCUIApplication()
    private var map: XCUIElement { app.descendants(matching: .any)["map"].firstMatch }
    private let draw = "Draw what you would do"
    private let large = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    override func setUp() async throws {
        continueAfterFailure = false
        app.launchEnvironment["DUCK_FRESH"] = "1"
        XCUIDevice.shared.orientation = .portrait
    }

    private func reopen() {
        app.terminate()
        app.launchEnvironment["DUCK_FRESH"] = "0"
        app.launch()
        if app.launchArguments.contains("-joinRoom") { press(app.buttons["Join"]) }
    }

    private func reach(_ item: XCUIElement, back: Bool = false) {
        XCTAssertTrue(item.waitForExistence(timeout: 5))
        let fixed = [draw, "Play the example", "Join a room", "Lock my arrow", "Change the words", "Back to the arrows"]
        let footers = app.buttons.matching(NSPredicate(format: "label IN %@", fixed))
        // A control behind the fixed button can still report itself as hittable.
        // A drag that starts near your own dot draws, also from the edge of a small phone. So if the page stays put, try the middle.
        var x = 0.03
        for _ in 0..<24 {
            // The first page can lie under a live room with its buttons still listed. Only a button on top can cover.
            let hidden = !fixed.contains(item.label) && footers.allElementsBoundByIndex.contains { $0.isHittable && item.frame.maxY > $0.frame.minY }
            if item.isHittable && !hidden { return }
            let before = item.frame.minY
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: back ? 0.25 : 0.55))
            let end = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: back ? 0.55 : 0.25))
            start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.05)
            if abs(item.frame.minY - before) < 4 { x = x == 0.03 ? 0.5 : 0.03 }
        }
        XCTFail("Cannot reach \(item.label)")
    }

    private func press(_ item: XCUIElement, back: Bool = false) {
        reach(item, back: back)
        // Page ignores taps on its footer during the first transition.
        Thread.sleep(forTimeInterval: 0.5)
        item.tap()
    }

    private func choose(_ name: String, _ value: String) {
        press(app.buttons[name])
        let row = app.buttons[value].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 3))
        row.tap()
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label == %@ AND value == %@", name, value)).firstMatch.waitForExistence(timeout: 3))
    }

    func testReopenMyWords() {
        app.launch()
        press(app.buttons["Use my words"])
        let field = app.textFields["Your sentence"]
        press(field)
        field.typeText(" Wait here.")
        let typed = field.value as? String
        XCTAssertTrue(typed?.contains("Wait here.") == true)
        reopen()
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        XCTAssertEqual(field.value as? String, typed)
        let first = app.switches["One person clears it with an ability"].firstMatch
        let other = app.switches["Nobody spends anything on it"].firstMatch
        press(first)
        press(other)
        reopen()
        XCTAssertTrue(other.waitForExistence(timeout: 5))
        XCTAssertEqual(field.value as? String, typed)
        XCTAssertEqual(first.value as? String, "0")
        XCTAssertEqual(other.value as? String, "1")
    }

    func testStayDoesNotMoveDroneToStartAfterRestart() {
        app.launch()
        press(app.buttons[draw])
        press(app.switches["Stay here"].firstMatch)
        choose("Ability", "Drone")
        reopen()
        choose("Go to", "The corner")
        XCTAssertEqual(app.buttons["Use it"].value as? String, "At the end")
    }

    func testSoloResumesDrawingThenTable() {
        app.launch()
        press(app.buttons[draw])
        XCTAssertTrue(map.waitForExistence(timeout: 5))
        XCTAssertTrue(map.label.contains("one opponent"))
        choose("Go to", "Garden")
        choose("Leave", "After 1 second")
        choose("Ability", "Drone")
        choose("Use it", "50% of the way")
        reopen()
        XCTAssertTrue(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 5))
        XCTAssertEqual(app.buttons["Go to"].value as? String, "Garden")
        XCTAssertEqual(app.buttons["Leave"].value as? String, "After 1 second")
        XCTAssertEqual(app.buttons["Use it"].value as? String, "50% of the way")
        press(app.buttons["Lock my arrow"])
        XCTAssertTrue(app.staticTexts["Seat 2 of 5"].waitForExistence(timeout: 5))
        XCTAssertEqual(app.buttons["Ability"].value as? String, "None")
        press(app.switches["Stay here"].firstMatch)
        XCTAssertTrue(app.staticTexts["You stay on your dot."].waitForExistence(timeout: 3))
        reopen()
        XCTAssertTrue(app.staticTexts["You stay on your dot."].waitForExistence(timeout: 5))
        press(app.buttons["Show it now, with 1 of 5"])
        press(app.buttons["Open table"])
        XCTAssertTrue(app.sliders["Time"].waitForExistence(timeout: 5))
        reopen()
        XCTAssertTrue(app.sliders["Time"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Seat 2. No answer"].exists)
    }

    func testAboutAndStartWithoutSite() {
        app.launchEnvironment["DUCK_TEST_SITE"] = ""
        app.launch()
        XCTAssertTrue(app.buttons[draw].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Join a room"].exists)
        press(app.buttons["About"])
        for phrase in ["seat number", "word you tap", "name", "makes a seat key", "sends it back", "24 hours", "coach saves"] {
            XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", phrase)).firstMatch.waitForExistence(timeout: 3), phrase)
        }
        XCTAssertFalse(app.links["Privacy policy"].exists)
        XCTAssertTrue(app.staticTexts["Be kind"].exists)
        XCTAssertTrue(app.staticTexts["Words in a room come from people you know. If somebody writes something bad, leave the room and tell us."].exists)
        reach(app.links["Report a problem"])
        // This test bundle takes its version from the same settings as the app.
        let info = Bundle(for: Self.self).infoDictionary!
        reach(app.staticTexts["Version \(info["CFBundleShortVersionString"]!) (\(info["CFBundleVersion"]!))"])
    }

    func testSiteOffersJoinAndPrivacy() {
        app.launchEnvironment["DUCK_TEST_SITE"] = "https://example.org"
        app.launch()
        XCTAssertTrue(app.buttons["Join a room"].waitForExistence(timeout: 5))
        press(app.buttons["About"])
        XCTAssertTrue(app.links["Privacy policy"].waitForExistence(timeout: 5))
    }

    // A made-up player view. The live scene has no opponent and is absent from the solo files.
    private func live(_ phase: String = "drawing") {
        let round = """
        "id":"one","wording":"Go","roundEndsAt":20,
        "scene":{"madeUp":true,"id":"only-live","players":[
          {"seat":1,"ours":true,"x":6,"y":6},{"seat":2,"ours":true,"x":7,"y":21},
          {"seat":3,"ours":true,"x":5,"y":29},{"seat":4,"ours":true,"x":15,"y":25},
          {"seat":5,"ours":true,"x":19,"y":34}]},
        "notes":{"text":"Watch here.","early":{"hits":1,"rounds":2,"from":"2030-01-01","to":"2030-01-02"},
                 "spotLevel":0,"spot":[{"x":5,"y":5},{"x":7,"y":5},{"x":6,"y":7}]}
        """
        let answer = #"{"roundId":"one","seat":1,"path":[{"x":6,"y":6}],"hold":true,"stamp":null,"leaveAt":0,"endLevel":0}"#
        let view = phase == "revealed" ? """
        {"phase":"revealed","now":{\(round),"entryAt":7,"answers":[\(answer)],"goals":[],"reasons":[],
        "reading":{"goalsMet":[],"sure":true,"groups":[],"uncoveredFor":0,"seats":[1],"arrivals":[{"seat":1,"at":0}]}},
        "before":null,"control":null}
        """ : """
        {"phase":"drawing","round":{\(round)},"mine":\(phase == "locked" ? answer : "null"),"myReason":null}
        """
        if !app.launchArguments.contains("-joinRoom") {
            app.launchArguments += ["-joinRoom", "http://localhost/play#abcdefghijklmnopqrstuv.abcdefghijklmnopqrstuw"]
        }
        app.launchEnvironment["DUCK_TEST_VIEW"] = view
    }

    func testLiveDraftSurvivesRelaunchUntilLeave() {
        live()
        app.launch()
        press(app.buttons["Join"])
        XCTAssertTrue(map.waitForExistence(timeout: 5))
        XCTAssertFalse(map.label.contains("opponent"))
        press(app.switches["Stay here"].firstMatch)
        XCTAssertTrue(app.staticTexts["You stay on your dot."].waitForExistence(timeout: 3))
        reopen()
        XCTAssertTrue(app.staticTexts["You stay on your dot."].waitForExistence(timeout: 5))
        press(app.buttons["Leave room"], back: true)
        XCTAssertTrue(app.buttons[draw].waitForExistence(timeout: 5))
        reopen()
        XCTAssertTrue(map.waitForExistence(timeout: 5))
        XCTAssertEqual(app.switches["Stay here"].firstMatch.value as? String, "0")
    }

    func testServerLockClearsDraft() {
        live()
        app.launch()
        press(app.buttons["Join"])
        press(app.switches["Stay here"].firstMatch)
        XCTAssertTrue(app.staticTexts["You stay on your dot."].waitForExistence(timeout: 3))
        live("locked")
        reopen()
        XCTAssertTrue(app.staticTexts["Which word did you act on?"].waitForExistence(timeout: 5))
        live()
        reopen()
        XCTAssertTrue(map.waitForExistence(timeout: 5))
        XCTAssertEqual(app.switches["Stay here"].firstMatch.value as? String, "0")
    }

    func testLargestOptionalChoiceWithWord() {
        app.launchArguments = large
        live("locked")
        app.launch()
        press(app.buttons["Join"])
        choose("Word", "go")
        reach(app.staticTexts["Were you sure?"])
        let sure = app.switches["Sure"].firstMatch
        let guessing = app.switches["Guessing"].firstMatch
        for item in [sure, guessing] {
            reach(item)
            XCTAssertEqual(item.value as? String, "0")
            XCTAssertGreaterThanOrEqual(item.frame.height, 48)
            XCTAssertGreaterThanOrEqual(item.frame.minX, app.frame.minX)
            XCTAssertLessThanOrEqual(item.frame.maxX, app.frame.maxX)
        }
        press(sure, back: true)
        XCTAssertEqual(sure.value as? String, "1")
        press(guessing)
        XCTAssertEqual(sure.value as? String, "0")
        XCTAssertEqual(guessing.value as? String, "1")
        press(guessing)
        XCTAssertEqual(guessing.value as? String, "0")
        let send = app.buttons["I chose this"]
        reach(send)
        XCTAssertTrue(send.isEnabled)
        press(send)
        XCTAssertFalse(send.isEnabled)
        XCTAssertFalse(guessing.isEnabled)
    }

    func testLargestLiveHeaderScrollsWithPage() {
        app.launchArguments = large
        live()
        app.launch()
        press(app.buttons["Join"])
        let status = app.staticTexts["Connected"]
        XCTAssertTrue(status.waitForExistence(timeout: 5))
        XCTAssertTrue(status.isHittable)
        let lock = app.buttons["Lock my arrow"]
        reach(lock)
        XCTAssertTrue(lock.isHittable)
        XCTAssertFalse(status.isHittable)
        press(app.buttons["Leave room"], back: true)
        XCTAssertTrue(app.buttons[draw].waitForExistence(timeout: 5))
    }

    func testLiveTableLeavesFourSeatsEmpty() {
        live("revealed")
        app.launch()
        press(app.buttons["Join"])
        press(app.buttons["Open table"])
        let slider = app.sliders["Time"]
        reach(slider)
        XCTAssertFalse(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'You drew every answer'")).firstMatch.exists)
        var readings = Set<String>()
        for value in [0.0, 0.5, 1.0] {
            slider.adjust(toNormalizedSliderPosition: CGFloat(value))
            let reading = slider.value as? String ?? ""
            readings.insert(reading)
            XCTAssertTrue(reading.contains("Seat 1."))
            XCTAssertFalse(reading.contains("Seat 2."))
            for seat in 2...5 { XCTAssertTrue(app.staticTexts["Seat \(seat). No answer"].exists) }
        }
        XCTAssertEqual(readings.count, 3)
        press(app.buttons["Back to the arrows"])
        XCTAssertTrue(app.buttons["Open table"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Leave room"].exists)
    }
}
#endif
