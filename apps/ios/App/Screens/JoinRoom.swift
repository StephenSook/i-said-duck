import AVFoundation
import DuckKit
import NearbyKit
import SwiftUI
import VisionKit

struct RoomCovered: PreferenceKey {
    static let defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) {
        let covered = nextValue()
        value = value || covered
    }
}

struct RoomActivity: PreferenceKey {
    static let defaultValue = RoomWake.outside
    static func reduce(value: inout RoomWake, nextValue: () -> RoomWake) { value = nextValue() }
}

struct JoinRoom: View {
    @Environment(\.scenePhase) private var phase
    @State private var activity = RoomWake.outside
    @State private var covered = false
    @Environment(\.dismiss) private var dismiss
    @State private var link = ""
    @State private var fault: String?
    @State private var scanning = false
    @State private var last: String?
    @State private var instructions: SavedPlay.Instructions?
    @Environment(Game.self) private var game

    #if DEBUG
    static var testLink: String? {
        if let link = ProcessInfo.processInfo.environment["DUCK_INVITE"] { return link }
        let args = ProcessInfo.processInfo.arguments
        guard let index = args.firstIndex(of: "-joinRoom"), args.indices.contains(index + 1) else { return nil }
        return args[index + 1]
    }
    #endif

    var body: some View {
        let keepOn = activity.keepOn(active: phase == .active, visible: !covered)
        ZStack { screen }
            .onPreferenceChange(RoomActivity.self) { activity = $0 }
            .onPreferenceChange(RoomCovered.self) { covered = $0 }
            .onChange(of: keepOn, initial: true) { UIApplication.shared.isIdleTimerDisabled = keepOn }
            .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }

    @ViewBuilder private var screen: some View {
        if let line = game.line {
            LiveRoom(line: line).id(ObjectIdentifier(line))
        } else if game.hosting {
            NearbyHost()
        } else if let player = game.nearby {
            NearbyPlayer(player: player)
        } else {
            Page(tone: Look.sun, maxWidth: 640) {
                Title(text: game.site.canJoin ? "Join a room" : "Join with no internet")
                SavedNearbyRooms()
                Group {
                    Text(game.site.canJoin ? "Live room or room with no internet" : "Room with no internet").font(.strong)
                    if let last { Button("Return to room") { accept(last) }.buttonStyle(.quiet) }
                    VStack(alignment: .leading, spacing: 12) {
                        SecureField("Paste the code or link", text: $link)
                            .autocorrectionDisabled().textInputAutocapitalization(.never)
                            .keyboardType(.asciiCapable).submitLabel(.join).onSubmit(join)
                            .onChange(of: link) { if !link.isEmpty { fault = nil } }
                            .padding(.horizontal, 12).frame(minHeight: 48)
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Look.ink, lineWidth: 2))
                        if let url = game.site.playerLink(link) {
                            ShareLink(item: url, preview: SharePreview("Join the room")) {
                                Text("Share player link")
                            }.buttonStyle(.quiet)
                        }
                        if DataScannerViewController.isSupported && DataScannerViewController.isAvailable {
                            Button("Scan QR code") {
                                Task {
                                    if await AVCaptureDevice.requestAccess(for: .video) { scanning = true }
                                    else { cameraFailed() }
                                }
                            }.buttonStyle(.quiet)
                        }
                        if let fault { Text(fault).font(.strong) }
                    }.card()
                }
                if let instructions {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Seat \(instructions.seat.rawValue), your last line").font(.strong)
                        Text(instructions.mine.map(readable) ?? instructions.line).font(.quote)
                        if instructions.mine != nil { Text("For everyone: \(instructions.line)") }
                        Button("Remove last line") {
                            game.saved.removeInstructions()
                            if LastCardFile.current?.expires != nil { LastCardFile.save(nil) }
                            self.instructions = game.saved.instructions()
                        }.buttonStyle(.quiet)
                    }.card()
                }
                Button("Back") { dismiss() }.buttonStyle(.quiet)
            } footer: {
                Button("Join", action: join).buttonStyle(.main).disabled(link.isEmpty)
            }
            .onAppear {
                instructions = game.saved.instructions()
                guard game.site.canJoin else { return }
                last = LastRoom.link(site: game.site, saved: game.saved)
            }
            .onChange(of: game.forgets) { last = nil }
            .sheet(isPresented: $scanning) {
                VStack {
                    Button("Cancel") { scanning = false }.buttonStyle(.quiet)
                    Scanner { value in
                        scanning = false
                        guard let value else { cameraFailed(); return }
                        link = value
                    }
                }
            }
            #if DEBUG
            .onAppear { if let value = Self.testLink { link = value } }
            #endif
        }
    }

    private func cameraFailed() { fault = "The camera is off. Paste the code instead." }

    private func join() { accept(link) }

    private func accept(_ value: String) {
        let code = value.trimmingCharacters(in: .whitespacesAndNewlines)
        if code.hasPrefix("isaidduck-nearby:") {
            link = ""
            let player = PlayerRoom()
            player.join(code)
            if player.savedID != nil { game.nearby = player }
            else { fault = player.state.fault }
            return
        }
        do { game.line = try RoomLine(code, site: game.site, saved: game.saved, content: game.content) }
        catch { fault = error.rawValue }
    }
}

private struct Scanner: UIViewControllerRepresentable {
    let finish: (String?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(finish) }

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let scanner = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])])
        scanner.delegate = context.coordinator
        return scanner
    }

    func updateUIViewController(_ scanner: DataScannerViewController, context: Context) {
        guard !scanner.isScanning else { return }
        let coordinator = context.coordinator
        Task { @MainActor in
            do { try scanner.startScanning() } catch { coordinator.done(nil) }
        }
    }

    static func dismantleUIViewController(_ scanner: DataScannerViewController, coordinator: Coordinator) {
        scanner.stopScanning()
    }

    @MainActor final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        private var finish: ((String?) -> Void)?
        init(_ finish: @escaping (String?) -> Void) { self.finish = finish }
        func done(_ value: String?) {
            finish?(value)
            finish = nil
        }
        func dataScanner(_ scanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            for case .barcode(let code) in addedItems {
                if let value = code.payloadStringValue { done(value); return }
            }
        }
        func dataScanner(_ scanner: DataScannerViewController, becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable) {
            done(nil)
        }
    }
}
