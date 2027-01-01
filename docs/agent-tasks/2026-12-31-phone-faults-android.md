# Android phone faults, 2026-12-31

Stephen asked for Android findings 3 through 13 only. Version 0.1.8 stays unchanged.

I worked outside Air because Stephen assigned this task directly to Codex.

## Changes by commit group

- `LiveSeat.kt`, `LiveSeatTest.kt`, `SessionTest.kt` keep the coach or player key on a 4009 before welcome. After the last retry, the drawing stays editable with "Your arrow did not lock. Tap Lock again."
- `CoachDesk.kt`, `PlayerRoom.kt`, `NearbyPages.kt`, `RoomsTest.kt`, `NearbyScreenTest.kt` count ready phones once, retain the round and explain late arrows. Both Back actions warn before closing if a phone is missing or has yet to request the card. Bluetooth gives no card receipt. A queued send can still fail.
- `Invite.kt`, `LiveRoom.kt`, `LivePages.kt`, `InviteTest.kt`, `JoinTest.kt` accept live links, fragments and paired codes. Only the exact NFC query is allowed. Practice codes point to the website.
- `MainActivity.kt`, `AndroidLiveScreenTest.kt` discard online invites during nearby play and cover all pages in Recents. Screenshots stay available.
- `Look.kt`, `OnlineCoachPages.kt`, `SessionTest.kt` scroll large coach controls and read both codes aloud.
- `SeatCode.kt`, `JoinTest.kt` offer paste on a camera error during scanning.

## Checks

I wrote regression tests first. The sandbox blocked Gradle's cache lock before and after the fixes. I could not compile Kotlin or see the Android tests fail and pass.

Separate source checks failed before and passed after for all 11 findings. `pnpm check` stopped at a blocked tsx pipe. Automatic review rejected both escalation requests with "approval request failed".

TypeScript, lint, facts, words, look, scenes, test routing and `git diff --check` passed separately. No device or emulator ran. Recents timing, camera loss, Bluetooth delivery, NFC and layout still need device checks.

## After Codex

Claude Code read the whole change, built the app and ran every Android test and lint: 607 tests passed. An automatic security check and a second Codex read it too. Then Claude Code changed two things.

- A copied key message could push a player's phone out of a nearby room. Now a new line never removes an older one, and the coach's page counts phones. The new test failed on the first version.
- A phone that stays three seconds after the last line was sent has it, and may hang up without a warning.

Left as it is: a lock may be sent once more after a restart, and the room ignores the second one. On Android 12 and older the picture of a seat code in its own window may still show.

Commits: 585a44fc9767, 5d6cc686b202, ac79d6af394a
