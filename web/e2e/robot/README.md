# Browser robot

Run `pnpm robot` for all three sizes and 300 actions. Use `pnpm robot --short` for the 360 by 640 smoke test and 12 actions. Both build temporary copies of the site, plant faults, test drawing and print a seed. To repeat a walk, use the same command with the printed seed, for example `SEED=123 pnpm robot`.

The five required destinations mirror the four literal routes and the wildcard in web/src/main.tsx. Update the list and the journeys when adding a route. The crawler tries each option, not the Cartesian product of every filter. It sweeps each distinct slider range. The shorter run skips the full journeys and slider sweeps.

Each random walk starts at / in a clean touch context. The pick number indexes the current controls or supplies input, gesture or size parameters in monkey.ts. On failure the robot tries every subsequence of the failing walk in increasing length. If the error cannot be repeated, it prints the original prefix.

The fixture build supplies made-up data at the habits.json import. The coach types through the real field because the content files have no coach sentence. The test traps print and clipboard calls in the browser. It never sends anything to a team.

## Reproduce the findings

- At 360 by 640 open / and scroll sideways. The right end of the navigation extends past the screen.
- Choose Use my words, enter 200 lowercase x characters without spaces, then choose Draw what you would do. Scroll sideways on the first seat.
- From a fresh page choose Draw what you would do. Choose the first place, lock the arrow and show it with one of five. With reduced motion on, press Play it back twice about 40 milliseconds apart. The replay closes again. Open it once and repeat with Play, Pause while playing, or Show all arrows. Each reverses the first press. Move the slider to the end and press Play again twice. The restart pauses.
- From the same reveal choose Finish with these words. Tick Leave this open if present and make the card. Rapidly press Print it twice or Copy for team chat twice. The robot counts two calls to the corresponding browser API.

Each key in known.json identifies a symptom and viewport. Only the 360 keys apply to the short run. Reproduce the fault before recording it. When a fix makes a key stale, verify the fix and remove that key.
