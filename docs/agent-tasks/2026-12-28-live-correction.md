# Correct the arrows in a live room

I worked outside Air because Stephen asked me to use Codex in this repo copy.

Stephen asked for the practice correction on every live website screen. The tests use made-up rounds marked `madeUp: true`.

## What changed

- After the reveal, the coach can choose "I read it differently" or undo with "Use our reading". Only seats that answered appear.
- The room confirms each change. A second press cannot send it twice. A refusal keeps the choice beside the reason. After a drop, the page checks the room before offering a retry. It never sends the change again on its own.
- The coach, players and big screen use the same reading. With the round, they use the room's rule for a corrected line. Without it, they keep the exact line. Cards and exports say the correction once.

## Checks

- Test first. I saw 11 failures on the old code. The final unit run passed 1,500 tests with one skip. I also checked all seven roles against the room rules in memory.
- Typecheck, lint, build, art and diff checks passed. The first button took 139,153 bytes, below 140,000.
- The sandbox blocked the local pipes in `pnpm check` and `pnpm check:site`. I ran the word, look, scene, fact, leak and size scripts with `node --import tsx`. They passed. The fact report lists 19 human comparisons and seven missing items.
- Playwright listed both walks. The sandbox blocked localhost and approval requests failed. Neither walk nor the server worker tests ran. Browser layout, keyboard use, reconnects and print pagination remain unchecked.

## After the agent

- We ran the live walks, with a real room server and separate browser pages. All of them passed.
- We kept all of its work.

Commits: ec8903da91ef
