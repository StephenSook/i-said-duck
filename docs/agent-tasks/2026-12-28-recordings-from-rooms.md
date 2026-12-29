# Recordings from rooms

I worked outside Air because Stephen assigned this repo copy to Codex.

## Asked

Keep the five people's drawings from a room. Give rooms more rounds. Keep rooms and recordings working beside a loaded season. Show that season's test results and report the wall case to Pravin.

## What changed

- Follow the import steps in [Keep the whole recording](2026-12-28-whole-recording.md). Use the original room ID with `--room` to check the seals. Keep the saved reply private. Check consent and the words before using `--add`.
- The importer checks each scene against the room or practice file. It copies the made-up habit, scene and walks into `web/src/source/released.json` only with an accepted recording. The list and answers stay in their two existing files. Original practice positions stay fixed. Each later try keeps its own starts. A round with no public partner has no change-words button.
- Pravin must take released rounds out of the room file before publication. Retire the habit too when its later counts become public. The leak scan also checks room habit IDs. `pnpm check:releases` checks both the original file and the active room list. Nothing was released here.
- The first page offers recorded people on their own made-up map when recordings exist. Live rooms and saved sessions use the bundled floor. A loaded season still supplies the habit map. The page checks the map and made-up flag before drawing. It reuses walks only for matching starts.
- I changed `web/e2e/source.spec.ts` because the old tests required the page to block the room server when a season loaded. The new cases ask for a live room, check a saved session and distinguish two maps by their place names. An unknown map must still stop drawing. Practice tabs still check the season.
- How it works reads optional `tests` from the loaded version of `season/habits.json`. The flag must match the real season. Each supplied row needs `total`, `from`, `to`, `countedBy` and its result fields. Only that row replaces its example. The build and `pnpm tests:count` still use made-up examples. The leak scan still rejects a real data flag in repo JSON.
- [The wall case](2026-12-28-wall-path.md) gives the drawing and both results. I left the server unchanged.

## Pravin's switch

Run `node --import tsx scripts/room_rounds.ts` to rebuild `content/made-up/room-rounds.json` from seed 218. All drills use Pondside, the floor shipped for rooms. The file says `madeUp: true`. It has six starts per habit, enough for the room limit. Two habits stay, one goes away and one is unclear. The file format leaves goals to the coach. The tests seal different example goals and check that at least one in three rounds calls for going around or leaving it.

Replace only line 3 of `server/src/rounds.ts` to use the file.

```ts
import madeUp from '../../content/made-up/room-rounds.json' with { type: 'json' }
```

## Checks I ran

- Tests first. The old importer refused the room with "Use a session played on the public practice maps." The other new tests exposed the blocked live connection, missing recording link and rejected season results. They now pass.
- The room test uses the server's rules and views. The coach seals the words. Five seats lock their arrows and give reasons. The coach reveals, repeats with new words and finishes. The test builds the saved reply, converts and appends it in memory, restores the practice and renders the comparison. Both rounds matched the original answers, reasons and readings. The comparison contained ten arrows.
- All 24 generated rounds passed `forRooms`, the room rules and the server's scene checks. The tests checked walks from every seat, walls, distinct layouts and scoring with and without an ability.
- A planted copy in memory failed with "Take pond-room-1 out of the room rounds. Its answers are public now." The empty release file passed against two room rounds.
- `pnpm test` passed 1,596 tests with one skip. Type checks, lint, build, art, scene, word, look, leak and size checks passed individually. The facts check passed with 19 manual comparisons and seven missing items. The first button needed 139,465 compressed bytes. A separate build with one made-up recording header needed 139,607.
- `pnpm check` stopped at the sandbox's refusal to open the tsx pipe. I ran the scripts with `node --import tsx`. The Cloudflare workers could not open a local socket. Playwright listed 180 cases in the two selected files but could not open port 4391. Approval requests failed.

## Not checked

No physical phones, live database, real season or real recording. I did not write a real session with `--add`. Browser layout at 320, 390, 768 and 1366, keyboard use and reduced motion remain unverified. No server switch or deployment.

## After the agent

A review found a hole. A released round shows its habit, and that is the answer to the other rounds of the same habit. The check now asks for the whole habit to be taken out of the rooms. The leak scan now also looks for the rounds that wait for the server.

**Not checked:** A recording of real people.

Commits: 7b484e00711f, ffe37174973c
