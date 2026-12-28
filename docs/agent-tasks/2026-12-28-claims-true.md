# Keep the habit map within the count

I worked outside Air because Stephen assigned this task to Codex in a repo copy.

## Asked

Check six reports against the counts, then look for similar claims in the map, the builder and METHOD.md. Test with made-up data only (`madeUp: true`). Leave the phone apps to their owner.

## Changed

All six reports checked out.

- `habits._boxes` rounds the player's position when using the ability. The dot and the team sentences describe that use. A missing position makes no claim about where the player went.
- `weapons.find_views` compares two gaps. Either gap over 5 metres counts the round once. With no such gap, incomplete checks count separately from two measured gaps of 5 metres or less. One early sample cannot supply both ends of a gap. Old files show the measured moves alone.
- `speed.measure` takes the highest sharp peak. The drawing warning calls it the usual top speed.
- `habits.roster` compares the five who played the most rounds in each part. A name change alone can also trip the flag.
- The guide describes one weapon map and separate movement counts in the table. The same holder surviving with the same weapon last round is the rule for keeping it. Other rounds do not establish purchases.
- `mark_known` and `season_page` keep the reviewer on both rounds. The private review, both habit views, practice start, table and saved retry give credit. A new pack distinguishes a person, a coach and an AI agent. Old `us` alone leaves the reviewer unclear. The bundled Courtyard reason explicitly credits an AI agent. The Pondside reasons identify no reviewer.

The audit also narrowed claims about nearby attacker uses, the example position, time groups, the starting weapon, missing counts, the strongest early habit and the early feed rate. The private round picker now distinguishes a second example from the same match. The method describes gear, joint seat matching, entry estimates, speed filters, floor estimates and what the repeat counts show.

## Tests first and checks

- I saw the new Python and web tests fail before the fixes. Failures included missing movement, agent credit, the device caption and the same-match example. The page tests render the wording without a browser. The old-season test removes the new field and loads the old reviewer value.
- `cd data-build && uv run --offline pytest -q` passed 325 tests with two warnings from the model library. I used an in-repo cache after the sandbox blocked the default cache. Ruff checks and formatting passed.
- `pnpm check` stopped at a blocked tsx pipe. I ran its parts separately with Node 24, using `node --import tsx` for the scripts. Types, lint, art, facts, words, look, scenes, build, leak scan and size passed. Vitest passed 1,293 tests and skipped one.
- I compared the two changed made-up files with HEAD. Only the missing counts and the Courtyard reviewer changed. Both phone projects use the same Pondside habits and speed constants as the site.
- The server tests and Playwright preview could not listen on localhost. Requests for permission failed. Playwright listed 336 cases across the six changed specs. I did not run them. Layout at 320, 390, 768 and 1366 pixels, keyboard use and reduced motion remain unchecked in a browser. No browser or server stayed open.

## Phone handoff

I searched `apps/` and made no changes. Paths below use the unique file name within each platform.

| Copy | Android | iOS |
|---|---|---|
| Old speed warning | Drawing.kt 76, RoomTest.kt 121 | Usable.swift 9, UsableTests.swift 15, LoopTests.swift 228 and 734 |
| Set here or from this spot | Room.kt 138, Words.kt 108 and 119, LoopTest.kt 104 and 186, PrintCardTest.kt 96, WordsTest.kt 50 | Room.swift 172, Words.swift 108 and 119, LoopTests.swift 602, RoomTests.swift 24, PrintCardTests.swift 67, WordsTests.swift 52 |
| Stayed put for an explicit drawing choice | Words.kt 153, SpotReading.kt 19 | Words.swift 140 and 262 |

The last row describes answers people gave. It does not count weapon movement. I found no native reviewer display or copy of the roster, round-dot or weapon-map sentences. I did not build the apps or compare running phones.

## Other limits

The room and reveal still use placement language in `web/src/local/room.ts`, `web/src/reveal/say.ts` and `web/src/ui/words.ts`. Those screens share wording with the apps and are outside the habit-map audit. I did not verify historical reviews, papers or match video cited in METHOD.md. An old file cannot recover an omitted reviewer or a missing movement split. New labels report the approval record. They cannot establish who operated the approval command.

## After the agent

- Claude Code kept every corrected fact and rewrote the sentences that nobody would understand. "Both gaps were 5 metres or less" is now "Stayed close". "Same weapon last round and survived" is now "Kept from the round before".
- A device that a player puts down is "set from near" a place again. The place is where the player stood, and the page says so.
- The first page does not name the reviewer of a pair. The habit itself, the table and a saved round do. An old file that does not say who approved a pair claims nothing.
- The phone apps still have the old speed warning. That is a task of its own.

Commits: 4d4f702efe22 87fcf08ecfb4
