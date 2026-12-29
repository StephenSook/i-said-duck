# Finish the room with no internet on iPhone and iPad

I worked outside Air because Stephen assigned this repo copy to Codex.

The task was to bring the nearby room up to the live room and keep one stuck phone from stopping the others. The rounds use the existing example (`madeUp: true`).

## What changed

- JoinRoom controls sleep for both rooms. It releases the screen on finish, exit, error, loss of focus or another page.
- Players and coach use the shared replay, slider, coverage words, soft ticks and table. Only opened arrows appear. Empty seats keep the core's words. If the phone cannot check the example or the coach's answers, it keeps the picture without a reading.
- The coach picks a habit when there is a choice. Each scene runs once per room. The last reveal offers Finish only.
- Small rooms explain the rule before play. After close each player opens their own arrow. The test plays both turns through Finish.
- Each phone starts its own 3, 2, 1 when the full automatic reveal arrives. Three 700 ms steps take 2.1 seconds. A tap or Reduce Motion skips them. VoiceOver gets one label. The room sends messages independently.
- The coach can copy, share or print the last card with its room type, example label, counts and dates. The export removes exact matches for known room details in pasted words. It leaves the signed words alone and omits the map if it removed text.

## One stuck phone

The coach advertises. CoreBluetooth gives the phone that joined control of the disconnect. The coach now retires only that phone, refuses its writes and keeps advertising. It finishes any frame already in progress, drops unsent frames and queues the existing zero-length end marker for that phone. If iOS cannot deliver notifications and the phone never writes, the coach cannot force it to reconnect. Tests cover a stalled subscription, another working phone and the end marker at frame boundaries and inside frames.

## Checks

- Tests first. The old code repeated scenes on rounds three and four and allowed a fifth. New API tests first failed to compile. Later tests caught leaving the last reveal and copying pasted room details. All these cases now pass.
- Both packages ran with `swift test --disable-sandbox -Xswiftc -warnings-as-errors`. DuckKit passed 191 of 191, including the Swift word check and PDF and picture checks. NearbyKit passed 48 of 55. One existing test reported no system Keychain access. Six existing tests failed at join in `RoomTests.swift` line 34. Their later steps did not run. The new room tests use in-memory keys with the built core.
- Swift 6 type checks passed for the app in Debug and Release configurations and the UI tests in Debug against both iOS SDK targets. No Swift source warnings. SwiftPM warned about read-only caches. No core rebuild.
- Node 24 `pnpm check` stopped when the sandbox denied a local pipe for tsx. Typecheck and lint passed separately. Running the facts, words, look and scene scripts with `node --import tsx` passed. Facts still lists 19 manual checks and 7 missing items. `git diff --check` passed.
- Xcode package resolution and CoreSimulator were blocked. Requests to run outside the sandbox failed approval. The two and five player screen tests were type-checked only. No device or browser run. Screen sleep, Bluetooth recovery, ticks by touch, VoiceOver, Reduce Motion, keyboard, widths 320/390/768/1366, printing and sharing still need hands-on checks. No app or simulator was opened.

## After the agent

- Claude Code read every line and joined it with the other phone work.
- The full rounds then passed on a simulated iPhone 17 Pro, a small iPhone and an iPad on its side, at normal and at the largest text size, and so did 218 logic tests.

**Not checked:** Bluetooth between real phones. Our tests carry the messages in memory.

Commits: 0537c2a6fa19
