# Close the coach's loop

I worked outside Air because Stephen assigned this copy to Codex.

## Asked

Find one small change after a split. Check the same arrows at a second spot. Let the coach mark saved cards after a match. Add a menu link and a short guide to print.

## Changed

- The reveal tries whole seconds in order. It checks the round limits and speed with `isUsable`. It shows a dashed time and one line only if `readArrows` and `goalResult` accept the change. The original answers stay in place.
- A longer wait at the start is a later departure. A hold lasts the round. The reader has no separate stay length. A test checks that a longer pause in the drawing leaves the score unchanged.
- With five answers, the coach can check each job at the busiest remaining spot for that habit. I used the loaded season, a 3 metre radius and the existing nearby use minimum of 3 rounds across 2 matches. The first spot wins ties. The page shows the count and dates and says the players did not know about this spot.
- The coach can save the team line in this browser and reopen it in Coach room. A card has one last line and one dated mark. Cards for the same habit show their marks together. Copies include the mark. There is no yes or no tally. The browser keeps no player rows or paths with the card. Coaches must leave names out of text they type.
- Both menus link to Coach room. The start page has a 162-word guide with a print button. I added five browser tests and extended the double press walk.

## Checks

- Test first. After fixing an incomplete test mock, I saw all five new page tests fail on the old pages. They now pass. All examples use `madeUp: true`.
- The first full run caught long privacy text, a 108 ms timing search under load and a timeout in the existing 700-room check. Another run caught a centred label. I shortened the text, kept the label left aligned and skipped impossible extra clears. I kept the original time limits.
- Final `pnpm test` at default concurrency passed 1,599 tests in 118 files with one skip. I checked smaller changes and applied the winning change with the same reader. In a separate run of 50 searches each for 0, 1, 2, 3 and 5 casts, the slowest took 3.43 ms. This does not guarantee 50 ms under load.
- Type checks, lint, build and art passed. I ran the word, fact, look, scene, size and leak checks with `node --import tsx`. They passed. The facts list flags 19 for human comparison and 7 absent items.

## Not checked

`pnpm check` stopped when the sandbox refused the tsx pipe. Server tests could not bind localhost. Playwright listed 51 cases across the new file and the double press walk. None ran because the preview could not bind port 4391. Automatic approval requests failed with no further reason. I could not verify the four widths, keyboard, reduced motion, printing, clipboard or phone use in a browser. I used no real season or team.

## After the agent

Claude Code read every line and kept all of it. Two other branches had changed the reveal, so the suggested change was joined to the new page by hand.

**Not checked:** A coach who marks a card after a real match.

Commits: de6cf3e5ad77
