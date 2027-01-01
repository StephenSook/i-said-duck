# Make the nine solo files

Work in `data-build` with Node 22.22 or newer. Try the whole line on made-up data first.

```sh
uv run pytest tests/test_season_page.py
```

1. **Count again.** Use the private folders in [METHOD.md](METHOD.md). Keep all data outside the repo. After replay, run the commands below. The new build saves search counts and file checks. Before running `scenes.py`, put the defence habit IDs to review in `$DUCK_OUT/examples.json`. Use the form `[{"id":"teapots-courtyard-defence-turret","flip":false}]` with an ID from `habits-defence.json`.

   ```sh
   uv run python floor.py
   uv run python build_all.py
   uv run python scenes.py
   ```

2. **Pick a pair.** Skip this step if `roundPairs` is false. Open `candidates/review.html` under `DUCK_OUT`. Follow its commands to mark known enemies in both rounds. Mark an empty list if nobody was known. Run `uv run python scenes.py` again, then approve the pair from the new review page. Changed marks need a fresh review. Only approve pairs cleared for solo use.

3. **Draw each map.** Make the folder once. Replace `courtyard` with a map key from `bounds.json`.

   ```sh
   mkdir -p "$DUCK_OUT/drawn"
   uv run python season_page.py --drawn "$DUCK_OUT/drawn" --init courtyard
   ```

   Open `floors/courtyard.svg` beside `drawn/courtyard.json`. Keep the size, bounds, floor code and three corners. Start at the top left. Count metres right for x and down for y. A point looks like `{"x":16,"y":20}`.

   - Fill both starts with points. Each wall is a list of at least three corners. Leave gaps for doors.
   - Put a named point in each gap under `doorways`. Use the same form for `places`, such as `{"name":"Gate","at":{"x":16,"y":20},"level":0}`.
   - Check the names and walls by eye. The program draws a walk from each seat to each place and doorway.

4. **Set permissions.** Start with `{}` in `$DUCK_OUT/settings.json`. It allows nothing. Replace only what staff clear. This example is made up (`madeUp: true`).

   ```json
   {
     "maps": {"courtyard": ["Gate", "Bench"]},
     "teams": ["Teapots"], "events": ["Made-up Cup"], "ownTeam": "Teapots",
     "habitsPerTeam": 2, "boxesPerHabit": 60, "dates": true, "opponents": false,
     "singleRounds": true, "roundPairs": true, "clips": false
   }
   ```

   Put the first practice map first. List every place and doorway. The first map needs an approved pair only if `roundPairs` is true. Each extra map with an approved pair for a selected habit joins the practice in settings order. Other maps stay on the habit map.

   Only listed teams appear. An event outside the list drops the whole habit, and also a common setup or a new one that was counted there. The numbers for the other teams are one total over every counted match, so they can include an event outside the list. They never name it. The strongest habits come first across both sides and all maps.

   - `dates` and `opponents` default to false. Without dates, the page shows counts and hides rates and note age. Without opponent names, the page hides old notes and names in round details.
   - `singleRounds` and `roundPairs` default to true for older settings. Turn off `singleRounds` to omit round boxes, their filters, any other spot that was used only once, and any first pick whose spot was used only once. The box limit only applies when boxes are on.
   - Turn off `roundPairs` to keep the habit map and use the labelled made-up practice map. No pair approval is needed then.
   - `clips` defaults to false. Turned on, the page gets `season/clips.json`: ten seconds of a listed round, with the agent, the side and the walked path of the players on both teams. It holds no player name and no team name. It also needs `dates`, `opponents` and `singleRounds`.
   - `clipsWithoutName` defaults to false. A round against a team outside `teams` has no opponent name on the page, and gets no replay either. Turn it on only if that team's walked paths may be shown without the name.

5. **Check and write.** Use a new folder. Use `--from FOLDER` to read counts elsewhere. The last command checks again before writing. It uploads nothing.

   ```sh
   uv run python season_page.py --drawn "$DUCK_OUT/drawn" --settings "$DUCK_OUT/settings.json" --check
   uv run python season_page.py --drawn "$DUCK_OUT/drawn" --settings "$DUCK_OUT/settings.json" --to "$DUCK_OUT/v1"
   ```

Keep the totals private. `own` covers the full season before display limits. `short` counts groups with too few rounds or matches. `answered` counts habits with an answer another team used. Only the generator test uses `--made-up`. See [DATA-SOURCE.md](DATA-SOURCE.md) for packing.

## Reading old and new files

- With one playable map, keep the original nine files unchanged. With more, `maps.json` adds `examples`. Each entry names a playable habit by `habitId` and `map`. Its `early`, `later` and `others` counts and dates must match the habit.
- Start with `world.json` and its habits in `habits.json`. Find the other maps in `maps.json` and their habits in `season/habits.json`. Group rounds by `scene.map`. Use each unique scene ID to find its walks in `places.json`.
- In `scenes.json`, both rounds carry the same `approvedBy`. A new export writes `person` for a private human approval (`us`), `coach` for a coach and `agent` for an AI agent. Older exports can say `us` for either a person or an agent. Show an explicit AI credit from the reason if present. Otherwise leave the reviewer unspecified.
- In `weapons.json`, each `mainPlayer` entry can include `missingMovement`. It counts held rounds with an incomplete position check and no measured gap over 5 metres. Subtract it and `moved` from `held` to get rounds with both gaps at most 5 metres. If the field is absent, report measured moves only.
