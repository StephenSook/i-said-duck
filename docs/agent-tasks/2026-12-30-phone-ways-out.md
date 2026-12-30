# Phone ways out

I worked outside JetBrains Air because this task ran in the Codex repo copy.

The request was to check twelve places people get stuck and fix the phone paths before play. Keep the server and core unchanged. Leave the work uncommitted.

## What changed

The numbers below refer to the reader's steps. Source lines refer to the starting copy.

| Step | What the code showed and what changed |
| --- | --- |
| 6 | Both pick checks stopped at the lobby. Both phones keep the choices and offer "Pick another round" until the first start. The server allows this in `server/src/rules.ts:75-82`. |
| 5 | The writing pages dropped invitations. "Seats and big screen" folds in the lobby and opens separately during play. Confirmed seats say taken. The big screen remains available on the unsaved final card. See the limit below. |
| 3 | `NearbyRoom.swift:37-68,84-99` erased rooms on a tap. iPhone now asks before erasing. Back closes the nearby connection and keeps the seat. Android already did this in `NearbyPages.kt:51,114-121,173-185` and `NearbyModel.kt:108-120`. |
| 8 | Both phones removed the active coach key on finish. They now keep the finished ticket separately until save, discard or 24 hours from opening. Open Saved sessions on iPhone or Coach a room online on Android. A new room can open. Automatic retries exclude rooms the coach has never asked to save. |
| 10 | Both writing pages lost edits. The ticket now holds the sentence and answers for the current round and scene. iPhone keeps packed-map drafts by room and seat. Android already kept eligible drawings and asked before leaving in `LivePages.kt:61-85` and `LiveRoom.kt:515-529`. Site maps stay in memory. The apps clear drafts on confirmation or room end and check expiry on read. |
| 12 | Both answer lists now say "Choose at least one answer." when empty. |
| 2 | Both stores replaced a seat in the same room. Each seat now keeps its own key. Android still keeps four distinct rooms. iPhone still uses one Keychain item per room. |
| 7 | Practice and nearby coaching offer "Back to the arrows" before the next start. Online coaching asks first. The server decides and advances immediately in `server/src/rules.ts:134-155`. There is no online undo. |
| 9 | Both nearby room files lacked the final card. The phones keep the signed card with the room and check it again on reopen. The coach can show the six digits on the final card. |
| 11 | Android checked the saved flag in `MainActivity.kt:162-209`. The widget now checks for an open room. iPhone already checked in `DuckApp.swift:233-245`. |
| 4 | Both phones could already name a missing seat. After 30 seconds waiting for keys, the coach can confirm ending the room and opening another. Everyone joins with fresh invitations and checks digits again. The core still requires every included key. |
| 1 | Both phones can lose the receipt. They retry a lost reply once and retry pending saves on return. They warn that the delete key can be lost. See the limit below. |

The privacy text covers the extra saved data and the time limits. The tests cover earlier coach tickets, waiting saves, seat keys, single drawings and nearby files without a card. An older ticket already past the lobby lacks the list of rounds and the history of shown invitations. It still opens.

## Limits

- After a pick, the server stops sending seat status to the coach. See `server/src/view.ts:18-42` and `server/src/room.ts:283-300`. The phones offer only invitations they have never shown or shared, excluding known joins and answers. Opening the share sheet counts even if the coach cancels. A late join may stay hidden until an answer identifies the seat. Accurate live labels and safe re-sharing need server updates.
- The room holds the recoverable receipt. Expiry removes it. The separate saved session has only a check for the delete key. See `server/src/room.ts:108,120,131-157` and `server/src/sessions.ts:26-36,129-143`. A phone that never received the receipt cannot recover it after expiry. That needs a server recovery method. Match rooms can close earlier.

## Checks observed

- I saw tests fail first for the pick guard, separate drawings, stale drawing cleanup and reopening the nearby card. Tests for new storage APIs first failed to compile. Shared source checks failed before the corresponding labels or controls existed. These checks then passed. The old final-card test expected the digits to disappear. I changed that expectation and saw it pass. I did not see every individual test fail first.
- Swift package tests used a repo-local module cache and `swift test --disable-sandbox`. DuckKit passed 298 tests. NearbyKit passed 59 of 66. `StorageTests.swift:68` reported that the system Keychain was unavailable. Six tests stopped at the first join in `RoomTests.swift:34`. Their cause remains unconfirmed. The tests with in-memory keys covered Back and reopening a card offline.
- The iPhone SDK type check of the app and shared Swift files passed. The compiler warned about the existing closure in `Look.swift:258`. A full Xcode build was blocked. No simulator or device run.
- Android tests were written, including Robolectric cases. The Gradle wrapper could not access its cache lock. Offline Gradle with a local cache failed at startup with a socket permission error. Android compilation and tests remain unchecked.
- With Node 24, `pnpm check` stopped at `check:facts` because the sandbox refused a local tsx pipe. Approval requests for broader access failed. Running the facts and words scripts with `pnpm exec node --import tsx` passed. The facts script leaves 19 web checks to a person and flags 6 missing items.
- `pnpm lint`, `pnpm typecheck`, `pnpm build` and `git diff --check` passed. `pnpm test` reported 2,080 passed and one skipped in Vitest. `pnpm exec node --test apps/ios/scripts/*.test.mjs` passed all 48. The shared checks read source. They do not tap the screens.
- No browser run, real Bluetooth handoff, live lost-reply exercise, installed 0.1.6 upgrade, width, keyboard or reduced-motion checks. No app or server was left running.
