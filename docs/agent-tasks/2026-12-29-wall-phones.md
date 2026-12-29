# One wall rule on both phones

I worked in Codex outside Air because this task came to the local repo copy in Codex.

## Request and change

Make solo play on both phones use the wall rule in `contracts/src/walls.ts`. Keep the refusal words.

DuckKit and Android's room module now check the whole path. Both reuse the drawing code to find the nearest clear hop off a wall. The only other exceptions are the first and last joins of a walk from the place list. The contract and the screen text stayed the same.

The shared rule still allows a list join to cross a thin wall in some cases. The samples keep that result. All six chains of tiny steps are refused, including the attempts against a 3 cm wall.

## Checks on 2026-12-29

All maps and arrows were made up (`madeUp: true`).

- I wrote the drawing tests first. Each uses seed 73 and the app's own Stroke code on Courtyard. Of 600 starts, 200 are on a sloping face, 200 just beside it on either side and 200 in the open. Each test allows at most one wall refusal. Any other refusal fails the test.
- Before the fix, Swift refused 102 of 600 for a wall. The first failed arrow started just inside the wall. The old check blocked the hop to clear ground. I replayed the same inputs with the web drawing code. All 102 paths flagged by the old step check had that hop. The shared rule refused 0 of 600.
- After the fix, Swift refused 0 of 600. It matched all 73 TypeScript answers on four maps. The two tests took 0.157 seconds together. The full DuckKit run passed all 229 tests.
- The file check failed before generation and passed after it. Run `node scripts/wall_cases.ts` to write the 30,437-byte file. Run `pnpm exec vitest run scripts/wall_cases.test.ts` to compare it with the shared rule.
- `pnpm test` passed 1,814 Vitest tests with one skipped. All 16 Node tests passed. Type checks, lint, words, facts, look, scenes, art, release checks, the web build, leak scan and size checks passed. I ran the blocked tsx scripts with `node --import tsx`.

## Limits

- I tried Kotlin before and after the change. The Gradle wrapper could not lock its cache. Offline Gradle with a repo cache could not open its lock socket. Kotlin did not compile or run here. Its old failure count, agreement and test time are unknown.
- `pnpm check` stopped when the sandbox blocked the tsx socket. The separate server check could not start its workers on localhost. Requests to run outside the sandbox failed.
- I did not run a browser, simulator or physical phone. No screens changed.

## Phone checks

From the repo root, run `swift test --package-path apps/ios/Packages/DuckKit --filter WallRuleTests`. Here I set `CLANG_MODULE_CACHE_PATH` inside the package's `.build` folder and added `--disable-sandbox` to SwiftPM.

From `apps/android`, run `./gradlew :room:test --tests '*WallRuleTest' --info` to see the count.
