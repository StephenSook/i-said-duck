"""Repeated player positions. Never add these uses to the device tests or practice list."""

import numpy as np
import polars as pl

import answers
import habits
import load
from next_spots import events, point

ABILITIES = [a for a, kind in answers.KIND_OF.items() if kind != "device"]
SIDES = ("attack", "defence")


def candidates(casts, rounds, positions):
    team = [*load.ROUND, "team_id"]
    players = rounds.select(*team, "live_seconds", player_id="players", agent="agents").explode(
        "player_id", "agent"
    )
    uses = (
        casts.filter(pl.col("ability").is_in(ABILITIES))
        .join(players, on=[*team, "player_id", "agent"], maintain_order="left")
        .filter(pl.col("round_seconds") <= pl.col("live_seconds"))
    )
    if positions.is_empty() or uses.is_empty():
        return uses
    player = [*load.ROUND, "player_id"]
    starts = (
        positions.filter(pl.col("second").is_between(0, 2))
        .sort("second", maintain_order=True)
        .unique(player, keep="first")
        .join(players.select(*team, "player_id").unique(), on=player)
        .select(*team, start_x="x", start_y="y")
    )
    uses = uses.with_row_index("use")
    distance2 = (pl.col("x") - pl.col("start_x")) ** 2 + (pl.col("y") - pl.col("start_y")) ** 2
    shared = (
        uses.select(*team, "use", "x", "y")
        .join(starts, on=team)
        .filter(distance2 <= habits.RADIUS**2 + habits.EDGE)
        .group_by("use")
        .len()
        .filter(pl.col("len") >= 3)
    )
    return uses.join(shared, on="use", how="anti", maintain_order="left")


def search(casts, rounds, positions, *, check_rosters=False, bases=None):
    uses = candidates(casts, rounds, positions)
    pairs = uses.select("ability", "agent").unique().rows()
    agents = dict(sorted(pairs))
    if len(agents) != len(pairs):
        raise ValueError("Two agents share a standing ability.")
    out = {}
    for side in SIDES:
        table = habits.Table(uses, rounds, side, agents)
        cases = habits._cases(table, no_others=[])
        passed = habits.passes(habits.units_for(table, cases), "match")
        checks = habits.recount(table) if any(c.is_habit for c in cases) else {}
        for c, ok in zip(cases, passed, strict=True):
            row = out[c.key] = {
                "habit": c.is_habit, "agent": c.agent, "team": c.team, "map": c.map, "side": side,
                "ability": c.ability, "at": point((c.x, c.y)), "moreThanChance": bool(ok),
                "early": c.early.out(), "later": c.later.out(), "others": c.others.out(),
            }  # fmt: skip
            if c.is_habit:
                if check_rosters:
                    row["oneTeam"] = habits.roster(table, c)["oneTeam"]
                again = checks[c.key]
                base = c.rows["base"]
                if bases is not None:
                    bases[c.key] = base
                row.update(
                    state=c.state,
                    small=again["2 m"]["state"],
                    large=again["4 m"]["state"],
                    earlier=again["cut one match earlier"]["state"],
                    events=events(table, np.concatenate([base["early"], base["later"]])),
                )
    return out


def export(cases):
    return {
        "standTries": {s: sum(row["side"] == s for row in cases.values()) for s in SIDES},
        "stands": [{k: v for k, v in row.items() if k != "habit"} for row in cases.values() if row["habit"]],
    }
