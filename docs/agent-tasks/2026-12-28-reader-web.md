# Nine website faults

I worked outside Air because Stephen assigned this copy to Codex.

## Asked

Test each report before changing the website. Keep the first button under 140,000 bytes. Use the practice examples marked `madeUp: true`.

## Changed

1. Shared links keep the marked answers. Old links still use the first choice.
2. Changing a step removes later steps in that practice. Forward starts fresh instead of showing an old card.
3. The logo clears unsaved practice words and answers, including the shared laptop. It keeps saved sentences and first-look records.
4. Card and reveal use the same distances for a place, a nearby stop or open ground.
5. A known offline lock sends nothing. Reconnect and try again. If a reply was lost, the page asks you to see the coach. It keeps the first look locked.
6. A card edit that stays only in memory shows "Not saved."
7. The picture wraps the coach's plan and moves the map down to fit it.
8. Weapon totals drop filters that cannot change them. Habit filters still work.
9. Practice coaches see "Joined" in place of a used seat code, even after locking the words.

## Checks

I saw all nine new tests fail before the fixes. My first route hit a wall. I corrected the test and saw the old card say "Go to Home wall." for open ground. Another test caught the first history fix clearing a separate practice. I narrowed the fix and reran it.

All 140 focused tests passed. Vitest passed 1,498 with one skip. Type checks, lint, art, words, facts, look, scenes, build and leak scan passed separately. The size script measured 139,306 bytes before the first button. Its own limit is 150,000.

## Not checked

The sandbox blocked the tsx pipe in `pnpm check` and `pnpm check:site`. I ran the scripts separately with Node. Server tests and Playwright could not open local sockets. Approval requests failed.

Playwright listed 27 cases. None ran. Browser history, keyboard use, reduced motion and layouts at 320, 390, 768 and 1366 remain unchecked. The canvas test checked text and space with a mock. I did not inspect a downloaded PNG.

## After the agent

- We ran every browser test in three screen sizes. One failed on all three: its own test for the weapon totals, which found two fields called Ability. We fixed the test.
- We kept all of its work.

Commits: 739ee9009993
