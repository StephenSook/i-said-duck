# Sure or guessing?

I worked outside Air because Stephen assigned this web task to Codex in a repo copy.

## Asked

Let a player say how sure they were after locking. Keep the choice private until the reveal. Show what the group said even when the arrows match.

## Changed

- Pick a word and send it as before. That still takes two taps. One extra tap selects Sure or Guessing. A check mark and a pressed state show the choice. Tap again to clear it.
- Practice and shared-device saves keep the choice. The shared parser checks it on reload. Old answers without a choice still open. The coach gets a reason count. Even the player's waiting view leaves out the choice.
- The reveal counts only seats with arrows. It lists guesses and counts missing choices apart. If nobody said, the line stays hidden. A match with a guess gets the extra sentence. Each comparison uses its own round. The spoken list describes each seat.
- The printed card, picture and team chat share one caption. The coach's separate saved team line still has no player rows.
- The story example has no reasons. The generated web recording lists are empty. I left them alone. I added choices to existing reasons in made-up web tests, including a copy of the recorded retry. Fixtures use `madeUp: true`.

## Checks

- Test first. Four new cases failed on the old code. The waiting view included the choice and the reveal lacked the lines. After fixing the view, both reload tests still accepted `maybe`. I added the parser check. The comparison and retry tests also failed before their lines went in.
- All 70 focused tests passed. The privacy test searches the coach, screen and all seats. Each revealed view must contain the choice.
- `pnpm test` passed 1,697 tests in 127 files. One optional browser check in `scripts/doorways.test.ts` skipped. Type checks, lint, build and `git diff --check` passed.
- `pnpm check` passed release and art checks, then stopped when the sandbox blocked the tsx pipe. I ran the fact, word, look, scene, leak and size checks with `node --import tsx`. They passed. The facts check lists 19 for human comparison and 6 absent items.

## Not checked

Playwright listed 27 focused cases. None ran. The preview could not bind port 4391. The server test workers also could not bind localhost. Approval requests failed. I could not verify the four widths, double presses, keyboard, reduced motion, actual speech, clipboard or print layout in a browser. The picture test checks canvas text calls.

The server and Rust room are Pravin's part. The separate importer at `scripts/add_recording.ts:51` copies only `word` and `basis`. It would drop `feel` on import. I left it unchanged under the web-only rule.

## After the agent

Claude Code added the field to the contract first and read every changed line. The server's own tests and the Rust protocol tests still pass with the new field.

It also fixed the importer. A test with a guess in both rounds failed first, because the script dropped the choice.

**Not checked:** The browser tests have not run yet. No server test covers the new field. The Rust core refuses it, so rooms with no internet do not have it.

Commits: ce5791a550e6, 977fdf72925c, b99e3baf81ca
