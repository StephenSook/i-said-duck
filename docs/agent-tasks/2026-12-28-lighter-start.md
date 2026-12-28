# A lighter start

I worked outside Air because this task ran in Codex in a copy of the repo.

Asked to get the first button down to 138,000 bytes or less and keep the same practice, including offline use.

## What changed

- I measured the original build with a temporary Vite script in memory. The largest parts of Solo were habits (93,640), places (33,729), coach art (26,125) and MapView (20,804). These are module lengths before compression.
- Compare and the card were already in Steps. Solo still pulled in reveal wording (14,087), room rules (13,556) and saved sentence logic (3,945). I split out what the opening form needs and moved the rest behind the existing Steps import.
- The form starts loading Steps once it works. It stays in place until the round is ready. A missing file offers "Try again" with the sentence still there. A saved round waits for the same file before checking its answers.
- One new keyboard walk blocks Steps at the start and again on reload. It checks the sentence, focus and five answers, then continues to Print it.

## Checks

- Test first. The new 140,000 byte check failed on the old build at 149,987 compressed bytes. It passed at 137,453 bytes in five files, down 12,534. The original 150,000 limit stays. Fonts stayed at 46,956 bytes.
- Node 24 passed types, lint and the build. The unit suite passed 1,456 tests and skipped one. Art, look, words, scenes, facts, leak and size checks passed separately. Facts lists 19 manual comparisons and seven gaps.
- A direct save and restore check (`madeUp: true`) kept the sentence and all five answers. It refused an invalid draft.

## Not checked

The sandbox blocked the local pipe for `pnpm check` and `pnpm check:site`. I ran the TypeScript checks directly with `node --import tsx`. I did not verify the server suite. The preview could not listen on port 4391. Approval requests failed.

Playwright listed the new walk in three projects. No browser walk ran. Layout at 320, 390, 768 and 1366, focus, Back, reload, reduced motion, offline use and timing still need a browser check.

## After the agent

Claude Code read every line and kept all of it. The new walk, the example and the other tests in both files passed in three browser sizes, 177 in all. So did every page look and `pnpm check`. GitHub had measured the version before this one over the limit, because its computers compress a little less than the Mac.

Commits: 471eb11a40d6
