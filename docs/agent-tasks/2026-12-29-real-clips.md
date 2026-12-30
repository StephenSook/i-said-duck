# Optional ten-second clips for /habits

I worked outside Air because Stephen assigned this task to Codex in a copy of the public repo.

## What changed

Stephen asked for the same round replay on a season built from tables, without changing the server or contracts.

- Run the usual count and page build. Set `"clips": true` in the page settings only when both sides' positions may be shown. It defaults to off. Dates, opponents and single rounds must also be on. A hidden opponent or habit gets no clip. Practice pairs are independent.
- The count uses the made-up page's `clips.examples` and `clips.build` on both sides. It saves the clip file hash beside the count file hashes. Older lists work with clips off.
- The clip step filters by game, joins on the full round key and keeps only each ten-second window before sorting. It needs six different players with a sample from second zero through second two, inclusive. It keeps the agent and side, whole metres and tenths of a second from the start. It never adds missing positions. The match flag is false on the match path.
- The packer and uploader accept nine files or those nine plus `season/clips.json`. They check the file against the season and the 2,000,000 byte limit. The uploader checks the same private list on raw and decoded text. Failures stop before the first database write.
- The index in `season/habits.json` has the round labels and places without the walks. Both the index and server support are needed for the button. A press reads the versioned file with the season's access rules. A 404 leaves the still view. No downloaded match clip goes into the bundled cache.
- The switch check tests access without the link and from a room. It expects a file when the server supports clips and the index lists them. It accepts an older server that answers 404. The page refuses late replies and new match requests at the existing cutoff. Closing the page or round cancels its clip request.

## Pravin's change

Line numbers refer to the unchanged files in this copy. In `server/src/match.ts`, replace line 12 with

```ts
export const SOLO_FILES = ['world', 'scenes', 'places', 'habits', 'season/habits', 'answers', 'weapons', 'tried', 'maps', 'season/clips']
```

At line 119 change "one of the nine files" to "a required season file or the optional clips file". Replace line 145 with

```ts
    const headers = empty(200, { 'content-type': 'application/json; charset=utf-8', 'x-season-version': folder }).headers
    if (name === 'season/habits') headers.set('x-season-clips', '1')
    return new Response(kind ? cut!(text) : text, { headers })
```

The header means the server knows the path. The index says which rounds exist. An older server can serve a new habit file without offering a dead button. Leave the map list at lines 110-114 alone. Lines 134-144 already check the path, access and missing files. The database name is `solo/season/clips`.

In `server/test/match.test.ts` line 65 use `expect(SOLO_FILES).toHaveLength(10)`. Add this test after line 73 in the solo files group. The existing loop puts the made-up file in the test database. The judge tests already loop over the list, including the room check at `server/test/judge.test.ts:138`.

```ts
  it('offers clips only through the solo season and keeps older seasons usable', async () => {
    const path = address('season/clips')
    const habits = await visit(address('season/habits'))
    expect(habits.headers.get('x-season-clips')).toBe('1')
    expect(await (await visit(path)).text()).toBe(soloText('season/clips'))
    for (const kind of ['room', 'saved']) {
      expect((await visit(address('season/clips', kind + '-' + 'a'.repeat(22)))).status).toBe(404)
    }
    await turn('made-up')
    expect((await visit(path)).status).toBe(404)
    await turn('match')
    await env.DB.prepare("DELETE FROM match_files WHERE version = 'v1' AND name = 'solo/season/clips'").run()
    expect((await visit(path)).status).toBe(404)
    expect((await visit(address('season/habits'))).status).toBe(200)
    await put('solo/season/clips', soloText('season/clips'))
    expect((await visit(path)).status).toBe(200)
    vi.spyOn(Date, 'now').mockReturnValue(MATCH_ENDS)
    expect((await visit(path)).status).toBe(404)
  })
```

## Measured on made-up data

One local run used the season page test fixture and `example_walks` for both sides, with `madeUp: true`. It had 720 rounds and 3,945 position rows. The 16 selected rounds gave 22 clips. The exported file took 37,163 bytes and the index took 2,281 bytes in compact JSON.

- `perf_counter` measured 2.49 seconds in `build_all.main` and 0.10 seconds in `season_page.main`, 2.60 seconds together before rounding. The clip function took 6.4 ms within that run.
- macOS `getrusage` gave 420 MiB peak for Python including fixture setup and 101 MiB for child processes, measured separately. The timed part used a prepared position table and drawings. Other counts still scan the season. No measurement covers real files or the first map cache build.

## Checks and limits

- Test first. On the old code two Python tests failed. Five early positions produced a clip and the counted file was missing. Four TypeScript tests failed. Packing wrote nine files, upload treated the clip as spare, the switch rejected the index and the page rejected a matching flag. All six now pass. A later test caught the switch check following an expired address. That test now passes too.
- The build, clips, made-up page and season page Python suites passed 65 tests. Ruff checks and format passed for all five changed Python files.
- `pnpm typecheck`, `pnpm lint`, `pnpm build` and `pnpm test` passed. Vitest passed 1,996 with one skipped. Node passed 26. The tests used stand-ins with and without clip support, including made-up files with flags changed in memory. Both directions of a mismatched flag failed closed.
- `pnpm check` passed releases and art before the sandbox denied the local tsx pipe. Facts, words, look, test routes, scenes, leak and size checks passed separately with `node --import tsx`.
- Playwright listed 18 cases in `web/e2e/habit-clip.spec.ts`. The sandbox denied preview port 4391 and the Cloudflare worker ports. Approval requests failed. Browser playback, keyboard, reduced motion and layout at 320, 390, 768 and 1366 remain unchecked. The server suite and proposed server test did not run.
- I did not seek or open real files, upload a season or change the live site. With the current server, the page keeps the still view.

## After the agent

- We left out the extra `x-season-clips` header. The list of replays in `season/habits.json` is enough, so the server only needs the new file name. That one line and its tests are in the server, with Stephen's yes.
- We ran what the agent could not: the server tests and the replay page in a real browser.
- A hidden opponent has a rule of its own now. See [the next task](2026-12-29-clip-start.md).

Not done: no real season with replays is online yet.

Commits: 25755cc93945, ea1749ac4f94, b36ce736a34a
