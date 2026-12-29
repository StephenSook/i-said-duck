# iPhone repairs before testing

I worked outside Air because Stephen assigned this repo copy to Codex.

I traced all 11 iPhone findings in review order. Each was real. I saw a test fail for each fault before fixing it, then pass. The button checks read source. Swift tests used madeUp: true samples.

## Changes

- 1. The browser reused a spent code. Keep "Try again" and ask the coach for a new code.
- 3. Only locks survived restart. Packed rooms now keep the word and choice until confirmation or expiry. Retry only for the same seat, round and arrow.
- 5. A finish has no map. Mark packed seats in Keychain to recover instructions. Site and unknown maps stay temporary.
- 8. One missing walk hid a place for everyone. Check each seat separately.
- 4. Backgrounding disconnects both rooms. Say to keep the app open. End the Lock Screen display in the background.
- 6. Switching erased edits. Keep unsent words and goals per opening.
- 7. Holds lost the starting level. Keep it and use the chosen destination level for walks.
- 9. Read eight goals and results. Reconnect after one unreadable update.
- 11. Keep the reveal's confidence line on the live card only.
- 12. Add stops to accepted nearby rows for VoiceOver.
- 13. Show "No arrows opened" for locks without usable answers, including on TV.

## Checks

Passed 225 DuckKit tests, 26 NearbyKit screen tests and five iPhone source checks. One Android source check failed. App, widget and UI tests type-checked. Repo tests passed 1,694 and skipped one.

Sandbox blocked pnpm check, server tests and Xcode. Approval requests failed. No device, Keychain, live server, Bluetooth, VoiceOver, keyboard, motion or layout checks.

## After the agent

Claude Code ran what Codex could not. The package tests pass: 225 and 60. Of the 10 screen tests for people who review the app, 9 passed and one closed the app: pressing Lock in solo play read the room while it was open for a change, and Swift stops an app that does that. The app now changes a copy and puts it back. All 10 pass.

Commits: fbfcb0ee20c3, b700484863d2
