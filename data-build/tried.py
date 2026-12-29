"""What we looked for and did not find, so an empty map never has to guess why it is empty.

`look` gives one row for each team, map, side and ability, habit or not. `used` counts rounds with any
use of the ability, out of the rounds where the team had that agent. Two uses in a round are one round.

An ability is "not recorded" when nobody at all used it while its agent played 40 rounds or more. Those
get no row, because "they never did this" would be false.
"""

import polars as pl

import answers
import habits as rule
import load

ENOUGH = rule.MIN_EARLY_ROUNDS + rule.MIN_LATER_ROUNDS


def _abilities(casts: pl.DataFrame, played: dict[str, int]) -> list[dict]:
    """Every ability we know for the agents who played, in the order the page shows them."""
    seen = {(a, w) for a, w in casts.select("ability", "agent").unique().iter_rows() if a in answers.KIND_OF}
    known = seen | {(a, w) for a, w in load.AGENT_OF.items() if w in played}
    kinds = list(answers.KINDS)
    order = sorted(known, key=lambda k: (kinds.index(answers.KIND_OF[k[0]]), k[1], k[0]))
    return [{
        "ability": ability, "agent": agent, "kind": answers.KIND_OF[ability],
        "placed": ability in load.CLOSE_PLACED,
        "recorded": (ability, agent) in seen or played.get(agent, 0) < ENOUGH,
    } for ability, agent in order]  # fmt: skip


def look(
    casts: pl.DataFrame, rounds: pl.DataFrame, *, short=None, stands=()
) -> tuple[list[dict], list[dict]]:
    """Every row of `Tried` and every `AbilityInfo`, in the shapes of web/src/habits/data.ts."""
    fielded = rounds.select(*load.ROUND, "team_id", "team", "map", "side", "match_start", agent="agents")
    fielded = fielded.explode("agent").unique(maintain_order=True)
    played = dict(fielded.group_by("agent").len().iter_rows())
    abilities = _abilities(casts, played)
    tested = {
        (c.team_id, c.map, side, c.ability): c
        for side in ("defence", "attack")
        for c in rule.count_cases(casts, rounds, side, no_others=[])
    }
    used = {
        key: n
        for *key_, n in casts.unique([*load.ROUND, "team_id", "ability"])
        .group_by("team_id", "map", "side", "ability").len().iter_rows()
        for key in [tuple(key_)]
    }  # fmt: skip
    out = []
    groups = fielded.group_by("team_id", "map", "side", "agent")
    for (team_id, map_name, side, agent), g in sorted(groups, key=lambda kv: kv[0]):
        days = g["match_start"].dt.date()
        team = g.sort("match_start")["team"][-1]
        games = (
            g.group_by(load.MATCH).agg(pl.len(), pl.col("match_start").min()).sort("match_start", *load.MATCH)
        )
        later = max(1, games.height // 3)
        few = (
            games.height < rule.MIN_MATCHES
            or games["len"][:-later].sum() < rule.MIN_EARLY_ROUNDS
            or games["len"][-later:].sum() < rule.MIN_LATER_ROUNDS
        )
        for a in abilities:
            if a["agent"] != agent or not a["recorded"]:
                continue
            key = (team_id, map_name, side, a["ability"])
            count = {"hits": used.get(key, 0), "rounds": g.height, "series": games.height,
                     "from": str(days.min()), "to": str(days.max())}  # fmt: skip
            if short is not None and count["hits"] and a["ability"] in load.AGENT_OF:
                # A late setup can lose more rounds after the initial split.
                case = tested.get(key)
                if few or (case and not rule._enough(case.early, case.later)):
                    short[team] += 1
            out.append({
                "team": team, "map": map_name, "side": side, "agent": agent,
                "ability": a["ability"], "used": count, "tested": key in tested or key in stands,
            })  # fmt: skip
    return out, abilities
