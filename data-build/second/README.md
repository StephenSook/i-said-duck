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
