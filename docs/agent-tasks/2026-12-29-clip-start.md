# Start each replay in live play

I worked outside Air because Stephen assigned this task to Codex in a copy of the public repo.

## Request and result

Keep ten seconds of live play for early setups and keep listed rounds when the opponent name is hidden. Leave the counts alone.

- Each clip starts at the later of round start and two seconds before the use. Each round must last ten more seconds from that point. Both examples use the same clock.
- `useAt` counts seconds from the clip start, rounded forward to a tenth like the positions. Zero means the device was used at round start. A missing field means two seconds.
- For a device set before play, `useAt` is null. The first frame says when it was set. The comparison says "The round starts". Both then count from round start.
- The made-up tables already had a pre-round alarmbot on Rooftops. The page now loads the rebuilt `web/src/habits/clips.json`. The older file stays in place for compatibility tests.
- The page and export keep dated rounds when a name is outside the approved list. The season-wide permission switches and copied coach notes keep their old rules. The shared page and packer checks refuse unlisted rounds, repeated examples of the same kind and clocks that disagree.

## Checks on made-up data

- Test first. The old code failed on negative starts, short rounds, missing timing and unnamed opponents. The page skipped a dated example. The packer rejected both an unnamed opponent and the new clock. The two clock tests failed because the helper did not exist. The rebuilt web file was missing. All these checks now pass.
- The first full web test run caught a change to copied notes. I kept the name filter there. The final run passed 2,000 Vitest tests with one skipped and all 26 Node tests.
- The Python build, clip, season page and made-up page suites passed 70 tests. They include a comparison with the saved counts. Ruff lint and format passed for all six changed Python files.
- Type checks, lint and the web build passed. The built clip file matched the new source byte for byte. All 11 made-up pairs had one example of each kind. Only the alarmbot pair had a null clock.
- `pnpm check` passed releases and art. The sandbox then denied the local pipe for tsx. Facts, words, look, test routes, scenes, leak and size checks passed separately with `node --import tsx`. The server suite did not run.
- Playwright listed 24 cases in `web/e2e/habit-clip.spec.ts`. The sandbox blocked preview port 4391 on both builds. Requests for approval failed. No browser opened. Playback, keyboard control, reduced motion, button sizes and layout at 320, 390, 768 and 1366 remain unchecked in a browser.
- I did not open real files, upload a season or change the live site.

## After the agent

- The agent left two copies of the made-up replays. We kept one, `content/made-up/season/clips.json`, which now holds the new times. The path in the notes above is gone.
- A security check asked who may be shown without a name. The agent had allowed every listed round. Now a round against a team we do not name gets no replay, unless `clipsWithoutName` is turned on. A test failed first.
- We ran the replay page in a real browser, with keyboard and with reduced motion.

Commits: 8f386240b112, aae7f2b1be4b
