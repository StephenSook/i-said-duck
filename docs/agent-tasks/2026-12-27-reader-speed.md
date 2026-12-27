# Faster arrow reveal

Stephen asked for the same reading, including `sure`, with less work at reveal.
Codex worked outside Air because Stephen assigned this local copy and limited edits to the reader and this record.
All drawings below are made up (`madeUp: true`).

## What changed

The reader saves the distance to each point. It skips steps outside the reach of a shake.
It still takes the angle and distance in seat order, even for a seat with a fixed answer.
Near the deadline it adds the shaken steps in the old order. It stops when the remaining votes cannot change the answer.

## Checks on Dec 27, 2026

1. Saved the old reader before editing. After the new comment, every byte matches the original.
   The import test traced both entry points to the shipping reader. It failed on a temporary entry that imported both copies.
2. Wrote the tests first. The work test failed on the old code with 1,000 sums where it requires fewer than 5.
   The new code made 0 on the normal 100-point walk and 88 on the close walk.
   The test counts calls that measure the tilted first step, which has a distinct length.
3. The normal run compared 5,000 full readings with `toEqual`. Of these, 4,590 had `sure: false`.
   The focused import, work and comparison tests took 1.48 seconds together.
   Run `sh reader/cases/long.sh` for the longer check. Seed 20261227 matched all 200,000 cases in 53.44 seconds.
   The old reader marked 183,320 too close to call. In 6,331 of those, the path turned back toward the spot.
   Both spot sizes gave the same answer on those turns. The shakes decided them.
4. A separate case using the smallest positive number failed on the first fast version.
   Rounding let a point move a whole metre. Tiny divisors now take the old walk. The case and the long run passed again.
5. Planted each fault in a separate temporary copy and ran the comparison test. Each changed `sure` and failed.
   Raising the lower distance bound by 0.10 m failed at case 160. Drawing distance before angle failed at case 0.
   Stopping at 50 changes instead of 51 failed at cases 2592 and 3056. The copies are gone.
6. `pnpm reader:count` gave the same line before and after. The reader agreed with 24 of 30 made-up drawings marked by an AI agent on Dec 26, 2026.
   Replayed the first example in `scripts/doorways.test.ts` with the contract seed, 1,000 moves each across the map and at 1, 2 and 4 metres.
   The four count objects had the same SHA-256 before and after (`f5426fc8c877b31310467df59dc8f118b3de3736cdaa50e29071e9428332884d`).

## Time in milliseconds

Run `pnpm exec node --import tsx reader/cases/speed.ts` on Node 24.
Measured on an Apple M5 Pro with Node 24.24.0. Five seats took "The corner" routes on the first made-up scene.
Each row used a fresh process per reader. The first call excludes imports and drawing setup. Later calls show the median of the next 11.

| Points per arrow | First before | First after | Later before | Later after |
| --- | ---: | ---: | ---: | ---: |
| 20 | 17.839 | 1.133 | 11.707 | 0.114 |
| 100 | 36.102 | 1.298 | 27.723 | 0.202 |
| 600 | 160.473 | 1.891 | 135.318 | 0.411 |

## Limits

- The root suite passed 800 tests and skipped one. Type checks, lint, art, words, facts, look, scenes, build, leak scan and size passed separately. Used `node --import tsx` for the scripts that run through tsx.
- The sandbox blocked the tsx pipe in `pnpm check`. It also blocked localhost for the Cloudflare workers and Playwright preview. Approval requests failed. Server tests and browser checks for reveal and same answers did not run.
- No live host CPU or Rust comparison. Drawings that need many exact sums can take longer. The timing table is one local example.

## After the agent

Claude Code compared the two readers again with other drawings: random walks on the two made-up room scenes, 5,779 cases from four seeds, about half of them unsure. None differed. In that run the old reader took about 34 ms for a round and the new one about 0.5 ms.

`pnpm check` and all browser tests passed after joining. The time on the real host is not measured, because nothing is online. No person has reviewed it.

Commits: b8305a2444b6
