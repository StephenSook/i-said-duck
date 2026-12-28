# Can a judge still make the card?

I worked outside Air because this task ran in Codex.

Asked to test solo failures, block bad uploads and check leak detection.

## What existed

- The live walk tests blocked rooms. The offline test disconnects after play starts.
- Earlier tests cover delayed fonts through seat one, failed seasons through sample choice and full storage through the card form.
- Site and iPhone archive tests already plant leaks.

## Changes

Seven keyboard tests use reduced motion through both rounds to Print it. They block fonts, rooms or storage. Four cases break one season file by disconnect, timeout, half a reply or HTML with status 200. Only these choose the sample. Pages stayed unchanged.

Run `pnpm --silent data:push --dry-run --from FOLDER --bucket NAME` on a packed version folder. Only `--send` starts Wrangler. Both modes check every file and nested field first. A send pipes the checked bytes from memory. Match files require `--names` outside the repo. Use a fresh version and keep it off after any failure.

## Checks

- Tests failed first on hidden fields under repeated keys, empty replies and empty archive members. All passed after fixes. Plants stopped the scan in a scratch repo, site, saved reply and phone archives.
- The dry run (`madeUp: true`) listed nine names and sizes. A fake sender got identical bytes after files changed. No host contacted.
- Node 24 passed 1,360 tests with one skip. Types, lint, art, build, size, words, scenes, look, facts and leak checks passed separately. Facts lists 19 manual comparisons and seven gaps.
- Sandbox sockets blocked `pnpm check`, server tests and preview. Approval requests failed. Playwright listed 21 cases. None ran. Layout, keyboard and motion remain unchecked.
