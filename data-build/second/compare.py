"""Compare made-up seasons only. No case values leave this process."""

import sys
from collections import Counter
from functools import lru_cache

import polars as pl

import answers
import habits
import made_up
import stats
import weapons

from .count import Season


def first(sample):
    casts, rounds = sample.loaded()
    empty = casts.head(0)
    result = {}
    for side, role in (("defence", "defender"), ("attack", "attacker")):
        cases = habits.count_cases(casts, rounds, side)
        units = habits.luck_units(casts, rounds, side)
        tests = {}
        for name in ("round", "team in each match", "match"):
            tests[name] = stats.beats_luck(stats.luck(*zip(*(u[name] for u in units), strict=True)))
        found = habits.find_habits(casts, rounds, side)
        steady = habits.steadiness(casts, rounds, side) if found else {}
        responses = answers.find_answers(found, casts, rounds, empty)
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
                item["range"] = tuple(h["range"])
                item["changed"] = h["roster"] == "changed"
                item["thin"] = h["thin"]
                item["steady"] = (
                    not h["thin"],
                    *(
                        v["state"] in ("alive", "dead", "unclear")
                        for k, v in steady[c.key].items()
                        if k != "3 m"
                    ),
                )
                item["answers"] = {
                    (a["agent"], a["ability"]): (a["count"]["hits"], a["count"]["rounds"], a["teams"])
                    for a in responses
                    if a["habitId"] == h["id"]
                }
            result[c.team_id, c.map, role, c.ability] = item
    positions = empty.with_columns(second=pl.lit(0)).head(0)
    views = weapons.find_views(sample.tables()["player_round"], rounds, positions)
    return result, sum(v["held"]["hits"] for v in views)


def compare(sample):
    own = Season(sample.rows)
    cases = own.cases()
    ref, held = first(sample)
    diff = Counter()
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
    if held != sum(n for k, n in own.weapons.items() if len(k) == 3):
        diff["weapon"] += 1
    return len(keys), len(keys) - unequal, diff


def run(n):
    # Cache repeated peer histograms without changing the reference fit.
    fit = stats.fit_prior
    cached = lru_cache(maxsize=8192)(fit)
    stats.fit_prior = lambda h, r: cached(tuple(h), tuple(r))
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


if __name__ == "__main__":
    sys.exit(run(int(sys.argv[1]) if sys.argv[1:] else 200))
