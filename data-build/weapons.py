"""Where a team holds the Operator or the Odin. No names: "their main Operator player" is only a count.

`held`     rounds the team started with the weapon, out of all rounds played on that side.
`kept`     the same player had it last round and lived. Everything else is `bought`, and that includes a
           weapon handed over or picked up, because the data does not tell those apart.
`early`    rounds where the holder went more than 5 metres between second 0 and 20. `late` is 20 to 40.
`forward`  the holder moved, and ended at least 3 metres nearer to where the enemy started. `back` is the
           same the other way. A sideways move is neither.
"""

from collections import Counter

import polars as pl

import habits
import levels
import load

WEAPONS = {"operator": "Operator", "odin": "Odin"}
MOVED, NEARER = 5.0, 3.0
MIN_HELD, MIN_MATCHES, MIN_CELL = 5, 2, 2
LAST_SECOND = 40


def main_player(holders: list[str]) -> dict[str, int]:
    most = Counter(holders).most_common(1)[0][1]
    return {"mainPlayerRounds": most, "someoneElseRounds": len(holders) - most}


def change(held, base):
    """Count later rounds away from the early leader. Ties do not identify a leader."""
    order = base.select("match_start", *load.MATCH).unique().sort("match_start", *load.MATCH).rows()
    last = {m[1:] for m in habits.later_matches(order)}
    early, later = Counter(), Counter()
    dates = []
    for series, session, start, player in held.select(*load.MATCH, "match_start", "player_id").iter_rows():
        if (series, session) in last:
            later[player] += 1
            dates.append(start.date())
        else:
            early[player] += 1

    def leader(counts):
        top = counts.most_common(2)
        if top and (len(top) == 1 or top[0][1] > top[1][1]):
            return top[0][0]
        return None

    first, now = leader(early), leader(later)
    if first is None or not dates:
        return None
    return {
        "hits": len(dates) - later[first],
        "rounds": len(dates),
        "changed": None if now is None else first != now,
        "from": str(min(dates)),
        "to": str(max(dates)),
    }


def _holders(player_round: pl.DataFrame, rounds: pl.DataFrame) -> pl.DataFrame:
    """One holder for each round with the weapon: the one who has it most often for that team and map."""
    # Nothing carries over the side swap, and every extra round starts afresh.
    number = pl.col("round_number")
    half = pl.when(number > 24).then(number).otherwise(number > 12)
    p = player_round.with_columns(half=half.cast(pl.Int32)).sort(*load.ROUND)
    last = p.select(
        *load.GAME, "player_id", "half", had="weapon", lived="alive",
        round_number=(number + 1).cast(pl.Int32),
    )  # fmt: skip
    keys = rounds.select(*load.ROUND, "team_id", "team", "opponent_id", "map", "side", "match_start")
    # build_all already matched each player to keys. A missing previous weapon leaves the holder in.
    held = (
        p.filter(pl.col("weapon").is_in(list(WEAPONS)))
        .drop("side")
        .join(last, on=[*load.ROUND, "player_id", "half"], how="left")
        .with_columns(kept=((pl.col("had") == pl.col("weapon")) & pl.col("lived")).fill_null(False))
        .join(keys, on=[*load.ROUND, "team_id"], how="inner")
    )
    often = pl.len().over("team_id", "map", "side", "weapon", "player_id").alias("often")
    return (
        held.with_columns(often)
        .sort("often", "player_id", descending=[True, False])
        .unique([*load.ROUND, "team_id", "weapon"], keep="first", maintain_order=True)
    )


def _walks(held: pl.DataFrame, positions: pl.DataFrame) -> pl.DataFrame:
    """For each holder and round: where they were at 0, 20 and 40, and how that sits to the enemy start."""
    who = [*load.ROUND, "player_id"]
    # These time windows pick points for a walk. A missing point leaves a blank, never a lost holder.
    seen = positions.filter(pl.col("second") <= LAST_SECOND).sort("second")
    mine = seen.join(held.select(*who, "weapon", "opponent_id"), on=who, how="inner", maintain_order="left")
    spots = mine.group_by(*who, "weapon").agg(
        pl.col("second").filter(pl.col("second") <= 20).n_unique().alias("early_points"),
        *(pl.col(c).filter(pl.col("second") <= 2).first().alias(f"{c}0") for c in "xy"),
        *(pl.col(c).filter(pl.col("second") <= 20).last().alias(f"{c}20") for c in "xy"),
        *(pl.col(c).filter(pl.col("second") > 20).last().alias(f"{c}40") for c in "xy"),
        *(pl.col(c).last().alias(f"{c}_last") for c in "xy"),
    )
    return spots


