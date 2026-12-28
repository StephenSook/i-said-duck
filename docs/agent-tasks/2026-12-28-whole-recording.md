# Keep the whole recording

Stephen asked to keep each try by the same five people and show what changed, even when the next try went worse.

I used Codex outside Air because Stephen assigned this task to this working copy.

## What went missing

Line numbers refer to the files before this change.

- `web/src/local/session.ts` lines 43-57 read every round. `scripts/add_recording.ts` line 23 picked the last one. Lines 24-30 checked all sentences, seals and seats. Line 25 refused any sentence outside the three on line 14.
- Lines 32-58 checked the map, date, goals, arrows and reasons only for the last round. Lines 55-58 kept its words, kind and one repeat flag. Even its goals were lost. Earlier tries had no entry. Lines 61-68 wrote one set of answers and rejected any repeat of a map and sentence. No group label tied sessions together. The test at `scripts/add_recording.test.ts` line 33 supplied only one round.
- `web/src/content.ts` lines 11-22 listed one round. `web/src/local/recorded.ts` lines 21-24 and 34-52 picked the first match and played five answers against the visitor's goals. `RecordedResult.tsx` lines 21-42 already kept the visitor separate.
- `routes/Saved.tsx` lines 143 and 182-207 showed earlier rounds below the last. `reveal/Compare.tsx` lines 38-60 drew separate maps. `story/Story.tsx` lines 91-109 used a fixed example. The new view shares their map, path list and result summary.

## Import and replay

1. Use the reply after locking. Run `node --import tsx scripts/add_recording.ts saved.json --consent YYYY-MM-DD --people 5 --group "Group 1" --approve-words`. Add `--room` with the original room identifier if the saved identifier differs.
2. The bare flag prints new sentences locally. The command stops for approval. Check for names, codes and private details. Repeat the flag with each exact sentence in quotes. Omit it for prepared words. Review the output before adding `--add`.
3. Reuse the label for the same five. Import in play order. Repeat flags use the public practice map within this session and earlier imports under this label. The count includes each label once. Old files without a label still play and do not add a group.

The list shows the first sentence. After lock or skip, the second file supplies the ordered rounds, each with its own goals, reasons, five answers and date. The visitor's seal stays separate. Matching sessions get a choice on the drawing page. The retry uses the same layout for every outcome. Both shipped files remain `[]`. Test data uses `madeUp: true`.

## Checks and limits

- Test first. The old importer failed six checks, including missing rounds and refusal of the new words. The old result lacked the retry section. The first choice test also failed before the selector was added.
- Node 24. All 26 focused tests passed. The root suite passed 1,306 with one skip. Type checks, lint, build, art, words, look, scenes, facts, leak scan, size and `git diff --check` passed individually. The facts check still lists 19 manual comparisons and seven missing items.
- `pnpm check` stopped at the sandbox's blocked tsx pipe. I used `node --import tsx` for the separate script checks. The separate server suite was not verified.
- After the build, `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line whole-recording.spec.ts` could not bind the local port. Both approval requests failed. Playwright listed three cases. No browser ran. Keyboard use, reduced motion and layout at 320, 390, 768 and 1366 remain unchecked.
- The file identifies seats. A person must confirm the same five used them throughout and check approved words for names. I tested the command and both file shapes with planted data. I did not import a real session or run `--add` on the shipped files.

## Phones

Leave both apps unchanged. Each needs a reader for both formats, a group and date choice for matching runs, and loading after lock or skip. Keep the visitor outside the five. Feed each map and its own goals to the iPhone comparison in `Compare.swift` and Android comparison in `Reveal.kt`. Check missed goals, repeat labels, reload and screen readers on both phones.

## After the agent

- Claude Code read every line, ran the browser tests at 320, 390, 768 and 1366 with the keyboard, and looked at the pictures.
- On a phone the big title touched the menu button. It has room now, and a test measures it.
- No real session has gone through the tool yet.

Commits: 2d24433d7d0c 4797f0f07377
