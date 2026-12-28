# The judge's first few minutes

I worked outside Air because this task came through Codex in a local copy of the repo.

## Asked

Put the practice round, the judge's walk and the live room case first. Keep every limit and check each claim against this copy.

## Changed

- README starts with the coach's call. The picture and the link from made-up match data to practice come before setup (`madeUp: true`).
- JUDGES starts with five steps. Both tables come before the seven missing items. The same markers still feed the website.
- AI_SHOWCASE follows the live room screens from Air to a browser check and later fixes. The counting bug and other JetBrains tasks follow.
- Updated the facts for the new counts, the comparison button and the wording about the counting bug.

## Checks

I ran an inline order test before editing. All five checks failed on the old pages and passed after the rewrite.
They cover the opening, step counts, addresses, section order and missing items.

I checked the original JetBrains work against Git history, including each table row's code and test.
The follow-up commits I checked were `7f81292925d8` for bad links and `5207c4ab9a04` for swipes. Neither is a commit for this task.

I used Node 24. The log has 12 Air tasks and 3 Junie tasks among 126 tasks on Dec 26 and 27, 2026.

- `pnpm vitest run scripts` passed 258 tests and skipped one. `pnpm test` passed 1,198 and skipped one.
- `pnpm -s reader:count` returned 24 of 30 for Dec 26, 2026. The bar was 26.
- `pnpm check:facts`, `pnpm check:words` and `pnpm check` stopped because the sandbox blocked the local pipe for tsx.
- I ran both scripts with `pnpm exec node --import tsx`. Facts passed with 107 entries and seven missing items. Words passed on 704 files.
- Build, types, lint and art passed. The look, scene, leak and size checks passed directly through Node. `git diff --check` passed.

## Not checked

- The sandbox blocked port 4391 before the judge, practice and habit browser tests ran. Requests to run outside the sandbox failed.
- I could not check screen widths, keyboard use, reduced motion or button sizes in a browser. I did not time a judge.
- I checked the live room story against code and records. I did not repeat those live runs or test phones.
- I did not open the external pages behind 19 facts. The site robot record describes a live solo check. This guide has no public judge link.
- No commit was made. The history check needs this task's commit ID once one exists.

## After the agent

- Claude Code put the name back as the title of README.md. The agent had made the title a sentence.

Commits: 81f0d7e5fb40
