# Review fixes, 2026-12-27

I worked outside Air because the task came to Codex in a copy of the repo.

## Request

Check nine reports against this branch. Write a failing test for each, then fix the confirmed problems. Keep the server and shared contracts unchanged. Leave the changes uncommitted.

All play examples are made up (`madeUp: true`).

## What failed first and what changed

I saw a new web test fail for each item before the repair. They now pass. For item 8 the test caught the router link. The browser could not start to measure the scroll.

1. A returning screen used a different round's answers. The screen, player and coach now use saved answers only when the final round ID matches. Practice rooms supply the ID. Without it the live page shows the supplied line and the coach gets the short view without the printable card.
   The server needs to send the final round ID and the explanation built from that round with the finished view.
2. The form blocked an assignment that the room allowed. The web room and phone rooms now require the reading to support an assignment. Otherwise the coach must leave the job open. The old iOS and Android close-call tests were wrong to accept Seat 3 when nobody used an ability. I changed both tests and added the Pondside example to the shared goal cases for all three clients.
3. Old cards could contradict the answers or fail to open. The clients keep the answers and reopen the last line with the old words and a short reason. They apply the same rules again. Tests cover all five staying and the old skip condition "we are late".
4. A single Drone clear outside the spot suggested Seat 2. Now the only seat that cleared it gets the suggestion. With zero or several clearers the seat stays empty.
5. Checking the Geese note exposed the Swans result. Changing the selected habit clears the check and keeps the typed note.
6. Deleting the last line also turned saving off. The browser now keeps an empty list until the user unticks saving or deletes everything.
7. Records pointed to main and an extra log row left the unfinished count behind. Record and code links now use the build commit when available and main otherwise. The page reads both counts from the log. Run `pnpm exec tsx scripts/judges.ts --write` to refresh the two figures in JUDGES.md. The test also checks the saved figures.
8. The router changed the address and skipped scrolling to the heading. "See the tasks" now uses a native link to the heading.
9. Saved answers and the reveal called a late arrow missing. A comparison also called a refusal missing. They now share seat labels and reserve "no answer" for an empty seat.

## Checks

- Node 24. Type checks, lint and the build passed. Vitest passed 1,164 tests and skipped one. The separate art, facts, words, scenes, leak and size checks passed. The facts check covers the current log. It leaves 19 web claims for a person to compare.
- Six focused Swift tests passed after I saw failures for items 2, 3 and 4 on the old code. The full DuckKit run had one failing test in 129. `WordsTests.ourSentencesMatchTheWebsite` expects an older version of `rewords` and two examples. The branch already used `rewords(old)`. The changed SwiftUI file passed a syntax check.
- The look check flagged the existing gradient and 28px spacing at `web/src/ui/frame.css:179`. I left those styles and the unrelated wording test alone.
- `pnpm check` stopped at the tsx pipe with EPERM. I ran the individual scripts with Node and the tsx loader. Server tests and Playwright could not listen on localhost. Gradle could not open its lock socket. Requests to run outside the sandbox failed.

## Not checked

- No Android test ran. I did not build the phone apps, use phones or print a card.
- The browser cases in `web/src/review.spec.ts` cover the habit switch and the heading by click and Enter, with both motion settings at widths 320, 390, 768 and 1366. Run `pnpm build` then `pnpm exec playwright test -c web/src review.spec.ts --workers=1 --reporter=line`. No browser assertion ran. Layout and scrolling remain unchecked.
- The existing browser test outside the allowed folders still expects main on every build. I did not open external links, run CI, test a live reconnect or connect a nearby client.

## After the agent

- Claude Code read every change. One went too far: in a live room the coach would have lost the printable card, because the server does not name the last round. A page that stayed on one connection from the reveal to the finish now writes the round's id down itself, and keeps it after a reload. After a gap it still shows only the line.
- The browser checks moved to web/e2e/review.spec.ts. Claude Code ran them in Chromium.
- The Swift test for the suggested sentences fails because the website's sentences changed and the phones' did not. That is its own task.
- No person has reviewed it.

Commits: d8d0186f980f
