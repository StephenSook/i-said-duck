# One playback

## Before the change

Paths below start in `web/src/`. Lines refer to the original files.

1. Partial. `routes/Solo.tsx:76-90` kept the visitor out of the five. `local/RecordedResult.tsx:36-43` marked "You", but line 24 used the visitor's count as the title. Lines 17-18 missed the recorded goals on a single try. `routes/Together.tsx:125-131` revealed a seat instead.
2. Solo already counted matching plans and handled skips in `local/recorded.ts:93-104`. The phone in `routes/Together.tsx:105-115` showed one seat.
3. Partial. `reveal/say.ts:207-220` separated solo and live results and admitted unknown people. `local/recorded.ts:14` gave people and date. `local/RecordedResult.tsx:32,59` only named repeats. The round count was missing.
4. Yes for comparison. `reveal/Compare.tsx:38-60` gave each try and the control equal columns. `local/RecordedResult.tsx:51-61` used equal cards for all retries.
5. Partial. `reveal/idle.ts:1-36` handled input and the timer. `reveal/IdleDemo.tsx:2,12-25,94-116` played only the two made-up story rounds.
6. Yes in solo. `routes/Steps.tsx:53-66` and `local/recorded.ts:30-35` supported all five. The side by side demo stopped at one lock in `local/together.ts:15-18`.
7. Yes in solo. `local/useSteps.ts:25-34,62-78` kept the drawing in this tab and put only round, words and step in the link. `local/together.ts:20-25` saved a turn without a step link.
8. Partial. `routes/Start.tsx:105-107,144-147` offered Yes only. `local/words.ts:6-15` counted shared words. There was no choice to decline on that screen.

Stephen asked for the same recorded session alone, idle and side by side, with the visitor outside the five.
I used Codex outside Air because Stephen assigned this task to this copy of the repo.

## What changed

- Solo and the side by side view use the same drawing step and recorded result. The phone never takes a recorded seat. The group gives the title. A separate map marks "You" and one line gives the match count or "You skipped this one."
- All three views use the same recording reader, picture and summary. Each try has its own map and goals. The same-words control gets equal space. The caption gives people, date, rounds and prior exposure. Live rooms still admit when the people or prior exposure are unknown.
- Idle playback uses the first eligible recording for the selected scene. It plays every round under "Recorded run, not you". Input cancels even a pending load. With nothing recorded, the original story still plays.
- Without a recording, "All five are you." The side by side view advances to the next open seat. The coach can still show a partial round. Empty seats stay empty. A copied link carries only round, words and step. A new tab starts at the drawing pad.
- For a new sentence, shared words rank the available recordings for that scene. Ties keep file order. Only Yes replaces the words. No keeps the text and shows "Nobody has answered this yet." No model runs.
- Both shipped recording files still contain `[]`. I kept the season format, start example and phone apps unchanged. Tests use the existing made-up examples with `madeUp: true`.

## Checks and limits

- Tests first. I saw the old result replace the group title on skip and omit the round count. Other new tests failed on the idle label and timing, early reveal, weak word matches and missing No button. Tests for cancelling a pending load, the big-screen prompt and older files also failed before their fixes. These tests now pass.
- Node 24. The root `pnpm test` passed 1,351 tests across 106 files with one skip. Type checks, lint, build, art, words, facts, look, scenes, leak scan, size and `git diff --check` passed separately. The facts check lists 19 manual web comparisons and seven missing items. I did not verify those.
- `pnpm check` stopped because the sandbox blocked the tsx pipe. I used `node --import tsx` for the individual script checks. The separate server suite could not start its workers on localhost. No server tests ran.
- After the build, `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line whole-recording.spec.ts` stopped at the local port with EPERM. Approval requests for the blocked commands failed. Playwright listed 15 cases. No browser ran. Layout, map sizes, keyboard, touch, reload, shared links and reduced motion remain unverified in a browser at 320, 390, 768 and 1366.
- The older arrows-only format lacks the original goals. All three views label the default with "Using the practice goal." The visitor's choices still apply to their own practice. Sessions with recorded goals use those for each group result.

## After the agent

Claude Code read the change and ran what the sandbox could not.

- A typed sentence that shared no word with any recording still got "Is this what you mean?". Now the page says that nobody has answered it. The test failed first.
- `pnpm check` passed. The eight browser files that touch this work passed, 153 tests.
- Side by side now asks for an arrow for each seat, as the plan says. After one arrow the coach can still press "Show it with 1 of 5".

Commits: 379599d2095d, fae2daffde37
