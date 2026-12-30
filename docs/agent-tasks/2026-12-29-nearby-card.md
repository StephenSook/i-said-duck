# Finish a nearby round on iPhone and Android

I worked outside Air because Stephen assigned this repo copy to Codex.

## Request

Use the practice decision form after the nearby reveal. Give each phone the final card, including phones that return. Keep the sentence on older phones. The rounds are examples (`madeUp: true`).

## Changes

- Finish opens the practice form. The same rules check the plan against the opened arrows. The coach can use a team plan or name a seat that answered. The form also checks a seat typed by hand.
- If nobody answered or the phone cannot check the round, the coach must choose to leave the job open. The card keeps a refused arrow distinct from a missing one.
- Each player sees their own line above the shared decision. The assigned player's line uses the website's "This is your job." The card carries no confidence answers.
- The coach keeps the room open while showing the card. A new phone asks for the card after the reveal and again when it reconnects. The coach holds the card in memory until the room ends.
- The existing signed round ID identifies the key for version 1 of the card message. Older coaches use an ordinary ID. Older players never ask for a card. Both keep the original sentence. The invite and Bluetooth framing stay the same. No Rust changes.

## Checks

- Tests first. The new DuckKit test failed to compile on the old code because Shown had no nearbyCard. It passed after the change. All 240 DuckKit tests passed in 29 suites with `swift test --package-path apps/ios/Packages/DuckKit --disable-sandbox` and a local module cache.
- The changed Swift files passed syntax checks. CardWire.swift passed a separate type check. A standalone Swift check read a signed card and rejected changed data and another round. Swift and Java each verified the other's signed bytes. This did not run the Kotlin app.
- `swift test --package-path apps/ios/Packages/NearbyKit --disable-sandbox` stopped before tests. DuckCoreFFI.xcframework lacked its binary. I left the core alone.
- Android tests were written but did not run. The sandbox denied the Gradle wrapper lock and the local Gradle socket. Approval requests to run outside the sandbox failed.
- With Node 24, `pnpm check` stopped when the sandbox denied a local pipe for tsx. Typecheck, lint and `git diff --check` passed separately. The facts, words, look and scene checks passed with `node --import tsx`. The facts check lists 19 manual comparisons and 6 missing items.

## Still to check

Neither app was built. The room tests for old and new phones in both directions, reconnects and saved phones did not run. Try Bluetooth on real phones, including a phone that returns while the coach shows the card. Check large text, VoiceOver, TalkBack, dark rooms, keyboard use, reduced motion and widths of 320, 390, 768 and 1366. No app, simulator or browser was opened.

## After the agent

- We ran what its sandbox could not. NearbyKit passed 64 tests. The Android room, nearby and app tests passed.
- Three iPhone screen tests on a small simulator and two Android screen tests on an emulator passed, with five phones in one round and with the largest text.
- The coach now keeps the radio on until the page is left, so a phone that comes back still gets the card.
- Not checked yet: real phones over Bluetooth, and an old app beside a new one on real phones.

Commits: 1e5b880fbb46
