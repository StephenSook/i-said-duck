# iPhone faults, 0.1.8

I worked outside Air because this task ran in Codex.

The request covered 1, 4, 6, 7, 9, 10 and 11 on iPhone. Version 0.1.8 stays in place. Test samples use `madeUp: true`.

## Changes by commit

- Bind drafts to one invite. SavedPlay uses the pending lock's SHA-256 mark. It drops older live drawings without a mark. LiveSeat keeps the drawing after two sends and says "Your arrow did not lock. Tap Lock again." Tests in LiveSeatTests.
- Keep nearby cards accurate. NearbyExample and NearbyRoom distinguish late arrows from empty seats. CoachDesk and LastPages offer "Keep open" or "Close anyway" if a joined phone disconnected or has yet to request the card. A send has no receipt. Tests in ScreenTests.
- Accept live codes. Invite and JoinRoom take the link, fragment or pair with a space or dash. Only the exact query `?via=nfc` passes. Practice stays out. CoachTicket and LiveRoom read both codes. Tests in LiveSeatTests.
- Cover private pages on scene deactivation. RoomExtras, DuckApp, Draw, LiveRoom and NearbyRoom leave screenshots available. The player-privacy script checks screen wiring.

## Checks

I saw the new Swift or screen source tests fail first for each finding, then pass.

- Swift package tests passed 317 in DuckKit and 61 of 68 in NearbyKit. One Keychain check and six player setups failed. All five focused card tests passed.
- Repo lint, facts, words, Swift parsing and diff checks passed. pnpm test passed 2,181 with one skip. All 64 iOS script tests passed.
- The sandbox blocked pnpm check at the tsx pipe. Approval failed. The app cannot build here. No device, switcher picture, Bluetooth, scan, tap, VoiceOver, keyboard, motion or width checks.

## After Codex

Claude Code read the whole change, built the app and ran the tests again: 317 in DuckKit and 69 in NearbyKit pass, all of them. A second Codex, which had not seen the code, read it too. Then Claude Code changed four things.

- The closing question counts phones, not lines. One phone can have two lines after a bad reconnect. A phone that stays three seconds after the last line was sent has it, and may hang up.
- "Your arrow did not lock." stays after one more reconnect.
- A drawing from an older app version is dropped with a message, not in silence.
- Every page of an online room has the plain cover, and so have the seat codes.

On an iPhone simulator the picture that iOS keeps of the drawing page is one plain colour, and the page is back when the app opens again. No real iPhone was used.

Commits: a77721ca5567, 009db2dbe866, d8e58b0591a1, 4a0db7429098
