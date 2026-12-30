# Serving the practice season

The website needs one public read-only directory for one version of the solo files. Only publish material cleared for the public solo path. The browser can read every byte. Keep room rounds, recordings, raw rows, personal names, private identifiers and exact times out of this directory. A browser check comes too late to protect a private field.

## One setting, one build

The setting is `DATA_MODE`, one row in our database. [MATCH-FILES.md](MATCH-FILES.md) says how to change it. Every page, script, font and picture is a plain file and never runs our server code. When a page opens, the first lines of `web/index.html` ask one question, while the scripts are still on their way. `web/src/source/now.ts` waits for the answer.

```http
GET /solo/now
{"address":"/solo/v1/"}
```

For an absent setting, `made-up`, or any fault, the reply is `{"address":null}` or does not come. Then the page opens the made-up season. It waits 2.5 seconds at most, so solo works with the server code and the database off. The habit map still opens its existing five built assets on demand. Requests for match files are refused when switched off, including requests for older versions.

For `match`, the address is the published version, such as `/solo/v1/`. The version has 1 to 64 ASCII letters, digits, underscores or hyphens. The page then adds the separate `season-start` script, which opens the sentence editor and the sample choice immediately and opens the page once after selection. A first visit to the made-up season does not need that script to start. Never take the setting from a visitor's link. Keep all season responses out of browser and shared caches with `Cache-Control: no-store`. Hashed site assets can keep their normal caching.

Publish the whole directory before changing the active version. Change the version for every replacement. Never reuse a version or serve one version's bytes with another version's headers. Each document pins one set through the practice. A new load reads the setting again, including after restoration from the browser's back and forward cache. A change of address, version or sample flag clears solo steps. No background polling interrupts a drawing.

## Solo without internet

After the first page is idle, the main site and the backup install `/offline.js`. Let that download finish once. Open `/` again in the same browser to play through the card offline. The browser can remove stored files if space runs low.

The worker checks the network first. Only a failed request can use a stored copy of `/` or an exact file from the build. The files include the made-up season (`madeUp: true`) and the loader code. The worker leaves `/solo/`, `/api/`, room and seat addresses, saved sessions, judge links and queries to the network.

An open solo page with a served season shows an offline message if the connection drops. Reopen `/` offline to start the made-up season. The usual season check clears steps from the other season.

Each new worker removes older solo copies when it takes over. To stop offline use, deploy a build made with `OFFLINE_SOLO=off pnpm build`. When the browser gets that worker online, it removes its solo copies and unregisters itself.

## One season per practice room

Use a neutral public version such as v1. The room identifies a served set by its resolved public address and madeUp flag. The built sample has its own name. No habit, scene, choice, answer or count goes into that name. Keep versions immutable.

The coach's ticket records the selection. A seat or big screen checks it with the coach's tab before sending a code or key. This works for a typed code, a link and a reconnect. A mismatch leaves the seat free. Room saves, access keys, drawings and reveals stay separate by season. A ticket from before this check requires a new room.

Use the room season reloads the page with a one-time choice in browser history state. The link cannot select a data address. Only the built sample or a version under the currently configured solo directory can be selected. The browser checks all nine files again for a served set. Keep older versions listed only while cleared for use. A missing version offers retry or a new room. With the source switched off, an old served room cannot reopen. A closed coach tab still needs to return before any seat can join.

The loading editor passes the sentence and marked answers directly to the new practice in this document. Retry keeps the editor open. With storage disabled, closing or reloading the document loses its memory.

## The nine GETs

Each path below is relative to that base. Objects have exactly the fields in the indicated types. See `contracts/src/types.ts`, `web/src/map/route.ts`, `web/src/habits/join.ts` and the executable checks in `web/src/source/fields.ts` and `season.ts`. A flag is a JSON boolean. All flags, including each map and each scene, must agree. Both values work over HTTP.

| Path | JSON body |
| --- | --- |
| `world.json` | One World for practice |
| `places.json` | Object with madeUp and places. The latter is the scene id to Place array dictionary from the built sample. Wrap that dictionary at publication time so the walks carry their own flag. |
| `scenes.json` | Array of solo records with `scene.madeUp`, `use` set to `solo` and an optional `goal` beside `use`. |
| `habits.json` | Object with madeUp and habits, an array of Habit for the practice map |
| `season/habits.json` | Object with madeUp and habits, the additional Habit array. Optional `ownTeam`, `secondHabit`, `ownHabits` and `permissions`. |
| `maps.json` | Object with madeUp and maps, the additional World array. Optional note string. |
| `answers.json` | Object with madeUp and answers, an array of HabitAnswer. These are aggregate uses of abilities. There are no player drawings. |
| `weapons.json` | Object with madeUp, weapons (WeaponView array) and mainPlayer. Key each MainPlayer by team/map/side/lowercase weapon. |
| `tried.json` | Object with madeUp, abilities (AbilityInfo array), tried (Tried array) and oldNotes (OldNote array). Optional `depth` holds the extra counts and checks. |

