import Foundation
import ImageIO
import Testing
@testable import DuckKit

@Suite struct PaperTableTests {
    let folder = repo.appending(path: "print")
    let content: Content
    let card: PrintedMap

    init() throws {
        content = try madeUp()
        card = try PrintedMap(folder: folder)
    }

    private func table(madeUp: Bool = true, map: String = "Pondside", delay: Double = 0) -> TableModel {
        let record = content.scenes[0]
        let scene = PublicScene(id: record.scene.id, madeUp: madeUp, players: record.scene.players, map: map)
        let round = Round(id: "paper", scene: scene, notes: Notes(habit: content.habit(record.habitId), spot: record.spot), wording: "Wait.")
        let answers = [Answer(seat: .one, draft: scene.staying(.one)),
                       Answer(seat: .two, draft: Draft(path: [scene.start(of: .two), record.spot[0]], leaveAt: delay))]
        let shown = Shown(round: round, kind: .first, answers: answers, goals: [.oneClears], content: content)
        return TableModel(content: content, shown: shown)
    }

    @Test func onlyTheMadeUpRoundOnThisMapFits() {
        #expect(card.fits(table()))
        #expect(!card.fits(table(madeUp: false)))
        #expect(!card.fits(table(map: "Rooftops")))
    }

    @Test func aBriefLossKeepsTheLastPoseAndFindingItRestartsTheGracePeriod() {
        var sight = CardSight()
        let frames = [(0.0, false), (1, true), (1.7, false), (1.9, true), (2.1, false), (3, false), (4, true)]
        let visible = frames.map { sight.visible(tracked: $0.1, at: $0.0) }
        #expect(visible == [false, true, true, true, true, false, true])
    }

    @Test func fourCornersInsideThePrintedBorder() {
        let paper = card.projection(for: table())
        #expect(card.width == 0.25)
        for (x, right) in [(0.0, -0.095), (76.0, 0.095)] {
            for (y, down) in [(0.0, -0.065), (52.0, 0.065)] {
                #expect(paper.place(Point(x: x, y: y)) == SIMD3<Float>(Float(right), 0, Float(down)))
            }
        }
    }

    @Test(arguments: [0.0, 100.0])
    func timeGoesStraightUpAtOneScaleEvenForALateRun(delay: Double) throws {
        let table = table(delay: delay)
        let paper = card.projection(for: table)
        let post = try #require(table.ribbon(of: .one))
        let foot = paper.place(post.at(0))
        let step = paper.place(post.at(1)) - foot
        #expect(step.x == 0 && step.z == 0 && step.y > 0)
        let last = paper.place(post.end)
        #expect(last.x == foot.x && last.z == foot.z && last.y <= Float(card.width))
        #expect(abs(last.y - step.y * Float(table.end)) < 0.000001)
        let run = try #require(table.ribbon(of: .two))
        #expect(paper.place(run.at(1)).y == step.y)
        #expect(table.ribbons.count == 2)
    }

    @Test func thePdfCropMatchesThePrintedArtworkRightSideUp() throws {
        let picture = try #require(card.picture(in: folder))
        let url = folder.appending(path: "card.png")
        let source = try #require(CGImageSourceCreateWithURL(url as CFURL, nil))
        let expected = try #require(CGImageSourceCreateImageAtIndex(source, 0, nil))
        #expect(picture.width == expected.width && picture.height == expected.height)
        // Compare patches, so printer rounding and small differences in font edges are harmless.
        func patches(_ image: CGImage) throws -> [UInt8] {
            let ctx = try #require(CGContext(data: nil, width: 50, height: 37, bitsPerComponent: 8, bytesPerRow: 50,
                                            space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0))
            ctx.interpolationQuality = .high
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: 50, height: 37))
            let bytes = try #require(ctx.data).assumingMemoryBound(to: UInt8.self)
            return Array(UnsafeBufferPointer(start: bytes, count: 50 * 37))
        }
        let error = try zip(patches(picture), patches(expected)).reduce(0) { $0 + abs(Int($1.0) - Int($1.1)) }
        #expect(error < 12 * 50 * 37)
    }
}
