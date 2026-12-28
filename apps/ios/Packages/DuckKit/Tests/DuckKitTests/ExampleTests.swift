import DuckKit
import Foundation
import Testing

@Suite struct ExampleTests {
    @Test func bothResultsComeFromTheStory() throws {
        let data = try Data(contentsOf: madeUpFolder.appending(path: "example.json"))
        let content = try madeUp()
        let example = try PlayExample(content: content, data: data)
        #expect(example.before.round.wording == "Somebody clear the alarm box before we go in.")
        #expect(example.before.title == "5 arrows, 5 plans.")
        #expect(example.before.requestLine(alone: false) == "The coach asked for one. Two went. Nobody used an ability there.")
        #expect(example.after.round.wording == "Seat 2, clear the alarm box before we go in.")
        #expect(example.after.title == "Seat 2 has the job.")
        #expect(example.after.countLine == "5 arrows, 5 plans.")
        for shown in [example.before, example.after] {
            #expect(shown.arrows.map(\.seat) == Seat.allCases)
        }
        let changed = String(decoding: data, as: UTF8.self).replacing(/"madeUp":\s*true/, with: "\"madeUp\":false")
        #expect(throws: ContentFault.notMadeUp("example.json")) {
            try PlayExample(content: content, data: Data(changed.utf8))
        }
    }

    @Test func arrowsAndResultsFollowTheWebClock() {
        for start in [0, 8000] {
            #expect(ExampleFrame(start).changing == (start == 8000))
            #expect(!ExampleFrame(start + 1500).changing)
            for (index, seat) in Seat.allCases.enumerated() {
                let at = start + 1500 + index * 800
                #expect(ExampleFrame(at).share(seat) == 0)
                #expect(ExampleFrame(at + 400).share(seat) == 0.5)
                #expect(ExampleFrame(at + 800).share(seat) == 1)
            }
            #expect(!ExampleFrame(start + 5799).settled)
            #expect(ExampleFrame(start + 5800).settled)
        }
        #expect(!ExampleFrame(7999).second)
        #expect(ExampleFrame(8000).second)
        #expect(!ExampleFrame(13799).done)
        #expect(ExampleFrame(13800).done)
    }
}
