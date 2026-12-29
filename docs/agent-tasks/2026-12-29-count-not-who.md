# Count answers without naming players

I worked outside Air because this task ran in Codex.

Stephen asked for counts on each screen and card, and a private dashed guess on iPhone.

Web, iPhone and Android keep the word and reason. At reveal they replace individual choices with counts. Older saves and recordings get the same treatment on read. The web replaces an old link in the address bar. Copies already sent stay unchanged.

Android solo has an optional reason button. Nearby still skips the question. iPhone keeps a confirmed live guess in memory for its owner and round.

## Tests first

- Web tests found named seats in speech and pictures, missing counts in old rooms, sessions and links, and choices in retries and Back history. Reconnect sent a waiting choice. A live card lost its round. Sharing old data kept the choice.
- Recording export and replay dropped counts on both tries.
- DuckKit missed live and recorded counts, named seats and kept choices in saves. The big screen missed the count. The guess test could not compile without `revealGuess`.
- Six Android source checks failed before the change. Nearby passed. All seven now pass. Kotlin tests were written but could not run.

## Checks

- All platforms use `view-revealed-feel.json` with `madeUp: true`.
- `pnpm test` passed 1,829 tests and 16 script tests. One test skipped. Types, lint, build, art, releases, words, facts, look, scenes, leak scan and size passed separately.
- DuckKit passed 234 tests with a local module cache and SwiftPM's nested sandbox off. SwiftUI files parsed.
- The sandbox blocked the `pnpm check` pipe and server port. Approval requests failed. Gradle, browsers and the simulator could not run. Layouts, keyboard, motion, print and the dashed line need device checks.

## After the agent

- Claude Code read every changed line of code and found nothing to fix. The reason button on Android was not asked for. It stays, because the iPhone and the website already have it.
- Android: 571 tests passed, and the release check is clean. The agent could not run them.
- Website: 1,125 browser tests passed, on a laptop, a phone and a small phone, plus the live room tests. `pnpm check` passed with the teammate guess from the server joined in.
- On the last change a review bot said the table's seats could still move with very large text. It was right: they moved 41 pixels in the Android test. Both apps now keep room for the longest line at any text size, and the test looks at nine screens. The four iPhone table tests passed too.
- The iPhone screen tests for this change were still running when this was written. The pull request says how they ended.
- Not checked on a real phone, and nobody has listened to it with VoiceOver or TalkBack.

## Second pass, after three notes from a review bot

All three were right. Codex wrote the fixes and Claude Code changed two of them.

- **Back could show too small a count.** Codex kept running totals on each saved step. Comparing them could show who was guessing, so Claude Code took that out. Now the page shows no count when the choices behind it are gone. The test fails without the fix.
- **The table on both phones had no count.** It has one now.
- **VoiceOver did not say where your own guess goes.** It does now. Codex also hid Android's caption from screen readers. That broke a test, and Android already said it, so the caption is back.
- **A false promise.** The page said that a guess about a teammate is never saved. The room keeps it until the arrows open. A plan audit by Codex found this. The page and the privacy page now say what is true.

Checks on the second pass:

- `pnpm check` and 234 DuckKit tests passed.
- 1,077 of 1,078 browser tests passed on a phone and a laptop. One picture test failed because a map kept redrawing while the Mac was busy. Alone it passed three times out of three. The 26 look tests and 20 live room tests passed.
- Android: one of 571 tests failed once. It could not see a button after scrolling to it. It then passed three times alone, and the 273 app tests passed three times in full. We did not find the cause, so this test may fail again.
- iPhone: 22 screen tests passed on the version before the second pass, and one that needs a live room was skipped. The pull request says how the final version did.
- Not checked: the live guess on a real phone.

Commits: 907021263f79, 7041ce0ed6c0, e966203f6816, 51f51aa79179, f20ba5c7c192, 2343e6dd8a40
