"""Build every file the page needs, into the private folder. Prints totals only.

Order: replay.py, replay.py alive, check_counts.py, speed.py, floor.py, build_all.py, scenes.py.
"""

import json
import sys
from collections import Counter
from hashlib import sha256

import polars as pl

import answers
import check_counts
import clips
import fit
import habits
import landing
import levels
import load
import made_up
import next_spots
import questions
import shuffle
import stale
import stands
import tried as search
import weapons

PAGE_FILES = (
    "bounds",
    "habits-defence",
    "habits-attack",
    "answers",
    "weapons",
    "weapons-main-player",
    "tried",
)


def is_sample(raw) -> bool:
    """Only an exact copy of the generator's tables qualifies for the test switch."""
    ids = raw["series"]["series_id"]
    if ids.dtype != pl.String or not ids.str.starts_with("made-up-").all():
        return False
    expected = made_up.from_plan(made_up.plan_season()).tables()
    if "damage" not in raw:
        del expected["damage"]
    return all(raw[k].equals(v) for k, v in expected.items())


def checks(casts, rounds, side: str, found: list[dict]) -> list[dict]:
    """What a person must read before a habit is used: does it hold when we count it another way?"""
    table = habits.Table(casts, rounds, side)
    cases = {c.key: c for c in habits.count_cases(casts, rounds, side) if c.is_habit}
    steady = habits.steadiness(casts, rounds, side)
    ids = {(h["team"], h["map"], h["ability"]): h["id"] for h in found}
    out = []
    for key, case in cases.items():
        states = {name: line["state"] for name, line in steady[key].items()}
        out.append({
            "habitId": ids[case.team, case.map, case.ability], "again": steady[key],
            "sameAnswerEachWay": len(set(states.values())) == 1, "roster": habits.roster(table, case),
        })  # fmt: skip
    return out


def opponents(rounds):
    return rounds.select("team", "opponent").unique().sort("team", "opponent").rows()


def last_matches(rounds, cases, starts=None):
    """Use both sides before filtering by agent. Keep the event for the page's permission check.

    starts says when each team last played each map. A newer match without a line-up leaves the habit out.
    """
    key = ["team_id", "map"]
    start = pl.col("match_start")
    latest = (
        rounds.filter(start.is_not_null().all().over(key) & (start == start.max().over(key)))
        .select(*key, "match_start", "event", pl.col("agents").list.sort())
        .unique()
        .unique(subset=key, keep="none")  # Conflicting lineups at the newest start are unknown.
    )
    lineups = {}
    for team, board, time, event, agents in latest.iter_rows():
        if starts is not None and starts.get((team, board)) != time:
            continue
        if agents and len(agents) == len(set(agents)) == 5 and all(agents):
            lineups[team, board] = time.date().isoformat(), event, agents
    out = {}
    for case in cases:
        if case.is_habit and (case.team_id, case.map) in lineups:
            date, event, agents = lineups[case.team_id, case.map]
            out[case.habit_id] = {"date": date, "agentPlayed": case.agent in agents, "event": event}
    return out


def held_back(cases):
    """The later matches that fit.py scores: how many defence cases, and their dates."""
    later = [c.later for c in cases]
    return {
        "cases": len(later),
        "from": str(min((c.start for c in later), default="")),
        "to": str(max((c.end for c in later), default="")),
    }


