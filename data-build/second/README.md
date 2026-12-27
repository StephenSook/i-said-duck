# Independent count

From data-build run `uv run python -m second ../content/made-up/season` or replace the
folder with a directory of normalized parquet tables. Run `uv run pytest second`.
No environment variables, output files or row diagnostics. Failure includes missing
comparison data or no usable rounds. Early, later and comparison totals count case
opportunities, so one round can contribute many times. Ranges stay in memory.

## Questions recorded before comparison

* Is a match a series or a map game? Use a game within series and session,
  ordered by series start then game key. Split all team games on the map,
  not just games with the agent. Exclude simultaneous starts from peers.
* Only defence or both sides? Both, separately. Only examples or all six
  stationary devices in the made-up file? All six, even cyber-cage.
  Count eligible rounds without casts. Skip cases with no early candidate
  rather than invent a spot. Use the same side and agent for peers.
* Is first file order or chronological? Use start, game, round, seconds,
  then coordinates. Use inclusive planar distance, ignoring height rather
  than clustering floors. Convert game coordinates using the generator axes.
* Are negative times outside? Keep assigned preparation uses, drop unassigned
  and post-end events. Assume normalized tables already handle reversals,
  death and revival and position quality. Also honor reverted and alive flags.
  Keep quality ok regardless of grid. Count invalid maps separately.
* Median of all uses or first hits? First in each early hit round at the
  original spot. Average the middle pair. Retain rounds ending exactly there,
  keep earlier hits and never recenter. Keep failed retests in the test family.
* Which prior and range? Use ten pseudo-rounds at a half-count smoothed peer
  fraction and equal tails, not a fitted strength or shortest interval.
* Remove a game and resplit or hold the cut? Hold the cut, refind the center,
  remove the first top contributor on a tie. Refit on radius and cut changes.
  Compare qualification, not later state. Treat thin as the fourth check.
* Which null and family? One-sided binomial tail with observed peer probability,
  not a two-sample exact test. For team-game and game use clustered residuals
  for the difference of proportions with a finite group correction and t tail,
  not simulated reshuffles. Zero variance uses the sign. Correct separately
  over all tested cases, not just habits. Compare top five by rounds played,
  not every substitute. Break ties by input order.
* Answers to defence only or both? Defence only, all dates and teams, even
  before a late setup. Strictly after live and before optional plant_seconds,
  otherwise assume no plant. Use planar aim or proximity, inclusive boundaries.
  Count distinct rounds per agent and ability, not casts. Exclude map smokes
  by ability name. Use every exposed attack with that agent as denominator.
* Weapon samples or visits? Count distinct metre cells per holder round
  by floor, not rounded samples. Previous consecutive round in same game,
  end alive, same weapon. Use exact endpoints, not interpolation. Missing
  segments mean unknown unless another segment establishes movement.
  Optional positions table uses player_round keys, round_seconds, x, y and alive.
  The made-up season (madeUp: true) has no such tracks or plant column.

Work outside Air used the requested cloud workspace for clean room isolation.

## Decisions after opening the other program

This section supersedes the initial choices above. The original implementation
is in 813d12d. The comparison in a23a947 ran against that implementation.

* Does a series on two maps contribute two matches to the same cut? Use the
  series and session as a match within each map. Split only matches with the
  agent on this side. Use the expanded device list for normalized tables.
  On roster ties choose the lower id. A changed team name also counts.
* Do all tied top matches have to pass or just one? Drop each tied match in
  turn. Any failure means thin. Check 2, 3 and 4 metres and the earlier cut
  separately. Compare both counts and later state at each setting.
* Should tiny representation errors exclude exact edges? Keep a tolerance
  of 0.0000000001 metres for searches and counts. This is far below the
  resolution of the made-up inputs.
* Are peer teams pooled or fitted individually? Use one observation per
  team and a symmetric half hit in one extra round. Maximize beta-binomial
  likelihood over strengths 1 to 200 using analytic derivatives. Compare
  equal-tail endpoints rounded to three decimals.
* Should larger units change the variance or the trial? Each team in a
  match, then each match, now contributes a single yes if it has any hit.
  Use one-sided binomial tails for all three. Correct across all cases per
  side, before restricting the totals to habits.
* Do responses use the internal or displayed spot? Use the rounded spot,
  count from zero inclusive and split at 20 and 40 seconds before enforcing
  minimums. Use the earliest plant. Absent plants mean no recorded plant.
  The written exclusion of map smokes is narrower than the first program's
  list of included abilities. The generated sample only uses devices.
* Do two holders count twice? Use one per team round and weapon, selected
  by frequency on this map and side then id. Reset on round 13 and overtime.
  Use the first sample through second 2 and last samples through 20 and 40
  in their respective windows. Missing segments contribute no movement and
  increment incomplete. Round coordinates to metre cells. Totals include
  sparse groups and cells, before public display thresholds.

## Inputs and checks

In a single directory provide series, maps, rounds, player_round and
ability_casts as parquet files named after the tables. Supply bounds.json for
the map origin, otherwise the made-up origin applies. Translation leaves
distances unchanged but can change rounding. Optional plants and life tables
supply plant and death or revival times. Position priority is positions_map
(in metres), alive, positions, then positions_alive (game units). For raw
positions supply life or per-sample alive flags. Otherwise the counter assumes
living positions. Raw event reversal requires upstream normalization.
No floor labels are available in the made-up season.

Run `uv run python -m second.compare` for seeds 0 through 199. A positive
integer argument changes the number of seasons. All have the same size.
Break size ties by lowest seed. Compare the union of keys, both sides,
coordinates to eight decimals, three pairs of counts, qualification and
three corrected decisions. For habits also compare state, range, thin,
roster change, all four recounts and answer counts by time window.
The generator supplies zero special weapons. Separate tests exercise both
weapons. A disagreement returns 1 and an execution failure returns 2.

For a local cross-check run `uv run python -m second.compare --folder DIRECTORY`.
Use the five named .parquet files or a made-up season.json. This reads the
first program only in the comparison process. It checks the total number
of weapon holders before display thresholds. Use the standalone counter
for movement and cell totals. A folder with no testable cases fails the
comparison even if it has rounds. See [the hand checks](FINDINGS.md).
