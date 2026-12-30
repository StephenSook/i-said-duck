"""Ten seconds from each of the first two examples, using living positions in map units."""

from collections import defaultdict
from dataclasses import dataclass
from math import ceil

import polars as pl

import habits
import load


@dataclass(frozen=True)
class Example:
    habit: str
    ability: str
    box: dict
    row: dict
    start: float
    use_at: float | None

    @property
    def key(self):
        return tuple(self.row[k] for k in load.ROUND)


def examples(table: habits.Table, cases: list[habits.Case]):
    """Match roundExamples on the page before the later matches are opened."""
    for case in cases:
        if not case.is_habit:
            continue
        first = {}
        rows = sorted(
            habits.box_rows(table, case),
            key=lambda r: (-r[1]["match_start"].date().toordinal(), -r[0]["roundNumber"], r[0]["match"]),
        )
        for box, row, second in rows:
            if box["part"] == "early":
                first.setdefault(box["hit"], (box, row, second))
        if True not in first:
            continue
        use = first[True][2]
        start = max(0.0, use - 2)
        # Both rounds follow the hit clock. Round forward like the position samples.
        use_at = None if use < 0 else ceil((use - start) * 10) / 10
        for box, row, _ in first.values():
            if start + 10 <= row["live_seconds"]:
                yield Example(case.habit_id, case.ability, box, row, start, use_at)


def build(
    picks: list[Example], rounds: pl.DataFrame, positions: pl.DataFrame | pl.LazyFrame, *, made_up: bool
):
    """Only the public match label and time within the clip leave here. Never fill a gap."""
    clips = {}
    doc = {"madeUp": made_up, "clips": clips}
    if not picks:
        return doc
    keys = pl.DataFrame(
        [(*p.key, p.start) for p in picks],
        schema={**rounds.select(load.ROUND).schema, "start": pl.Float64},
        orient="row",
    ).unique()
    lineups = defaultdict(list)
    for row in rounds.join(keys, on=load.ROUND, how="semi").iter_rows(named=True):
        key = tuple(row[k] for k in load.ROUND)
        for agent, player in zip(row["agents"], row["players"], strict=True):
            lineups[key].append((row["side"], agent, player))
    tracks = defaultdict(dict)
    selected = (
        positions.lazy()
        .filter(pl.col("game_id").is_in(keys["game_id"].unique().to_list()))
        .select(*load.ROUND, "player_id", "round_seconds", "x", "y")
        .join(keys.lazy(), on=load.ROUND)
        .filter(
            pl.col("round_seconds").is_between(pl.col("start"), pl.col("start") + 10),
            pl.col("x").is_finite(),
            pl.col("y").is_finite(),
        )
        .sort("round_seconds")
        .collect(engine="streaming")
    )
    for row in selected.iter_rows(named=True):
        key = tuple(row[k] for k in load.ROUND)
        # Round forward so a sample never appears before it was taken.
        second = min(10, ceil((row["round_seconds"] - row["start"]) * 10) / 10)
        tracks[key, row["start"], row["player_id"]][second] = (round(row["x"]), round(row["y"]))
    for pick in picks:
        players = []
        early = set()
        for side, agent, player in sorted(lineups[pick.key]):
            samples = tracks[pick.key, pick.start, player]
            if samples:
                track = [[t, x, y] for t, (x, y) in samples.items()]
                if track[0][0] <= 2:
                    early.add(player)
                players.append({"agent": agent, "side": side, "track": track})
        if len(early) < 6:
            continue
        b = pick.box
        clip = {
            "map": pick.row["map"],
            "useAt": pick.use_at,
            "players": players,
            **{k: b[k] for k in ("date", "hit", "stood")},
        }
        pair = clips.setdefault(pick.habit, {})
        pair.setdefault(b["match"], {})[str(b["roundNumber"])] = clip
    return doc
