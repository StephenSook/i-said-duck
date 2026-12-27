# First drag

Asked for first-drag help, one-press drawing and a one-arrow demo. Worked outside Air because the task used this Codex workspace. Samples use `madeUp: true`.

## Changes and words

- One finger replaces the looping dot. A press or key stops it. Reduced motion shows a still. Only the seen flag persists.
- "Drag where you go" names the action. "Set when" points to the time slider. Each leaves when done.
- "A tool like a drone" explains ability. "Where will you go?" and "Where will they go?" shorten the list prompts. "Which level do you finish on?" asks a full question.
- "Round filters" names the group. Map, Side and Ability show fixed values for both opponents. Opponent shows just the team. At 390 px keep Map and Opponent. At 320 keep Opponent.
- "You draw all five arrows" explains what five means. "Open separate tabs" shortens the link.
- "Demonstration. Lock one arrow to show it on all screens." replaces the invitation to play five seats. "Showing your arrow." covers the wait. Seat numbers and "You stayed here" or "You left at" identify the move. "Empty seats have no answer" and "No answer" explain missing arrows. Handoff stays manual.

## Checks

Tests first. The old pad lacked a finger. The old hint allowed a start on the spot. Filter and demo tests also failed. All passed afterward, including 30 starts across six scenes.

`pnpm test` passed 863 with one skip. Types, lint, build, art, words, facts, look, scenes, leaks, size and diff checks passed separately.

The sandbox blocked the `pnpm check` pipe, server workers, preview port 4391 and Chromium. Approval requests failed. Playwright listed 18 cases plus three room walks. None ran. Screen fit, input, motion, reload and five-second comprehension remain unchecked.

## After the agent

Claude Code ran the browser tests. Six failed, and all but the picture check were real faults.

- At 320 px only 86% of the map was in view. The map is a little lower now.
- On a laptop only 81% of the lock button was in view. The controls sit closer now.
- On a phone, the first tap after a key press was lost. The lock bar jumped over the button in the middle of the tap. The page now waits for the tap to end before it moves. A new test fails on the old rule at all three sizes.
- The story pictures were old. They were taken again.
- The first page showed "defence" in small letters. Names start with a capital now.

Commits: e4bf5a4c0dd1