Set `ownTeam` to an exact team name from tried or weapons. The built sample uses `"ownTeam":"Teapots"`. Omit it to let the coach choose under **Us**. A coach's choice overrides the file and travels in the link, for example `/habits?view=us&own=The+Swans`. An unknown name in the link asks for a new choice. The opponent filter and habit id never pick our team.

The attacking practice button needs a defence habit with enough rounds and a matching pair in `scenes.json`. Only the built sample has the extra Courtyard pair.

Set each solo round's `goal` to `clear-with-ability`, `ignore` or `go-around`. Omit it to keep the old clearing goal. The goal sets the first sentence and checked answer. A coach can change them. Leave this field out of live room files.

### Choose examples

Set either field in the settings for `season_page.py` or in `season/habits.json`. Use exact habit ids from either habit file. Use each id only once across both settings.

- `secondHabit` names the next habit after the first one when you press **Another team**. It needs a playable pair and must differ from the first habit. Omit it to keep the usual order.
- `ownHabits` lists one to three habits of `ownTeam` in display order. A small sample still appears with "Too few rounds to say." Omit the list to keep the usual ranking.

The made-up season (`madeUp: true`) uses `"secondHabit":"swans-pondside-alarm"`. Its first pick for **Us** is `teapots-courtyard-defence-turret`.

The builder stops on a bad choice. The browser ignores the bad setting and keeps the usual rule for it. When either setting applies, the counting page says the examples were chosen after seeing the results.

A World can also include starts with attack and defence points. Map dimensions are integers from 1 to 1000 metres. Every point is in bounds. Place names are unique on a map. Include every scene's walks, one from each of the five seats to each named place. Scenes form distinct reciprocal pairs for one habit on the opposite side. Use the same spot and level. Entry is after the freeze and before the end, within 300 seconds. Known positions are at most two seconds old.

The optional [permissions](SEASON-PAGE.md) apply to the whole season. With dates off, use empty strings for count dates and null for box and approval dates. Omit note age. With opponents off, use null for opponents and an empty old notes list. With single rounds off, use empty box lists. With round pairs off, use an empty scenes list and no walks.

When dates are on, use calendar days in YYYY-MM-DD form, including a date on every round box. A match label is M followed by a positive integer. Numbered rounds are unique within a match for each habit. Hits and series cannot exceed rounds. Both periods contain rounds and any supplied boxes must reproduce their counts and dates. Early timing counts, weapon totals, map names, scene ids, ability and agent pairs, habit ids and note references must agree. Keep all names and copy trimmed and at most 256 characters. Use plain text.

Ability names are unique and separate from the weapon choices. Every tried row and every answer must pair the ability with its listed agent. A habit must match a tried row for that team, map, side and pair. A nonempty lineup includes the habit agent and the opponent cannot be the habit team. A weapon breakdown lists each agent once. A note keeper must be a team in tried or weapons. The ability list does not name every agent who can hold a weapon or appear in a scene.

## Pack a season

Run `pnpm season:pack --from FOLDER --to FOLDER` with the nine JSON files above.
Use a new output folder named for the version, such as `v1`, under an existing parent.
The site reader checks all nine files, and `season/clips.json` if it is there, before the command puts the folder in place.
Only a made-up season can go inside this repo. The command writes files locally.

Packing and pushing both try three fixed plans across all solo maps. Each plan must miss at least one round in three. Going around can also meet an ignore goal. A path the check cannot score does not count as a miss. With fewer than three solo rounds, both commands warn and continue.

Then run `pnpm --silent data:push --dry-run --from FOLDER` on the packed folder. It prints the three miss counts and file sizes without sending anything. Only `--send` sends. Match files also need `--names` with a private list outside this repo. [MATCH-FILES.md](MATCH-FILES.md) has every step, the rounds for live rooms and the switch.

## Transport and failure

The browser requests the nine files in parallel, and `season/clips.json` only when somebody opens a replay. All use the same rules: requests go with `Accept: application/json`, omitted credentials, no referrer, no cache and no redirects. Return HTTP 200 with these headers for the example version.

```http
Content-Type: application/json; charset=utf-8
Cache-Control: no-store
X-Season-Version: v1
```

Plain `application/json` is also accepted. For a separate origin allow the site origin in `Access-Control-Allow-Origin`, send `Vary: Origin`, expose `X-Season-Version` in `Access-Control-Expose-Headers` and allow the origin in the site's connect policy. Content-Length is optional. Neither it nor the decoded body may exceed 2,000,000 bytes per file. Use UTF-8. The entire set has eight seconds.

Return 404 for disabled, missing, retired or unlisted paths, 405 with `Allow: GET` for other methods and 503 for temporary storage failure. Use no-store and an empty body. Do not redirect or return the site HTML. Apart from the two optional example settings, any non-200 response, wrong version, timeout, malformed response, inconsistent flag or invalid field rejects the entire set and cancels outstanding requests. The screen offers retry and an explicit made-up season for this document. Nothing silently substitutes a file.

## Check without match files

Run `pnpm build` and `pnpm e2e source.spec.ts`. Playwright answers `/solo/now` itself, serves changed copies of the sample, holds requests open, breaks each file and switches versions and modes in one tab. No private bucket is required.
