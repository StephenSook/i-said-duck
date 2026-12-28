# Five live room faults on the phones

I worked outside Air because this task ran in Codex in a repo copy.

## Asked

Test the five reports first. Fix only faults that happen. Keep the website code and room messages unchanged.

## What I saw and changed

- **2.** On Android, an old retry brought A back after a new store forgot A and saved B. Only the latest write across stores can retry now. On iPhone the same test already kept B alone. The app shares one retry queue. I left that code alone.
- **3.** The iPhone stayed on Seat 1 while joining with Seat 2's key. It now checks the saved arrow against the welcome before sending. A longer outage test caught my first fix dropping the arrow after six attempts. A matching seat now keeps retrying.
- **4.** Another seat in D pushed A out. Android keeps the newest seat per room and still checks the full link to restore it. E replaces A.
- **6.** The iPhone kept the warning on the next drawing. It now keeps it through repeats of the same reveal and clears it when the round changes.
- **7.** Both phones dropped the first sentence. They reuse the card wording for unsettled rounds. A coach correction or a missing reveal keeps the room's line. All three tests read `content/made-up/open-job.json` (`madeUp: true`).

## Checks

- The new Swift tests failed on the old code for 3, 6 and 7. All 183 DuckKit tests passed after the fixes.
- A temporary Kotlin run used the store tests and the display logic with stand-ins for storage, timers and other app types. Cases 2, 4 and 7 failed before and passed after. Expiry and ordinary retry passed both times.
- The web test checked the arrow reading, short room line and full explanation. `pnpm test` passed 1,516 tests with one skip. Types, lint, art, words, facts, look, scenes, build, leaks and size passed separately. Facts lists 7 pending items.

## Not checked

The sandbox blocked Gradle's lock and socket, the tsx pipe in `pnpm check`, server test ports and Playwright on port 4391. Approval requests failed. The Android build and full Android tests did not run. I did not check real phones, simulators, live rooms, keyboard, reduced motion or layouts at 320, 390, 768 and 1366.

## After the agent

- We ran the full tests of both apps and the Android lint. All of them passed, and we kept all of its work.
- Another reviewer found that a restarted iPhone could keep a drawing for longer than 24 hours. The app now trusts its running clock only until the phone restarts.

Commits: d037410bb702
