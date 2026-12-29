# Different plans for practice and honest wording for an old note

I worked outside Air because this task ran in Codex in the public repo copy.

## Request

Give each practice pair a fair opening goal. Check the paths and timing. Keep the first example clear. Distinguish a listed habit from a note the coach checked.

## Changes

All examples are made up (`madeUp: true`). The opening goals, words and reasons live in `content/made-up/openings.json`. The shared contract stays the same.

| Map | Clear with an ability | Other plan |
| --- | --- | --- |
| Pondside | pond-1 and pond-2, the corner | pond-3 and pond-4 go around by the top stairs. |
| Rooftops | roof-1 and roof-2, the hatch | roof-3 and roof-4 go around by the chimney. |
| Courtyard | court-3 and court-4, the bakery | court-1 and court-2 leave the turret alone. The fight is by the old oak. |

The test checks each map separately. Rooftops and Courtyard each had one pair. I added one pair on each so both rounds can keep the same goal. I kept the attackers and walks. The new plans put a defender near the destination. At the oak all five can arrive in time. Even at top speed, a trip within reach of the turret first takes too long.

The first judge example still says "Somebody clear the alarm box before we go in." The coach sees a short reason and can change the answer. Use Opponent on Pondside and Way in on the other maps. Links keep explicit answers. Older links without an answer use the new opening for that round.

"For Teapots" stays above "An old note on Lanterns would be out of date: 29 of 48 rounds, then 0 of 12." The page gives the dates below it, Mar 1 to Mar 4, 2031 and Mar 5, 2031. Only a submitted "Check an old note" form can say "Your notes on Lanterns are out of date."

## Phones

I updated the shared round list in `practices.json`. From the iOS and Android code, solo practice starts with The Geese on pond-1 and Kettles on roof-1. Each repeats with its partner. Both still suggest clearing. Neither shows the new reason or Way in. Solo does not offer Courtyard or the two detour pairs. If opened with the same phone defaults, pond-3 and pond-4 would say "Somebody clear the alarm box before we go in." Roof-3 and roof-4 would say "Somebody clear the alarmbot before we go in." Both would mark one person clearing.

## Checks

- Tests first. I saw 9 failures and 46 passes on the old code, including all three failures for always clearing and the listed note wording. A separate Courtyard test expected four rounds and found two.
- After the changes, Vitest with two workers passed 1,605 tests in 117 files and skipped one. Always clearing, always going around and always holding each miss at least one round in three on each map. The original threshold stays in place.
- The reader checked the named paths. Tests checked walls, reach and travel time. Static rendering checked the coach's sentence, reason and marked answer for all 12 openings. The shared phone comparison and first example tests passed.
- Types, lint, art, build, words, look, facts, scenes, leak scan, size and `git diff --check` passed separately. I used Node with the tsx loader for the scripts. The first page was over budget until I moved the extra map controls out of the first load. It now takes 139,982 bytes against a 140,000 byte limit.

## Not checked

The sandbox denied the tsx pipe in `pnpm check` and local ports for server tests and Playwright. Requests for extra access failed. Playwright listed 21 cases in four files. None ran. Layout at 320, 390, 768 and 1366 pixels, button sizes, keyboard use and reduced motion remain unchecked. I did not run either phone app or its native tests.

## After the agent

Claude Code read every line and kept all of it.

**Not checked:** The two phone apps still start every practice pair with the clear.

Commits: 12665ae74201
