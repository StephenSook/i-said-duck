"""Ten seconds from each of the first two examples, using living positions in map units."""

from collections import defaultdict
from dataclasses import dataclass
from math import ceil, isfinite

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
            if box["part"] == "early" and box["opponent"].strip():
                first.setdefault(box["hit"], (box, row, second))
        if True not in first:
            continue
        use = first[True][2]
        for box, row, _ in first.values():
            if use + 8 <= row["live_seconds"]:
                yield Example(case.habit_id, case.ability, box, row, use - 2)


def build(picks: list[Example], rounds: pl.DataFrame, positions: pl.DataFrame, *, made_up: bool):
    """Only the public match label and time within the clip leave here. Never fill a gap."""
    clips = {}
    doc = {"madeUp": made_up, "clips": clips}
    if not picks:
        return doc
    keys = pl.DataFrame(
        [p.key for p in picks], schema=rounds.select(load.ROUND).schema, orient="row"
    ).unique()
    lineups = defaultdict(list)
    for row in rounds.join(keys, on=load.ROUND, how="semi").iter_rows(named=True):
        key = tuple(row[k] for k in load.ROUND)
        for agent, player in zip(row["agents"], row["players"], strict=True):
            lineups[key].append((row["side"], agent, player))
    tracks = defaultdict(list)
    selected = positions.join(keys, on=load.ROUND, how="semi").sort("round_seconds")
    for row in selected.iter_rows(named=True):
        key = tuple(row[k] for k in load.ROUND)
        t, x, y = row["round_seconds"], row["x"], row["y"]
        if all(v is not None and isfinite(v) for v in (t, x, y)):
            tracks[key, row["player_id"]].append((t, round(x), round(y)))
    for pick in picks:
        players = []
        for side, agent, player in sorted(lineups[pick.key]):
            # Round forward so a sample never appears before it was taken.
            track = [
                [ceil((t - pick.start) * 10) / 10, x, y]
                for t, x, y in tracks[pick.key, player]
                if pick.start - 2 <= t <= pick.start + 10
            ]
            if track:
                players.append({"agent": agent, "side": side, "track": track})
        if not players:
            continue
        b = pick.box
        clip = {"map": pick.row["map"], "players": players, **{k: b[k] for k in ("date", "hit", "stood")}}
        pair = clips.setdefault(pick.habit, {})
        pair.setdefault(b["match"], {})[str(b["roundNumber"])] = clip
    return doc
