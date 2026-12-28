# A shorter path to the evidence

I worked outside Air because Stephen gave Codex this task in a local repo copy.

## Asked

Help a judge try the example, check the work and see every limit in about five minutes. Keep the made-up examples labelled (`madeUp: true`).

## Changed

| File | Words before | Words after | Outside details before | Outside details after |
|---|---:|---:|---:|---:|
| README.md | 513 | 499 | 513 | 369 |
| JUDGES.md | 1,288 | 850 | 1,288 | 555 |
| AI_SHOWCASE.md | 2,301 | 1,292 | 515 | 423 |

I counted the full files with `wc -w`. The last columns leave out each details block, including its summary.

- The README opens with what the coach sees. The coach picks acceptable actions in `web/src/ui/Sentence.tsx` and `web/src/ui/words.ts`. There is no plan count to pick. The example test in `web/src/story/example.test.tsx` has five plans in each round. Only the second meets the goal. The call, path and drone all changed.
- The guide puts the criteria and a privacy check before the limits. I counted rows that work on made-up data only. Possession counts as working because the request allows possession or buys. The evidence row allows totals. Holder changes and filters are partial. The actual Cloud9 insight is missing.
- The showcase opens with 19 of 156 logged tasks from Dec 26 to Dec 28, 2026. It follows the room from the Air change to the Mac test and the iPhone swipe fault. The reader missed its goal. The same AI agent drew and marked the cases. The first report gave away some answers, as METHOD.md explains.
- The facts file counts the category labels and log rows. The tests check the order, links, lengths, summary and visible disclosures. The website still reads task requests and unfinished items from these pages.

## Facts moved out of the open text

### README.md

The first screen, project files and checks block now holds the following.

- The start picture with the coach, cables and the words "Same words. Five ways."
- The folder map for web practice, habits and coaching, live rooms and saves, the reader, shared messages, habit counts, TLA+ room rules and both apps. The local server limits remain open.
- The shared Site, All checks, Browser tests and Habit count runs. The check command, Chromium install and browser steps cover the loop at three screen sizes.
- The picture walk at `/story`, formerly under More to explore in JUDGES.md.

The task log, team plan, licence and notice still have filenames in the open text. The log link also appears on both other pages.

### JUDGES.md

The VALORANT block holds the category link, the Dec 25, 2026 reading date, the original requests and these answers at `/habits`.

1. Filter ability spots by team, map, side and ability.
2. Placed devices come before recon, smokes, stall and flashes.
3. Operator and Odin counts show possession, kept and new. Buying and picking up are indistinguishable.
4. One early map and a table show positions and when holders moved.
5. The main holder and agents are counted without naming players. This covers only part of the request.
6. More filters covers the other requested fields. There is no player filter because the counts are for teams.
7. The light-to-dark map shows round counts.
8. Every round and How sure is this show ability rounds, dates and matches. The weapons have totals only.
9. What attackers used nearby leads to Practise this. No answer promises a win.
10. Them and Us show repeated use of a spot by part of the season.
11. Made-up data gives no Cloud9 insight. This limit also stays open.
12. The interface uses maps, filters and buttons without a chat box.

The independent count moved to **Counting error, missed tests and cuts** in AI_SHOWCASE.md. Codex Cloud saw the method only. The programs agree on 29,200 cases across 200 made-up seasons. The block keeps the uv command and time estimate.

The task directory link moved to **People, agents and checks** in AI_SHOWCASE.md. The live task still links directly to its record. The guide links the code and tests in the criteria table. The method and log links stay open.

### AI_SHOWCASE.md

The reader's job of grouping plans and checking arrivals is in the open README. The first day without Air or Junie remains visible. Both fixes still link to their commits. The log and task records hold the longer inventory. The original inventory, division of work and other faults were already inside details blocks.

## Checks

- Test first. I saw three failures against the original files in `scripts/judges.test.ts`. The introduction, section order and fraction of tasks failed. The revised pages passed all 57 tests across six focused files, including the guide writer and the example.
- Node 24.24.0. `pnpm check` passed art, then stopped when the sandbox blocked the tsx pipe. I ran the parts separately, using `node --import tsx` for scripts. Types, lint, facts, words, look, scenes, build, leak scan and size passed. The root test run passed 1,444 tests and skipped one.
- The facts check found 124 entries and seven unfinished items. `pnpm -s reader:count` returned 24 of 30 for Dec 26, 2026 against a target of 26. I checked both guesses too.
- The writer supports `--write` and has no `--check` branch. Running it left JUDGES.md byte-identical. The test with an extra task changed the count. I checked local links and anchors, all 19 commit, code and test pairs against local history, and `git diff --check`.

## Not checked

- The privacy test could not start its local worker. The browser run could not listen on port 4391. Permission requests for the full check and both local runs failed. Playwright listed six judge tests. None ran. The separate server suite remains unchecked.
- I did not check widths of 320, 390, 768 and 1366, keyboard use, reduced motion or button sizes in a browser. No browser or preview stayed open.
- I did not time a judge, reopen the web sources behind 19 facts, replay the live room and phone runs or repeat the season comparison. I stayed inside the repo.
- I left the tree uncommitted. The full history check needs the commit line filled in when the work is joined.

## After the agent

Claude Code read the three pages, found every limit still there and joined them with two other changes. The task count was updated for the new log rows.

Commits: d30094046782
