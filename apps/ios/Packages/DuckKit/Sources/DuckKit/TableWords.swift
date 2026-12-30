import Foundation

/// The words of the table view. The website keeps them in web/src/table, and a test fails if they stop matching.
/// The sentences about one seat are the ones in the Android app.
public enum TableWords {
    public static let title = "Table view"
    public static let open = "Open table"
    public static let all = "All five are you."
    public static let guide = "Higher means later. Yellow dots show the same second."
    public static let left = "Turn left"
    public static let right = "Turn right"
    public static let missing = "No answer"
    public static let unsure = "Too close to call."
    public static let follow = "Tap a path or a seat to follow it."

    public static func seconds(_ value: Double) -> String {
        let rounded = ((value + 1e-9) * 100).rounded() / 100
        return (rounded == rounded.rounded() ? rounded.whole : String(rounded)) + " s"
    }

    static func entry(_ value: Double, madeUp: Bool) -> String {
        (madeUp ? "" : "about ") + seconds(value)
    }

    public static func time(_ second: Double) -> String { "Time \(seconds(second))" }

    /// How long the spot stays open.
    public static func window(_ table: TableModel) -> String {
        if table.coachWord != nil { return "Times follow the drawn paths." }
        let start = entry(table.start, madeUp: table.madeUp)
        let gap = table.covered - table.start
        let said: String
        if gap <= 0 {
            said = "The spot is covered when the first attacker goes in at \(start)."
        } else if !table.madeUp && gap < 1 {
            said = "The spot gets covered around when the first attacker goes in at \(start)."
        } else {
            said = "The spot stays open for \(seconds(gap)) after the first attacker goes in at \(start)."
        }
        return table.result != .uncertain ? said : "\(unsure) \(said)"
    }

    /// What the ring looks like, in words.
    public static func ring(_ table: TableModel) -> String { "Stripes mean open. Solid means covered. The check ends at \(seconds(table.limit))." }

    /// Where a seat is at this second.
    public static func position(of ribbon: Ribbon, at second: Double, in world: World) -> String {
        let place = world.location(ribbon.at(second).point)
        if ribbon.arrow.hold { return "\(Sentences.stays) \(place)" }
        if second < ribbon.arrow.leavesAt { return "Waiting \(place)" }
        return "\(second >= ribbon.arrow.thereAt ? "Stopped" : "Moving") \(place)"
    }

    /// What does not change when the time does.
    public static func facts(of ribbon: Ribbon) -> String {
        let arrow = ribbon.arrow
        let run = arrow.hold ? "" : "Leaves at \(seconds(arrow.leavesAt)). Ends \(arrow.end) at \(seconds(arrow.thereAt)). "
        return run + (ribbon.atSpot.map { "At the spot by \(seconds($0))." } ?? "Never reaches the spot.")
    }

    /// What their ability does, or nil. Without it, nobody could see why the spot is covered at the entry.
    public static func ability(of ribbon: Ribbon) -> String? {
        guard let stamp = ribbon.arrow.stamp, let used = ribbon.used else { return nil }
        return "Uses \(stamp.ability.lowercased()) at \(seconds(used))." + (ribbon.clears ? " That covers the spot when the first attacker goes in." : "")
    }

    /// The whole moment as one piece of speech: the second, the spot, and where each seat is.
    public static func spoken(_ table: TableModel, at second: Double, following seat: Seat?, status: TableModel.Status? = nil) -> String {
        let seats = table.ribbons.filter { seat == nil || $0.id == seat }.map { "Seat \($0.id.rawValue). \(position(of: $0, at: second, in: table.world))" }
        return (["\(seconds(second)), \((status ?? table.status(at: second)).rawValue)"] + seats).joined(separator: ". ")
    }
}
