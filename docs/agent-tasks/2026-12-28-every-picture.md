# Every picture

I worked outside Air because this task ran in Codex.

## Asked

Take a picture of each web screen and state at two widths. Put names under the pictures. Fail if a screen is missing or a check finds a fault.

## Changed

Run `pnpm pictures`. Open `private/pictures/390/index.html` or `private/pictures/1366/index.html`. Select a picture to see it full size. Git ignores this folder.

- The list in `web/e2e/pictures/list.ts` has 152 states across 14 routes, including the bad link. Each width gets 13 PNG sheets with up to 12 pictures each. These counts come from the list.
- A test reads the routes in `main.tsx`. Each walk checks the address and waits for a sign of the state. It counts only pictures saved in this run. A gap gets a label and fails the run.
- The look runner uses both widths at once. It fixes the clock, requests reduced motion and stops animations for each picture. The example uses the existing story shot helper.
- The seven tabs use the live room screens. The local practice host answers their sockets. The saved session uses an answer drawn during the walk. The examples use `madeUp: true`.
- The checks share the reading and map tests. They look for cut or hidden words, blocked buttons, sideways scroll, blank maps and bad values. They check paint colours against the design book with the existing look exceptions.

Allow 2 to 4 minutes on a laptop. This is an estimate.

## Checks

- Tests first. The route test failed on the missing module, then named all missing routes with an empty list. The sheet test failed before the sheet builder existed. All three tests passed after the changes. They include a new route and a missing picture.
- Node 24 ran the build, lint and type checks. Vitest passed 1,404 tests and skipped one. Art, facts, scenes, words, look, size and leak checks passed separately. I used `node --import tsx` for the scripts that use tsx.
- A direct check of the local host returned seven views and five joined seats. Playwright listed four cases across the two widths.

## Not checked

- The sandbox blocked the tsx pipe in `pnpm check` and `pnpm pictures`. It blocked the preview on port 4391 and Chromium startup. Approval requests failed. I have no server test result.
- No browser case ran. I could not inspect pictures, see the planted screen faults fail or measure the run. Layout at 320, 390, 768 and 1366, keyboard use, print and reduced motion remain unchecked. I confirmed no screen defect and made no product changes.
- New states within an existing route still need a list entry and a walk. The tests check selected paint values and sample where words can be seen. A person still needs to look at the sheets.
- No hosted room was used. No browser or preview stayed open. No commit.
