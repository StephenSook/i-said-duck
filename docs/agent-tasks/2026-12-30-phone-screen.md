# A big-screen link from the iPhone room

Junie Lite did this from the command line, because Xcode and the Swift tests need this Mac.

## Request

Keep the screen code in a new coach ticket, make a link for the big screen, and let a coach share it or show its QR code from the iPhone lobby.

## Changed

- New tickets save the screen code as the last value. Old tickets with nine values still open and have no screen link.
- Saved room, coach, seat and screen codes must have the right shape and must differ. The ticket description stays free of codes.
- The coach lobby has one Big screen card with share and show code controls. Its QR code uses the same helper as the seats, and only one code can be open at a time.
- The card says: "Open this on a TV or a laptop. Everybody can look at it."
- Android, server, contracts and the website screen page were left alone.

## Checks

- Before the fix, `swift test --package-path apps/ios/Packages/DuckKit` stopped while compiling the new tests because `CoachTicket` had no `screenLink` member. No tests ran in that first attempt.
- After the fix, `swift test --package-path apps/ios/Packages/DuckKit` passed all 264 tests across 30 suites.
- `cd apps/ios && xcodegen generate -q && xcodebuild build -quiet -project ISaidDuck.xcodeproj -scheme ISaidDuck -destination 'generic/platform=iOS Simulator' -derivedDataPath /private/tmp/duck-screen-dd` exited 0. Xcode printed a warning that the generic simulator placeholder has no operating system version.
- `pnpm exec node --test apps/ios/scripts/phone-copy.test.mjs` passed all 20 tests. Its Android checks were for existing wording, not the new Big screen label. Android was not changed.

## Not checked

- I did not start a simulator or use a real phone. A person must open a room on an iPhone, share the link, open it on a TV or laptop, scan the QR code, and check VoiceOver and large text on the real phone.
- The look-only sentence is on the iPhone lobby card. The website screen page was not changed because this task limited code edits to the lobby and CoachTicket.
- I did not deploy or commit.

## After the agent

It drew the big screen's code as "seat 0" and hid that with a second label. The helper now takes the name itself.

Tried on a real iPhone: the code opened a big screen. On an iPhone simulator the big screen then followed two rounds to the card.

Commits: 7e45faab8d1f, 73e2fdf053cd
