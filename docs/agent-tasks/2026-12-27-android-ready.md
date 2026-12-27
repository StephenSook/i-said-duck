# Android ready, 2026-12-27

Asked: let a reviewer play alone without a coach. Check privacy, release builds, live rounds, Back, second tries, the table and large text.

JetBrains Air started this task from the command line. The agent did not know that and wrote "Outside Air". Corrected by Claude Code.

## What changed

- About explains the seat key, what goes to the room and why nobody needs a name. The privacy button opens the configured site's `/privacy` page. Without a site, a release hides Join and removes internet permission. Debug keeps local rooms.
- Source check: `server/src/room.ts:166` sends and accepts keys. Lines 186 to 201 give the seat a key from its code. `server/src/rules.ts:87` keeps the numbered seat and the draft, including its times. Line 98 handles the tapped word. Android sends the key on reconnect in `LiveSeat.kt`.
- The room itself always expires. `server/src/room.ts:22` sets its 24-hour life. Lines 55 to 94 set the alarm, empty the room and check the coach's key. `server/src/sessions.ts:27` writes a separate saved copy. Saving does not extend the room.
- CI now requests `:app:testReleaseUnitTest` as well as debug. Robolectric registers the blank activity for release tests only. The shared loop reads the bundled rounds. Release tests also depend on the merged permission check and a byte comparison of the generated files against the shrunk APK.
- Live pages require `madeUp: true` on each scene, including earlier rounds. A refusal replaces the page. Restoring an unmarked drawing fails too.
- Back asks before leaving an unfinished path or stay. Stay keeps editing. Leave keeps the phone's saved drawing. A submitted lock or a private guess does not trigger the question.
- The second try starts with the prior choices. Both pages use `Goals`. The edited choices go to `Seal` and the reveal. iPhone already does this in `apps/ios/App/Screens/ChangeWords.swift:30`. Web does not: `web/src/routes/Steps.tsx:34` and `web/src/routes/Coach.tsx:147` resend the old goals.
- Live had no table. `LivePages.kt:135` opens the same `TableScreen.kt:44` as solo. The live spot and entry time come from the room. Only submitted answers get paths or dots. The slider tests include missing seats and an empty table.
- At large text sizes the status gets its own full-width space below the seat and Back. It does not shrink. The layout test checks all status labels, including both offline states.

## Checks

- Tests first. Added Android tests before product edits. Gradle stopped at the wrapper cache lock, before compiling, both before and after the edits. I did not see Kotlin tests fail or pass. Separate source checks failed on the old implementation and passed after the changes. These checked wiring, not behavior.
- Measured with Pillow and the bundled Nunito font: all nine status labels fit within two lines at double size at 320, 390, 768 and 1366 dp. These are font measurements, not Android screenshots.
- `git diff --check` passed. A separate Android wording scan passed. The solo permission overlay parsed as XML. The workflow diff changed one line.
- `pnpm check` passed its art step, then stopped at `check:facts` because the sandbox denied the tsx pipe. Requests to run Gradle and pnpm outside the sandbox were rejected.
- Not checked: compilation, lint, Robolectric, merged permissions, APK contents, live connection, browser launch, device layout, keyboard and reduced motion. No browser, emulator or server started. No commit.

## Run from the repo root

```sh
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
pnpm check
cd apps/android
./gradlew -ProomSite= :room:test :app:testDebugUnitTest :app:testReleaseUnitTest :app:lintRelease :app:assembleRelease
./gradlew -ProomSite=https://duck.example/ :app:testReleaseUnitTest :app:lintRelease :app:assembleRelease
```

The example site tests the browser intent, not a live service. On a phone, install the signed no-site release. Use airplane mode and finish both rounds. Check About and both text sizes. Then use a release built with the real site for the privacy page and live checks.

For the device test, set `ROOM_INVITE` to a fresh player link reachable by the phone. From `apps/android`:

```sh
./gradlew :app:connectedDebugAndroidTest "-Pandroid.testInstrumentationRunnerArguments.roomInvite=$ROOM_INVITE"
```

## After the agent

Claude Code ran everything the sandbox had blocked.

- The build tools make release tests only when asked, so `:app:testReleaseUnitTest` did not exist. It is switched on in `app/build.gradle.kts` now.
- One test line stopped the strict compiler. Fixed.
- With no site: 83 tests for the room code, 73 on debug and 73 on release passed, none skipped. Lint and the release build passed.
- With a made-up site address: the same on release, with lint and build.

Not checked: a real phone, a real room and the privacy button on a live site. No person has reviewed it.

Commits: b109478b8500
