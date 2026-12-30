# New seat codes on both phones

I worked outside JetBrains Air because this task ran in the Codex repo copy.

Prepare both online coach screens for issue 134. Leave the server and rooms without internet alone. All samples use madeUp: true.

## Changes

- A coach can confirm "New code" for a joined seat. The phone sends one request and shows the returned code and QR. It disables the button during a drop.
- Each live list replaces the last one, even when a locked arrow remains. Without a list, the old invite rules apply. The lobby already has seats, so it cannot tell which servers support the request.
- Both tickets keep the replacement. The first writing page uses the returned choices and keeps its draft. Choices stay in memory.
- Both phones check the exact invite before using a saved key. Android already did this. iPhone replaces the matching seat and cancels old save retries. It keeps older entries with unknown seat numbers separately. Both privacy notices explain the change.

## Checks

- Tests first. I saw Swift accept an incomplete list and keep a replaced entry. A later test caught loss of an unnumbered entry. New interfaces first failed to compile. Both screen text checks failed before the buttons existed. All now pass. The map error check now covers that error alone.
- DuckKit passed 307 tests with a local module cache and SwiftPM's nested sandbox off. Swift type checked App and Shared against the simulator SDK. Look.swift still warns about a closure.
- Node 24 ran pnpm check. The sandbox blocked the tsx pipe at check:facts. The approval request failed. Lint, type checks, build and pnpm test passed separately. Vitest passed 2,125 with one skipped. All 57 phone source checks passed. Facts, words, look, test routes, scenes, leaks and size passed separately. Facts lists 19 manual checks and 6 missing items.
- Gradle could not lock its cache or open a local socket. Android compilation and tests remain unchecked. Xcode could not write package caches. No full app build, device, browser, width, keyboard, reduced motion or live server test. No app or server left running.

## After the agent

We read the whole change and took one thing out. A code of 22 letters stood above each new QR code. Nobody types that, and the QR code and the share button already carry it.

Then every package test on both phones passed, the iPhone app built for the simulator, and the Android tests and lint passed. No phone, simulator screen or real server has shown the new button yet.

This stays unmerged until the server part of issue 134 is there. The first page already gets the seats today, so the button would show there and be refused.

Commits: 623b8b63c9b0, 9dbc47a3e6be
