"""The luck check a second time, written apart from the first one.

habits.py and stats.py do it with arrays and scipy. This file counts from the lines in checks.sql, adds up
the chances by hand and does its own correction. It shares no code with them. It stops if one case differs.
It prints totals only.
"""

import sys
from math import exp, fsum, isclose, lgamma, log, log1p

import duckdb
import polars as pl

import habits
import load
import stats
from check_counts import SQL

# A match is a series and its session. "hit" means at least one round of that unit has a use in the spot.
UNITS = """
WITH kept AS (
    SELECT l.*, l.hit_second IS NOT NULL AS hit
    FROM line l JOIN testable t USING (case_team, map, ability)
    WHERE t.usual_second <= 40 OR l.live_us / 1e6 >= t.usual_second
), by_team AS (
    SELECT case_team, map, ability, part, team_id, series_id, session, bool_or(hit) AS hit
    FROM kept WHERE part <> 'later' GROUP BY ALL
), by_match AS (
    SELECT case_team, map, ability, part, series_id, session, bool_or(hit) AS hit FROM by_team GROUP BY ALL
), every AS (
    SELECT 'round' AS unit, case_team, map, ability, part, hit FROM kept WHERE part <> 'later'
    UNION ALL SELECT 'team in each match', case_team, map, ability, part, hit FROM by_team
    UNION ALL SELECT 'match', case_team, map, ability, part, hit FROM by_match
)
SELECT unit, case_team, e.map, e.ability, r.is_habit,
       count(*) FILTER (part = 'early' AND hit), count(*) FILTER (part = 'early'),
       count(*) FILTER (part = 'others' AND hit), count(*) FILTER (part = 'others')
FROM every e JOIN result r ON r.team_id = e.case_team AND r.map = e.map AND r.ability = e.ability
GROUP BY ALL
"""


def chance(hits: int, tried: int, other_hits: int, other_tried: int) -> float:
    """This many hits or more, if each try hits as often as it does for the others."""
    if hits == 0 or other_hits == other_tried:
        return 1.0
    if other_hits == 0:
        return 0.0
    yes, no = log(other_hits / other_tried), log1p(-other_hits / other_tried)
    whole = lgamma(tried + 1)
    return fsum(
        exp(whole - lgamma(k + 1) - lgamma(tried - k + 1) + k * yes + (tried - k) * no)
        for k in range(hits, tried + 1)
    )


def passing(chances: dict, share_false: float = 0.05) -> set:
    """Walk down from the largest chance. The first one under its own line passes, and so do all below it."""
    line = sorted(chances.items(), key=lambda kv: kv[1], reverse=True)
    n = len(line)
    for i, (_, p) in enumerate(line):
        if p * n <= share_false * (n - i):
            return {key for key, _ in line[i:]}
    return set()


def again(tables: dict[str, pl.DataFrame], side: str = "defence") -> dict[str, dict]:
    """For each way of counting: {case: (its four counts, its chance, is it a habit, does it beat luck)}."""
    db = duckdb.connect()
    db.execute("SET memory_limit = '4GB'")
    for name, frame in tables.items():
        db.register(name, frame.to_arrow())
    pairs = pl.DataFrame(list(load.AGENT_OF.items()), schema=["ability", "agent"], orient="row")
    db.register("device", pairs.to_arrow())
    for name, value in (("side", "defender" if side == "defence" else "attacker"),
                        ("radius", habits.RADIUS * load.UNITS_PER_METRE), ("earlier_cut", 0)):  # fmt: skip
        db.execute(f"SET VARIABLE {name} = ?", [value])
    db.execute(SQL.read_text())
    out: dict[str, dict] = {}
    for unit, *case, is_habit, a, b, c, d in db.execute(UNITS).fetchall():
        out.setdefault(unit, {})[tuple(case)] = ((a, b, c, d), chance(a, b, c, d), is_habit)
    for unit, cases in out.items():
        good = passing({k: v[1] for k, v in cases.items()})
        out[unit] = {k: (*v, k in good) for k, v in cases.items()}
    return out


def first(casts, rounds, side: str = "defence") -> dict[str, dict]:
    """The first script's answers, in the same shape."""
    units = habits.luck_units(casts, rounds, side)
    keys = [(c.team_id, c.map, c.ability) for c in habits.count_cases(casts, rounds, side)]
    out = {}
    for unit in ("round", "team in each match", "match") if units else ():
        counts = [tuple(int(n) for n in u[unit]) for u in units]
        p = stats.luck(*zip(*counts, strict=True))
        good = stats.beats_luck(p)
        out[unit] = {k: (n, float(q), u["habit"], bool(g))
                     for k, n, q, u, g in zip(keys, counts, p, units, good, strict=True)}  # fmt: skip
    return out


def gaps(a: dict, b: dict) -> list[tuple]:
    """Every case where the two scripts do not say the same: other counts, chance, habit or answer."""
    out = []
    for unit in a.keys() | b.keys():
        one, two = a.get(unit, {}), b.get(unit, {})
        for key in one.keys() | two.keys():
            x, y = one.get(key), two.get(key)
            same = x and y and (x[0], *x[2:]) == (y[0], *y[2:]) and isclose(x[1], y[1], abs_tol=1e-300)
            if not same:
                out.append((unit, key))
    return out


def main() -> int:
    casts, rounds, _ = load.load()
    faults = 0
    for side in ("defence", "attack"):
        a, b = first(casts, rounds, side), again(load.tables(), side)
        wrong = gaps(a, b)
        faults += len(wrong)
        for unit in a:
            passed = [sum(v[2] and v[3] for v in found[unit].values()) for found in (a, b)]
            print(
                f"{side}, by {unit}: {passed[0]} and {passed[1]} habits beat luck, {len(b[unit])} cases tried"
            )
        print(f"{side}: {len(wrong)} cases differ")
    return 1 if faults else 0


if __name__ == "__main__":
    sys.exit(main())
