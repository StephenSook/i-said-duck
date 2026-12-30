import Testing
@testable import DuckKit

@Suite struct LastCardActionTests {
    @Test func practiceWidgetButtonUsesTheAppPracticeWords() {
        #expect(LastCardAction.title == "Start a practice round")
    }
}