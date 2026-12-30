# A lighter start, December 30

I worked outside Air because this task ran in Codex in a copy of the public repo.

The goal was at most 137,500 compressed bytes before the first button on this Mac. Keep the same page, checks and offline practice. Leave the drawing step under 19,800 bytes with no extra wait.

## Measured on this Mac

I built first with Node 24 and ran the existing size script. The start lost 2,274 bytes. Drawing lost 844 bytes. Neither step needs another file. I left both limit files alone.

| File or step | Before, gzip bytes | After, gzip bytes |
| --- | ---: | ---: |
| index.html | 936 | 934 |
| Entry script | 68,269 | 68,306 |
| Rolldown runtime | 357 | 357 |
| Solo script | 56,805 | 54,496 |
| Solo re-export | 59 | 59 |
| Entry CSS | 13,274 | 13,274 |
| **Before the first button, 6 files** | **139,700** | **137,426** |
| Steps re-export | 150 | 149 |
| Pad | 16,440 | 15,557 |
| Steps script | 3,108 | 3,148 |
| **Drawing, 3 more files** | **19,698** | **18,854** |

The two fonts stayed at 46,956 bytes together. The button does not wait for them.

## What loads when

- I measured the start modules before editing. Replay checks, the coach's voice and the print card were already outside this set. The form uses saved steps and reads links as it opens. I kept those in place.
- The opening map and drawing pad keep the plain path helpers. Only result pictures need smoothing, several arrows together and time labels. The existing example also uses that picture.
- Once the form works, it requests Steps as before. When Steps arrives, Solo schedules the result picture with `requestIdleCallback` and a one-second timeout. Browsers without that call start the download right then. Drawing never awaits it. This also covers typed drafts with no example. The pad still requests the rest of the result at seat one.
- Solo already has walks. The live walk finder now loads with pages that need it. I separated the map helpers and the ability list, reused the distance, centre and path sampling code, and made the unused End export private. Both versions of the word picker already called the same function. Calling it directly keeps live room setup out of the pad.
- I changed no page text, styles, network checks or season data. The same wall checks still run. The sample is labelled `madeUp: true`.

## Module measurements

I ran Vite in memory with `build({ build: { write: false } })` from `web` before changing the app and again after the build. I matched the output to the files from `measure('web/dist')` in the size script. These are Rolldown's `chunk.modules[id].renderedLength` values before final minification. They measure code length, not bytes sent. Gzip works on whole files, so use the first table for the budget.

Each column covers 85 modules with positive lengths. Zero means absent from the start. Local paths start at `web/src` unless shown from the repo root. Package paths start at the package name. The small Solo re-export has no module body. The HTML and combined stylesheet are counted above.

