# Together after a reload

Keep the round in this tab and ask who has the device before showing a turn. Drop a broken save or one from another season.

I worked in Codex because this copy had no Air session. The tests use the sample marked `madeUp: true`.

## Changes

- Together uses the practice host, packed room and tab storage. Each screen gets a fresh code. The round keeps its words, locked arrows and reasons.
- During drawing, the first screen asks for the current seat, the next seat or the coach. It has no map. The device cannot tell who holds it.
- Unfinished drawings are cleared. A finished guess keeps its place in the steps. The guess itself stays private and is lost on reload.
- The coach can resume writing, comparing or making the card. Changing the words keeps the revealed rounds for comparison and starts with empty seats.
- Start again, Open a new room and a fresh visit clear the old practice. A failed save keeps the warning.

## Checks

- Test first. The first host test failed on the old code. The coach got the new view without a save. It passed after the change.
- Two later tests caught a moved start point and an invalid round type. Both passed after the fix.
- All 12 Together unit tests passed. One renders the first HTML with a stand-in for the page frame and checks for private content.
- `pnpm test` passed 714 tests and skipped one. Types, lint, build, art, words, facts, look, scenes, leaks, size and `git diff --check` passed separately. I used `pnpm exec node --import tsx` for the TypeScript checks.
- The sandbox blocked the local pipe in `pnpm check` and the socket for the server tests. Both approval requests failed. No server tests ran.
- Playwright listed 24 cases across three screen sizes. I did not run them. Actual reloads, keyboard focus, reduced motion and layout at 320, 390, 768 and 1366 px still need a browser check.

## After the agent

Claude Code committed the Codex version before changing it, then ran the browser tests. They passed. Two choices were changed:

- Only a reload opened the round again. Reading another page and pressing Back still lost it. Back now opens it too, behind the same page for the next person. A link to Together starts a new round.
- With all screens side by side, one person sees everything. The page asked that person to pass the laptop, and hid the arrow a real phone shows. Both are undone there.

The first push failed on GitHub, in two checks that had not been run here. Back was made to open the round on every visit, so a typed address opened the old one too. And the agent had renamed "Start over", which the robot presses by name. A typed address now starts a new round, and the button has its old name.

The new test for Back failed at first because of the test. It went back before the other page had opened. The tests for this page then passed in Chrome, WebKit and Firefox.

Not checked: five people with one laptop, or a screen reader. No person has reviewed the agent's code.

Commits: e6958077923b, 5264cc450dcb, bc30a74825dd
