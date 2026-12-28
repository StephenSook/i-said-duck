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
        let story = String(decoding: data, as: UTF8.self)
        for prefix in ["Somebody,", "Seat 3 or 4,"] {
            let words = story.replacingOccurrences(of: "Seat 2,", with: prefix)
            let same = try PlayExample(content: content, data: Data(words.utf8)).after
            #expect(same.title == example.after.title)
            #expect(same.spoken == example.after.spoken)
            #expect(same.goalLine == example.after.goalLine)
        }
        let other = story.replacingOccurrences(of: "Seat 2,", with: "Seat 3,")
        let after = try PlayExample(content: content, data: Data(other.utf8)).after
        #expect(after.title == "Seat 2 cleared it.")
        #expect(after.headline(alone: false) == "The call named Seat 3. One more went too.")
        #expect(after.goalLine == "The coach asked for one. One cleared it. One more went too. The call named Seat 3.")
        #expect(after.spoken.contains("Seat 2 cleared it. The call named Seat 3."))
        for shown in [example.before, example.after] {
            #expect(shown.arrows.map(\.seat) == Seat.allCases)
        }
        let changed = story.replacing(/"madeUp":\s*true/, with: "\"madeUp\":false")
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
