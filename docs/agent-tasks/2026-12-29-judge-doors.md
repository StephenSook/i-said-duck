# Help judges find the habit map

I used Codex outside Air because Stephen assigned this task to this working copy.

## Request and changes

Stephen asked for links to existing screens and accurate wording. All examples use made-up data (`madeUp: true`).

- The judge page names the event and Category 1. The habit map comes first. The other links open the finished example, the peek test and shared practice.
- I checked the routes and their starting data in code. None of the new links needs a saved round. Shared practice starts with the coach. The comparison comes after playing both rounds.
- All three guides link to the map. README puts the site under the title and drops the separate showcase link to keep three links. JUDGES.md still links to the showcase.
- The category table links the eight working and three partial rows to their map views. The unfinished row has no link. The new addresses are in docs/facts.json.
- The closed reader row says it missed its goal. The showcase heading matches its contents. The services row distinguishes Air credits from free Junie Lite tasks.

## Checks

- I wrote tests first. Four failed on the old code for missing links, README placement, category rows and the closed score. They passed after the changes.
- A test renders the linked map views with the made-up season. It checks the map legend because the browser sizes the coloured squares after loading.
- The full run caught wording that the movement test needs. I restored both checked phrases. JUDGES.md has 845 words. AI_SHOWCASE.md has 1,299.
- `pnpm test` passed with 1,826 Vitest tests passed, one skipped and 16 script tests passed.
- Build, types, lint, words, facts, look, scenes, art, release checks, leak scan, size and `git diff --check` passed separately.

## Not checked

The sandbox blocked the local pipe for `pnpm exec tsx scripts/judges.ts --write` and `pnpm check`. I ran the same guide script with `pnpm exec node --import tsx scripts/judges.ts --write`. It passed.

The sandbox blocked the server tests and the browser preview on port 4391. Approval requests failed. Playwright listed 42 tests in the judge and how files. None ran. I did not check the live site, keyboard use, reduced motion or layout at 320, 390, 768 and 1366 pixels.

## After the agent

- To stay at three links in the README, the agent took out the link to the AI story. Claude Code put it back and set our own limit to four.
- `pnpm check` passed. 224 browser tests passed for the judge page, access, very large text, look, reading and How it works, on a laptop and a phone. The agent could not run them.
- Claude Code looked at the judge page at 1366 and 390 pixels wide.
- Not checked: the links on the live site, because this is not online yet.

Commits: 744881df76b7, aa8be66e34d1
