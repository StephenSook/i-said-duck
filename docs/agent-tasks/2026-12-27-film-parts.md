# Two film parts

I worked outside Air because Stephen assigned this task in a Codex repo copy.

Stephen asked for the idle example and the path from a habit to practice. Both use made-up content (`madeUp: true`).

## What the recorder does

- `pnpm film --part example` opens `/`. Setup waits up to 30 s for the site's example to appear. The site still waits 20 s. In `movie.ts`, `prepare` finishes before `record` starts the screencast. This leaves the wait out of the take.
- `IdleDemo.tsx` gives the first arrow a 1.5 s lead-in. The count appears at 5.8 s. The recorder adds no pause on opening or at the first arrow. It waits for the count, then holds for 2 s. The steps only read the page. They never move the pointer, scroll, press or change focus.
- `pnpm film --part habit-to-round` opens `/habits?habit=geese-pondside-alarm`. Setup checks the first count. After "Open the later matches", it checks both counts and holds for 5 s. "Practise this" leads to the coach's sentence and draw button. The take holds there for 1.5 s.
- `parts.ts` reads both counts from `content/made-up/habits.json`. It checks the exact heading names by role. Those headings sit below the card, so it also checks each big number in its own column, fully in view.

## Text in the film

CSS estimates in pixels, assuming a 16 px root. The recorder captures at twice the scale, then encodes at the viewport size. All sizes in the middle column are **below 22 px**.

| Part and output | Below 22 px, smallest first | Main text |
| --- | --- | --- |
| example, 1920 x 1080 | **14** Example tag, 18 "The coach says" | Sentence 36, count 52 |
| example, 390 x 844 | **14** Example tag and map labels, 17 "The coach says" | Sentence 24, count about 29 |
| habit-to-round, 1920 x 1080 | **14** filter labels and tags, 14 to 17 map labels, 16 dates, 17 "rounds", 18 body, 20 practice link and state | Counts 56, coach's sentence 44 |
| habit-to-round, 390 x 844 | **14** filter labels and tags, 15 intro, 16 dates, 17 "rounds" and body, 20 state and coach's sentence | Counts about 35 |

Sources are `web/src/style.css` (tags, body and big words), `ui/frame.css` (sentence), `habits/habits.css` (filters and counts) and the phone's `max-sm:text-xl` in `routes/Start.tsx`. Map labels also depend on SVG scale in `map/MapView.tsx` and `habits/HabitMap.tsx`. I left the site styles unchanged.

## Checks

- Tests first. Four film tests failed on the old code, including both unknown part names. All 16 passed after the change. The CLI listed ten parts and selected each new name alone.
- A read-only test double ran the example steps with no input methods. It saw waits for the example, first arrow and count. I rendered the habit page to static HTML with later matches closed and open. The headings, big numbers and actions matched.
- `pnpm check` passed art, then the sandbox blocked the `tsx` pipe for facts and words. The approval request failed. I ran facts, words, look, scenes, leaks and size separately with `node --import tsx`. All passed. Typecheck, lint and build passed. Vitest passed 1,200 tests and skipped one.
- Playwright listed both parts at both sizes. I did not run browser tests or record a take. Nobody here has seen the cuts, frame gaps, text or pointer in either movie. Layout, keyboard and reduced motion remain unchecked in a browser.

## After the agent

- The first runs failed at the opening, and so did an older part. Chrome can stamp its first picture a few milliseconds ahead of the clock. The tool now allows that at the start, as it did at the end.
- Claude Code filmed both parts at both sizes and looked at the pictures. In "example" the card is small on a wide screen, so the film has to zoom in.

Commits: 078b39de915c, 5879656a8733