| Script | Module | Before | After |
| --- | --- | ---: | ---: |
| Entry | `main.tsx` | 5363 | 5363 |
| Entry | `react-dom/cjs/react-dom-client.production.js` | 528273 | 528273 |
| Entry | `react-dom/cjs/react-dom.production.js` | 6287 | 6287 |
| Entry | `react-dom/client.js` | 505 | 505 |
| Entry | `react-dom/index.js` | 500 | 500 |
| Entry | `scheduler/cjs/scheduler.production.js` | 9013 | 9013 |
| Entry | `scheduler/index.js` | 207 | 207 |
| Entry | `ui/fit.ts` | 2136 | 2136 |
| Entry | `ui/once.ts` | 2406 | 2406 |
| Runtime | `rolldown/runtime.js` | 1139 | 1139 |
| Solo | `art/Coach.tsx` | 1053 | 1053 |
| Solo | `art/Drawing.tsx` | 224 | 224 |
| Solo | `art/drawn/coach.ts` | 16032 | 16032 |
| Solo | `art/Duck.tsx` | 964 | 964 |
| Solo | `art/Quiet.tsx` | 2423 | 2423 |
| Solo | `content.ts` | 647 | 647 |
| Solo | `content/made-up/habits.json` | 93640 | 93640 |
| Solo | `content/made-up/openings.json` | 1047 | 1047 |
| Solo | `content/made-up/places.json` | 33729 | 33729 |
| Solo | `content/made-up/scenes.json` | 7983 | 7983 |
| Solo | `content/made-up/season/choices.json` | 446 | 446 |
| Solo | `content/made-up/world.json` | 2186 | 2186 |
| Solo | `contracts/constants.json` | 1005 | 1005 |
| Solo | `contracts/src/lines.ts` | 4201 | 4201 |
| Solo | `contracts/src/walls.ts` | 2835 | 2835 |
| Solo | `local/feel.ts` | 753 | 753 |
| Solo | `local/keep.ts` | 1638 | 1638 |
| Solo | `local/lent.ts` | 426 | 426 |
| Solo | `local/opening.ts` | 446 | 446 |
| Solo | `local/setup.ts` | 2088 | 2138 |
| Solo | `local/snapshot.ts` | 1936 | 1936 |
| Solo | `local/useSteps.ts` | 8254 | 8254 |
| Solo | `map/curve.ts` | 8081 | 0 |
| Solo | `map/describe.ts` | 1021 | 1021 |
| Solo | `map/MapView.tsx` | 21118 | 17173 |
| Solo | `map/path.ts` | 0 | 2079 |
| Solo | `map/place.ts` | 2654 | 2654 |
| Solo | `map/route.ts` | 2835 | 0 |
| Solo | `map/Word.tsx` | 981 | 981 |
| Solo | `map/world.ts` | 0 | 508 |
| Solo | `react-router/dist/production/lib/await.js` | 432 | 432 |
| Solo | `react-router/dist/production/lib/components.js` | 6936 | 6936 |
| Solo | `react-router/dist/production/lib/context.js` | 1867 | 1867 |
| Solo | `react-router/dist/production/lib/dom/dom.js` | 4597 | 4597 |
| Solo | `react-router/dist/production/lib/dom/lib.js` | 18783 | 18783 |
| Solo | `react-router/dist/production/lib/dom/ssr/components.js` | 7479 | 7479 |
| Solo | `react-router/dist/production/lib/dom/ssr/invariant.js` | 350 | 350 |
| Solo | `react-router/dist/production/lib/dom/ssr/links.js` | 3777 | 3777 |
| Solo | `react-router/dist/production/lib/dom/ssr/markup.js` | 469 | 469 |
| Solo | `react-router/dist/production/lib/dom/ssr/routeModules.js` | 791 | 791 |
| Solo | `react-router/dist/production/lib/dom/ssr/single-fetch.js` | 934 | 934 |
| Solo | `react-router/dist/production/lib/errors.js` | 1199 | 1199 |
| Solo | `react-router/dist/production/lib/hooks.js` | 17368 | 17368 |
| Solo | `react-router/dist/production/lib/router/history.js` | 5829 | 5829 |
| Solo | `react-router/dist/production/lib/router/navigation.js` | 2379 | 2379 |
| Solo | `react-router/dist/production/lib/router/router.js` | 771 | 771 |
| Solo | `react-router/dist/production/lib/router/url.js` | 416 | 416 |
| Solo | `react-router/dist/production/lib/router/utils.js` | 16426 | 16426 |
| Solo | `react/cjs/react-jsx-runtime.production.js` | 881 | 881 |
| Solo | `react/cjs/react.production.js` | 15926 | 15926 |
| Solo | `react/index.js` | 191 | 191 |
| Solo | `react/jsx-runtime.js` | 215 | 215 |
| Solo | `reader/ts/read.ts` | 13748 | 13748 |
| Solo | `reveal/Opening.tsx` | 2909 | 2909 |
| Solo | `routes/Solo.tsx` | 9087 | 9334 |
| Solo | `routes/Start.tsx` | 13534 | 13534 |
| Solo | `sample.ts` | 484 | 484 |
| Solo | `source/index.ts` | 537 | 537 |
| Solo | `source/now.ts` | 420 | 420 |
| Solo | `source/pin.ts` | 849 | 849 |
| Solo | `source/recordings.json` | 59 | 59 |
| Solo | `source/season-start.tsx?worker&url` | 105 | 105 |
| Solo | `ui/Bar.tsx` | 4245 | 4245 |
| Solo | `ui/Broken.tsx` | 1166 | 1166 |
| Solo | `ui/focus.ts` | 760 | 760 |
| Solo | `ui/later.tsx` | 2171 | 2171 |
| Solo | `ui/loops.ts` | 1193 | 1193 |
| Solo | `ui/motion.ts` | 1446 | 1446 |
| Solo | `ui/Poster.tsx` | 1580 | 1580 |
| Solo | `ui/Sentence.tsx` | 2060 | 2060 |
| Solo | `ui/Shell.tsx` | 2943 | 2943 |
| Solo | `ui/source.ts` | 856 | 856 |
| Solo | `ui/SourceTag.tsx` | 546 | 546 |
| Solo | `ui/Title.tsx` | 850 | 850 |
| Solo | `ui/words.ts` | 2454 | 2454 |
| Solo | `us.ts` | 299 | 299 |
| Solo | `vite/preload-helper.js` | 3882 | 3882 |

## Checks

- Test first. An in-memory assertion using the size script failed at 139,700 on the old build and passed at 137,426. It also checked for the same three drawing files by name and the drawing limit.
- The new Steps test saw one early smoothing import on the old code. After separating the picture, the test for the route finder still saw one early import. Both now read zero. The test loads the picture and live walks afterward to check both counters.
- An intermediate build added a fourth drawing file for the ability list. Moving that list into the existing setup module removed the extra request. The timer inventory also caught a new fallback timer. I removed the timer and kept the inventory unchanged.
- `pnpm build`, `pnpm typecheck`, `pnpm lint` and `pnpm test` passed. Vitest passed 2,001 tests and skipped one. The app script suite passed all 26.
- The release, art, look, words, facts, test routing, scenes, leak and size checks passed separately. Facts listed 19 manual comparisons and six gaps. The release check had zero released rounds to compare.
- The sandbox blocked the local pipe for `pnpm exec tsx scripts/check_size.ts` and stopped `pnpm check` at the facts check. I ran the same TypeScript scripts with `pnpm exec node --import tsx`. The server test workers could not listen on localhost. No server tests ran.
- The preview could not listen on port 4391. The requests for extra permissions failed. Playwright listed the new draft and offline test in three projects. Neither `first-look.spec.ts` nor `alone.spec.ts` ran. I could not verify the four widths, keyboard, reduced motion, visual stability, timing or offline use in a browser. I did not run GitHub Linux or combine the other branches.

## After the agent

- We read every changed line. The moves keep the same code, and live rooms ask the same "why" question as before.
- On our Mac the first button now waits for 137,425 bytes. The limit stays at 140,000.
- We ran what the agent could not: `pnpm check` with 196 server tests, every browser test at three sizes (609, 559 and 546 passed), both live room tests, and the 27 look tests. Nothing failed.

Commits: 3e8c032ebc44
