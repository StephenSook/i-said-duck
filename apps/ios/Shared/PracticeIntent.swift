import AppIntents
import Observation

@MainActor @Observable final class PracticeRequest {
    static let shared = PracticeRequest()
    var pending = false
}

struct StartPractice: AppIntent {
    static let title: LocalizedStringResource = "Start a practice round"
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor func perform() async throws -> some IntentResult {
        PracticeRequest.shared.pending = true
        return .result()
    }
}
