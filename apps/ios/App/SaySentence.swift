import AVFoundation
import DuckKit
import Speech
import SwiftUI

@MainActor @Observable final class Dictation {
    private let recognizer = SFSpeechRecognizer()
    private var engine: AVAudioEngine?
    private var task: SFSpeechRecognitionTask?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var session: UUID?
    private var draft = SpeechDraft("")
    private var gotWords = false
    private(set) var failed = false
    private(set) var quiet = false

    var available: Bool {
        guard let recognizer, recognizer.supportsOnDeviceRecognition, recognizer.isAvailable else { return false }
        let speech = SFSpeechRecognizer.authorizationStatus()
        return speech != .denied && speech != .restricted && AVAudioApplication.shared.recordPermission != .denied
    }

    var listening: Bool { session != nil }

    func stop() {
        session = nil
        quiet = false
        task?.cancel()
        task = nil
        if let engine {
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
            self.engine = nil
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        request?.endAudio()
        request = nil
    }

    func start(_ field: Binding<String>) async {
        guard !listening, available, let recognizer else { return }
        let id = UUID()
        session = id
        failed = false
        gotWords = false
        draft = SpeechDraft(field.wrappedValue)
        let authorized = await Self.speechAllowed()
        guard session == id else { return }
        let permitted = authorized ? await AVAudioApplication.requestRecordPermission() : false
        guard session == id else { return }
        guard permitted, available else { failed = true; stop(); return }

        let audio = AVAudioSession.sharedInstance()
        do {
            try audio.setCategory(.record, mode: .default)
            try audio.setActive(true)
            let engine = AVAudioEngine()
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.sampleRate > 0 else { throw CocoaError(.fileReadUnknown) }
            let request = SFSpeechAudioBufferRecognitionRequest()
            request.requiresOnDeviceRecognition = true
            request.shouldReportPartialResults = true
            request.taskHint = .dictation
            request.addsPunctuation = true
            request.contextualStrings = Sentences.gameWords
            self.request = request
            Self.tap(input, format: format, request: request)
            self.engine = engine
            task = recognizer.recognitionTask(with: request) { @Sendable [weak self] result, error in
                let words = result?.bestTranscription.formattedString
                let final = result?.isFinal == true
                let failed = error != nil
                Task { @MainActor in
                    guard let self, self.session == id else { return }
                    if let words {
                        if !words.isEmpty { self.gotWords = true; self.quiet = false }
                        guard let next = self.draft.take(words, current: field.wrappedValue) else { self.stop(); return }
                        field.wrappedValue = next
                    }
                    if failed || final { self.failed = failed; self.stop() }
                }
            }
            engine.prepare()
            try engine.start()
            Task {
                try? await Task.sleep(for: .seconds(6))
                if session == id, !gotWords { quiet = true }
            }
        } catch {
            failed = true
            if engine == nil { try? audio.setActive(false, options: .notifyOthersOnDeactivation) }
            stop()
        }
    }

    // iOS answers on a background thread. Inside the main actor that answer stops the app.
    nonisolated private static func speechAllowed() async -> Bool {
        await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0 == .authorized) }
        }
    }

    // The audio callback runs on the input thread. It never touches the field.
    nonisolated private static func tap(_ input: AVAudioInputNode, format: AVAudioFormat,
                                       request: SFSpeechAudioBufferRecognitionRequest) {
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in request.append(buffer) }
    }
}

struct SaySentence: View {
    @Binding var text: String
    let voice: Dictation
    @Environment(\.scenePhase) private var phase
    @Environment(\.covered) private var covered

    var body: some View {
        Button {
            // iOS asks for permission itself, with our reason in its box. An own box before it is not allowed to offer a way out.
            if voice.listening { voice.stop() } else { Task { await voice.start($text) } }
        } label: {
            Image(systemName: voice.listening ? "stop.circle.fill" : "mic.fill")
                .font(.title2).frame(width: 48, height: 48).background(Look.paleSun, in: .circle)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(voice.listening ? "Stop listening" : "Say the sentence")
        .onChange(of: phase) { if phase == .background { voice.stop() } }
        // Another page over this one ends the listening, so the microphone never stays on out of sight.
        .onChange(of: covered) { if covered { voice.stop() } }
        .onDisappear { voice.stop() }
    }
}
