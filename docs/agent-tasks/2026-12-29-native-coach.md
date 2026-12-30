# Coach an online room from either phone

I worked outside Air because this task ran in Codex in a copy of the public repo.

## Request and changes

A coach needed to run an online room from iPhone or Android without opening the website.

- Builds with a site address show "Coach a room online" beside offline play. Both apps post to the site's `/api/rooms` and use the existing room socket.
- Share or show a QR code for each open seat before picking a round. The app checks the seat code against the creation reply. It hides the controls when the seat joins or the line drops.
- Pick a round, write the sentence, mark acceptable answers and start. The waiting page shows counts only. Reveal after all five lock or when the server's wait ends.
- The existing result and table use the submitted arrows. An empty seat stays empty. The app keeps confidence totals and removes individual choices, including old replies and comparison rounds.
- Change the words for a similar round or write the last line. "Make the card" sends `finish`. Leaving the page keeps an unfinished room available. The server controls when the room expires.
- The phone remembers one coach room, separate from player seats. iPhone uses Keychain. Android uses the private player preferences and checks the ticket age on read. Reopen from the same button. Opening a new room replaces the saved key.
- After a lost line, the app asks for the current view. It does not resend a coach command that might have worked. Unsent edits stay in memory and can be lost on exit.
- Both apps use the player's match cutoff, including after a restart. The lobby has no scene flag. An unfamiliar map name there counts as match data until the room ends. A new made-up map missing from the app could also be blocked.
- No new dependencies or permissions. No changes to the site, server, contracts or shared core.

## What still needs the website

- Change the first pick while writing. The phones offer the list and invites only in the lobby. The server stops sending seat codes after the pick.
- Correct who cleared the spot, choose nobody or unsure, or undo a correction with `coach-reading`. The phones can display a correction.
- Open a separate screen with the screen code. Save, revisit or delete an online session and share it with visitors.
- The phones use the website's three goal choices, all graded `best`. They do not expose other combinations or the `fine` grade. They use the ordinary public room request without an optional pass or a forced made-up room.

## Checks I ran

The tests use contract fixtures marked `madeUp: true`. I changed the welcome role to coach, matched the website's goal grades and added older replies with individual choices. Cutoff tests use made-up scenes with the source flag changed.

- I wrote Swift tests first. The player code rejected the coach flow. Three tests reported 12 issues. With the coach types in place, five tests reported 26 issues before dispatch worked. The ticket test initially could not compile without its type. A later test caught the closed lobby retaining seat codes. It passed after cleanup changed.
- DuckKit passed all 251 tests in 29 suites with warnings as errors, including nine coach tests. These cover the five button messages, refusals, reconnect, stale rounds, deadline, finish, closed lobby, seat links and confidence privacy.
- Swift 6 app type checks passed with and without `DEBUG`, strict concurrency and warnings as errors, using the arm64 iOS 26 simulator SDK. I did not run a simulator or install the app.
- NearbyKit reported seven issues in 65 tests. One test reported no system Keychain access. A player join assertion also failed. I did not establish the cause of every issue. Three focused tests passed separately for two rounds, changing words and keeping room details off the card.
- I wrote Kotlin tests before implementing the coach flow. I could not observe a failing or passing test or compile the Android app. The Gradle wrapper could not lock its cache. Offline Gradle with a local cache could not open its lock socket for `:room:test :app:compileDebugKotlin`.
- With Node 24, `pnpm check` stopped at the blocked `tsx` pipe in `check:facts`. Separate facts and words checks via `node --import tsx` passed. The facts check leaves 19 comparisons to a person and lists six missing items. TypeScript and lint passed. `pnpm check:test` passed with 1,952 Vitest tests passed, one skipped and 22 script tests passed.
- The sandbox approval requests for the blocked checks failed. I did not run browser tests, a live room or physical device checks.

## Check on real phones

Run each direction with an iPhone coach and then an Android coach. Use made-up rounds.

1. Check builds with and without a site address. Confirm offline hosting and joining still work.
2. Share each seat separately. Scan a code from the other phone. Check the right seat opens and its controls disappear. Check player screens, external displays and logs for leaked codes, keys or links.
3. Start with empty seats. Check that only counts change as people lock. Check the wait, then reveal with nobody, with some answers and with all five. Compare the table with the submitted arrows.
4. Have different players choose sure and guessing. Check the totals on the result, comparison and card. Listen with VoiceOver and TalkBack for any link between a seat and a choice.
5. Send a sentence with only punctuation. Try an incomplete last line. Compare both refusal lines with the website. Fix each and retry.
6. Change the words and start the similar round. Repeat the same words once. Check the comparison. Finish with a job or leave it open. Check the card on both phones.
7. Drop the connection during a send. Background the app, rotate, force close and reopen. Return to the same room. Check the current round and that each action happened once. Check a closed room cannot reopen.
8. Use a test clock and marked test data to cross the player cutoff while waiting, on the result and on the card. Reopen after the cutoff. Check that made-up rounds still work.
9. Check widths 320, 390, 768 and 1366 in both orientations. Try the largest text, reduced motion and a keyboard. Check focus order, 48-point or 48-dp targets, scrolling, QR size and the last button above the keyboard.

## After the agent

- The seven failures it saw in NearbyKit came from its own sandbox. On this computer all 65 tests pass, and so do 252 in DuckKit.
- A phone with a slow clock could keep "Show the arrows" closed for minutes. The wait now ends after 30 seconds at the latest, on both phones and on the website. A test failed first.
- "Join a room" had moved out of sight on the first page. It is back at the bottom, beside "Play the example", on both phones.
- On Android the keyboard hid "Start the round". That button and "Show the arrows" now stay at the bottom.
- Five seats fit on one screen. The page says "All five are in" when they are.
- "Share this card" works for the coach too.
- The privacy page says that a phone keeps one coach key, and when it goes.
- We ran two whole rounds from each app against the live site, on an iPhone simulator and an Android emulator. Five web players joined with the codes on the screen and seat 5 never answered. The arrows opened after the wait. We closed each app by force in the middle and came back to the same room.
- Two faults came up in review. On Android a new invite did nothing while you coached. It now asks first, and a test failed on the old code. On iPhone a refused card did not point to its field. It does now.
- Then we ran two rounds from a real iPhone 17 Pro on the live site, with five web players and seat 5 silent. It found a fault that no simulator showed. A SwiftUI timer missed the end of the 30 seconds, so "Show the arrows" stayed off for good. A plain wait that reads the clock again replaced it, and the same run then passed. In that run we also closed the app by force, came back, and made the card after a refusal.
- That button looked ready while it was off. Main buttons that are off are now grey on both phones, as on the website. The refusal showed twice, and now it shows once, beside its box.
- Then a script ran the coach's side from a real Pixel 10 on the live site, with five web players. "Show the arrows" stayed grey for 30 seconds and then opened. We also closed the app by force and came back, had a last line refused, and made the card. All five players saw the card.
- The no-internet room tests were out of date, because the first page now has its main button at the bottom. We fixed the tests, not the app. Apple's contrast check also misjudged two plain buttons after it scrolled the page, so the test now measures those two itself. All four tests pass on a large and a small iPhone simulator.

Not done yet: VoiceOver, TalkBack, and a room that crosses the match cutoff.

Commits: 378c9ac1aff3, 00a76599423e, 679283056a2a, 0704a0ed82c0, 049dd32dc22f, d0ffb1092799, e9843b7d7a04