def evidence(casts, rounds, found, comparisons, dropped, by_side):
    common, flags, shuffled, spots, fresh = [], {}, [], {}, []
    picks = []
    for side, (cases, seen, match_passes) in by_side.items():
        table = habits.Table(casts, rounds, side)
        picks.extend(questions.picks(table, include_events=True).values())
        harder = questions.recounts(table, cases)
        spots |= next_spots.follow(table, cases)
        fresh.extend(next_spots.new_spots(table))
        for case in cases:
            names = next_spots.events(table, case.rows["base"]["early"])
            common.extend({**row, "events": names} for row in habits.common([case]))
        passed = {c.habit_id: bool(ok) for c, ok in zip(cases, match_passes, strict=True) if c.is_habit}
        for row in seen:
            again = row["again"]
            key = row["habitId"]
            flags[key] = {
                **harder[key],
                "moreThanChance": passed[key],
                "small": again["2 m"]["state"],
                "large": again["4 m"]["state"],
                "earlier": again["cut one match earlier"]["state"],
            }
            for size, field in (("2 m", "smallLater"), ("4 m", "largeLater")):
                if "laterCount" in again[size]:
                    flags[key][field] = again[size]["laterCount"]
        result = shuffle.search(casts, rounds, side)
        if result["observed"] != len(seen):
            raise ValueError("The shuffle search disagrees with the original count.")
        shuffled.append(result)
    draws = {
        unit: [sum(pair) for pair in zip(*(r[unit] for r in shuffled), strict=True)]
        for unit in ("round", "match")
    }
    comparisons.sort(key=lambda a: (a["habitId"], a["agent"], a["ability"], a["window"]))
    common.sort(key=lambda a: (-a["early"]["hits"] / a["early"]["rounds"], -a["early"]["hits"]))
    return {
        "checks": flags,
        "picks": questions.summary(picks),
        "common": common,
        "stale": stale.follow(found),
        "comparisons": comparisons,
        # A dead player holds no place, so nothing was left out there. The totals still have the count.
        "dropped": {why: n for why, n in dropped.items() if why != "positions while dead"},
        "shuffle": {"observed": len(found), **draws},
        "next": spots,
        "newSpots": fresh,
    }


def weapon_rows(raw, rounds, rows, dropped):
    # A dropped round must not supply a previous weapon or an enemy start.
    all_players = raw["player_round"]
    players = all_players.join(rounds, on=[*load.ROUND, "team_id"], how="semi")
    missing = all_players.height - players.height
    dropped["player rounds without a kept team round"] = missing
    load.balance(rows, "player rounds", all_players.height, players.height, missing)

    mapped = load.positions()
    total = mapped.select(pl.len()).collect().item()
    # Pre-mapped samples start here. For a replay, check the cache against its source by game.
    alive = load.out_dir() / "alive.parquet"
    before, no_map, dead = total, 0, 0
    if alive.exists():
        games = pl.scan_parquet(alive).group_by(load.GAME).len().collect()
        before = games["len"].sum()
        no_map = games.join(raw["maps"], on=load.GAME, how="anti")["len"].sum()
        replay = load.out_dir() / "replay.json"
        if replay.exists() and (counts := json.loads(replay.read_text()).get("alive")):
            if counts["ours"] != before or counts["all positions"] < before:
                raise ValueError("Replay totals do not match the positions of living players.")
            dead = counts["all positions"] - before
            before = counts["all positions"]
    dropped["positions while dead"] = dead
    positions = mapped.join(players.lazy(), on=[*load.ROUND, "player_id"], how="semi")
    kept = positions.select(pl.len()).collect(engine="streaming").item()
    missing = total - kept
    dropped["positions with no map"] = no_map
    dropped["positions without a kept player round"] = missing
    load.balance(rows, "positions", before, kept, dead + no_map + missing)
    return players, positions


