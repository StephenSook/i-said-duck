import ARKit
import AVFoundation
import DuckKit
import RealityKit
import SwiftUI

struct CardCamera<Controls: View>: View {
    let card: PrintedMap
    let table: TableModel
    let second: Double
    let following: Seat?
    let onFollow: (Seat) -> Void
    let back: () -> Void
    @ViewBuilder let controls: Controls
    @Environment(\.scenePhase) private var phase
    @State private var reference: ARReferenceImage?
    @State private var found = false
    @State private var fault: String?
    @AccessibilityFocusState private var atBack: Bool

    var body: some View {
        VStack(spacing: 0) {
            Button("Back to table", action: back)
                .buttonStyle(.quiet).foregroundStyle(Look.deepSky)
                .fixedSize(horizontal: false, vertical: true).layoutPriority(1)
                .accessibilitySortPriority(1).accessibilityFocused($atBack)
                .keyboardShortcut(.cancelAction)
            if let fault {
                ScrollView { Text(fault).padding() }
            } else if let reference, phase == .active {
                GeometryReader { box in
                    VStack(spacing: 0) {
                        CameraPicture(reference: reference, board: PaperBoard(table: table, paper: card.projection(for: table)),
                                      second: second, following: following, onFollow: onFollow, found: $found, fault: $fault)
                            .frame(height: box.size.height * 0.55)
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel("Made-up map. " + TableWords.window(table))
                            .accessibilityAddTraits(.isImage)
                            .overlay(alignment: .bottom) {
                                if !found {
                                    Text("Point at the printed card.").font(.strong)
                                        .minimumScaleFactor(0.65)
                                        .padding(8).background(Look.paper, in: .rect(cornerRadius: 12))
                                        .padding(4)
                                }
                            }
                            .clipped()
                        ScrollView {
                            VStack(alignment: .leading, spacing: 12) {
                                controls
                            }
                            .padding(16).frame(maxWidth: 640, alignment: .leading)
                        }
                    }
                }
            } else {
                Spacer()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .onAppear { atBack = true }
        .onChange(of: phase) { if phase != .active { found = false } }
        .onChange(of: found) {
            if !found && phase == .active { AccessibilityNotification.Announcement("Point at the printed card.").post() }
        }
        .task { await prepare() }
    }

    private func prepare() async {
        if AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
            _ = await AVCaptureDevice.requestAccess(for: .video)
        }
        guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else {
            fault = "The camera is off."
            return
        }
        do {
            guard let folder = Bundle.main.resourceURL, let picture = await renderCard(card, in: folder) else {
                throw CocoaError(.fileReadUnknown)
            }
            let image = ARReferenceImage(picture, orientation: .up, physicalWidth: card.width)
            try await image.validate()
            if !Task.isCancelled { reference = image }
        } catch {
            fault = "The printed card could not be read."
        }
    }
}

@concurrent private func renderCard(_ card: PrintedMap, in folder: URL) async -> CGImage? {
    card.picture(in: folder)
}

private struct CameraPicture: UIViewRepresentable {
    let reference: ARReferenceImage
    let board: PaperBoard
    let second: Double
    let following: Seat?
    let onFollow: (Seat) -> Void
    @Binding var found: Bool
    @Binding var fault: String?

    func makeCoordinator() -> Tracker { Tracker(self) }

    func makeUIView(context: Context) -> ARView {
        let view = ARView(frame: .zero, cameraMode: .ar, automaticallyConfigureSession: false)
        let tracker = context.coordinator
        tracker.attach(to: view)
        let config = ARWorldTrackingConfiguration()
        config.detectionImages = [reference]
        config.maximumNumberOfTrackedImages = 1
        view.session.delegate = tracker
        view.session.run(config)
        return view
    }

    func updateUIView(_ view: ARView, context: Context) {
        context.coordinator.update(self)
    }

    static func dismantleUIView(_ view: ARView, coordinator: Tracker) {
        view.session.delegate = nil
        view.session.pause()
        coordinator.detach()
        view.scene.anchors.removeAll()
    }

    @MainActor final class Tracker: NSObject, ARSessionDelegate {
        private var picture: CameraPicture
        private let anchor = AnchorEntity(world: .zero)
        private let model = Entity()
        private let labels = PaperLabels()
        private var sight = CardSight()

        init(_ picture: CameraPicture) { self.picture = picture }

        func attach(to view: ARView) {
            anchor.addChild(model)
            model.isEnabled = false
            view.scene.addAnchor(anchor)
            labels.isHidden = true
            labels.isOpaque = false
            labels.frame = view.bounds
            labels.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            labels.isUserInteractionEnabled = false
            view.addSubview(labels)
            view.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped)))
            picture.board.draw(in: model, following: picture.following)
        }

        func detach() { labels.removeFromSuperview() }

        func update(_ next: CameraPicture) {
            if next.following != picture.following || next.board.table.shapes != picture.board.table.shapes {
                next.board.draw(in: model, following: next.following)
            }
            picture = next
        }

        @objc private func tapped(_ tap: UITapGestureRecognizer) {
            if model.isEnabled, let seat = labels.seat(at: tap.location(in: labels)) { picture.onFollow(seat) }
        }

        nonisolated func session(_ session: ARSession, didUpdate frame: ARFrame) {
            // Never queue camera frames. Only the pose and its time cross to the main actor.
            let pose = frame.anchors.compactMap { $0 as? ARImageAnchor }.first(where: \.isTracked)?.transform
            let time = frame.timestamp
            Task { @MainActor [weak self] in self?.show(pose, at: time) }
        }

        private func show(_ pose: simd_float4x4?, at time: Double) {
            guard labels.superview != nil else { return }
            // The world anchor keeps its last pose while a hand passes over the card.
            if let pose { model.setTransformMatrix(pose, relativeTo: nil) }
            let visible = sight.visible(tracked: pose != nil, at: time)
            if visible != picture.found { picture.found = visible }
            model.isEnabled = visible
            labels.isHidden = !visible
            if visible { labels.update(picture.board, second: picture.second, following: picture.following, model: model) }
        }

        nonisolated func session(_ session: ARSession, didFailWithError error: Error) {
            Task { @MainActor [weak self] in self?.picture.fault = "The camera stopped." }
        }
    }
}
