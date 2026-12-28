# Five more phone faults

I worked outside Air because this task ran in Codex in a repo copy.

## Asked

Test reports 2, 3, 6, 7 and 8 before changing either phone. Try each again in a different order. Check the endings against the website and the saves against the privacy page.

## What I saw and changed

- **2.** A refusal for Seat 2 erased Seat 1's waiting arrow on iPhone. The file now keeps each arrow by room and seat. A refusal before welcome leaves the other seat alone. I also tried a successful second welcome, saved two arrows, forgot the second and reopened the first. The phone still keeps one current seat key per room.
- **3.** After two failed Android saves, saving B from another activity lost A. Both activities now use the latest list in memory. I checked A's key on disk and its restored drawing. After forgetting A, saving C from the first store kept B and left A out. This covers a running process. Killing it before any write succeeds can still lose the save.
- **6.** Android dropped the waiting arrow without a warning. The iPhone already warned, but told the player to check a reveal they could no longer see. Both now say "We could not confirm your arrow." The finished card has no round ID. I tried dropping the connection before and after sending, then reopening directly on the card.
- **7.** Both phones left out "The coach chose Seat 2." when Seat 1 cleared it. Both reuse the card text. The website and phones read 27 cases in `content/made-up/finish-lines.json` (`madeUp: true`). They cover open jobs, different picks, missing visits, uncertain or missed goals, corrections and team plans. I checked short and expanded lines. After a reconnect without the reveal, the room's line stands.
- **8.** Both kept recovery copies past the original deadline without a tap on the warning. Both now clear expired live copies on read. Android keeps only the sketch in a drawing backup and strips the key from old drawing backups on read. I tried a repair just before expiry, another room save and a read at 24 hours. A new recovery copy with no readable original date gets its date at recovery. An existing undated backup with no recoverable date is discarded.

## Saved files

- Practice rounds, words, goals and sketches follow Start again. The tests caught leftover practice copies on both phones. A fresh start now removes them.
- Live drafts, waiting answers and last instructions have 24 hours from saving. Unreadable instructions and unreadable iPhone lock lists are cleared with a warning. Repairing a sketch does not renew its date.
- Android keeps up to four rooms with dated links and keys. iPhone keys and the last link still use the existing Forget rooms path. The iPhone matches an invite to an arrow without writing its raw code to the drawing file.

## Checks

- I wrote the regression tests first. On the old Swift code I saw failures for 2, the wording in 6, 7 and 8. All 190 DuckKit tests then passed. The Swift parser accepted `RoomLine.swift`.
- A temporary Kotlin runner reproduced 3, 6, 7 and 8 before the fixes. All 14 focused checks then passed. It used the live seat code and extracted app logic with stand-ins for storage, timers and parts of the app.
- `pnpm test` passed 1,555 tests with one skip. Types, lint, art, words, facts, look, scenes, build, leak scan and size passed separately. The facts check lists 7 pending items. `git diff --check` passed.

## Not checked

The sandbox blocked the tsx pipe in `pnpm check`, Gradle's lock and socket, server test ports and Playwright on port 4391. Approval requests failed. The full Android suite and app builds did not run. I used simulated elapsed time. I did not check live rooms, devices, simulators, keyboard, reduced motion or layouts at 320, 390, 768 and 1366.

## After the agent

- We ran the full tests of both apps, the Android lint and the release build. One strict warning in a test stopped the Android build, and Claude Code fixed that. We kept the rest.
- The iPhone screen tests still expected the old place names. They now expect the ones that the website and both phones use.

Commits: 123d84fe60f2
