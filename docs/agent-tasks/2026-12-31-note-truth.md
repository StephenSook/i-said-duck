# Three fixes on the habits page

I worked outside Air because Stephen assigned this task to Codex in the public repo copy.

The sample season has `madeUp: true`.

## What was asked and what changed

- Stop opposite notes getting a positive answer. One rule in `coach.ts` checks leftover words. It handles mixed case and both kinds of apostrophe. A single note names the word to remove. Changing a menu clears the answer. Press "Check menu choices" to check the menus. Editing the text starts over. Harmless extras still appear under "Did not match". Sheets still reject extras, with the existing allowance for "at" or "near" with a known place.
- Show all our habits. The chosen ones stay first. "All our habits (2)" starts closed and opens the two other attack habits. The count excludes the open habit. The line disappears when empty. Us and Both share the selection.
- Keep each first guess with the score. Back and a different guess leave the first choice and score together. Unclear answers do not count. Reload clears the score.

## Checks

- Test first. All three new unit tests failed on the old code. The note got "true", the extra choices were missing and the first guess was missing. All 21 tests in the two files passed after the fixes.
- A separate in-memory form check passed. Two submits refused the note. A menu change cleared the result. A fresh submit checked the menu choice. Editing the note restored the refusal.
- `pnpm test` passed with 2,247 Vitest tests passed, one skipped and 64 iOS script tests passed. TypeScript, lint, build and `git diff --check` passed.
- `pnpm check` stopped at facts. The sandbox blocked the local pipe used by `tsx`. Facts, words, look, scenes, leak and size checks passed using `node --import tsx`. Test routes passed. The separate server suite did not run.
- Playwright listed 123 cases in habit-next, habit-extras, own-team and states. None ran. The sandbox blocked the preview server on port 4391. Both requests to run outside the sandbox failed.

## Limits

The word list can miss unfamiliar wording. Browser checks for Back, reload, keyboard, touch, double presses, reduced motion and button sizes remain open at 320, 390, 768 and 1366 px.

Commits: 54cbae2a48ba
