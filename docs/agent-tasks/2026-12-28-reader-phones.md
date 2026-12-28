# Phone review

I worked outside Air because Stephen assigned this repo copy to Codex.

Check 13 reports and the privacy text. Examples use `madeUp: true`.

## What changed

- Android allows six reveals. Four seats expire separately after 24 hours. A fifth replaces the oldest. iPhone already checked keys by room and code. Lookup stayed unchanged.
- Both retry seat saves while open. Latest instructions last 24 hours. Join a room offers Remove last line. About explains storage.
- iPhone sends a restored lock once if still needed and warns about late answers. Android already restored locks. Only its test changed for this.
- After a restart, switching from staying to walking puts Drone at the end. iPhone measures elapsed time through sleep. Old saves or lower uptime after reboot use the less precise date.
- Both preserve word breaks, speak the path end time, explain staying and count timely arrivals by the ring. Android drops place names at nine metres.

## Checks

- Tests first. Old Swift assertions failed for clock jumps, late answers, paste, timing and labels. Missing save methods failed compilation. Shared wording and phone copy tests failed too.
- Passed 179 Swift and nine copy tests. Vitest passed 1,490 including 21 shared tests, skipping one. Simulator SDK type checks, privacy plist, lint, build, typecheck, content checks and diff checks passed separately.
- `pnpm check` passed art then hit a blocked tsx pipe. Gradle hit cache and socket blocks. Playwright could not bind port 4391. Approval retries failed.
- Unchecked Android compilation, device restarts, keyboard, motion, touch, screen readers and layouts at all requested widths.
- Untouched web source differs on staying, ring labels and key lifetime. Server retention came from the web notice, unchecked against server code.

## After the agent

- Android compiled, but its tests found a fault in this work. A player who drew to open ground read "You did not draw this one." Both apps now use the website's distances: at a place, near it, or on open ground.
- We put the seat's name back by the ring when one arrow gets there. Two or more still say "2 reach it".
- An automatic security review found that Forget rooms left an open room running, so the room could save its key again. The app now leaves the room first.
- The website now also says that everyone who stays put counts as one plan. One shared test compares the ring word with the real page.

Commits: a0e1346a71ae
