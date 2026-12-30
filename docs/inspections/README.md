# What WebStorm said

WebStorm's own inspector ran on `web/src` from the command line, twice, on Dec 29, 2026. Each file lists every mark once: file, line, inspection, and WebStorm's words. The same mark on one line counts once here, so 241 and 251 are lower than WebStorm's own totals, 649 and 659.

- [Before](2026-12-29-before.tsv) and [after](2026-12-29-after.tsv).
- **Real, and removed:** a helper that nothing used (`firstTime` in `web/src/ui/loops.ts`) and a button style that nothing used (`.button.light` in `web/src/style.css`).
- **Read by hand and left:** a missing await, an unused value and a list that is never read. All three were false alarms.
- **Left as they are:** 424 marks about `data-` names in our drawings, and class names that WebStorm cannot see because the page puts them together. We searched for each class name that was new in the second list. Only `.button.light` had no use.
- **Not read one by one:** the other marks about style and wording.

The second run had fewer folders beside it, so it marks more things as unused. Do not read the two totals as better or worse. The second run came before the button style was removed.

Our own rule, a rate never stands without its count, has its own command: `pnpm ide:rule`.
It needs WebStorm. The same rule also runs without it, in `pnpm test` and on every pull request: `pnpm exec vitest run scripts/ide_rule_plain.test.ts`. That check reads its patterns from the same WebStorm profile. The two can differ when a count sits deeper inside other page elements, because the plain check looks only at the direct children.
