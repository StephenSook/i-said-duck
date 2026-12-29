# Them and us on one habit map

I worked outside Air because Stephen assigned this public copy to Codex.

## Request

Show where two teams repeat a setup near each other on opposite sides. Keep their counts separate.

## What changed

- Both opens on demand. A coral T square marks them. A blue U circle marks us.
- The page numbers pairs on the same map and level. Their centres must be at most 6 metres apart, using `ANSWER_CLOSE` from `rule.ts`.
- The list gives each team's ability, count and dates. Without dates it gives hits only. Without single rounds it uses the season totals.
- Their side sets ours. Ability and agent filter their spots. Round filters apply to both teams. First and Later use the page's sample limits. A spot needs at least two hits in the selected rounds.
- The shipped season has only defence habits. I left it alone. The tests add a made-up attack (`madeUp: true`).

## Checks

- Tests first. All four initial tests failed on the old page. All seven now pass, including exactly 6 metres, just outside, same side and reversed sides.
- `pnpm test` passed 1,698 tests with one skipped. Types, lint and build passed. The build split Both into its own file.
- The sandbox blocked the tsx pipe for `pnpm check` and `pnpm size`. I ran the scripts with `node --import tsx`. Size measured 137,957 of 150,000 bytes before the first button. Words, static look, facts, scenes and the leak scan passed. The facts check still lists 19 manual checks and 6 missing items.

## Not checked

The sandbox blocked port 4391. Approval requests failed. Playwright listed the tests but did not run them. The browser layout, large text, keyboard, reduced motion, double presses and robot walk remain unchecked. I did not run a screen reader or the separate server suite. No commit.

## Second pass

I worked outside Air because Stephen assigned this public copy to Codex.

Stephen asked for pairs in the shipped season, with the old examples and checks intact.

### What opens

- With no picks, Both finds the strongest opponent habit that pairs with ours. It uses the same sample limits, floor and 6 metre rule as the map. It keeps explicit choices.
- Courtyard opens first. At Bike rack, the Lanterns' Trapwire pairs with the Teapots' Cyber cage and Nanoswarm. Each is 4 metres away. Our Trapwire at Old oak stands alone and disappears in Later.
- With Kettles attacking on Courtyard, their Nanoswarm pairs with our Turret. Rooftops has one pair at Roof hatch.
- The season is made up (`madeUp: true`). I added attack uses for Teapots and Kettles on both maps in `made_up.py`. I appended them after the old uses in each match without drawing new random numbers. I ran the generators for the season, page and recounts.

### Before and after

I compared the working files with `0d4cebe3`. Of 36 tracked files under `content/made-up` and `print`, plus the facts and recounts files, 31 matched byte for byte. The Pondside example, practice cards, recordings and pictures stayed the same.

- In all 30 matches, the original 8,772 uses stayed in order. Only 160 attack uses were added.
- In `season/habits.json` and `season/planted.json`, the first five habits matched field for field, including every old ID, count and date. Six attacks follow. Five stayed and one went away.
- In `tried.json` and `recounts.json`, only the six new IDs were added to checks, next spots, earlier results and excluded rounds. All 200 round shuffles and 200 match shuffles matched. The only existing value that changed was the total `depth.shuffle.observed`, from 5 to 11. I compared all remaining fields for equality.
- No season hash needed an update. The public facts script checks `docs/facts.json`. The two counter totals still match it, so I left it byte for byte unchanged.

### Checks

- Tests first. Both new web tests failed on the old season. The Python test found zero attacks instead of six. They now pass. The web tests check numbers 1 and 2, both exact lines, the separate spot and the fallback to Rooftops.
- I changed test totals from 5 to 11 season habits and from 8 to 14 including Pondside. The full export test now allows five habits per team to fit Teapots. A separate test checks a limit of one. The Rooftops test finds the example by its scene's habit ID.
- Both counters agreed on all 29,200 cases across 200 made-up seasons. SQL matched the first counter on both sides. Python passed 343 tests with two pandas warnings.
- Types, lint and the build passed. Vitest passed 1,700 tests with one skipped. All 72 art files and 9 scenes matched. The release check compared zero released rounds with two room rounds.
- The sandbox blocked the tsx pipe for `pnpm check` and `pnpm size`. I ran the scripts with `node --import tsx`. Words, static look, leak scan, size and facts passed. Of 124 facts, 19 need human review. The script also lists 6 missing items.

### Size in bytes

First load used 137,940 of 150,000 bytes. Fonts used 46,956 of 80,000. The five later JSON files in the build matched their sources byte for byte. I used Node gzip on each file.

| Later files | Before | After | Before gzip | After gzip |
| --- | ---: | ---: | ---: | ---: |
| season/habits.json | 86,324 | 198,148 | 5,303 | 11,631 |
| tried.json | 55,233 | 56,855 | 3,030 | 3,163 |
| maps.json | 3,952 | 3,952 | 919 | 919 |
| answers.json | 2,377 | 2,377 | 517 | 517 |
| weapons.json | 6,849 | 6,849 | 1,218 | 1,218 |
| Total | 154,735 | 268,181 | 10,987 | 17,448 |

Separately, the build inputs grew from 360,593 to 366,320 bytes for `season.json` and from 1,557 to 2,904 for `planted.json`. The bundled recounts source grew from 3,644 to 4,881 bytes.

### Not checked

The sandbox blocked local ports for Playwright and the separate server suite. Approval requests failed. Playwright listed the tests but did not run them. Layout at 320, 390, 768 and 1366 pixels, button sizes, keyboard use and reduced motion remain unchecked in a browser. No commit.

## After the agent

Claude Code read every changed line of both passes and kept the code as written.

- The first pass worked, but the made-up season had only defence habits, so the map with both teams was empty. Claude Code sent it back for a second pass, which added six attack habits.
- The new uses come after the old ones in each match. The old habits, their counts and their dates did not change, and the tests compare them.
- In real browsers at three sizes (1366, 390 and 360 pixels wide), 394 tests passed: every filter, both teams on one map, large text, keyboard and labels, and pressing every button twice.

**Not checked:** All teams here are made up. No coach has read this map.

GitHub's slow phone check then failed by 3 ms. The bigger season had made the first practice step 6 KB heavier, because that step loaded every habit to use two. It has its own small file now, 3.9 KB instead of 13.

Commits: 0d4cebe3cce3, c5262c681889, 6bd07fe414d9, 4e445fabdc3d
