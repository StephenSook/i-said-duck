# How long the counted rounds take to watch

I worked outside Air because Stephen assigned this repo copy to Codex.

## Request

Show the length of the counted rounds under "Other teams". Keep later matches out of the line until they open.

## Changed

- Both Python counts add up play time for the exact early and later rounds, including misses. Each sum rounds once to whole seconds.
- One missing length or one outside the range above zero through 300 seconds drops both sums. The limit comes from the page's round end check.
- Watch time stays with permitted counts even if dates or round details are hidden. A filter that narrows the rounds hides the line. Older files still work.
- In the made-up season (`madeUp: true`), the Lanterns line reads "Watching these 48 rounds takes 1 h 9 min." It changes to "Watching all 60 rounds takes 1 h 27 min."

## Checks

- I wrote the tests first. All three new Vitest tests failed on the old code and passed after the change. I then removed the filter guard. The page test caught "Watching" under a patch filter and passed again when I restored the guard.
- All 1,216 tests in `pnpm exec vitest run web/src` passed. TypeScript, ESLint on the changed files, the production build and the diff check passed.
- All five changed Python files compiled. I ran the two watch calculations in isolation. They agreed for all 11 habits. The main helper also passed checks for bad lengths in either period, fractional seconds and the 300 second limit.
- I ran the parts of the generator that use only standard Python. The season and planted answers matched byte for byte. I matched each counted box to a round from `made_up.from_plan`, checked the counts and wrote `tried.json` with `made_up_page._saved`. Removing the 11 new fields gives the original bytes. No other made-up file changed.

## Not checked

- The sandbox blocked the default uv cache. The local cache lacked locked packages and the download failed. The full `made_up_page.py` command, pytest and both Ruff checks could not start. The Python permission tests did not run.
- `pnpm check` passed releases and art, then stopped because tsx could not open a pipe. I ran facts, words, look and size separately with `node --import tsx`. Those checks passed.
- Playwright listed six cases. The preview could not listen on port 4391. Permission requests failed. I could not check the browser at 320, 390, 768 or 1366 pixels, by keyboard or with reduced motion.
- No commit or deploy.

## After the agent

- We ran what its sandbox could not: all Python tests, Ruff, the made-up season's own generator and `pnpm check`. The new file differs from the old one only in the watch times.
- The note for our own team on the page for judges now says the time too.
- We moved the line from "Other teams" to "Every round". Beside the counts it made the card jump by two lines when the later matches opened, and a browser test caught that.
- We never call it time saved. Nobody has timed a coach.

Commits: e81af92d1249, 56af779efd60
