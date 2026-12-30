# Save a finished live room on both phones

I worked outside Air because this task ran in Codex.

## Request and changes

Live coaches can save under the card, copy or share, show one QR code and confirm deletion. Reopen Saved sessions from Start on iPhone or Coach a room online on Android.

POST uses the coach key. GET uses no key. DELETE uses the delete key. A 204 or JSON 404 on DELETE clears the receipt. Lost saves warn and allow retry.

Like the website, both allow active match rooms. The server can close match links and still accept deletion. See `web/e2e/match-rooms.spec.ts` and `docs/MATCH-FILES.md`.

## Privacy edits proposed only

Both apps say "Return to this app to delete the session." Browsers lack the app key.

- Privacy should say "Press Delete this session in the browser or app where you saved it."
- Add to Privacy and both apps "This device keeps each saved link and delete key until you delete the session." On iPhone add "Forget rooms leaves saved sessions alone."

## Checks

Tests first (madeUp: true). Both copy tests failed. Swift lacked CoachSession. Another failing test caught a printed key.

- Passed 270 DuckKit tests with local caches, Swift 6 type checking, XcodeGen, 25 copy tests, lint, TypeScript, web build, facts, words and diff checks. pnpm test passed with one skip.
- Sandbox blocked Xcode caches, Gradle locks and downloads, pnpm check's pipe and Playwright's port. Approval retries failed. Android never compiled or ran tests or lint.

## Real phones

Check retries, double taps, QR, sharing, visitor drawing, restart after expiry, deletion, offline rooms, match cutoff, VoiceOver, TalkBack, keyboard, reduced motion, touch targets and large text at 320/390/768/1366.

No simulator, emulator, commit or deployment.

## After the agent

We read every changed line. The privacy words needed a change, as it said. We wrote them on the site and in both apps.

The list showed bare links, which all look the same. It now says when each session was saved.

Tried on a real Pixel 10 and on an iPhone simulator: a full round with five web players, save, close the app, open it again, find the session and delete it. Not tried: a real iPhone.

Commits: 3cbdd5659421, 7da0d043e387, fe8a08987360
