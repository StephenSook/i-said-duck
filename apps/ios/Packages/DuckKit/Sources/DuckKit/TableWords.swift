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
        // Round the shortest decimal spelling before binary floating point can break a tie.
        guard var decimal = Decimal(string: String(value), locale: Locale(identifier: "en_US_POSIX")) else { return "" }
        var rounded = Decimal()
        NSDecimalRound(&rounded, &decimal, 2, .plain)
        return rounded.description + " s"
    }

    public static func time(_ second: Double) -> String { "Time \(seconds(second))" }

    /// How long the spot stays open.
    public static func window(_ table: TableModel) -> String {
        if table.coachWord != nil { return "Times follow the drawn paths." }
        let start = seconds(table.start)
        let said = table.covered > table.start
            ? "The spot stays open for \(seconds(table.covered - table.start)) after the first attacker goes in at \(start)."
            : "The spot is covered when the first attacker goes in at \(start)."
        return table.result != .uncertain ? said : "\(unsure) \(said)"
    }

    /// What the ring looks like, in words.
    public static func ring(_ table: TableModel) -> String { "Stripes mean open. Solid means covered. The check ends at \(seconds(table.limit))." }

    /// Where a seat is at this second.
    public static func position(of ribbon: Ribbon, at second: Double, in world: World) -> String {
        let place = world.nearestPlace(to: ribbon.at(second).point)
        if ribbon.arrow.hold { return "\(Sentences.stays) near \(place)" }
        if second < ribbon.arrow.leavesAt { return "Waiting near \(place)" }
        return "\(second >= ribbon.arrow.thereAt ? "Stopped" : "Moving") near \(place)"
    }

    /// What does not change when the time does.
    public static func facts(of ribbon: Ribbon) -> String {
        let arrow = ribbon.arrow
        let run = arrow.hold ? "" : "Leaves at \(seconds(arrow.leavesAt)). Ends near \(arrow.endsNear) at \(seconds(arrow.thereAt)). "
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
