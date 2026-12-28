# Show what we tested

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked

Put six questions on How it works. Show misses and missing tests in the open. Give judges one command to compare the words.

## Changed

- The page and `pnpm -s tests:count` use the same rows. The page stacks the cells on narrow screens. The older checks still open for details.
- The habit count uses `countHeld` on the made-up season. The arrow row uses `score`, `scored-on` and `marker` from `docs/facts.json`. The AI check missed its goal. People have yet to mark the drawings.
- The other rows say what each test needs. A method, a planned test or a sample doorway run gives no result by itself.
- The optional `tests` block accepts examples marked `madeUp: true`. See `scripts/test_table.test.ts` for the fields. A bad count or date leaves that row untested. No match files or private counts were used.

## Checks

- Tests first. The old page returned zero rows where the test expected seven including the header. The new data tests could not import the missing module. Both passed after the change.
- The tests cover full, empty, losing and broken inputs. One compares the rendered cells with the command. An older test missed the new build value on the first full run. It now checks the empty table too.
- With Node 24, Vitest passed 1,351 tests and skipped one. Types, lint, art, words, facts, look, scenes, build, leak scan and size passed separately.
- `pnpm check` stopped when the sandbox blocked the local pipe for tsx. I ran the affected scripts with `node --import tsx`.

## Not checked

- The sandbox blocked the server tests and Playwright preview from listening locally. Permission requests failed. Playwright listed 18 selected cases. None ran. Layout at 320, 390, 768 and 1366 pixels, keyboard use and reduced motion still need a browser check.
- The table handles missing and odd fields in parsed data. The existing build checks still reject changes that contradict the published reader score.
- No deployment or commit. No browser or local server stayed open.

## After the agent

Claude Code read the change and ran what the sandbox could not.

- The table said "Not tested yet" for the method test and the luck check. Both ran on match data. The agent could not know that. The rows now say "Tested, not shown yet" and what they wait for. A test keeps the two apart.
- The line above the table said that everything was made up. It now speaks about the numbers only.
- `pnpm check` passed. The how and source browser files passed, 144 tests. The table was looked at 390 and 1366 wide.

Commits: cd3268df807c, 4c3de01b50e6