def _far(a: str, b: str) -> pl.Expr:
    return ((pl.col(f"x{a}") - pl.col(f"x{b}")) ** 2 + (pl.col(f"y{a}") - pl.col(f"y{b}")) ** 2).sqrt()


def _cells(visits: pl.DataFrame, map_name: str, ground: levels.Ground | None) -> list[dict]:
    counts = (
        visits.select(*load.ROUND, pl.col("x").round().cast(pl.Int32), pl.col("y").round().cast(pl.Int32))
        .unique()
        .group_by("x", "y")
        .agg(pl.len().alias("count"))
        .filter(pl.col("count") >= MIN_CELL)
        .sort("x", "y")
    )
    return [
        {"x": x, "y": y, "level": ground.at(map_name, x, y)[0] if ground else 0, "count": n}
        for x, y, n in counts.rows()
    ]


def find_views(
    player_round: pl.DataFrame, rounds: pl.DataFrame, positions: pl.DataFrame,
    ground: levels.Ground | None = None, extras: list | None = None,
) -> list[dict]:  # fmt: skip
    """One extra row of holder counts and time windows per WeaponView, in the same order.
    Two teams can share a name, so a name is no key."""
    held = _holders(player_round, rounds)
    who = [*load.ROUND, "player_id"]
    # build_all matched positions to players. Both left joins below keep holders even without a start.
    starts = (
        positions.filter(pl.col("second") <= 2)
        .join(player_round.select(*who, pl.col("team_id").alias("opponent_id")), on=who, how="inner")
        .group_by(*load.ROUND, "opponent_id")
        .agg(pl.col("x").mean().alias("x_enemy"), pl.col("y").mean().alias("y_enemy"))
    )
    walks = _walks(held, positions)
    all_ = held.join(walks, on=[*who, "weapon"], how="left").join(
        starts, on=[*load.ROUND, "opponent_id"], how="left"
    )
    nearer = _far("0", "_enemy") - _far("_last", "_enemy")
    all_ = all_.with_columns(
        early=_far("0", "20") > MOVED,
        late=_far("20", "40") > MOVED,
    ).with_columns(
        moved=(pl.col("early") | pl.col("late")).fill_null(False),
    )
    # A measured move is enough even when the other part is missing.
    incomplete = pl.col("early").is_null() | pl.col("late").is_null() | (pl.col("early_points") < 2)
    all_ = all_.with_columns(
        missing=~pl.col("moved") & incomplete,
        forward=(pl.col("moved") & (nearer >= NEARER)).fill_null(False),
        back=(pl.col("moved") & (nearer <= -NEARER)).fill_null(False),
    )
    # Only the map uses these visits and the minimum cell count. The base still includes every team round.
    stood = positions.filter(pl.col("second") <= LAST_SECOND).join(
        held.select(*who, "weapon", "team_id", "side"), on=who, how="inner"
    )
    out = []
    by = ["team_id", "map", "side"]
    played = dict(rounds.group_by(by))
    for (team_id, map_name, side, weapon), g in sorted(all_.group_by(*by, "weapon"), key=lambda kv: kv[0]):
        base = played[team_id, map_name, side]
        if g.height < MIN_HELD or g.unique(load.MATCH).height < MIN_MATCHES:
            continue
        here = stood.filter(
            (pl.col("team_id") == team_id) & (pl.col("map") == map_name) & (pl.col("side") == side)
            & (pl.col("weapon") == weapon)
        )  # fmt: skip
        days = base["match_start"].dt.date()
        agents = g.group_by("agent").len().sort(["len", "agent"], descending=[True, False])
        total = {c: int(g[c].sum()) for c in ("kept", "moved", "forward", "back", "early", "late")}
        out.append({
            "team": base.sort("match_start")["team"][-1], "map": map_name, "side": side,
            "weapon": WEAPONS[weapon],
            "held": {"hits": g.height, "rounds": base.height, "series": base.unique(load.MATCH).height,
                     "from": str(days.min()), "to": str(days.max())},
            "bought": g.height - total["kept"], **total,
            "agents": [{"agent": a, "rounds": n} for a, n in agents.rows()],
            "cells": _cells(here, map_name, ground),
        })  # fmt: skip
        if extras is not None:
            label = {k: out[-1][k] for k in ("team", "map", "side", "weapon")}
            label["missingMovement"] = int(g["missing"].sum())
            label["change"] = change(g, base)
            label["windows"] = {
                "map": map_name,  # The upload checks points against their enclosing map.
                "minCell": MIN_CELL,
                "s0to20": _cells(here.filter(pl.col("second").is_between(0, 20)), map_name, ground),
                "s20to40": _cells(here.filter(pl.col("second") > 20), map_name, ground),
            }
            extras.append(label | main_player(g["player_id"].to_list()))
    return out
