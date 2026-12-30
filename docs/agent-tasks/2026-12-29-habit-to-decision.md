# From a habit to a coach's card

I worked outside Air because this task was assigned to Codex in a copy of the public repo.

## Request

Carry an old note into practice, keep the recorded goals through the card, finish the automatic demo and let a coach show an empty round.

## What I found and changed

All sample rounds and counts are made up (`madeUp: true`).

- The two notes in `content/made-up/tried.json` point to habits without a playable round. The list gives a team and a habit ID, without the original wording. I left those notes alone. "Another team" already reached the Swans. The bundled example uses their own earlier setup. In a loaded season, a playable listed habit that the team mostly stopped using comes first after the opening team.
- "Practise this" already passes the habit ID. Both routes now show the same warning before writing. The reveal gives both counts with dates. It checks which moving paths entered the spot, including crossings. Staying put and missing answers stay separate.
- The result already used the recording. Finishing could use the visitor's goals instead. The first recorded try now supplies the goals and reading through finish and reload. Later tries show their own goals. Older files with only arrows keep the existing practice goal. The original choices stay intact for the seal check.
- The automatic demo ends on the last try's card. It shares the form's suggested words and the card's final sentence. Reduced motion keeps the pictures still. The manual example keeps its controls.
- The server already allowed a reveal after 30 seconds with no locks. The coach can now continue. The reveal and comparison already said nobody answered. The last line says so too, and the job stays open.

No phone-tested sentence changed. With no answers, CoachForms shows "Nobody answered." in place of "The words left this open." Steps hides "You marked these answers." on recorded retries. Coach no longer asks for a first lock after the deadline.

## Checks I ran

- Test first. Five new tests failed on the old code across all four requests. The final focused run passed 13 tests in `decision.test.tsx` and `IdleDemo.test.tsx`.
- A phone test caught the suggested wording moving out of CoachForms. I put the shared suggestion there and reran the suite.
- With Node 24, `pnpm typecheck`, `pnpm lint`, `pnpm build` and `git diff --check` passed. `pnpm check:test` passed 1,840 Vitest tests with one skip. All 19 phone script checks passed.
- Release and art checks passed. The release check found zero released rounds. The facts, words, look, scenes, leak and size scripts passed when run with Node and `--import tsx`. The facts script leaves 19 web comparisons to a person and lists six missing items.

## What I could not check

`pnpm check` stopped when the sandbox blocked the tsx pipe. Server tests could not bind localhost. Playwright could not start the preview on port 4391. Requests to run outside the sandbox failed. I added browser checks in alone, whole-recording, idle-demo and room. They did not run. I did not verify the layouts at 320, 390, 768 or 1366 pixels, keyboard and touch controls, reduced motion in a browser, or a live server session.

## After the agent

- "Some paths went around that spot" had no count. The page now says, for example, "3 of 4 paths went around that spot." It says nothing when a path is too close to call.
- Claude Code ran the browser tests that the sandbox stopped: 192 passed at laptop size, 192 at phone size and 155 on a small phone.

Commits: 5a09f9bbac95, e97f8085a13c
