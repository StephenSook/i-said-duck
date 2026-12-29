"""Count everything twice, in Python and in SQL, and stop if one number differs.

`python check_counts.py` prints totals only. If `reference.json` sits in the private folder, the totals
and named cases in it must match too.
"""

import json
import sys
from collections import Counter
from pathlib import Path

import duckdb
import polars as pl

import habits
import load

SQL = Path(__file__).with_name("checks.sql")
COLUMNS = "early_hits, early_rounds, later_hits, later_rounds, other_hits, other_rounds, is_habit, state"


def devices() -> pl.DataFrame:
    return pl.DataFrame(list(load.AGENT_OF.items()), schema=["ability", "agent"], orient="row")


def sql_counts(tables: dict[str, pl.DataFrame], side: str = "defence", radius: float = 3.0, earlier_cut=0):
    """{(team, map, ability): the eight columns} from checks.sql alone."""
    db = duckdb.connect()
    for name, frame in tables.items():
        db.register(name, frame.to_arrow())
    db.register("device", devices().to_arrow())
    db.execute("SET VARIABLE side = ?", ["defender" if side == "defence" else "attacker"])
    db.execute("SET VARIABLE radius = ?", [radius * load.UNITS_PER_METRE])
    db.execute("SET VARIABLE earlier_cut = ?", [earlier_cut])
    db.execute(SQL.read_text())
    rows = db.execute(f"SELECT team_id, map, ability, {COLUMNS} FROM result").fetchall()
    return {r[:3]: r[3:] for r in rows}


def python_counts(cases: list[habits.Case]) -> dict:
    return {
        (c.team_id, c.map, c.ability): (
            c.early.hits, c.early.rounds, c.later.hits, c.later.rounds, c.others.hits, c.others.rounds,
            c.is_habit, c.state,
        )
        for c in cases
    }  # fmt: skip


def differences(a: dict, b: dict) -> int:
    return sum(a.get(k) != b.get(k) for k in a.keys() | b.keys())


def totals(cases: list[habits.Case]) -> dict[str, int]:
    kept = Counter(c.state for c in cases if c.is_habit)
    return {
        "tested": len(cases),
        "habits": sum(kept.values()),
        **{s: kept[s] for s in ("alive", "unclear", "dead")},
    }


def main() -> int:
    casts, rounds, dropped = load.load()
    raw = load.tables()
    faults = 0
    for name, n in sorted(dropped.items()):
        print(f"dropped: {n} {name}")
    kept = casts.filter(~pl.col("in_grid")).height
    print(f"kept: {kept} uses the feed marks out of grid")
    for side, radius, cut in (
        ("defence", 3.0, 0),
        ("defence", 2.0, 0),
        ("defence", 4.0, 0),
        ("defence", 3.0, 1),
        ("attack", 3.0, 0),
    ):
        # Nobody to compare with is allowed only in the side checks, never in the counts we show.
        alone = None if (side, radius, cut) == ("defence", 3.0, 0) else []
        cases = habits.count_cases(casts, rounds, side, radius=radius, earlier_cut=cut, no_others=alone)
        in_sql = sql_counts(raw, side, radius, cut)
        lonely = {k for k, v in in_sql.items() if v[5] == 0}
        wrong = differences(python_counts(cases), {k: v for k, v in in_sql.items() if k not in lonely})
        wrong += len(lonely ^ set(alone or []))
        faults += wrong
        print(
            f"{side}, {radius:.0f} m, cut {cut} earlier: {totals(cases)}, cases that differ in SQL: {wrong}"
        )
    cases = habits.count_cases(casts, rounds)
    close = [c for c in cases if c.ability in load.CLOSE_PLACED]
    print("close-placed only:", totals(close))
    luck = habits.luck_check(habits.luck_units(casts, rounds))
    print("habits that beat luck, by unit:", luck)

    path = load.out_dir() / "reference.json"
    if path.exists():
        want = json.loads(path.read_text())
        got = {"all": totals(cases), "close": totals(close), "luck": luck}
        for part, value in got.items():
            same = value == want[part]
            faults += not same
            print(f"reference, {part}: {'matches' if same else f'DIFFERS, wanted {want[part]}'}")
        named = {(c.team, c.map, c.ability): c for c in cases}
        for team, map_name, ability, early, later, others, state in want["named"]:
            c = named.get((team, map_name, ability))
            mine = c and [[k.hits, k.rounds] for k in (c.early, c.later, c.others)] + [c.state]
            same = mine == [early, later, others, state]
            faults += not same
            print(f"reference, named case: {'matches' if same else 'DIFFERS'}")
    print("all counts agree" if not faults else f"{faults} faults")
    return 1 if faults else 0


if __name__ == "__main__":
    sys.exit(main())
