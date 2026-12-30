# Android big screen link

Date: 2026-12-30

## What was wrong

Android checked the server screen code when it opened a room, then threw it away. The saved coach ticket had no screen link, and the lobby had no big screen card.

## What changed

- The ticket now saves the screen code, keeps it when match state changes, and makes a `/screen#roomId.screenCode` link.
- Old saved tickets without a screen code still open and have no screen link.
- The coach lobby now shows a Big screen card after the seat cards. Its share and show or hide controls use the iPhone words. Only one seat or screen code can be open at a time.
- The share helper accepts a separate TalkBack label. Existing seat labels stay the same.
- Tests check ticket saving, old ticket loading, link shape, code privacy, and shared phone copy.

## Checks

- Before the ticket fix, the focused `:room` test printed `1 test completed, 1 failed`. `createdCoachTicketKeepsTheScreenCodeWhenSaved` failed because the saved JSON had no `screenCode`.
- Before the lobby fix, `pnpm exec node --test apps/ios/scripts/phone-copy.test.mjs` printed 20 passes and 1 failure. The new parity test reported missing `Big screen` on Android.
- I changed the card title from `Big screen` to `Big display` to check the copy test. At first it passed because `Big screen` also appeared in the QR label. I made the test check the title line itself. With the one word still changed, it failed at the title check. I restored `Big screen`.
- Focused room tests for new and old tickets then printed `BUILD SUCCESSFUL`.
- Final Android command:

  ```sh
  cd apps/android && JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home ANDROID_HOME=$HOME/Library/Android/sdk DUCK_CORE_LIB=$HOME/dev/_scratch/duck-core-target/debug ./gradlew -q --max-workers=2 :room:test :app:testDebugUnitTest :app:lintRelease
  ```

  It exited 0 and printed nothing because `-q` was used.
- Final phone copy command, `pnpm exec node --test apps/ios/scripts/phone-copy.test.mjs`, exited 0 and printed 21 tests, 21 passed, 0 failed.

## What was not checked

- No emulator or real phone was used. On a real Android phone, open a coach room and check that the Big screen card follows the seat cards. Try both controls, check that opening a screen code hides any open seat code, and ask TalkBack to read the share button, show or hide button, and QR code. Increase the system text size and check that the words wrap and the controls remain easy to tap.

## After the agent

The same "seat 0" shortcut came along from the iPhone. We gave this helper the spoken words too.

Tried on a real Pixel 10: the code opened a big screen that followed two rounds to the card.

Commits: 7a1386cdd368, 35a8350bbfd2
