import XCTest

/// Plays the whole loop the way a person would, and keeps a picture of every screen.
@MainActor final class LoopTests: XCTestCase {
    private let app = XCUIApplication()
    private var shots = 0
    private var prefix = ""
    private var faults: [String] = []
    private static let veryLargeText = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    override func setUp() async throws {
        continueAfterFailure = false
        app.launchEnvironment["DUCK_FRESH"] = "1"
        // A test that stopped early can leave the device on its side for the next one.
        XCUIDevice.shared.orientation = .portrait
    }

    func testWholeLoop() throws { try play(named: "normal", audit: true) }

    /// An iPad on its side has the map and the lists next to each other. The iPhone app is upright only.
    func testWholeLoopOnAnIPadOnItsSide() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad only")
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        try play(named: "on its side", audit: true)
    }

    func testWholeLoopAtTheLargestTextSize() throws {
        app.launchArguments = Self.veryLargeText
        try play(named: "largest", audit: false)
    }

    func testAnotherTeam() {
        app.launchArguments = Self.veryLargeText
        start()
        for place in ["Roof hatch", "Our turret", "The corner"] {
            if place == "The corner" {
                press(app.buttons["Way in"])
                press(app.buttons["Bakery door"])
            }
            XCTAssertFalse(app.buttons["Another team"].exists)
            press(app.buttons["Draw what you would do"])
            press(app.switches["Stay here"].firstMatch)
            lock()
            press(app.buttons["Show it now, with 1 of 5"])
            XCTAssertFalse(app.buttons["Another team"].exists)
            press(app.buttons["Finish with these words"])
            press(app.switches["Leave this open on purpose."].firstMatch)
            press(app.buttons["Make the card"])
            press(app.buttons["Another team"])
            XCTAssert(app.images.matching(NSPredicate(format: "label CONTAINS %@", place)).firstMatch.waitForExistence(timeout: 5))
        }
    }

    func testTheSixthRevealEndsWithAnExplicitOpenCard() throws {
        struct Shared: Decodable {
            struct Rounds: Decodable { let max: Int }
            let rounds: Rounds
        }
        let file = try XCTUnwrap(Bundle(for: LoopTests.self).url(forResource: "round", withExtension: "json"))
        let last = try JSONDecoder().decode(Shared.self, from: Data(contentsOf: file)).rounds.max
        start()
        press(app.buttons["Draw what you would do"])
        for round in 1...last {
            press(app.switches["Stay here"].firstMatch)
            lock()
            press(app.buttons["Show it now, with 1 of 5"])
            XCTAssert(app.staticTexts["This does not match the answer the coach marked. The words left this open."].exists)
            XCTAssertFalse(app.staticTexts["All five are you."].exists)
            if round < last {
                press(app.buttons[round == 1 ? "Change the words" : "Change the words again"])
                press(app.buttons["Try it on a similar round"])
            }
        }
        XCTAssertFalse(app.buttons["Change the words"].exists)
        XCTAssertFalse(app.buttons["Change the words again"].exists)
        press(app.buttons["Finish with these words"])
        let open = app.switches["Leave this open on purpose."].firstMatch
        XCTAssertEqual(open.value as? String, "0")
        press(app.buttons["Make the card"])
        XCTAssert(app.staticTexts.element(matching: NSPredicate(format: "label BEGINSWITH 'This plan does not match'")).exists)
        press(open)
        press(app.buttons["Make the card"])
        XCTAssert(app.staticTexts["Still open: nobody has this job."].exists)
    }

    func testCoachReading() {
        app.launchArguments = Self.veryLargeText
        start()
        press(app.buttons["Draw what you would do"])
        lockFromTheList(["The corner", "The corner"])
        press(app.buttons["Show it now, with 2 of 5"])
        let edit = app.buttons["I read it differently"]
        press(edit)
        XCTAssert(app.staticTexts["Who clears the spot?"].exists)
        press(app.switches["Nobody"].firstMatch)
        press(app.buttons["Cancel"])
        XCTAssertFalse(app.buttons["Use our reading"].exists)
        press(edit)
        press(app.switches["Two or more seats"].firstMatch)
        XCTAssert(app.staticTexts["Which seats?"].exists)
        press(app.switches["Seat 2"].firstMatch)
        XCTAssertFalse(app.buttons["Use my reading"].isEnabled)
        XCTAssertFalse(app.switches["Seat 3"].firstMatch.exists)
        reach(app.switches["Seat 1"].firstMatch, up: false).tap()
        press(app.buttons["Use my reading"])
        XCTAssert(app.staticTexts["Seats 1 and 2 cleared it."].exists)
        press(app.buttons["Use our reading"])
        press(edit)
        press(app.switches["One seat"].firstMatch)
        press(app.switches["Seat 1"].firstMatch)
        press(app.buttons["Use my reading"])
        app.terminate()
        app.launchEnvironment["DUCK_FRESH"] = "0"
        start()
        XCTAssert(app.staticTexts["Seat 1 cleared it."].waitForExistence(timeout: 4))
        XCTAssert(app.staticTexts["The coach read it this way."].exists)
        press(app.buttons["Open table"])
        XCTAssert(app.staticTexts["Times follow the drawn paths."].exists)
        press(app.buttons["Back to the arrows"])
        press(app.buttons["Change the words"])
        press(app.buttons["Try it on a similar round"])
        press(app.switches["Stay here"].firstMatch)
        lock()
        press(app.buttons["Show it now, with 1 of 5"])
        XCTAssertFalse(app.buttons["Use our reading"].exists)
        press(edit)
        press(app.switches["I cannot tell"].firstMatch)
        press(app.buttons["Use my reading"])
        press(app.buttons["Put both side by side"])
        XCTAssert(app.staticTexts["Before: the coach says Seat 1 cleared it. After: the coach cannot tell."].exists)
        press(app.buttons["Finish with these words"])
        XCTAssertFalse(app.textFields["With what?"].exists)
        press(app.switches["Leave this open on purpose."].firstMatch)
        press(app.buttons["Make the card"])
        XCTAssert(app.staticTexts["Round recap"].exists)
        let last = app.staticTexts["The coach cannot tell. Still open: nobody has this job."]
        let done = app.staticTexts.element(matching: NSPredicate(format: "label BEGINSWITH 'Done means:'"))
        XCTAssert(last.exists && done.exists)
        XCTAssertGreaterThanOrEqual(done.frame.minY, last.frame.maxY)
        XCTAssertGreaterThanOrEqual(done.frame.minX, app.frame.minX)
        XCTAssertLessThanOrEqual(done.frame.maxX, app.frame.maxX)
        press(app.buttons["Copy for team chat"])
        XCTAssert(app.staticTexts["Copied."].exists)
    }

    /// A round that is not finished comes back after the app closes, so it needs a way out.
    func testAStartedRoundHasAWayBackToTheFirstPage() {
        start()
        XCTAssertFalse(app.buttons["Start over"].exists)
        press(app.buttons["Draw what you would do"])
        press(app.switches["Stay here"].firstMatch)
        lock()
        press(app.buttons["Start over"])
        press(app.buttons["Keep playing"])
        XCTAssert(app.buttons["Show it now, with 1 of 5"].waitForExistence(timeout: 5))
        XCTAssert(app.buttons["Join a room"].exists)
        press(app.buttons["Join a room"])
        XCTAssert(app.buttons["Join"].waitForExistence(timeout: 5))
        press(app.buttons["Back"])
        XCTAssert(app.buttons["Show it now, with 1 of 5"].waitForExistence(timeout: 5))
        press(app.buttons["Show it now, with 1 of 5"])
        // A replay stops while the join page lies over it, and waits at its place.
        reach(app.buttons["Play it back"]).tap()
        XCTAssert(app.buttons["Pause"].waitForExistence(timeout: 2))
        app.swipeUp() // it is the last thing on the page, under the main button
        reach(app.buttons["Join a room"]).tap()
        XCTAssert(app.buttons["Join"].waitForExistence(timeout: 5))
        press(app.buttons["Back"])
        XCTAssert(app.buttons["Play it back"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["18 s"].exists)
        press(app.buttons["Start over"])
        press(app.buttons["Start again"])
        XCTAssert(app.buttons["Draw what you would do"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Start over"].exists)
    }

    func testTeamPlanAndSeatChoice() {
        start()
        press(app.buttons["Use my words"])
        press(app.switches["Nobody spends anything on it"].firstMatch)
        press(app.buttons["Draw what you would do"])
        for _ in 1...5 {
            press(app.switches["Stay here"].firstMatch)
            lock()
        }
        press(app.buttons["Show all five"])
        press(app.buttons["Write the last line"])
        XCTAssert(app.staticTexts["Nobody uses an ability here."].exists)
        XCTAssert(app.textFields["Change this if"].exists)
        XCTAssertFalse(app.textFields["With what?"].exists)
        let pick = app.switches["Give one player the job instead"].firstMatch
        press(pick)
        XCTAssert(app.textFields["With what?"].exists)
        XCTAssert(app.textFields["Skip it if"].exists)
        press(pick)
        press(app.buttons["Make the card"])
        XCTAssert(app.staticTexts["Nobody uses an ability here when we go in unless they move it."].exists)
        XCTAssert(app.buttons["Share as picture"].exists)
        press(app.buttons["Copy for team chat"])
        XCTAssert(app.staticTexts["Copied."].exists)
    }

    func testSkipCueReturnsToTheField() throws {
        start()
        press(app.buttons["Use my words"])
        press(app.switches["Everyone goes around it"].firstMatch)
        press(app.buttons["Draw what you would do"])
        press(app.switches["Stay here"].firstMatch)
        lock()
        press(app.buttons["Show it now, with 1 of 5"])
        press(app.buttons["Write the last line"])
        // One arrow is too few to name a seat, so the coach picks one first.
        press(app.buttons["Which seat?"].firstMatch)
        let seat = app.buttons["Seat 2"].firstMatch
        XCTAssert(seat.waitForExistence(timeout: 3))
        seat.tap()
        wait()
        let field = app.textFields["Skip it if"]
        let original = try XCTUnwrap(field.value as? String)
        // At its end, so deleting takes all of the old words.
        reach(field).coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.9)).tap()
        app.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: original.count) + "we leave\n")
        wait()
        press(app.buttons["Make the card"])
        let message = #"For "Skip it if", name one thing you can see about the other team. Try "their alarm box is gone"."#
        XCTAssert(app.staticTexts[message].exists)
        XCTAssert(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        app.typeText(" before their drone\n")
        wait()
        XCTAssert((field.value as? String)?.contains("their drone") == true)
        XCTAssertFalse(app.staticTexts[message].exists)
        press(app.buttons["Make the card"])
        XCTAssert(app.staticTexts["One job. One person."].exists)
    }

    func testLastLineEditStaysOnlyForThisRound() throws {
        start()
        press(app.buttons["Use my words"])
        press(app.switches["Everyone goes around it"].firstMatch)
        press(app.buttons["Draw what you would do"])
        press(app.switches["Stay here"].firstMatch)
        lock()
        press(app.buttons["Show it now, with 1 of 5"])
        press(app.buttons["Write the last line"])
        let field = app.textFields["With what?"]
        let original = try XCTUnwrap(field.value as? String)
        reach(field).tap()
        XCTAssert(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        app.typeText(" now\n")
        wait()
        let edited = try XCTUnwrap(field.value as? String)
        XCTAssertNotEqual(edited, original)
        press(app.buttons["Back to the arrows"])
        press(app.buttons["Write the last line"])
        XCTAssertEqual(field.value as? String, edited)
        press(app.buttons["Back to the arrows"])
        press(app.buttons["Change the words"])
        press(app.buttons["Try it on a similar round"])
        press(app.switches["Stay here"].firstMatch)
        lock()
        press(app.buttons["Show it now, with 1 of 5"])
        press(app.buttons["Put both side by side"])
        press(app.buttons["Write the last line"])
        XCTAssertEqual(field.value as? String, original)
    }

    func testTheNextRoundKeepsTheCoachChoices() {
        start()
        XCTAssertFalse(app.staticTexts["Answers you would be happy with"].exists)
        press(app.buttons["Use my words"])
        XCTAssert(app.staticTexts["Answers you would be happy with"].exists)
        let around = app.switches["Everyone goes around it"].firstMatch
        press(around)
        XCTAssertEqual(around.value as? String, "1")
        press(app.buttons["Draw what you would do"])
        press(app.switches["Stay here"].firstMatch)
        lock()
        press(app.buttons["Show it now, with 1 of 5"])
        XCTAssert(app.staticTexts["1 of 5 answered, too few to tell."].exists)
        press(app.buttons["Change the words"])
        XCTAssertEqual(around.value as? String, "1")
    }

    func testCloseCallAtLargestTextSize() {
        app.launchArguments = Self.veryLargeText
        start()
        press(app.buttons["Draw what you would do"])
        press(app.switches["Stay here"].firstMatch)
        lock()
        press(app.buttons["Show it now, with 1 of 5"])
        press(app.buttons["Change the words"])
        press(app.buttons["Try it on a similar round"])
        tableWalks()
        lock()
        press(app.buttons["Show all five"])
        XCTAssert(app.staticTexts["A small wobble could change who reaches the spot in time. So we do not score it."].exists)
        press(app.buttons["Open table"])
        // A close call gives no time.
        XCTAssert(app.staticTexts["Too close to call."].exists)
        XCTAssertFalse(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'stays open for'")).firstMatch.exists)
        press(app.buttons["Back to the arrows"])
        press(app.buttons["Put both side by side"])
        press(app.buttons["Finish with these words"])
        // Nobody cleared the spot, so there is no seat to choose. The page gives the reason and the two ways on.
        XCTAssert(app.staticTexts["Too close to call. Change the words or leave the job open."].exists)
        XCTAssertFalse(app.buttons["Which seat?"].exists)
        let open = app.switches["Leave this open on purpose."].firstMatch
        XCTAssertEqual(open.value as? String, "0")
        press(app.buttons["Make the card"])
        XCTAssert(app.staticTexts.element(matching: NSPredicate(format: "label BEGINSWITH 'This plan does not match'")).exists)
        reach(open, up: false).tap()
        wait()
        XCTAssertEqual(open.value as? String, "1")
        press(app.buttons["Make the card"])
        XCTAssert(app.staticTexts.element(matching: NSPredicate(format: "label CONTAINS 'Still open: nobody has this job.'")).exists)
    }

    func testDrawingKeepsTheMapAndPickerStill() {
        start()
        press(app.buttons["Draw what you would do"])
        let picker = app.buttons["Go to"]
        XCTAssertTrue(picker.waitForExistence(timeout: 3))
        let mapTop = map.frame.minY
        let pickerTop = picker.frame.minY
        tap(at: (6, 30))
        XCTAssert(app.staticTexts["You leave at 0 s and get there at 4 s."].waitForExistence(timeout: 3))
        XCTAssertEqual(map.frame.minY, mapTop, accuracy: 1)
        XCTAssertEqual(picker.frame.minY, pickerTop, accuracy: 1)
    }

    func testShortLineCanStillLock() {
        start()
        press(app.buttons["Draw what you would do"])
        let wall = app.staticTexts["That is behind a wall. Drag from your dot and go around it."]
        drag(from: (6, 6), to: (33, 2))
        XCTAssert(wall.waitForExistence(timeout: 3))
        let picker = app.buttons["Go to"]
        let top = picker.frame.minY
        tap(at: (6, 30))
        XCTAssert(wall.waitForNonExistence(timeout: 3))
        XCTAssert(app.staticTexts["You leave at 0 s and get there at 4 s."].waitForExistence(timeout: 3), "The tap draws a new line")
        // A small phone keeps no empty room for the longer line, so there the choices move up again.
        if app.frame.height >= 700 { XCTAssertEqual(picker.frame.minY, top, accuracy: 1) }
        drag(from: (6, 6), to: (33, 2))
        XCTAssert(wall.waitForExistence(timeout: 3))
        press(app.buttons["Lock my arrow"])
        XCTAssert(app.staticTexts["Seat 2 of 5"].waitForExistence(timeout: 3))
    }

    func testADotAndAWallAreRefusedAndALockedSeatIsNotShown() {
        start()
        app.buttons["Draw what you would do"].tap()
        wait()
        XCTAssert(app.staticTexts["Drag where you go"].exists)
        XCTAssertFalse(app.staticTexts["Or choose a place."].exists)
        XCTAssertFalse(app.staticTexts["Keep the app open to see the arrows."].exists)
        app.buttons["Lock my arrow"].tap()
        XCTAssert(app.staticTexts["There is no path yet. Drag from your dot to where you would go."].waitForExistence(timeout: 3))
        // A reachable floor tap now bends around the wall. A tap inside it still fails.
        tap(at: (28, 6))
        XCTAssert(app.staticTexts["That is behind a wall. Drag from your dot and go around it."].waitForExistence(timeout: 3))
        shoot("refused")
        tap(at: (6, 30))
        XCTAssert(app.staticTexts["You leave at 0 s and get there at 4 s."].waitForExistence(timeout: 3))
        XCTAssertFalse(app.staticTexts["Drag where you go"].exists)
        // A swipe that starts away from the dot is for scrolling. It must not touch the drawing.
        drag(from: (50, 45), to: (50, 8))
        XCTAssert(app.staticTexts["You leave at 0 s and get there at 4 s."].exists)
        choose("Go to", "Garden")
        app.buttons["Lock my arrow"].tap()
        XCTAssert(app.staticTexts["Seat 2 of 5"].waitForExistence(timeout: 3))
        XCTAssert(app.staticTexts["Drag where you go"].exists)
        XCTAssertFalse(map.label.contains("Garden"))
        wait()
        app.buttons["Show it now, with 1 of 5"].tap()
        XCTAssert(app.staticTexts["Seats 2, 3, 4 and 5: no answer."].waitForExistence(timeout: 3))
        shoot("one of five")
    }

    func testARefusalIsOnScreenWithVeryLargeText() {
        app.launchArguments = Self.veryLargeText
        start()
        app.buttons["Draw what you would do"].tap()
        wait()
        app.buttons["Lock my arrow"].tap()
        let why = app.staticTexts["There is no path yet. Drag from your dot to where you would go."]
        XCTAssert(why.waitForExistence(timeout: 3))
        wait()
        shoot("refused, very large text")
        XCTAssert(app.frame.contains(why.frame), "\(why.frame)")
    }

    /// Nobody can run anywhere in the last second, and Long gate is 26.68 metres from seat 1.
    func testATimeThatIsTooLateSaysSo() { chooseATimeThatIsTooLate(named: "too late") }

    func testATimeThatIsTooLateSaysSoWithVeryLargeText() {
        app.launchArguments = Self.veryLargeText
        chooseATimeThatIsTooLate(named: "too late, very large text")
    }

    private func chooseATimeThatIsTooLate(named name: String) {
        prefix = name
        let why = app.staticTexts["That takes more than the usual top speed. Leave earlier or go somewhere closer."].firstMatch
        start()
        app.buttons["Draw what you would do"].tap()
        wait()
        choose("Leave", "After 19 seconds", keep: "the list")
        XCTAssert(why.exists)
        shoot("no path yet")

        choose("Go to", "Long gate")
        lock()
        shoot("refused")
        XCTAssert(why.exists)
        XCTAssert(app.staticTexts["Seat 1 of 5"].exists)

        choose("Leave", "After 16 seconds", keep: "the list with a path")
        XCTAssert(why.exists)
        choose("Leave", "After 15 seconds")
        XCTAssertFalse(why.exists)
        lock()
        XCTAssert(app.staticTexts["Seat 2 of 5"].waitForExistence(timeout: 3))
    }

    func testStayingOnTheDotIsAnAnswer() { stay(named: "stay here") }

    func testStayingOnTheDotIsAnAnswerWithVeryLargeText() {
        app.launchArguments = Self.veryLargeText
        stay(named: "stay here, very large text")
    }

    /// Everything here is found by what the screen reader is told.
    private func stay(named name: String) {
        prefix = name
        let button = app.switches["Stay here"].firstMatch
        let status = app.staticTexts["You stay on your dot."].firstMatch
        start()
        app.buttons["Draw what you would do"].tap()
        wait()
        XCTAssertEqual(button.value as? String, "0")
        // Staying forgets the walk, and a new walk forgets staying.
        choose("Go to", "Garden")
        XCTAssertFalse(app.staticTexts["Drag where you go"].exists)
        choose("Ability", "Drone")
        XCTAssert(app.buttons["Use it"].exists)
        press(button)
        XCTAssert(status.exists)
        XCTAssertFalse(app.staticTexts["Drag where you go"].exists)
        XCTAssertEqual(button.value as? String, "1")
        XCTAssertEqual(app.buttons["Go to"].value as? String, "Choose a place")
        XCTAssertFalse(app.buttons["Leave"].exists)
        XCTAssertFalse(app.buttons["Use it"].exists)
        shoot("on")
        choose("Go to", "Garden")
        XCTAssertFalse(status.exists)
        XCTAssertEqual(button.value as? String, "0")
        XCTAssert(app.buttons["Leave"].exists)
        press(button)
        lock()
        XCTAssert(app.staticTexts["Seat 2 of 5"].waitForExistence(timeout: 3))
        XCTAssertEqual(button.value as? String, "0")
        choose("Go to", "Garden")
        lock()
        reach(app.buttons["Show it now, with 2 of 5"], up: false).tap()
        wait()
        shoot("the arrows")
        let map = app.images.element(matching: NSPredicate(format: "label BEGINSWITH '2 arrows. Seat 1 stays put on open ground, with a drone. Seat 2 leaves at 0 seconds'"))
        XCTAssert(map.exists, app.debugDescription)
        let row = app.descendants(matching: .any)["Seat 1 stays put on open ground, with a drone."].firstMatch
        reach(row)
        XCTAssert(row.exists)
        shoot("the list")
    }

    private func press(_ button: XCUIElement) {
        reach(button).tap()
        wait()
    }

    func testTheMainButtonStaysWithTheKeyboardOpen() { typeOnEveryPage(named: "typing") }

    func testTheMainButtonStaysWithTheKeyboardOpenAndVeryLargeText() {
        app.launchArguments = Self.veryLargeText
        typeOnEveryPage(named: "typing, very large text")
    }

    /// Held on its side, an iPad turns the page and an iPhone does not. The button must be in reach either way.
    private func typeOnEveryPage(named name: String) {
        prefix = name
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        start()
        wait()
        XCTAssertEqual(app.frame.width > app.frame.height, UIDevice.current.userInterfaceIdiom == .pad, "\(app.frame)")
        reach(app.buttons["Use my words"]).tap()
        type(in: "Your sentence", main: "Draw what you would do")
        XCTAssert(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 3))
        wait()
        choose("Go to", "The corner")
        choose("Ability", "Drone")
        XCTAssertEqual(app.buttons["Use it"].value as? String, "At the end")
        lock()
        reach(app.buttons["Show it now, with 1 of 5"], up: false).tap()
        wait()
        reach(app.buttons["Write the last line"]).tap()
        wait()
        type(in: "Skip it if", main: nil)
        reach(app.buttons["Back to the arrows"]).tap()
        wait()
        reach(app.buttons["Change the words"]).tap()
        wait()
        type(in: "New sentence", main: "Try it on a similar round")
        XCTAssert(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 3))
    }

    /// Opens the keyboard, then finds the main button above it. `main` is pressed while the keyboard is open.
    private func type(in field: String, main: String?) {
        reach(app.textFields[field]).tap()
        XCTAssert(app.keyboards.firstMatch.waitForExistence(timeout: 5), "no keyboard")
        wait()
        app.typeText(" now")
        let button = app.buttons[main ?? "Make the card"]
        shoot("\(field), keyboard open")
        if !app.launchArguments.isEmpty { reach(button) }
        shoot("\(field), the button")
        XCTAssert(app.keyboards.firstMatch.exists)
        XCTAssert(button.isHittable, "\(button.frame)")
        XCTAssertLessThanOrEqual(button.frame.maxY, app.keyboards.firstMatch.frame.minY + 1)
        if main != nil { button.tap() } else { app.typeText("\n"); wait() }
    }

    /// The page goes on behind the main button. Something there counts as hittable, but the tap goes to the button.
    private func underTheMainButton(_ element: XCUIElement) -> Bool {
        if ["Play the example", "Join a room"].contains(element.label) { return false }
        let names = ["Draw what you would do", "Lock my arrow", "Show all five", "Change the words", "Try it on a similar round", "Put both side by side", "Make the card", "Copy for team chat", "Write the last line", "Finish with these words", "Back to the arrows"]
        // Some of these words are also on a small button higher up. The one that stays at the bottom is the widest.
        let frames = app.buttons.matching(NSPredicate(format: "label IN %@", names)).allElementsBoundByIndex.map(\.frame)
        guard let main = frames.max(by: { $0.width < $1.width }) else { return false }
        // On its side the button is next to the picture, not over it.
        return element.frame != main && element.frame.maxY > main.minY && element.frame.minX < main.maxX && element.frame.maxX > main.minX
    }

    /// Scrolls until this can be pressed.
    @discardableResult private func reach(_ element: XCUIElement, up: Bool = true, along x: Double = 0.03) -> XCUIElement {
        let keyboard = app.keyboards.firstMatch
        // The first page with its choices open is more than 12 of these small drags at the largest text size.
        for _ in 0..<30 where !element.isHittable || underTheMainButton(element) || (keyboard.exists && element.frame.maxY > keyboard.frame.minY) {
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: up ? 0.4 : 0.2))
            from.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: up ? 0.2 : 0.4)), withVelocity: .slow, thenHoldForDuration: 0.05)
        }
        // A tap while the page still glides only stops the page. Bounded, so a page that never rests fails at the tap.
        var last = element.frame
        for _ in 0..<20 {
            Thread.sleep(forTimeInterval: 0.15)
            let now = element.frame
            if now == last { break }
            last = now
        }
        return element
    }

    func testChooseAnotherAnsweringSeat() {
        start()
        XCTAssertTrue(app.staticTexts["For VALORANT coaches. Say one sentence. Five players draw their moves. How many plans do you see?"].exists)
        press(app.buttons["Draw what you would do"])
        lockFromTheList(["The corner", "The corner"])
        press(app.buttons["Show it now, with 2 of 5"])
        XCTAssertTrue(app.staticTexts["You asked for one. Two went. Nobody used an ability there."].exists)
        press(app.buttons["What counts as one plan?"])
        XCTAssertTrue(app.staticTexts.element(matching: NSPredicate(format: "label BEGINSWITH 'Same place and level' AND label ENDSWITH 'Different places can be right. What counts is that somebody takes the job.'")).exists)
        press(app.buttons["Change the words"])
        let picker = app.buttons["Seat to name"]
        XCTAssertEqual(picker.value as? String, "Seat 2")
        press(picker)
        app.buttons["Seat 1"].firstMatch.tap()
        XCTAssertEqual(picker.value as? String, "Seat 1")
        press(app.buttons["Try it on a similar round"])
        XCTAssertTrue(app.staticTexts.element(matching: NSPredicate(format: "label CONTAINS 'Seat 1, clear the alarm box'")).exists)
    }

    func testADoubleTapDoesNotSkipThePicture() {
        start()
        app.buttons["Draw what you would do"].doubleTap()
        XCTAssert(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 3))
        lockFromTheList(["Garden", "Garden", "Garden", "Garden", "Garden"])
        app.buttons["Show all five"].doubleTap()
        XCTAssert(app.staticTexts["5 arrows, 1 plan."].waitForExistence(timeout: 3))
        wait()
        XCTAssert(app.staticTexts["5 arrows, 1 plan."].exists)
        shoot("all in one place")
    }

    /// The audit turns the text size up and back down. The fields once stayed tall after that.
    func testAFieldShrinksAgainAfterVeryLargeText() throws {
        start()
        app.buttons["Draw what you would do"].tap()
        wait()
        choose("Go to", "The corner")
        choose("Ability", "Drone")
        lock()
        app.buttons["Show it now, with 1 of 5"].tap()
        wait()
        reach(app.buttons["Write the last line"]).tap()
        wait()
        func gap() -> CGFloat { app.textFields["Skip it if"].frame.minY - app.textFields["When?"].frame.minY }
        let before = gap()
        try app.performAccessibilityAudit(for: .dynamicType) { _ in true }
        wait()
        shoot("fields after very large text")
        XCTAssertEqual(gap(), before, accuracy: 1)
    }

    /// The measure above must still see text that is too faint.
    func testTheContrastMeasureSeesFaintText() {
        func words(_ ink: UIColor, on page: UIColor) -> UIImage {
            UIGraphicsImageRenderer(size: CGSize(width: 390, height: 24)).image { context in
                page.setFill()
                context.fill(CGRect(x: 0, y: 0, width: 390, height: 24))
                ("The spot stays open for 0.59 s after the first attacker goes in." as NSString).draw(at: .zero, withAttributes: [.font: UIFont.systemFont(ofSize: 17), .foregroundColor: ink])
            }
        }
        let ink = UIColor(red: 10 / 255, green: 26 / 255, blue: 51 / 255, alpha: 1)
        let sun = UIColor(red: 1, green: 201 / 255, blue: 60 / 255, alpha: 1)
        XCTAssertEqual(contrast(in: words(ink, on: sun)), 11.3, accuracy: 0.6)
        XCTAssertLessThan(contrast(in: words(UIColor(white: 0.6, alpha: 1), on: .white)), 4.5)
        XCTAssertLessThan(contrast(in: words(.white, on: sun)), 4.5)
        XCTAssertLessThan(contrast(in: words(sun, on: sun)), 4.5)
    }

    // MARK: the table

    func testTheTableOpensAfterTheRevealAndFollowsASeat() throws { try table(named: "table", audit: true) }

    func testTheTableOnItsSide() throws { try table(named: "table on its side", audit: true, sideways: true) }

    func testTheTableAtTheLargestTextSize() throws {
        app.launchArguments = Self.veryLargeText
        try table(named: "table, very large text", audit: false)
    }

    func testTheTableOnItsSideAtTheLargestTextSize() throws {
        app.launchArguments = Self.veryLargeText
        try table(named: "table on its side, very large text", audit: false, sideways: true)
    }

    private func tableWalks() {
        for (place, second) in [("Back yard", 0), ("The corner", 6), ("Low road", 2), ("Middle gap", 4)] {
            XCTAssertFalse(app.buttons["Open table"].exists)
            choose("Go to", place)
            if second > 0 { choose("Leave", "After \(second) seconds") }
            lock()
        }
        press(app.switches["Stay here"].firstMatch)
    }

    /// The same choices as web/e2e/table.spec.ts, so the same numbers.
    private func table(named name: String, audit: Bool, sideways: Bool = false) throws {
        prefix = name
        let open = app.buttons["Open table"]
        start()
        XCTAssert(app.buttons["Draw what you would do"].waitForExistence(timeout: 5))
        XCTAssertFalse(open.exists)
        app.buttons["Draw what you would do"].tap()
        wait()
        tableWalks()
        choose("Ability", "Drone")
        lock()
        XCTAssert(app.buttons["Show all five"].waitForExistence(timeout: 3))
        XCTAssertFalse(open.exists)
        app.buttons["Show all five"].tap()
        wait()
        reach(open).tap()
        XCTAssert(app.images["table"].waitForExistence(timeout: 3))
        wait()
        if sideways {
            XCUIDevice.shared.orientation = .landscapeLeft
            wait()
        }
        defer { XCUIDevice.shared.orientation = .portrait }
        XCTAssertEqual(app.frame.width > app.frame.height, sideways, "\(app.frame)")

        let picture = app.images["table"]
        XCTAssertEqual(picture.label, "Table view. The spot stays open for 0.59 s after the first attacker goes in at 8 s.")
        // With very large text the words above the picture fill the first screen.
        if audit { XCTAssert(app.frame.contains(picture.frame), "\(picture.frame)") }
        try look("open", audit)
        clear(picture)
        shoot("the picture")
        XCTAssert(app.staticTexts["Time 8.3 s"].exists)
        let slider = app.sliders["Time"]
        XCTAssertEqual(slider.value as? String, "8.3 s, Open. Seat 1. Stopped near Back yard. Seat 2. Moving on open ground. Seat 3. Moving near The corner. Seat 4. Moving near The corner. Seat 5. Stays put near Home wall")

        // A tap on a path follows its seat, and the same tap lets go. The paths stand left of the middle.
        XCTAssert(app.staticTexts.element(matching: NSPredicate(format: "label CONTAINS 'Higher means later.'")).exists)
        XCTAssertFalse(app.staticTexts["Tap a path or a seat to follow it."].exists)
        let said = app.staticTexts.element(matching: NSPredicate(format: "label BEGINSWITH 'Following seat '"))
        let seatTwo = app.switches.element(matching: NSPredicate(format: "label BEGINSWITH 'Seat 2. '"))
        let rowTop = seatTwo.frame.minY
        let path = [0.2, 0.25, 0.3, 0.35, 0.4].lazy.map { picture.coordinate(withNormalizedOffset: CGVector(dx: $0, dy: 0.7)) }.first { spot in
            spot.tap()
            self.wait()
            return said.exists
        }
        XCTAssertNotNil(path, "no path under the finger")
        XCTAssertEqual(seatTwo.frame.minY, rowTop, accuracy: 1, "the seats jumped")
        shoot("a path tapped")
        path?.tap()
        wait()
        XCTAssertFalse(said.exists)

        // Move the time to the very start.
        clear(slider)
        let knob = slider.coordinate(withNormalizedOffset: CGVector(dx: 8.3 / 18, dy: 0.5))
        knob.press(forDuration: 0.1, thenDragTo: slider.coordinate(withNormalizedOffset: CGVector(dx: -0.1, dy: 0.5)))
        wait()
        XCTAssert(app.staticTexts["Time 0 s"].exists, app.debugDescription)
        XCTAssert((slider.value as? String ?? "").hasPrefix("0 s, Before they go in. Seat 1. Moving on open ground. Seat 2. Waiting on open ground."))
        shoot("the start")

        // Turn it with the button and with a finger.
        reach(app.buttons["Turn right"], along: 0.97).tap()
        app.buttons["Turn right"].tap()
        wait()
        shoot("turned")
        reach(picture, up: false, along: 0.97)
        let grip = picture.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.9))
        grip.press(forDuration: 0.05, thenDragTo: picture.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.9)))
        wait()
        shoot("dragged back")

        if audit, !sideways, UIDevice.current.userInterfaceIdiom == .phone {
            // Up and down on the picture still moves the page.
            let before = picture.frame.minY
            picture.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8)).press(forDuration: 0.05, thenDragTo: picture.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)))
            wait()
            XCTAssertLessThan(picture.frame.minY, before - 40)
        }

        // Follow a seat from its row.
        let row = app.switches.element(matching: NSPredicate(format: "label BEGINSWITH 'Seat 2. '"))
        clear(row)
        XCTAssertEqual(row.label, "Seat 2. Waiting on open ground, Leaves at 6 s. Ends near The corner at 12.08 s. At the spot by 11.4 s.")
        XCTAssertEqual(row.value as? String, "0")
        row.tap()
        wait()
        XCTAssertEqual(row.value as? String, "1")
        XCTAssertEqual(slider.value as? String, "0 s, Before they go in. Seat 2. Waiting on open ground")
        XCTAssert(app.staticTexts["Following seat 2. Waiting on open ground"].exists)
        try look("following", audit)
        let last = app.switches.element(matching: NSPredicate(format: "label BEGINSWITH 'Seat 5. '"))
        clear(last)
        XCTAssertEqual(last.label, "Seat 5. Stays put near Home wall, Never reaches the spot., Uses drone at 0 s.")
        shoot("the rows")

        reach(app.buttons["Back to the arrows"], along: 0.97).tap()
        XCTAssert(app.staticTexts["5 arrows, 5 plans."].waitForExistence(timeout: 3))
        for seat in 1...5 {
            let row = NSPredicate(format: "label BEGINSWITH %@", "Seat \(seat) ")
            XCTAssert(app.descendants(matching: .any).matching(row).firstMatch.exists)
        }
        wait()
        if UIDevice.current.userInterfaceIdiom == .phone { XCTAssert(app.frame.width < app.frame.height, "the arrows are upright again") }
        XCTAssertEqual(faults, [], "\n" + faults.joined(separator: "\n"))
    }

    /// Scrolls until all of this is above the main button. A tap goes to the middle, and the button may be over it.
    private func clear(_ element: XCUIElement) {
        // On its side the page is on the right, and the picture on the left stays.
        reach(element, along: 0.97)
        let button = app.buttons["Back to the arrows"]
        for _ in 0..<12 {
            // On its side the button is next to the picture, not over it.
            let over = button.isHittable && button.frame.maxY > element.frame.minY && button.frame.minX < element.frame.maxX && button.frame.maxX > element.frame.minX
            let bottom = over ? button.frame.minY : app.frame.maxY
            guard element.frame.maxY > bottom, element.frame.minY > app.statusStrip + 8 else { return }
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5))
            from.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.35)), withVelocity: .slow, thenHoldForDuration: 0.05)
        }
    }

    // MARK: the loop

    private func play(named name: String, audit: Bool) throws {
        prefix = name
        start()
        let window = app.frame
        XCTAssertEqual(window.width > window.height, XCUIDevice.shared.orientation == .landscapeLeft, "\(window)")
        XCTAssert(app.staticTexts["The Geese set the alarm box here in 30 of 50 rounds."].firstMatch.waitForExistence(timeout: 5) || app.staticTexts.element(matching: NSPredicate(format: "label CONTAINS 'Jan 10, 2030 to Apr 10, 2030'")).exists)
        try look("start", audit)

        app.buttons["About"].tap()
        XCTAssert(app.buttons["Close"].waitForExistence(timeout: 3))
        try look("about", audit)
        app.swipeUp(velocity: .fast)
        app.swipeUp(velocity: .fast)
        XCTAssert(app.staticTexts.element(matching: NSPredicate(format: "label BEGINSWITH \"I Said Duck isn't endorsed by Riot Games\"")).exists)
        // Text the first look saw only half of is whole now.
        try look("about, the end", audit)
        // The audit can be wrong about the two plain buttons in the middle, so they are always measured in full view.
        for name in plainButtons {
            let button = app.buttons[name]
            let bar = app.buttons["Close"].frame.maxY
            // The words above them are long at the largest text size.
            for _ in 0..<30 {
                if button.frame.minY < bar { app.swipeDown(velocity: .slow) } else if button.frame.maxY > app.frame.maxY { app.swipeUp(velocity: .slow) } else { break }
                wait()
            }
            XCTAssert(button.frame.minY >= bar && button.frame.maxY <= app.frame.maxY, "\(name) \(button.frame)")
            XCTAssertGreaterThanOrEqual(contrast(in: button.screenshot().image), 4.5, name)
            shoot(name)
        }
        app.buttons["Close"].tap()
        wait()

        app.buttons["Draw what you would do"].tap()
        XCTAssert(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 3))
        try look("draw, empty", audit)
        // Straight down, so a page that scrolls instead of drawing fails here.
        drag(from: (6, 6), to: (6, 30))
        XCTAssert(app.staticTexts["You leave at 0 s and get there at 4 s."].waitForExistence(timeout: 3))
        choose("Leave", "After 3 seconds")
        choose("Ability", "Drone")
        XCTAssert(app.staticTexts["You leave at 3 s and get there at 7 s."].waitForExistence(timeout: 3))
        try look("draw, ready", audit)
        lock()
        lockFromTheList(["The corner", "Long gate", "The corner", "Low road"])

        try look("five locked", audit)
        app.buttons["Show all five"].tap()
        XCTAssert(app.staticTexts["5 arrows, 4 plans."].waitForExistence(timeout: 3))
        wait()
        XCTAssert(app.staticTexts["All five are you."].exists)
        XCTAssert(app.staticTexts["This does not match the answer the coach marked. The words left this open."].exists)
        try look("arrows", audit)
        lookFurther("arrows")

        app.buttons["Change the words"].tap()
        XCTAssert(app.buttons["Try it on a similar round"].waitForExistence(timeout: 3))
        try look("change the words", audit)
        lookFurther("change the words")
        let another = app.switches["Nobody spends anything on it"].firstMatch
        XCTAssertEqual(another.value as? String, "0")
        press(another)
        XCTAssertEqual(another.value as? String, "1")
        // Scrolled to first. A tap while the page still moves only stops the page.
        press(app.buttons["Try it on a similar round"])
        XCTAssert(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 3))
        try look("similar round", audit)
        lockFromTheList(["Long gate", "The corner", "Long gate", "Long gate", "Long gate"])
        app.buttons["Show all five"].tap()
        XCTAssert(app.buttons["Put both side by side"].waitForExistence(timeout: 3))
        wait()
        XCTAssert(app.staticTexts["Nobody spent anything here."].exists)
        XCTAssert(app.staticTexts["5 arrows, 3 plans."].exists)
        XCTAssertFalse(app.staticTexts["You asked for no abilities here. Nobody used one."].exists)
        try look("new arrows", audit)
        app.buttons["Put both side by side"].tap()
        XCTAssert(app.buttons["Write the last line"].waitForExistence(timeout: 3))
        wait()
        XCTAssert(app.staticTexts.element(matching: NSPredicate(format: "label CONTAINS 'nobody spent anything here.'")).exists)
        try look("side by side", audit)
        lookFurther("side by side")
        let maps = app.images.allElementsBoundByIndex.filter { $0.label.hasPrefix("5 arrows.") }
        XCTAssertEqual(maps.count, 2)
        XCTAssert(maps[0].label.contains("Seat 1 leaves at 3 seconds and ends near Home wall at 7 seconds, with a drone."))

        app.buttons["Write the last line"].tap()
        XCTAssert(app.buttons["Make the card"].waitForExistence(timeout: 3))
        wait()
        XCTAssertFalse(app.switches["Leave this open on purpose."].exists)
        try look("last line", audit)
        lookFurther("last line")
        // Nobody used an ability, as she asked, so the card is for the whole team until she picks one player.
        XCTAssert(app.staticTexts["Nobody uses an ability here."].exists)
        press(app.switches["Give one player the job instead"].firstMatch)
        reach(app.buttons["Which seat?"].firstMatch, up: false).tap()
        let two = app.buttons["Seat 2"].firstMatch
        XCTAssert(two.waitForExistence(timeout: 3))
        two.tap()
        wait()
        press(app.buttons["Make the card"])
        XCTAssert(app.staticTexts["One job. One person."].waitForExistence(timeout: 3))
        wait()
        try look("card", audit)
        lookFurther("card")
        XCTAssert(app.staticTexts["Do they still do this?"].exists)
        XCTAssert(app.staticTexts["What each player takes away"].exists)
        XCTAssert(app.staticTexts["Use this card the day before. Keep it out of the match."].exists)
        press(app.buttons["Start again"])
        XCTAssert(app.buttons["Draw what you would do"].waitForExistence(timeout: 3))
        XCTAssertEqual(faults, [], "\n" + faults.joined(separator: "\n"))
    }

    private func lockFromTheList(_ places: [String]) {
        for place in places {
            wait()
            choose("Go to", place)
            lock()
        }
        wait()
    }

    private func lock() {
        reach(app.buttons["Lock my arrow"]).tap()
        wait()
    }

    // MARK: hands and eyes

    private var map: XCUIElement { app.descendants(matching: .any)["map"].firstMatch }

    /// In map metres. The made-up map is 76 by 52.
    private func drag(from a: (Double, Double), to b: (Double, Double)) {
        // Exactly as far as needed. A swipe glides on, and on a small phone it takes the first dot off the screen.
        for _ in 0..<8 where map.frame.maxY > app.frame.height * 0.9 {
            let far = min(map.frame.maxY / app.frame.height - 0.85, 0.4)
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: 0.7))
                .press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: 0.7 - far)), withVelocity: .slow, thenHoldForDuration: 0.2)
        }
        on(a).press(forDuration: 0.05, thenDragTo: on(b), withVelocity: .slow, thenHoldForDuration: 0.05)
    }

    private func tap(at p: (Double, Double)) { on(p).tap() }
    private func on(_ p: (Double, Double)) -> XCUICoordinate { map.coordinate(withNormalizedOffset: CGVector(dx: p.0 / 76, dy: p.1 / 52)) }

    private func choose(_ list: String, _ item: String, keep picture: String? = nil) {
        let button = app.buttons[list].firstMatch
        // The main button stays at the bottom, so a list may be under it.
        for _ in 0..<8 where button.frame.maxY > min(app.buttons["Lock my arrow"].frame.minY, app.frame.height * 0.9) { app.swipeUp(velocity: .slow) }
        button.tap()
        let row = app.buttons[item].firstMatch
        // On an iPad the open list is small, and a swipe beside it would close it.
        let open = app.collectionViews.firstMatch
        // With very large text only the rows on the screen exist, so a far one is scrolled to first.
        func scrollToTheRow() {
            guard !row.waitForExistence(timeout: 1) || !row.isHittable else { return }
            for _ in 0..<20 where !row.exists || !row.isHittable { (open.exists ? open : app).swipeUp(velocity: .slow) }
        }
        scrollToTheRow()
        XCTAssert(row.exists, "\(item) is not in \(list)")
        if let picture {
            // The heading is above the late rows, so a swipe can go past it.
            let heading = app.staticTexts["That takes more than the usual top speed."]
            for _ in 0..<4 where !heading.exists { (open.exists ? open : app).swipeDown(velocity: .slow) }
            shoot(picture)
            XCTAssert(heading.exists, app.debugDescription)
            scrollToTheRow()
        }
        row.tap()
        wait()
    }

    private let plainButtons = ["Forget rooms", "Clear the widget"]

    private func wait() { Thread.sleep(forTimeInterval: 0.9) }

    /// A tap while the opening screen still fades does nothing, so the first page gets a moment.
    private func start() {
        app.launch()
        wait()
    }

    private func look(_ name: String, _ audit: Bool) throws {
        shoot(name)
        guard audit else { return }
        try app.performAccessibilityAudit { issue in
            let frame = issue.element?.frame ?? .zero
            // The names inside the map picture are read out by the map's own label and by the list under it.
            // Behind the About sheet the page and its map are dimmed on an iPad, and not for reading.
            if name.contains("draw") || ["start", "similar round"].contains(name) || name.hasPrefix("about"), issue.element == nil, issue.auditType == .elementDetection { return true }
            // The name above a box is hidden from VoiceOver, because the box says it.
            if ["change the words", "last line"].contains(name), issue.element == nil, issue.auditType == .elementDetection { return true }
            // Text that is half under the bottom buttons is measured against them. It scrolls clear of them.
            let join = self.app.buttons["Join a room"]
            let main = self.app.buttons.allElementsBoundByIndex.last { $0.isHittable && $0.frame.height >= 52 }?.frame.minY ?? .infinity
            let bottom = join.exists ? min(main, join.frame.minY) : main
            if issue.auditType == .contrast, frame.maxY > bottom - 8 { return true }
            // Text that the bottom of the screen cuts through is measured against what is not there. The next look has it whole.
            if issue.auditType == .contrast, frame.maxY > self.app.frame.maxY { return true }
            // Text that is scrolled away under the clock and the battery is not on the page. On a real phone it is measured against the battery.
            if issue.auditType == .contrast, frame.minY < self.app.statusStrip { return true }
            // The audit is sometimes wrong about ink on a plain page, and wrong again on a second try. So its word is measured.
            // Only plain text and the two buttons with no border, because the dark border of a button would hide a faint label.
            if issue.auditType == .contrast, let text = issue.element, text.elementType == .staticText || self.plainButtons.contains(text.label), contrast(in: text.screenshot().image) >= 4.5 { return true }
            self.faults.append("\(name): \(issue.compactDescription) \(issue.element?.label ?? "no element") \(frame)")
            return true
        }
    }

    /// The rest of a long page, one screen at a time.
    private func lookFurther(_ name: String) {
        var top = app.buttons["About"].frame.minY
        for part in 2...12 {
            app.swipeUp(velocity: .slow)
            let now = app.buttons["About"].frame.minY
            guard now < top - 4 else { break }
            top = now
            shoot("\(name), part \(part)")
        }
        for _ in 0..<8 where !app.buttons["About"].isHittable { app.swipeDown(velocity: .fast) }
    }

    private func shoot(_ name: String) {
        shots += 1
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = String(format: "%@ %02d %@", prefix, shots, name).trimmingCharacters(in: .whitespaces)
        picture.lifetime = .keepAlways
        add(picture)
    }
}

