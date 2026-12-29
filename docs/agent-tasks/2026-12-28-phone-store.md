# Phone store review, 2026-12-28

I worked outside Air because Stephen assigned this repo copy to Codex.

## Request and changes

- Prevent a bad round time from breaking the picker. Check the other numbers both phones read.
  Android now accepts 0 through 600 seconds for live and Bluetooth rounds, like iPhone.
  The picker bounds the value before adding one. The saved drawing can use the same range.
- Give a player without camera access a way in. "Send this code" shares the visible seat's text through ShareLink or the Android text chooser.
  Android marks the clip sensitive. Neither app adds a code to a title, log or file when sharing.
  Both trim outer spaces and line breaks. The six digits stay the same.
  An accepted join hides that seat's code and button, even if the phone drops.
  The coach matches the accepted code to a seat, so connection order does not matter.
- Put "Be kind" after "Live room" in About. "Report a problem" opens the project's GitHub issues page.
  If that fails the app says "No browser is available."
- Declare file timestamps for Rust's fstat call with reason C617.1. Keep boot time 35F9.1 and tracking off.
- End About with the installed version and build from the iPhone bundle or Android BuildConfig.
  The project settings currently give "Version 0.1.0 (1)".

## Input review

The numbers below are code limits. Test data is made up (`madeUp: true`).

- Live and Bluetooth rounds use the same round reader on each phone. Check the end again before comparing nearby rounds.
  Check entry, leave and arrival times before drawing or comparing them. Keep seconds within 0 to 600.
  Packed scenes also require entry before the end. Check the uncovered time where read.
  Stroke times, where read, must match the path length and stay within 0 to 600000 milliseconds.
- Positions must fit 0 to 1000 on each axis. A path has 1 to 600 points. A hold has one point and starts at zero.
  Ability positions run from 0 to 1. Levels run from 0 to 10. A spot polygon has 3 to 512 points.
  These limits follow the bundled drawing settings, season checks and web source fields.
- Seats run from 1 to 5. Check that all five occur once in the scene, with at most ten players.
  Reject repeated answers for a seat. Bound the seat lists, groups and goals by the five seats.
  Counts run from 0 to 10000000. Hits and series cannot exceed rounds.
  A range has two values between 0 and 1. Date strings have at most ten characters.
- Room wording has a limit of 200 and word choices have a limit of 140.
  I chose caps of 256 for round identifiers and ability names and 2048 for note text.
  For other display text and lists I used the season file limit as a ceiling for a whole live message.
  That is 2,000,000 UTF-8 bytes on iPhone or UTF-16 units on Android. This check runs before parsing the message.
  Unknown fields that the phone skips do not feed a picker, index or calculation.
- Season downloads already cap files at 2,000,000 bytes. Check map sizes from 1 to 1000, up to 256 walls,
  3 to 512 vertices per wall, 1 to 256 places and routes for five seats with 1 to 512 points each.
  Points must fit the map. Reused the point and level checks and bounded Android scene keys.
  Android only counts the example list. iPhone checks decoded counts.
- Scanned links have a fixed code format. Check IPv4 parts and ports from 1 to 65535.
  Fixed iPhone accepting an oversized port as a missing port. Nearby codes check the version, encoding and seat.
  Bound pasted codes by the Bluetooth frame limit of 262144. The frame reader already checks the byte count before allocation.

## Tests first

- Wrote boundary tests before the fixes. The new Swift round and packed scene tests reported 14 issues on the old code.
  The existing iPhone round reader already handled -1, 0, 600, 601 and 1e300 correctly. Added the same cases for Android.
  The separate Swift Bluetooth comparison accepted all five before the fix. Now it accepts only 0 and 600.
  A new Swift link test failed with a 26-digit port and passed after the fix.
- The new privacy test failed without the timestamp entry and passed after the edit.
  Eight local source checks for Android time handling and both apps' sharing, reporting and version lines failed before and passed after.
  Those checks only inspect source. I wrote native UI tests for the three screen changes but could not run them.

## Results

- `swift test --package-path apps/ios/Packages/DuckKit --disable-sandbox` passed all 213 tests including the banned words check.
  SwiftPM warned that it could not write its user caches.
- `swift test --package-path apps/ios/Packages/NearbyKit --disable-sandbox` stopped because DuckCoreFFI.xcframework is missing.
  Swift syntax checks passed for the changed app, nearby and UI test files.
  Isolated Swift checks passed for the comparison and code reader, including four padding cases and five bad or oversized codes.
- Gradle could not lock its cache in the sandbox. No Kotlin build or Android tests ran.
- With Node 24, `pnpm check` passed the release and art steps, then the sandbox denied the tsx pipe.
  The separate server check could not bind a local port. Requests to run outside the sandbox failed.
- Separate typecheck, lint, words, facts, look, scenes, build, leak and size checks passed.
  The new phone privacy test and plist lint passed. `pnpm test` had 1669 passes, one skip and one failure.
  The unchanged web privacy page had 227 words against a limit of 220 in `web/src/routes/honesty.test.tsx:42`.
  The same test failed alone. I left the web page alone.
- Neither app ran on a device or simulator. I could not verify real Bluetooth joins, sharing, browser launch or the installed version on screen.
  Layout at 320, 390, 768 and 1366, keyboard use and reduced motion remain unchecked. No browser tests ran.
  I opened no simulator, browser or lasting server. I made no commit.

## After the agent

- Claude Code read every line.
- The website's privacy page broke its own limit of 220 words, as Codex reported. It says the same in fewer words now, and the promise about the room file stays word for word.
- One Android test expected the old behaviour, where a guess with an empty path was only hidden. The app now refuses that message, and the test checks it.
- The full rounds then passed on a simulated iPhone 17 Pro, a small iPhone and an iPad on its side, at normal and at the largest text size, and so did 218 logic tests.
- On a simulated Pixel 10, 27 device tests passed and 2 were skipped, because they need a live room code. The unit tests, the release lint and the release build passed.

**Not checked:** The apps in a store. A shared seat code on real phones.

Commits: 2097e638c8ab, f4487547eee3, 9da016f35f80
