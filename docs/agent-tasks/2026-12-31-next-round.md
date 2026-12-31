# Practise the missed goal

I worked in Codex outside Air because this task was assigned in the public repo copy.

The request was to count playable rounds and offer a different round for the same missed goal on the finished card.

## Second pass

Pondside and Rooftops require the coach to leave the job open after a miss. Courtyard asks for a change on defence. Both forms now lead to the same offer. The new pad shows its own count and dates. I removed the code that hid them.

**Try a new round** comes first, with **Another team** beside it when another team is available. One line names the missed goal and says the next round needs it too.

## Measured coverage

I tested each goal separately on each of the 12 solo rounds in `content/made-up/` on 2026-12-31. All are `madeUp: true`. I checked the score for a miss, finished the card and counted cards with both choices in order.

| Only goal marked | Rounds that open with this goal | Starting rounds with an offer after a miss |
| --- | ---: | ---: |
| One person clears it with an ability | 6 | 12 of 12 |
| Everyone goes around it | 4 | 12 of 12 |
| Nobody spends an ability there | 2 | 12 of 12 |

The coach can mark any goal on any map. The opening counts come from `openings.json`. Only Courtyard has rounds that start with saving an ability. From one of those two rounds, only the other one fits. These counts describe the tests. They say nothing about how people play.

## Where another round was offered before the change

All paths below start at `web/src/`. Line numbers refer to the original tree.

| Path | Offer and destination |
| --- | --- |
| Solo and pass the device | `routes/After.tsx:84-89,97` changes the words after reveal or comparison. `local/room.ts:172-179` uses the paired scene. `ui/CoachForms.tsx:140` starts the retry. |
| Solo card | `routes/After.tsx:121-130` offers Another team. `local/courtyard.ts:29-37` rotates habits. `routes/Solo.tsx:191-194` restarts by habit, so this alone cannot pick the second way in. |
| Coach, live or local | `routes/Coach.tsx:283-307` offers another wording. `local/link.ts:253-255` asks the live room for the next round. `routes/Coach.tsx:321-329` offers Open a new room with or without the last reveal. The local fallback uses the base sample at line 123. |
| Practice together | `routes/Together.tsx:50,123,199` shares CoachScreen and restarts the table. Copied and recorded practice links at lines 35-36 and 79-85 use `routes/Steps.tsx:122` and `routes/After.tsx:129` for Start over. |
| Saved practice | `routes/Saved.tsx:110` replays the shared round. Lines 334-335 and 375-384 offer an unused similar round with the saved goals, chosen by `local/retry.ts:31-44`. |
| Examples | `routes/After.tsx:31` and `reveal/IdleDemo.tsx:109-112` offer the example again or a fresh try. The table at `table/Practice.tsx:108` changes paths on the same scene. |

## Round inventory

The solo files are `scenes.json`, `season/rooftops.json` and `season/scenes.json`. The 24 rounds in `room-rounds.json` are for rooms. They stay out of solo practice.

| Scenes, inclusive | Map | Device and place | Opening goal | Scenes |
| --- | --- | --- | --- | ---: |
| pond-1 to pond-2 | Pondside | Alarm box, The corner | One clears | 2 |
| pond-3 to pond-4 | Pondside | Alarm box near Far shed, via Top stairs | Go around | 2 |
| roof-1 to roof-2 | Rooftops | Alarmbot, Roof hatch | One clears | 2 |
| roof-3 to roof-4 | Rooftops | Alarmbot at Roof hatch, via Chimney | Go around | 2 |
| court-1 to court-2 | Courtyard | Turret, via Old oak | Save the ability | 2 |
| court-3 to court-4 | Courtyard | Turret near Bakery door | One clears | 2 |
| drill-finches-1 to 6 | Pondside | Alarm box, Low road | Coach picks | 6 |
| drill-wrens-1 to 6 | Pondside | Alarm box, Middle gap | Coach picks | 6 |
| drill-puffins-1 to 6 | Pondside | Alarm box, Back yard | Coach picks | 6 |
| drill-kites-1 to 6 | Pondside | Alarm box, Garden | Coach picks | 6 |

## How it works

- `routes/After.tsx` loads `local/NextRound.tsx` on the finished solo or pass-the-device card. The build gives it a separate file.
- The last scored round must have at least one answer and exactly one marked goal. Only a miss qualifies. A met goal, a close call or no match leaves the old choices alone.
- `local/courtyard.ts` supplies the same maps the page uses. The current map must belong to that set. The choice matches who acts and what they do. It skips the current round, prefers a different map and takes the first tie in file order.
- `openingFor` gives a season its own goals and words. A missing season goal means one clear, as on the first page and in `docs/DATA-SOURCE.md`. The tests use `soloFiles(true)` in both modes. They simulate counted data in memory with the existing made-up files. No match data was used.
- `routes/Solo.tsx` and `routes/Steps.tsx` use the normal lock step with a fresh room. The pad keeps pass mode and starts with no arrows. I combined repeated loading and move checks to fit the size limits.

## Checks

- Test first. I ran the new tests against the first pass. Eight failed across the two buttons, season selection and visible counts. All 14 then passed. Run `pnpm exec vitest run web/src/local/nextRound.test.ts --reporter=verbose` to print the counts.
- With Node 24, `pnpm typecheck`, `pnpm lint`, `pnpm build` and `pnpm test` passed. Vitest passed 2,240 and skipped 1. Node passed 64.
- `pnpm check` passed art and releases, then stopped at facts. The sandbox blocked the tsx socket. It also blocked `pnpm size`. I ran the facts, words, look, scenes, test routes, leak and size scripts with `node --import tsx`. All passed. The facts report leaves 19 items for human comparison and lists 5 missing items.

| Compressed bytes on this computer | Base and hard limit | Measured with `scripts/check_size.ts` | Bytes below limit |
| --- | ---: | ---: | ---: |
| Before the first button, 6 files | 139,698 | 139,687 | 11 |
| Drawing, 3 files | 19,729 | 19,704 | 25 |

## Not checked

The sandbox denied Vite permission to listen on `127.0.0.1:4391`. Requests to run outside the sandbox failed. Playwright listed 12 focused cases across the three maps and the defence card. None ran in a browser. Loading order, keyboard, touch, mouse, reduced motion, 48 px buttons and widths 320, 360, 390, 768 and 1366 remain unverified. I did not run the separate server suite or measure on the other computer.

After building, run `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line states.spec.ts us-round.spec.ts`.

## After the task

Commits: 3b129d042ba2

Claude Code read the change, ran what the sandbox could not and made the line plainer. The full check passed. In a browser, 104 tests passed on a laptop and a small phone. After the new words, the six mouse tests for this part passed on a laptop. Real phones and screen readers were not checked. The phone apps do not have this button.

The first run on GitHub then failed two tests that Claude Code had not run here. The button came in its own file when the card opened. Without a connection it never came, and it moved the card in high contrast. A reviewer also found that the new round was lost when the browser keeps nothing. Now the button and the other maps come with the result page. Two new tests, without a connection and without storage, failed on the old code and pass on the new.
