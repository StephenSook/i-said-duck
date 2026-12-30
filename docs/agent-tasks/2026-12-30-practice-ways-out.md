# Practice ways out, December 30

I worked outside Air because Stephen assigned this build to Codex in a copy of the public repo.

## Request and changes

I checked the four reports against the web code before editing. All four paths existed. The tests use made-up practice rounds (`madeUp: true`).

- **4.** Saved blocked a visit after a lost reply or an old visitor key that returned only the closed round. "Draw it again" clears that visit and its drafts. The page warns that both arrows could count. The visitor must lock a new arrow. The server and the tab storage requirement stay the same.
- **5.** Together disabled the other seats until a player gave a reason. Now any unanswered seat can take the laptop. Passing to a seat or the coach clears the unlocked drawing. A locked arrow stays even without a reason. The attackers can also change seats and use "Show it with 1 of 5" after one answer. Unlocked drawings in that mode stay only on the current pad.
- **6.** The worker knew only exact file addresses. After a failed connection, it now opens the kept first page for visits to `/together`, `/?practice`, `/?habit=...` and `/?recording=...`. It keeps every server reply, including errors. The new rule skips other sites, live rooms, saved sessions, judge links and requests from scripts.
- **9.** Together replaced its saved room on a menu visit. The logo cleared the tab's practice work. Both now offer "Go on" and "Start over" before replacing an unfinished shared round with answers or a sentence of the group's own. The logo also checks the attackers' passing mode. Back and reload keep the handoff. A typed Together address still starts fresh.

## Checks

- I wrote tests first. On the old code, the worker ignored the practice navigation, the shared pad lacked the partial reveal, and the saved turn without a reason reopened at the wrong seat. Tests for the new visit reset and unfinished round checks failed because those functions did not exist. They passed after the changes.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` and `git diff --check` passed. Vitest passed 2,087 tests and skipped one. All 41 phone script tests passed.
- `pnpm check` passed releases and art. The sandbox blocked the local tsx pipe at the facts step. I used `node --import tsx` to run the facts, words, look, scenes, test routes, size and leak checks. They passed. The size check measured 139,162 bytes before the first button and 19,786 bytes for drawing. No limits changed. No new timers.

## Not checked

Playwright listed 174 cases in the six changed browser suites. Vite could not listen on port 4391 before or after the changes. The sandbox also blocked the Cloudflare test workers. Requests for approval failed. No browser or server tests ran.

I could not check the four widths, keyboard, reduced motion, real offline reloads or a live timeout in a browser. I did not inspect the server's visitor limit. Recovery uses the current tab's storage. It does not restore a closed tab. I did not deploy or commit.

## After the agent
- We ran what its sandbox could not: `pnpm check`, and the six browser test files at laptop and phone size. All passed.
- The question about an unfinished round could be opened twice when the page drew itself again. It now opens once.

**Not checked:** a real phone. No person has reviewed the code.

Commits: 8b3f909014f6, f3a137342936, f4063d571b0f, 324b2c400e30, 12dc4f93dcc7, dc915950db0b, da7d691576ed

## After a second reading

I worked outside Air because Stephen assigned this copy to Codex.

Stephen asked for one question before internal links replace an unfinished shared round. I confirmed report 9. Only the header checked for a round (`Bar.tsx` lines 19-27). "Play together" in `Judges.tsx` lines 25 and 82-86 went straight to a new table.

One handler now checks same-tab links to Together and the first page. "Go on" returns to the handoff. "Start over" follows the chosen link. Escape leaves the page in place. The browser test locks an arrow, opens "For judges", resumes from "Play together" and starts over from the story.

### Checks

I wrote the test first. It failed because the shared question was missing. It passed after the change. The full run passed 2,115 Vitest tests and 41 script tests with one skip. Types, lint, build and `git diff --check` passed. The first button measured 139,625 bytes and drawing measured 19,788 bytes. No limits changed.

`pnpm check` stopped at the sandbox's blocked tsx pipe. The separate checks are in the live room record. Playwright listed 33 Together cases. Vite could not listen on port 4391. Automatic approval review rejected both retries with "approval request failed".

### Limits

I did not run the browser cases or check widths, keyboard or reduced motion on screen. A typed address or a link opened in a new tab leaves the current page alone or follows the browser's existing rules. The warning covers links that open in the current tab.

## After a third reading

I worked outside Air because Stephen assigned this copy to Codex.

Stephen asked me to check finding 8. The link check discarded the part after the question mark or hash. That made the tour and examples look like the first page. Both now skip the unfinished-round question. The tour keeps its own question. Ordinary first-page and Together links still check for unfinished work. I left `RoundQuestion` in its own `Suspense`.

I wrote the test first. The old code asked about an unfinished made-up round (`madeUp: true`) on `/#tour`. The test now passes for the tour and example links. It also checks that the ordinary first page still asks. All 173 focused tests passed. The live room record gives the full checks and the sandbox limit on `pnpm check`.

I did not run browser tests or check the four widths, keyboard or reduced motion on screen. I left the changes uncommitted.

### After the agent

We read the change in full and ran the phone-size browser tests. One failed 12 times out of 12. The question about an unfinished round began to listen up to half a second after the page appeared, so a quick press on the logo skipped it. It now loads with the page. A stalled file never holds the page, and a test proves that.

GitHub's build of the drawing page was 38 bytes over its limit, although the build on our computer was under it. The seat buttons now have their own file, and only people who pass one screen load it. The limit did not change.
