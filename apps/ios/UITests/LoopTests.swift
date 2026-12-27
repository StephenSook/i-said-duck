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

    func testADotAndAWallAreRefusedAndALockedSeatIsNotShown() {
        app.launch()
        app.buttons["Draw what you would do"].tap()
        wait()
        app.buttons["Lock my arrow"].tap()
        XCTAssert(app.staticTexts["There is no path yet. Drag from your dot to where you would go."].waitForExistence(timeout: 3))
        drag(from: (6, 6), to: (40, 6))
        XCTAssert(app.staticTexts["That is behind a wall. Drag from your dot and go around it."].waitForExistence(timeout: 3))
        shoot("refused")
        tap(at: (6, 30))
        XCTAssert(app.staticTexts["You leave at 0 s and get there at 4 s."].waitForExistence(timeout: 3))
        // A swipe that starts away from the dot is for scrolling. It must not touch the drawing.
        drag(from: (50, 45), to: (50, 8))
        XCTAssert(app.staticTexts["You leave at 0 s and get there at 4 s."].exists)
        choose("Go to", "Garden")
        app.buttons["Lock my arrow"].tap()
        XCTAssert(app.staticTexts["Seat 2 of 5"].waitForExistence(timeout: 3))
        XCTAssert(app.staticTexts["Drag from your dot, or choose a place."].exists)
        XCTAssertFalse(map.label.contains("Garden"))
        wait()
        app.buttons["Show it now, with 1 of 5"].tap()
        XCTAssert(app.staticTexts["No answer from seat 2, seat 3, seat 4, seat 5."].waitForExistence(timeout: 3))
        shoot("one of five")
    }

    func testARefusalIsOnScreenWithVeryLargeText() {
        app.launchArguments = Self.veryLargeText
        app.launch()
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
        let why = app.staticTexts["No recorded player got here this fast. Leave earlier or go somewhere closer."].firstMatch
        app.launch()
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
        app.launch()
        app.buttons["Draw what you would do"].tap()
        wait()
        XCTAssertEqual(button.value as? String, "0")
        // Staying forgets the walk, and a new walk forgets staying.
        choose("Go to", "Garden")
        choose("Ability", "Drone")
        XCTAssert(app.buttons["Use it"].exists)
        press(button)
        XCTAssert(status.exists)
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
        let map = app.images.element(matching: NSPredicate(format: "label BEGINSWITH '2 arrows. Seat 1 stays put near Long gate, with a drone. Seat 2 leaves at 0 seconds'"))
        XCTAssert(map.exists, app.debugDescription)
        let row = app.descendants(matching: .any)["Seat 1 stays put near Long gate, with a drone."].firstMatch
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
        app.launch()
        wait()
        XCTAssertEqual(app.frame.width > app.frame.height, UIDevice.current.userInterfaceIdiom == .pad, "\(app.frame)")
        reach(app.buttons["Use my words"]).tap()
        type(in: "Your sentence", main: "Draw what you would do")
        XCTAssert(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 3))
        wait()
        choose("Go to", "Garden")
        lock()
        reach(app.buttons["Show it now, with 1 of 5"], up: false).tap()
        wait()
        reach(app.buttons["Finish with these words"]).tap()
        wait()
        type(in: "Skip it if", main: nil)
        reach(app.buttons["Back to the arrows"]).tap()
        wait()
        reach(app.buttons["Change the words"]).tap()
        wait()
        type(in: "Or write your own", main: "Try it on a similar round")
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

    /// Scrolls until this can be pressed.
    @discardableResult private func reach(_ element: XCUIElement, up: Bool = true) -> XCUIElement {
        let keyboard = app.keyboards.firstMatch
        for _ in 0..<12 where !element.isHittable || (keyboard.exists && element.frame.maxY > keyboard.frame.minY) {
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: up ? 0.4 : 0.2))
            from.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: up ? 0.2 : 0.4)), withVelocity: .slow, thenHoldForDuration: 0.05)
        }
        return element
    }

    func testADoubleTapDoesNotSkipThePicture() {
        app.launch()
        app.buttons["Draw what you would do"].doubleTap()
        XCTAssert(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 3))
        lockFromTheList(["Garden", "Garden", "Garden", "Garden", "Garden"])
        app.buttons["Show all five"].doubleTap()
        XCTAssert(app.staticTexts["All five arrows"].waitForExistence(timeout: 3))
        wait()
        XCTAssert(app.staticTexts["All five arrows"].exists)
        shoot("all in one place")
    }

    /// The audit turns the text size up and back down. The fields once stayed tall after that.
    func testAFieldShrinksAgainAfterVeryLargeText() throws {
        app.launch()
        app.buttons["Draw what you would do"].tap()
        lockFromTheList(["Garden"])
        app.buttons["Show it now, with 1 of 5"].tap()
        wait()
        app.buttons["Finish with these words"].tap()
        wait()
        func gap() -> CGFloat { app.textFields["Skip it if"].frame.minY - app.textFields["When?"].frame.minY }
        let before = gap()
        try app.performAccessibilityAudit(for: .dynamicType) { _ in true }
        wait()
        shoot("fields after very large text")
        XCTAssertEqual(gap(), before, accuracy: 1)
    }

    // MARK: the loop

    private func play(named name: String, audit: Bool) throws {
        prefix = name
        app.launch()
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
        try look("about, the end", false)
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
        XCTAssert(app.staticTexts["All five arrows"].waitForExistence(timeout: 3))
        wait()
        try look("arrows", audit)
        lookFurther("arrows")

        app.buttons["Change the words"].tap()
        XCTAssert(app.buttons["Try it on a similar round"].waitForExistence(timeout: 3))
        try look("change the words", audit)
        lookFurther("change the words")
        app.buttons["Try it on a similar round"].tap()
        XCTAssert(app.staticTexts["Seat 1 of 5"].waitForExistence(timeout: 3))
        wait()
        try look("similar round", audit)
        lockFromTheList(["Long gate", "The corner", "Long gate", "Long gate", "Long gate"])
        app.buttons["Show all five"].tap()
        XCTAssert(app.buttons["Put both side by side"].waitForExistence(timeout: 3))
        wait()
        try look("new arrows", audit)
        app.buttons["Put both side by side"].tap()
        XCTAssert(app.buttons["Write the last line"].waitForExistence(timeout: 3))
        wait()
        try look("side by side", audit)
        lookFurther("side by side")
        let maps = app.images.allElementsBoundByIndex.filter { $0.label.hasPrefix("5 arrows.") }
        XCTAssertEqual(maps.count, 2)
        XCTAssert(maps[0].label.contains("Seat 1 leaves at 3 seconds and ends near Home wall at 7 seconds, with a drone."))

        app.buttons["Write the last line"].tap()
        XCTAssert(app.buttons["Make the card"].waitForExistence(timeout: 3))
        wait()
        try look("last line", audit)
        lookFurther("last line")
        app.buttons["Make the card"].tap()
        XCTAssert(app.staticTexts["One job, one person"].waitForExistence(timeout: 3))
        wait()
        try look("card", audit)
        lookFurther("card")
        app.buttons["Start again"].tap()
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
        app.buttons["Lock my arrow"].tap()
        wait()
    }

    // MARK: hands and eyes

    private var map: XCUIElement { app.descendants(matching: .any)["map"].firstMatch }

    /// In map metres. The made-up map is 76 by 52.
    private func drag(from a: (Double, Double), to b: (Double, Double)) {
        for _ in 0..<8 where map.frame.maxY > app.frame.height * 0.9 { app.swipeUp(velocity: .slow) }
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
            let heading = app.staticTexts["No recorded player got here this fast."]
            for _ in 0..<4 where !heading.exists { (open.exists ? open : app).swipeDown(velocity: .slow) }
            shoot(picture)
            XCTAssert(heading.exists, app.debugDescription)
            scrollToTheRow()
        }
        row.tap()
        wait()
    }

    private func wait() { Thread.sleep(forTimeInterval: 0.9) }

    private func look(_ name: String, _ audit: Bool) throws {
        shoot(name)
        guard audit else { return }
        try app.performAccessibilityAudit { issue in
            let frame = issue.element?.frame ?? .zero
            // The names inside the map picture are read out by the map's own label and by the list under it.
            // Behind the About sheet the page and its map are dimmed on an iPad, and not for reading.
            if name.contains("draw") || name == "similar round" || name == "about", issue.element == nil, issue.auditType == .elementDetection { return true }
            // Text that is half under the bottom button is measured against the button. It scrolls clear of it.
            let bottom = self.app.buttons.allElementsBoundByIndex.last { $0.isHittable && $0.frame.height >= 52 }?.frame.minY ?? .infinity
            if issue.auditType == .contrast, frame.maxY > bottom - 8 { return true }
            // Text that is scrolled away under the clock and the battery is not on the page. On a real phone it is measured against the battery.
            if issue.auditType == .contrast, frame.minY < self.app.statusStrip { return true }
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
