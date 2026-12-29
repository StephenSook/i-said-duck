"""Compare seeded seasons or a local folder. No case values leave this process."""

import sys
import warnings
from collections import Counter
from pathlib import Path

import polars as pl

import answers
import habits
import load
import made_up
import questions
import stands
import stats
import weapons

from . import questions as independent
from .__main__ import read, sample_tables
from .count import Season


def first(casts, rounds, plants):
    result = {}
    for side, role in (("defence", "defender"), ("attack", "attacker")):
        cases = habits.count_cases(casts, rounds, side)
        units = habits.luck_units(casts, rounds, side)
        if not cases:
            continue
        checks = questions.recounts(habits.Table(casts, rounds, side), cases)
        tests = {}
        for name in ("round", "team in each match", "match"):
            tests[name] = stats.beats_luck(stats.luck(*zip(*(u[name] for u in units), strict=True)))
        found = habits.find_habits(casts, rounds, side)
        steady = habits.steadiness(casts, rounds, side) if found else {}
        responses = answers.find_answers(found, casts, rounds, plants)
        for j, c in enumerate(cases):
            item = {"center": (c.x, c.y), "habit": c.is_habit, "state": c.state if c.is_habit else None}
            for name in ("early", "later", "others"):
                count = getattr(c, name)
                item[name] = (count.hits, count.rounds)
            for name, values in tests.items():
                item[name] = bool(values[j])
            if c.is_habit:
                h = next(
                    v for v in found if (v["team"], v["map"], v["ability"]) == (c.team, c.map, c.ability)
                )
                item["questions"] = checks[c.habit_id]
                item["range"] = tuple(h["range"])
                item["changed"] = h["roster"] == "changed"
                item["thin"] = h["thin"]
                item["steady"] = {
                    label: (
                        line["state"],
                        *(tuple(line[k]) for k in ("early", "later", "others") if k in line),
                    )
                    for label, line in steady[c.key].items()
                }
                item["answers"] = {
                    (a["agent"], a["ability"], a["window"]): (
                        a["count"]["hits"],
                        a["count"]["rounds"],
                        a["teams"],
                    )
                    for a in responses
                    if a["habitId"] == h["id"]
                }
            result[c.team_id, c.map, role, c.ability] = item
    return result


def compare(sample):
    own = Season(sample_tables(sample))
    casts, rounds = sample.loaded()
    empty = casts.head(0)
    reference = first(casts, rounds, empty)
    return differences(own, reference, casts, rounds, sample.tables()["player_round"], sample.positions())


def differences(own, ref, casts, rounds, players, positions):
    cases = own.cases()
    diff = Counter()
    ours, theirs = {}, {}
    for side, role in (("defence", "defender"), ("attack", "attacker")):
        for rows, dest in (
            (questions.picks(habits.Table(casts, rounds, side)), ours),
            (own.picks(role), theirs),
        ):
            for key, row in rows.items():
                if "pick" in row:
                    device, *spots = row["pick"]
                    row["pick"] = device, [tuple(round(x, 8) for x in p) for p in spots]
                dest[side, key] = row
    if ours != theirs or questions.summary(ours.values()) != independent.summary(theirs.values()):
        diff["picks"] += 1
    held = weapons._holders(players, rounds)
    by = ["team_id", "map", "side"]
    played = dict(rounds.group_by(by))
    roles = {"defence": "defender", "attack": "attacker"}
    changes = {
        (t, m, roles[side], "operator"): weapons.change(group, played[t, m, side])
        for (t, m, side), group in held.filter(pl.col("weapon") == "operator").group_by(by)
    }
    if changes != own.changes:
        diff["holder change"] += 1
    keys = cases.keys() | ref.keys()
    unequal = 0
    for key in keys:
        if key not in cases or key not in ref:
            diff["missing"] += 1
            unequal += 1
            continue
        case = cases[key]
        for name, q in zip(("round", "team in each match", "match"), case["q"], strict=True):
            case[name] = q <= 0.05
        case["center"] = tuple(round(x, 8) for x in case["center"])
        target = ref[key]
        target["center"] = tuple(round(x, 8) for x in target["center"])
        if case["habit"]:
            case["range"] = tuple(round(x, 3) for x in case["range"])
        errors = [name for name, v in target.items() if case.get(name) != v]
        unequal += bool(errors)
        diff.update(errors)
    if held.height != sum(g["held"] for g in own.weapons.values()):
        diff["weapon"] += 1
    primary, secondary = stands.search(casts, rounds, positions), own.stands()
    checked = primary.keys() | secondary.keys()
    for key in checked:
        if primary.get(key) != secondary.get(key):
            unequal += 1
            diff["stands"] += 1
    total = len(keys) + len(checked)
    return total, total - unequal, diff


def run(n):
    totals = Counter()
    smallest = {}
    all_cases = equal = 0
    for seed in range(n):
        sample = made_up.from_plan(made_up.plan_season(seed))
        count, same, diff = compare(sample)
        all_cases += count
        equal += same
        totals.update(diff)
        for kind in diff:
            size = len(sample.rows["rounds"]), seed
            smallest[kind] = min(size, smallest.get(kind, size))
    print("madeUp: true")
    print({"seasons": n, "cases": all_cases, "equal": equal})
    for kind in sorted(totals):
        print(kind, totals[kind], "minimum rounds and seed", *smallest[kind])
    return int(bool(totals) or not all_cases)


def verify(folder):
    if (folder / "season.json").is_file():
        count, equal, diff = compare(made_up.read_season(folder))
        print("madeUp: true")
    else:
        tables = read(folder)
        own = Season(tables)
        raw = load.tables(folder)
        rounds, _ = load.team_rounds(raw)
        bounds = {k: load.Bounds(**box) for k, box in tables.get("bounds", {}).items()}
        if not bounds:
            bounds = dict.fromkeys(raw["maps"]["map"].unique(), made_up.BOX)
        casts, _ = load.good_casts(raw, rounds, bounds)
        plants = pl.read_parquet(folder / "plants.parquet") if "plants" in tables else casts.head(0)
        reference = first(casts, rounds, plants)
        positions = pl.DataFrame()
        for name in ("positions_map", "alive", "positions", "positions_alive"):
            path = folder / (name + ".parquet")
            if not path.exists():
                path = folder / name
            if path.exists():
                positions = pl.read_parquet(path)
                if "second" not in positions:
                    positions = positions.rename({"round_seconds": "second"})
                if "alive" in positions:
                    positions = positions.filter(pl.col("alive"))
                positions = positions.filter(pl.col("second").is_between(0, 2))
                if name != "positions_map":
                    maps = raw["maps"].select(*load.GAME, "map")
                    positions = load.with_map_units(positions.join(maps, on=load.GAME), bounds)
                break
        count, equal, diff = differences(own, reference, casts, rounds, raw["player_round"], positions)
    print({"cases": count, "equal": equal, **diff})
    return int(bool(diff) or not count)


def main(args):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            if len(args) == 2 and args[0] == "--folder":
                return verify(Path(args[1]))
            if len(args) > 1:
                raise ValueError
            return run(int(args[0]) if args else 200)
    except Exception:
        print({"completed": 0})
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