def main() -> int:
    out, floors = load.out_dir(), levels.read(load.out_dir())
    raw = load.tables()
    rows = {}
    casts, rounds, dropped = load.load(raw, rows=rows)
    sample = is_sample(raw)
    score_print = None if sample else fit.same_score(casts, rounds, out)  # before the first file is written
    throws = {} if "damage" in raw else None
    if throws is not None:
        casts = casts.with_row_index("cast")
    players, positions = weapon_rows(raw, rounds, rows, dropped)
    all_plants = pl.read_parquet(load.data_dir() / "plants.parquet")
    attacks = rounds.filter(pl.col("side") == "attack")  # Only attackers can plant.
    plants = all_plants.join(attacks, on=load.ROUND, how="semi")
    missing = all_plants.height - plants.height
    dropped["plants without a kept attack round"] = missing
    load.balance(rows, "plants", all_plants.height, plants.height, missing)
    totals = {"dropped": dict(dropped), "rows": rows}

    def save(name: str, value) -> None:
        (out / f"{name}.json").write_text(json.dumps(value))

    by_side, all_found, comparisons, answered = {}, [], [], []
    proof = {}
    for side in ("defence", "attack"):
        found = habits.find_habits(casts, rounds, side, floors)
        cases = habits.count_cases(casts, rounds, side)
        wrong = check_counts.differences(
            check_counts.python_counts(cases), check_counts.sql_counts(raw, side)
        )
        if wrong:
            raise ValueError(f"{wrong} cases differ between Python and SQL. Nothing was written.")
        method = "simple"
        if side == "defence":  # the model was fitted and scored on defence only
            found, method = fit.with_model_ranges(found, casts, rounds, out)
        seen = checks(casts, rounds, side, found)
        all_found.extend(found)
        units = habits.luck_units(casts, rounds, side)
        # Correct over all cases once. The page can then select any subset of habits.
        passed = {}
        beat_luck = habits.luck_check(units, by_unit=passed)
        by_side[side] = cases, seen, passed["match"]
        for row in seen:
            proof[row["habitId"]] = {"oneTeam": row["roster"]["oneTeam"]}
        for i, case in enumerate(cases):
            if case.is_habit:
                proof[case.habit_id].update(round=passed["round"][i], team=passed["team in each match"][i])
        save(f"habits-{side}", found)
        save(f"habits-{side}-early", [habits.early_only(h) for h in found])
        save(f"checks-{side}", seen)
        totals[side] = {
            **check_counts.totals(cases), "rangeFrom": method, "thin": sum(h["thin"] for h in found),
            "sameAnswerEachWay": sum(c["sameAnswerEachWay"] for c in seen),
            "roster": dict(Counter(h["roster"] for h in found)),
            "beatLuck": beat_luck,
        }  # fmt: skip
        if side == "defence":
            responders = {}
            tried = answers.find_answers(
                found,
                casts,
                rounds,
                plants,
                floors,
                responders=responders,
                throws=throws,
                cases={c.habit_id: c for c in cases if c.is_habit},
                comparisons=comparisons,
            )
            answered = [
                c.habit_id for c in cases if c.is_habit and responders.get(c.habit_id, set()) - {c.team_id}
            ]
            save("answers", tried)
            totals["answers"] = {"lines": len(tried), "habitsWithOne": len({a["habitId"] for a in tried})}

    picks = [
        pick
        for side, (cases, _, _) in by_side.items()
        for pick in clips.examples(habits.Table(casts, rounds, side), cases)
    ]
    save("clips", clips.build(picks, rounds, positions, made_up=sample))
    walks = positions
    # Weapons and standing spots use only the opening, across all rounds.
    positions = positions.filter(pl.col("second") <= weapons.LAST_SECOND).collect(engine="streaming")
    main_player: list = []
    ground = levels.Ground(casts, floors)
    views = weapons.find_views(players, rounds, positions, ground, main_player)
    save("weapons", views)
    save("weapons-main-player", main_player)
    short = Counter()
    bases = {}
    standing = stands.search(casts, rounds, positions, check_rosters=True, bases=bases)
    looked, abilities = search.look(casts, rounds, short=short, stands=standing)
    depth = evidence(casts, rounds, all_found, comparisons, dropped, by_side)
    depth.update(stands.export(standing))
    extra = {}
    if throws is not None:
        extra["landings"] = landing.build(
            raw, casts, rounds, load.read_bounds(), walks, by_side, bases, throws
        )
    save(
        "tried",
        {
            "depth": depth,
            **extra,
            "proof": proof,
            "faced": opponents(rounds),
            "lastMatch": last_matches(
                rounds, (c for cases, _, _ in by_side.values() for c in cases), load.known_starts(raw)
            ),
            "scored": held_back(by_side["defence"][0]) | {"print": score_print},
            "tried": looked,
            "abilities": abilities,
            "answeredByOthers": answered,
            "short": short,
        },
    )
    # Bind the sample flag to this exact set of counts, including rows later hidden by settings.
    save(
        "page-inputs",
        {
            "madeUp": sample,
            "files": {
                k: sha256(bytes([sample]) + (out / f"{k}.json").read_bytes()).hexdigest()
                for k in (*PAGE_FILES, "clips")
            },
        },
    )
    totals["weapons"] = dict(Counter(f"{v['weapon']} on {v['side']}" for v in views))
    save("totals", totals)
    print(json.dumps(totals, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