private extension XCUIApplication {
    /// Where a page starts at rest is always lower than this, on an iPhone with a camera cut-out and on an iPad.
    var statusStrip: CGFloat { UIDevice.current.userInterfaceIdiom == .pad ? 20 : 50 }
}

/// The page is the colour most dots have. The ink is the next one that a person can tell from it. 1 when there is no ink.
private func contrast(in image: UIImage) -> Double {
    guard let picture = image.cgImage else { return 1 }
    let (width, height) = (picture.width, picture.height)
    var dots = [UInt8](repeating: 0, count: width * height * 4)
    guard let context = CGContext(
        data: &dots, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { return 1 }
    context.draw(picture, in: CGRect(x: 0, y: 0, width: width, height: height))
    var counts: [[UInt8]: Int] = [:]
    for i in stride(from: 0, to: dots.count, by: 4) { counts[[dots[i], dots[i + 1], dots[i + 2]], default: 0] += 1 }
    func light(_ colour: [UInt8]) -> Double {
        let parts = colour.map { part -> Double in
            let x = Double(part) / 255
            return x <= 0.04045 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]
    }
    let common = counts.sorted { $0.value > $1.value }.map { light($0.key) }
    guard let page = common.first else { return 1 }
    return common.lazy.map { (max($0, page) + 0.05) / (min($0, page) + 0.05) }.first { $0 >= 1.3 } ?? 1
}
