# What each round asked for

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked

Test seven faults first. Keep the first button within 150,000 bytes.

## Changed

- Each round reports its own goal. "No change" needs matching goals and lines. The shared cases in `phone-change.json` include mixed goals and say `madeUp: true`.
- Practice and recorded phone comparisons use the latest starting round. Only a repeat immediately before new words counts.
- The web card also hid a missing drawing. All three now say "No answer." before the job. A refused arrow keeps its own message.
- Add 1e-9 seconds, then round half up to hundredths. The shared cases include 7.925 and a value just below it.
- Resize keeps focus on the same button. A fixed position put a filter between Draw and Play in tab order.
- The heading test checks each seat against the actual clears.

## Checks

The first run failed eight web tests and four Swift tests, including a planted false seat and the recorded screen's two-round call. Simulated resize restored only Draw before the fix and all three buttons afterward.

Vitest passed 1,453 with one skip. DuckKit passed 170. Type checks, lint, build, words, look, scenes and leak scan passed separately. The first button took 149,971 bytes.

## Not checked

The sandbox blocked the `pnpm check` pipe, Gradle and server sockets, and Playwright on port 4391. Approval requests failed. Nine browser cases listed. Android, browser layouts and device checks remain open.

The live server has the same fault at `server/src/view.ts:29`. It searches all earlier rounds and can pick round 2 before round 4 in A A B A C. Left untouched.

## After the agent

Claude Code read the change and joined it with two others. Nothing in it was changed. The live room server has the same fault in which repeat it picks (`server/src/view.ts:29`). It belongs to Pravin and is still open.

Commits: 80a8e7f70a39
