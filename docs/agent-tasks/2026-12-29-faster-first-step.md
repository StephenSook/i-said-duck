# Show the first drawing sooner

I worked outside Air because Stephen assigned this task to Codex in this copy of the repo.

## Request

Show seat 1 and "Your arrow" sooner on a slow phone. Keep the 2,500 ms limit and all first-page limits.
Load the result screens while the visitor draws. Keep locked arrows through a delay or a failed download.
Keep direct links and reloads working. The practice content is made up (`madeUp: true`).

## What I found and changed

The opening form fetched Steps. Its imports pulled in maps, playback and saved results.
Loading Steps also started six requests in code for the same later module, even with the form still open.

- Vite groups the pad, seats, lock helpers and optional last-arrow question. The portrait can fill in after the pad appears.
- Steps starts After when drawing appears. Recorded rounds also fetch playback code then. Loading that code does not call the answer loader.
- After owns the result screens. The map chooser, history and model are off the drawing path. Saved rounds load the restore code separately.
- The room keeps the locked step before opening the result. A wait shows "One moment". A failed load offers "Try again". An unsaved round stays in the tab even if the retry fails.
- The sentence list now adds a fresh result when the result screen opens. Closing the tab before it loads can miss that list entry.
- I moved the path summaries, result notes, screen titles and card controls from Steps.tsx to After.tsx with their original wording. The button text and last-round message stayed in Steps.tsx, because an iPhone test reads them there. CoachForms.tsx, Practice.tsx and DrawPad.tsx are unchanged.

## Measured bytes

I ran the production build and counted each file once with the gzip calculation in `scripts/check_size.ts`.
The drawing row follows Vite's preload list and static imports, excluding files already needed by the first page.
It measures what holds up the pad. The portrait and background downloads are separate.

| Files | Before | After |
| --- | ---: | ---: |
| First page, excluding fonts | 139,900 in 6 files | 139,751 in 6 files |
| Additional files to draw | 66,386 in 21 files | 19,246 in 2 files |
| Fonts | 46,956 in 2 files | 46,956 in 2 files |

Steps used 2,778 bytes and Pad used 16,468. The new check allows 19,800 bytes for drawing.

## Checks

- I wrote the size and import tests first. The old build exceeded the initial 30,000-byte test and included playback, coach forms and extra maps. Importing Steps ran the reveal mock before drawing. The cold result rendered an empty string. A separate direct example test also failed on an empty string before I added its loading message. All passed after the fixes.
- `pnpm typecheck`, `pnpm lint`, `pnpm build` and `pnpm test` passed. Vitest reported 1,865 passed and one skipped. All 19 phone script tests passed.
- `pnpm check` and `pnpm size` stopped at a sandbox socket error (`listen EPERM` in `tsx`). I ran the TypeScript checks directly with `node --import tsx`. Size, releases, facts, words, look, scenes and the leak scan passed. The art check and `git diff --check` passed.
- `pnpm check:server` could not start its workers because the sandbox denied local connections. Permission requests failed.
- I added a browser test that holds After until all five arrows are locked. Playwright listed it and the retry test for all three screen profiles. I could not run a browser here, so I did not see those tests fail or pass.

I did not measure phone or GitHub timing. I could not check the four widths, keyboard, reduced motion, retry, offline use or direct routes in a browser. I did not run the native apps.

## After the agent

- Claude Code ran every browser test. Two problems came out. The result buttons still sat in the drawing file, so they moved to `After.tsx`. And a link or a reload that opens on a result fetched its two files one after the other, so now it asks for both at once.
- After that, drawing needs 19,158 bytes in 3 files instead of 66,386 in 21. On GitHub's slow-phone test the first button had been close to its 2.5 second limit. We made the page smaller and did not raise the limit.
- The movement check caught the paper player arriving late. That is loading and not movement, so the check now waits for the player first.

Commits: 3081c8b9235a, d9a749d3ad76, 57a66a104695
