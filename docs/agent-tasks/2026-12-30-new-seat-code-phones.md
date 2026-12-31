# New seat codes on both phones

I worked outside JetBrains Air because this task ran in the Codex repo copy.

Use the merged room messages on both coach phones. Keep the new invite after closing the app. All samples use madeUp: true.

## What changed after the room code arrived

- The coach can ask for a new code in the lobby, while writing, while waiting and after the reveal. The button says "Sending" until the private reply comes. Other views do not end the wait. After a drop, press again.
- Only the requested seat on the current line can change the ticket. The phone retires the old invite before sending. The QR, share link and screen reader use the same saved code. The code stays out of diagnostic text.
- A lobby seat with no code uses an unused replacement from this ticket. Without one, the coach gets "New code".
- Writing reads seat numbers. "Pick another round" follows the choices on that page. Without a list, original invites keep the old one-show rule. Waiting and reveal keep the ticket and label seats by number. A locked arrow says nothing about who is in a seat now.
- Both test sets read the three files in `contracts/fixtures/new-code/`. The reply sample is shorter than a phone invite. The tests read it unchanged and use a made-up 22-character code for saving and sharing.

## Checks on the merged contract

- Tests first. Four DuckKit tests and both phone screen checks failed on the draft. The ticket test first failed to compile. Later checks caught codes in Swift diagnostic text and scrolling before the QR appeared. All of these passed after the fixes.
- `swift test --package-path apps/ios/Packages/DuckKit` needed a local module cache and `--disable-sandbox`. All 310 passed. App and Shared passed a Swift type check against the iPhone device SDK. Look.swift still warns about a closure.
- Node 24 passed all 61 checks in `node --test apps/ios/scripts/*.test.mjs`.
- Android tests were written first. Gradle stopped before compilation for both `:room:test` and `:app:testDebugUnitTest --tests com.stephensookra.isaidduck.SessionTest.coachKeepsOnlyTheRequestedReplacementAfterClosing`. The sandbox blocked the cache lock, a local cache download and a lock socket. Approval requests failed. Neither a failing nor a passing Kotlin run was observed.
- `pnpm check` stopped at the sandbox limit on the local pipe for `check:facts`. The separate server check could not listen on localhost. Approval requests failed. Lint, type checks, build, facts, words, look, test routes, scenes, leaks and size passed separately. Facts reports 19 manual checks and 6 missing items. Three test files timed out alongside compilation. Running `pnpm test` alone passed with 2,157 Vitest tests and one skipped.
- No full app build, phone, simulator, live room or browser run. Layout widths, keyboard, reduced motion and actual screen reader speech remain unchecked.

## After the agent, on the merged room code

We read the whole change and ran what the sandbox had blocked. All 312 DuckKit tests, 545 Android cases, 61 phone source checks and the Android release lint passed.

We changed four things. Each new test failed first.

- Both phones took any news from the room as the answer to the coach's own message. If a player joined while a habit change was on its way, the send button came back too early. The phones now wait for the habit they asked for, or for the room to have the sentence.
- That first fix had a fault of its own on Android. If the line dropped before the room heard the change, the app could connect again and again. A second reader, Codex, found it by reading. A new line now ends the old wait.
- Picking the habit that is open already now does nothing, as on the website.
- After the lobby and the writing page, the room does not say who joins. A new code then says that the seat may be taken.

Then we ran the signed 0.1.8 app on a Pixel 10, and the same code on an iPhone 17 Pro simulator, each as the coach in a live room on the real site. Browsers played the two player phones. Seat 2 joined, the coach made a new code, the first phone left the seat, the old code was refused and the new one opened the seat. The coach app was closed and opened again, and seat 2 still said taken. On the Pixel the button sat lower than the seat name, so we lined them up. Not tried yet: this button on a real iPhone, or with real phones as the players.

Known and left as it is. If the room refuses an older message at the very moment it sends a new code, the page can miss that code. The coach presses "New code" again.

Commits: 3cbad3e1bdf0, e3ba1d1d46a7, 77ca9dd99065, af6ab551002c

## Earlier draft

The following notes describe the draft before the room changes arrived.

### Changes

- A coach can confirm "New code" for a joined seat. The phone sends one request and shows the returned code and QR. It disables the button during a drop.
- Each live list replaces the last one, even when a locked arrow remains. Without a list, the old invite rules apply. The lobby already has seats, so it cannot tell which servers support the request.
- Both tickets keep the replacement. The first writing page uses the returned choices and keeps its draft. Choices stay in memory.
- Both phones check the exact invite before using a saved key. Android already did this. iPhone replaces the matching seat and cancels old save retries. It keeps older entries with unknown seat numbers separately. Both privacy notices explain the change.

### Checks

- Tests first. I saw Swift accept an incomplete list and keep a replaced entry. A later test caught loss of an unnumbered entry. New interfaces first failed to compile. Both screen text checks failed before the buttons existed. All now pass. The map error check now covers that error alone.
- DuckKit passed 307 tests with a local module cache and SwiftPM's nested sandbox off. Swift type checked App and Shared against the simulator SDK. Look.swift still warns about a closure.
- Node 24 ran pnpm check. The sandbox blocked the tsx pipe at check:facts. The approval request failed. Lint, type checks, build and pnpm test passed separately. Vitest passed 2,125 with one skipped. All 57 phone source checks passed. Facts, words, look, test routes, scenes, leaks and size passed separately. Facts lists 19 manual checks and 6 missing items.
- Gradle could not lock its cache or open a local socket. Android compilation and tests remain unchecked. Xcode could not write package caches. No full app build, device, browser, width, keyboard, reduced motion or live server test. No app or server left running.

### After the agent

We read the whole change and took one thing out. A code of 22 letters stood above each new QR code. Nobody types that, and the QR code and the share button already carry it.

Then every package test on both phones passed, the iPhone app built for the simulator, and the Android tests and lint passed. No phone, simulator screen or real server has shown the new button yet.

The draft waited for the room part of issue 134. That code is now in this branch.

Commits: 623b8b63c9b0, 9dbc47a3e6be
