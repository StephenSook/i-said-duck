# Extras for iPhone and iPad

I worked outside Air because this task ran in Codex in a copy of the repo.

## Request

Add a coach's TV view, dictation, Pencil marks, a Live Activity, a last card widget, player link sharing and a practice shortcut. Keep private information off the extra screens. All examples use `madeUp: true`.

## Changes

- The coach chooses when to show the round on a connected display. Before the reveal, the TV gets only built-in words and lock totals. Typed, dictated and restored custom words wait. Nearby waits until the phone shows that round's map, including after the countdown.
- The TV follows the map replay and temporary Pencil marks. The coach can clear the marks. Disconnecting the display leaves the round on the phone.
- Supported devices offer a microphone beside the sentence field. The app explains both permissions first. Recognition runs on the device. Typing stops dictation. The app does not save audio.
- A tap starts a local Live Activity. Players get no lock count. The app stops it on finish or exit. The widget reads only the last finished team line, its made-up flag and an expiry for a server room. The widget schedules a blank entry after 24 hours. The app can play without the shared folder.
- The join page offers ShareLink for a checked player link on the configured server. I left out NFC writing. Scans and external links wait for Join. The practice shortcut asks before replacing unfinished practice and leaves active rooms alone.
- XcodeGen embeds the widget. Both targets use the App Group. I found no required-reason API in the extension, so I added no separate privacy manifest.

## Checks

- I wrote the Swift Testing cases first. The old code failed to compile because the display rules were missing. Later tests failed on a built-in retry sentence and a missing widget expiry. After the fixes, all 198 DuckKit tests passed in 25 suites with Swift warnings treated as errors.
- XcodeGen ran. I checked the generated extension embedding, bundle ID, display scene and group settings. Swift compiled the widget alone through its intermediate code step. UI test sources passed type checking. I read the Swift changes twice.
- The app passed the same Swift compiler step in Debug and Release with warnings as errors. I used temporary declarations for the missing DuckCore module for that check only. This did not link or run the app.
- The art check passed. The sandbox blocked the local pipe for `tsx` during `pnpm check`. The approval request for a retry failed. The word check passed directly with Node and the tsx loader.

## Limits

- NearbyKit tests could not start because the DuckCoreFFI framework had no binary. The new Nearby tests and Join UI tests remain unrun.
- The phone pauses room connections in the background. Local Live Activities can lag until the app resumes. Nearby players get no final card message. After the reveal, a lost coach connection also stops their activity.
- No Xcode build, signing, simulator or hardware run. App Group provisioning, the build settings check, cable and AirPlay, Pencil and finger input, speech, widget timing, sharing and Shortcuts remain unchecked. So do the layouts at 320, 390, 768 and 1366, keyboard use, VoiceOver and reduced motion.

## After the agent

Claude Code built it and joined it with the other phone work. It then made three changes: iOS asks for the microphone itself, the screen stays on while a room looks at the table, and the About page says what the microphone and the live rooms keep. The full rounds passed on a simulated iPhone 17 Pro, a small iPhone and an iPad on its side.

**Not checked:** No real television, no Pencil and no lock screen on a real phone.

Commits: 99046cd28c76, 715d52f08d11, 8986b1b10e69, 6c59ab92b61b
