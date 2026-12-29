# Android phone extras

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked and changed

Add phone features without showing private room details. All sample rounds are made up (`madeUp: true`). No new libraries.

- TV. A solo or nearby coach can share on a second display that Android offers for presentations. The phone owns the round. The TV waits until the coach taps Show on the big screen. Before reveal it gets the lock count and only sentences that match a built-in call. A custom sentence could contain a name or code, so it waits for reveal. The open page gets the sentence, count, map and replay. The finished page gets the last line.
- Speech. The microphone appears only with on-device recognition on Android 12 or later. The coach can edit the result. The app keeps no audio and has no network recognizer fallback.
- Pen. The coach can mark the open map and clear the marks on both screens. Finger touches stay available for scrolling. Marks live only in memory.
- Alerts. The opt-in button explains the lock screen update before asking permission. The nearby coach gets the lock count. Player views supply no total locked, so players see "Room open." The opening replaces that message once. Returning or ending clears alerts. Delivery needs a running app and a working room connection. An opted-in nearby session can keep its existing Bluetooth connection while locked.
- NFC. Android joins server rooms as a player. Paste the server player link on Join a room to write a blank, writable NDEF tag. Anyone with the tag can use the link. The app checks the configured HTTPS site and reads back the tag. A tap fills the masked field and waits for Join. This needs a server build with working app links. Nearby codes cannot go through this writer.
- Widget. RemoteViews shows the made-up label and the last finished coach card line. A solo finish must succeed. A nearby finish must close the room. The widget does not copy a live player's private instructions.
- Printed card tracking left out. The printout has no public key for a finished round stored on the phone. The QR reader returns text. It does not track four card corners. The table uses its own viewing angle. I could not establish steady alignment from those parts. I did not put a room link on the card.

## Checks

- I wrote plain Kotlin tests first. Nine source checks failed before implementation and passed after it. I also saw the checks for complete built-in calls and a closed nearby room fail before the fixes and pass afterward. These checks inspect source. I could not run the Kotlin tests here.
- I read the changed Kotlin twice. I added screen checks for showing the digits on the phone, empty seats, clearing the TV between rounds and a masked NFC join. Android XML parsed. `git diff --check` passed.
- With Node 24 on PATH, `pnpm check` passed art and stopped at facts. The sandbox denied the tsx pipe with EPERM. `pnpm check:server` hit EPERM binding a local port. Automatic approval rejected both retries without giving a further reason.
- TypeScript, ESLint, facts, words, look, scenes, build, leak scan and size passed separately. I used `node --import tsx` for the individual scripts. `pnpm check:test` passed 1,581 tests across 115 files with one skip.

## Not checked

Gradle, Kotlin compilation, Android lint, Android tests and browser tests did not run. I did not check devices, permission prompts, app links, NFC, widget layout, lock screen delivery, dictation, stylus input or TV unplugging. Ordinary system mirroring is outside the presentation feature. Keyboard, reduced motion and the requested screen widths still need a device or emulator run.

## After the agent

Claude Code read every changed line. It did not build at first: one import was missing. Four things changed.

- A link read from any NFC tag waits for Join. Before, only a tag that this app wrote did.
- The television page was tried on an emulator with a pretend second screen. The words were far too small, so the page now scales to the screen, with the map beside the words. Only the lock count and the coach's sentence showed before the reveal.
- When Android runs the app on the second screen itself, the app no longer offers to cover itself.
- The screen tests had only run without a phone. On an emulator each test met the practice of the test before it. Each one now starts like a new player.

Gradle ran here: unit tests in both build types, lint and the release build passed. On the emulator 23 screen tests passed. Two were skipped, because they need a live room.

**Not checked:** a real television, a real NFC tag, a stylus, dictation, the lock screen message and the widget on a home screen.

Commits: 04dd177fb5d9, 6728dcb03cd7, 7d13620d786e
