import DuckKit
import SwiftUI

struct About: View {
    @Environment(Game.self) private var game
    @Environment(\.dismiss) private var dismiss

    @Environment(\.openURL) private var openURL
    @State private var noBrowser = false
    @State private var forgetting = false
    private static let issues = URL(string: "https://github.com/StephenSook/i-said-duck/issues")!

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Title(text: "I Said Duck")
                Text("A coach writes one sentence. Five players each draw where they would go. All five arrows appear at once, so she sees if her words were clear.")
                section("Where maps come from", "Practice and rooms with no internet use made-up maps. A live room can use public match data. If the app gets a map from the site, it keeps that map, your drawing and your last line in memory only.")
                section("Play alone", "You draw for all five seats offline. This device keeps your practice round and drafts until you start again.")
                section("Home Screen", "Anyone who sees the widget can read the last finished line. A live room's line goes away after 24 hours.")
                Button("Clear the widget") { LastCardFile.save(nil) }.buttonStyle(.quiet)
                section("Live room", RoomSite.notice)
                Button("Forget rooms") { forgetting = true }.buttonStyle(.quiet)
                    .alert("Forget all live seats, drafts and finished rooms?", isPresented: $forgetting) {
                        Button("Cancel", role: .cancel) {}
                        Button("Forget rooms", role: .destructive) { game.forgetRooms() }
                    } message: { Text("You may lose seats or the chance to delete a pending save.") }
                section("Be kind", "Words in a room come from people you know. If somebody writes something bad, leave the room and tell us.")
                Link("Report a problem", destination: Self.issues)
                    .buttonStyle(.quiet).foregroundStyle(Look.deepSky)
                    .environment(\.openURL, OpenURLAction { url in
                        openURL(url) { opened in noBrowser = !opened }
                        return .handled
                    })
                if noBrowser { Text("No browser is available.") }
                section("Camera", "Scan a seat code or see the arrows on the printed card. You can paste the code or use the table instead. The app never saves or sends camera pictures.")
                section("Room with no internet", "Bluetooth connects the phones. The coach keeps the room in memory. Your phone saves the room, your drawing and the final card outside backups until you tap Leave room or Leave it. A damaged file can leave a key in Keychain.")
                if let privacy = game.site.privacy {
                    Link("Privacy policy", destination: privacy).buttonStyle(.quiet).foregroundStyle(Look.deepSky)
                }
                section("Notice", Self.text("NOTICE", "md").flatMap(riotNotice) ?? "")
                Licence(font: "Google Sans Flex", file: "OFL-GoogleSansFlex")
                Licence(font: "Nunito", file: "OFL-Nunito")
                if let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
                   let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String {
                    Text("Version \(version) (\(build))").font(.small)
                }
            }
            .frame(maxWidth: 640, alignment: .leading)
            .padding(16)
            .frame(maxWidth: .infinity)
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            Button("Close") { dismiss() }.buttonStyle(.quiet).foregroundStyle(Look.deepSky)
                .frame(maxWidth: 640, alignment: .trailing).padding(.horizontal, 16).padding(.top, 8).frame(maxWidth: .infinity)
                .background(Look.paper)
        }
        .background(Look.paper.ignoresSafeArea())
        .font(.body17)
        .foregroundStyle(Look.ink)
        .tint(Look.deepSky)
    }

    private func section(_ name: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(name).font(.quote).accessibilityAddTraits(.isHeader)
            Text(text)
        }
    }

    static func text(_ name: String, _ kind: String) -> String? {
        Bundle.main.url(forResource: name, withExtension: kind).flatMap { try? String(contentsOf: $0, encoding: .utf8) }
    }
}

private struct Licence: View {
    let font: String
    let file: String
    @State private var open = false

    var body: some View {
        Button("Licence for \(font)") { open.toggle() }.buttonStyle(.quiet).foregroundStyle(Look.deepSky).accessibilityValue(open ? "Open" : "Closed")
        if open { Text(About.text(file, "txt") ?? "").font(.small) }
    }
}
