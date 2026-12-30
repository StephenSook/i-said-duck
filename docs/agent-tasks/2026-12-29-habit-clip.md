# Watch a habit for ten seconds

I worked outside Air because Stephen assigned this task to Codex in a copy of the public repo.

## Request and result

Compare one example with the habit and one without it under "See it yourself". Open `/habits?habit=teapots-courtyard-defence-turret` and try rounds 7 and 12.

- Each example opens still. Both start two seconds before the use in the first example and end eight seconds after it. Each has its own slider and play button. Reduced motion offers one-second steps.
- I used the newest early example in each column. Other rounds keep the original view. Pondside has hand-written boxes but no season position table.
- The measured file size is 42,003 bytes (4.11 kB gzip in the build). It has 22 clips for 11 made-up habits and says `madeUp: true`. The build puts only the round index in the page. The first press fetches the walks.
- The made-up source had sparse weapon walks. I scripted additional made-up walks for the existing line-ups in those rounds. They use the cast locations and existing weapon positions. These are illustrations.
- The shared builder takes the counted round and use from `habits.box_rows`. It reads positions of living agents from the supplied table. It rounds to metres and exports only relative time. A missing position stays missing. The page labels positions older than one second and hides them after two.
- The build omits the button if the file or row is absent. If the asset goes missing after the build, the first press discovers that failure and leaves the original view.

## Match files

The server refuses this file. In `server/src/match.ts` replace line 12 with the following line.

```ts
export const SOLO_FILES = ['world', 'scenes', 'places', 'habits', 'season/habits', 'season/clips', 'answers', 'weapons', 'tried', 'maps']
```

Line 134 otherwise returns 404 for `/solo/<version>/season/clips.json`. Line 143 reads `solo/season/clips`. Keep the room and saved-session map list unchanged.

That change alone will not upload clips. The packer at `scripts/pack_season.ts:59` and switch check at `scripts/match_switch.ts:62` use the nine names in `web/src/source/read.ts`. The uploader rejects extra files at `scripts/push_season.ts:45-46`. A follow-up needs an optional validated file and availability index, separate from the initial downloads. Check access to both sides' positions before exporting. I left the private path unchanged. I did not look for or open real files.

## Checks

- Test first. On the old code the new Python test failed with `KeyError: 'season/clips.json'`. During development it caught two abilities at the same second on Rooftops. Selecting the requested ability fixed the mismatch.
- The clip, made-up page, habit and season Python suites passed 66 tests. They compare match, round, date, map, position and the agent at the use. A sparse table gives one agent. An empty one gives no clips. Ruff lint and format passed on the five Python files.
- `pnpm typecheck`, `pnpm lint` and `pnpm test` passed. Vitest reported 1,973 passed and one skipped. All 25 Node tests passed. The map tests cover the button, stale positions and mismatched rows.
- `pnpm build` passed with and without the file. I restored the file and rebuilt. Facts, words, look, scenes, leak and size checks passed separately with `node --import tsx`.
- `pnpm check` stopped at a sandbox denial on the local tsx pipe. The separate server tests could not start their local workers. Playwright listed nine cases across laptop, phone and small-phone. They did not run. The sandbox denied the preview server port 4391 and the permission requests failed. Layout, keyboard playback and reduced motion remain unchecked in a browser.

## After the agent

- We ran the nine browser tests. Six failed at first: they pressed Enter twice within 0.4 seconds, and the site takes that as one press. The page was right.
- The ten seconds took five. They now run at real speed, and a test measures it.
- A line says what the blue and dark dots are. On a phone the two maps stand below each other, because ten dots were too small side by side.

Not done: real rounds have no replay yet. That needs the change in `server/src/match.ts` above.

Commits: d80c00989a74, a19974b556ab
