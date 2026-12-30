# Share the rounds and both tries

I worked outside Air because Stephen assigned this task to Codex in a repo copy.

## Asked

Add examples and a solo practice link to team chat on the web and both phones. Save the web comparison in one picture.

## Changed

- The sheet and web chat use one Watch list. Both phones use the same order and words. The three apps read the same cases in `content/made-up/chat-cases.json` with `madeUp: true`. A round without a video address gets only the sheet's description.
- The last line opens the last try with its original words and empty seats. I used the drawing address behind "Try it yourself". The separate saved result link contains answers. The new link carries only the round, drawing step and words. The web uses its own origin. The phones use the public practice site named in the repo.
- Private rooms, recordings and rounds from match files get no practice link. Newly saved web cards keep the examples and eligible retry. Older saved cards lack those fields.
- "Save as picture" follows the main action above the maps. The page and picture share the attempts and change text. The picture includes the repeated try when present, dates, participant information, made-up label and the same caution as the page. Confidence stays a group count.
- The card and comparison use one map drawing and download path. Below 768 px the picture stacks the maps so each gets the full chat width.

## Checks

- Test first. The old web code failed the new chat and save button tests. The canvas test also failed before the drawing change. The old Swift code failed all three chat cases. The 32 focused web tests and the Swift cases then passed.
- `pnpm test` passed 1,867 Vitest tests and 19 Node tests. One Vitest test skipped. DuckKit passed 235 Swift tests.
- Type checks, lint, build and `git diff --check` passed. The size check measured 139,881 of 150,000 bytes before the first button and 19,179 gzip bytes for drawing.
- `pnpm check` passed release and art checks, then the sandbox blocked the tsx pipe. I ran the scripts with `node --import tsx`. Size, word, look, scene and leak checks passed.
- The facts check failed on two existing references in `docs/facts.json`. The checks for `last-line` and `compare-button` point to `Steps.tsx`. Both lines are in `After.tsx`. I left those references alone.

## Not checked

- Android tests could not start. The sandbox blocked the Gradle cache lock and then a local socket with a separate cache. I could not confirm Kotlin compilation or the shared cases on Android.
- Server workers could not bind localhost. Playwright listed 60 cases in the two files. None ran because preview could not bind port 4391. Requests to run outside the sandbox failed.
- I checked canvas calls and link parsing in tests. I did not see the downloaded PNG or test the live phone link, device apps, clipboard, keyboard or reduced motion. The four widths and main button position at 390 x 844 still need a browser check.

## After the agent

- Claude Code read the change and every removed test line. No old check was loosened.
- The two references in `docs/facts.json` now point to `After.tsx`.
- Private rooms keep "made-up" out of a chat about real rounds. That part was already right.

Commits: d2f5aacb8cc0
