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
