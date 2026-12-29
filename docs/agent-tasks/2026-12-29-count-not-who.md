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

Commits: 907021263f79, 7041ce0ed6c0
