import DuckKit
import SwiftUI
import UIKit

struct PrintCardButton: View {
    let card: CardSheet
    let world: World
    @State private var anchor = UIView()

    var body: some View {
        Button {
            let controller = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = "I Said Duck"
            info.outputType = .grayscale
            controller.printInfo = info
            controller.printPageRenderer = CardRenderer(card: card, world: world)
            if anchor.traitCollection.userInterfaceIdiom == .pad {
                controller.present(from: anchor.bounds, in: anchor, animated: true)
            } else {
                controller.present(animated: true)
            }
        } label: {
            Text("Print").frame(minWidth: 48)
        }
        .background(PrintAnchor(view: anchor).allowsHitTesting(false))
    }
}

private struct PrintAnchor: UIViewRepresentable {
    let view: UIView
    func makeUIView(context: Context) -> UIView { view }
    func updateUIView(_ view: UIView, context: Context) {}
}

private final class CardRenderer: UIPrintPageRenderer {
    let card: CardSheet
    let world: World

    init(card: CardSheet, world: World) {
        self.card = card
        self.world = world
        super.init()
    }

    override var numberOfPages: Int { 1 }

    override func drawPage(at pageIndex: Int, in printableRect: CGRect) {
        guard let context = UIGraphicsGetCurrentContext() else { return }
        drawCard(card, world: world, in: context, paper: paperRect, printable: printableRect)
    }
}
