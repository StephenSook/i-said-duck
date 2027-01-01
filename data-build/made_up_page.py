"""The files the habit page reads, all made up: habits, answers to them, big weapons, and what we looked for.

The season in content/made-up/season/ goes through the same code as real matches. Pondside is planned here.
`python made_up_page.py` writes the season and every file.
"""

import json
import math
import random
import sys

import numpy as np
import polars as pl

import answers
import build_all
import clips
import habits
import landing
import load
import made_up
import next_spots
import season_page
import stands
import stats
import tried
import weapons

# Pondside, the small map of the practice rounds in scenes.json. Its habits are planned by hand, because
# those rounds need them to stay where they are.
DAYS = ["2030-01-10", "2030-02-10", "2030-03-10", "2030-04-10", "2030-05-10", "2030-06-10"]
AGAINST = ["The Herons", "The Magpies", "The Otters", "The Moles", "The Herons", "The Otters"]
PONDSIDE = [
    {"id": "geese-pondside-alarm", "team": "The Geese", "ability": "Alarm box", "spot": (39.8, 19.3),
     "hits": [(7, 13), (7, 12), (9, 13), (7, 12), (4, 10), (8, 10)], "state": "alive", "thin": False,
     "elsewhere": [(49, 10), (44, 33), (52, 33), (37, 8)], "others": [15, 0, 1, 0, 0, 3, 0, 1]},
    {"id": "swans-pondside-alarm", "team": "The Swans", "ability": "Alarm box", "spot": (69.8, 6.3),
     "hits": [(7, 13), (4, 12), (7, 13), (6, 12), (1, 10), (0, 10)], "state": "dead", "thin": False,
     "elsewhere": [(68, 20), (50, 16), (71, 34), (60, 20)], "others": [0, 13, 0, 2, 0, 0, 5, 0]},
    {"id": "geese-pondside-turret", "team": "The Geese", "ability": "Turret", "spot": (43.8, 36.3),
     "hits": [(10, 13), (3, 12), (4, 13), (4, 12), (2, 10), (2, 10)], "state": "unclear", "thin": True,
     "elsewhere": [(53, 27), (38, 9), (62, 34)], "others": [2, 16, 0, 1, 0, 9, 2, 0]},
]  # fmt: skip
REST = ["Fixer", "Scout", "Fogger", "Runner"]
POND_LINEUPS = [[*REST, "Baker" if m in (1, 4) else "Spark"] for m in range(len(DAYS))]


def _count(hits: int, rounds: int, series: int, start: str = DAYS[0], end: str = DAYS[-1]) -> dict:
    return {"hits": hits, "rounds": rounds, "series": series, "from": start, "to": end}


def _habit(p: dict, rng: random.Random) -> dict:
    boxes, cells = [], {}
    for m, (hits, rounds) in enumerate(p["hits"]):
        which = set(rng.sample(range(rounds), hits))
        for n in range(rounds):
            hit = n in which
            # In one missed round of five they did not use it at all.
            used = hit or rng.random() < 0.8
            x, y = p["spot"] if hit else rng.choice(p["elsewhere"])
            at = {"x": round(x + rng.uniform(-1.5, 1.5)), "y": round(y + rng.uniform(-1.5, 1.5))}
            boxes.append({
                "hit": hit, "part": "early" if m < 4 else "later", "match": f"M{m + 1}", "date": DAYS[m],
                "roundNumber": n + 1 if m % 2 == 0 else n + 13, "stood": at if used else None,
                "event": "Made-up Cup", "patch": "0.1" if m < 2 else "0.2", "opponent": AGAINST[m],
                "agent": "Fixer", "weapon": made_up.USUAL[n % 12],
                "comp": POND_LINEUPS[m],
                "window": rng.choice(["buy", "buy", "s0to20"]) if used else None,
            })  # fmt: skip
            if used and m < 4:
                cells[at["x"], at["y"]] = cells.get((at["x"], at["y"]), 0) + 1
    part = {k: [b for b in boxes if b["part"] == k] for k in ("early", "later")}
    count = {k: _count(sum(b["hit"] for b in v), len(v), len({b["match"] for b in v}), v[0]["date"],
                            v[-1]["date"]) for k, v in part.items()}  # fmt: skip
    windows = [b["window"] for b in part["early"] if b["hit"]]
    low, high = stats.shrink_range(count["early"]["hits"], count["early"]["rounds"], p["others"], [50] * 8)
    return {
        "id": p["id"], "team": p["team"], "map": "Pondside", "side": "defence", "agent": "Fixer",
        "ability": p["ability"], "patch": "0.1 to 0.2", **count,
        "spot": [{"x": round(p["spot"][0] + 3.7 * math.cos(math.pi * i / 8), 2),
                  "y": round(p["spot"][1] + 3.7 * math.sin(math.pi * i / 8), 2)} for i in range(16)],
        "spotLevel": 0,
        "cells": [{"x": x, "y": y, "level": 0, "count": n} for (x, y), n in sorted(cells.items())],
        "others": _count(sum(p["others"]), 400, 40, "2030-01-10", "2030-05-04"), "range": [low, high],
        "boxes": boxes, "timing": {w: windows.count(w) for w in ("buy", "s0to20", "s20to40", "after")},
        "state": p["state"], "thin": p["thin"], "quality": "5hz", "roster": "same-five",
        "byEye": {"confirmed": 0, "watched": 0},
    }  # fmt: skip


ANSWERS = [
    ("geese-pondside-alarm", "Drone", "Scout", (17, 20), "s0to20", 3, (14, 42)),
    ("geese-pondside-alarm", "Flash", "Spark", (28, 21), "s20to40", 2, (6, 29)),
    ("swans-pondside-alarm", "Drone", "Scout", (52, 11), "s0to20", 2, (5, 25)),
]
ABILITIES = [("Alarm box", "Fixer", "device", True, True), ("Door chime", "Fixer", "device", True, True),
                  ("Trip bell", "Fixer", "device", True, False), ("Turret", "Fixer", "device", True, True),
                  ("Drone", "Scout", "recon", False, True), ("Smoke", "Fogger", "smoke", False, True),
                  ("Flash", "Spark", "flash", False, True)]  # fmt: skip
# Rounds with any use, for each team, in the order above. The trip bell is not in the feed, so it has none.
USED = {"The Geese": [64, 0, None, 46, 31, 44, 12], "The Swans": [61, 0, None, 9, 27, 38, 15]}


def _walk(rng: random.Random, places: list[tuple], rounds: int) -> list[dict]:
    cells: dict[tuple, int] = {}
    for x, y, share in places:
        for _ in range(round(rounds * share)):
            at = (round(x + rng.uniform(-1.4, 1.4)), round(y + rng.uniform(-1.4, 1.4)))
            cells[at] = cells.get(at, 0) + 1
    return [{"x": x, "y": y, "level": 0, "count": n} for (x, y), n in sorted(cells.items()) if n > 1]


def _weapon(rng, team, weapon, held, kept, agents, moves, places) -> dict:
    moved, forward, back, early, late = moves
    return {
        "team": team, "map": "Pondside", "side": "defence", "weapon": weapon,
        "held": _count(held, 70, 6), "bought": held - kept, "kept": kept,
        "moved": moved, "forward": forward, "back": back, "early": early, "late": late,
        "agents": [{"agent": a, "rounds": n} for a, n in agents],
        "cells": _walk(rng, places, held),
    }  # fmt: skip


def pondside() -> dict:
    rng = random.Random(11)
    held = [
        _weapon(rng, "The Geese", "Operator", 28, 10, [("Runner", 23), ("Scout", 5)], (13, 9, 2, 11, 4),
                     [(51, 19, 0.9), (52, 31, 0.5), (69, 19, 0.3)]),
        _weapon(rng, "The Swans", "Odin", 17, 6, [("Fixer", 17)], (3, 0, 3, 0, 3),
                     [(70, 15, 1.0), (70, 32, 0.4)]),
    ]  # fmt: skip
    looked = []
    for team, uses in USED.items():
        for (ability, agent, kind, *_), used in zip(ABILITIES, uses, strict=True):
            rounds = 48 if agent == "Spark" else 70
            if used is not None:
                looked.append({
                    "team": team, "map": "Pondside", "side": "defence", "agent": agent, "ability": ability,
                    "used": _count(used, rounds, 4 if agent == "Spark" else 6),
                    "tested": used > 0 and kind == "device",
                })  # fmt: skip
    return {
        "habits": [_habit(p, rng) for p in PONDSIDE],
        "answers": [
            {"habitId": habit, "ability": ability, "agent": agent, "from": {"x": x, "y": y}, "window": window,
             "teams": teams, "count": _count(*count, 6)}
            for habit, ability, agent, (x, y), window, teams, count in ANSWERS
        ],
        "weapons": held,
        "mainPlayer": {
            "The Geese/Pondside/defence/operator": {
                "mainPlayerRounds": 21, "someoneElseRounds": 7, "missingMovement": 3,
            },
            "The Swans/Pondside/defence/odin": {
                "mainPlayerRounds": 17, "someoneElseRounds": 0, "missingMovement": 0,
            },
        },
        "abilities": [dict(zip(("ability", "agent", "kind", "placed", "recorded"), a, strict=True))
                      for a in ABILITIES],
        "tried": looked,
    }  # fmt: skip


def _saved(**lists) -> str:
    """One row on each line, so a change is easy to read."""
    parts = []
    for name, value in lists.items():
        text = json.dumps(value)
        if isinstance(value, list):
            text = "[\n" + ",\n".join(json.dumps(v, separators=(",", ":")) for v in value) + "\n]"
        parts.append(f'"{name}":{text}')
    return '{"madeUp":true,\n' + ",\n".join(parts) + "}\n"


def season_answers(found, casts, rounds, groups=None, comparisons=None, throws=None):
    keys = {k: made_up.SCHEMA["rounds"][k] for k in load.ROUND}
    no_plants = pl.DataFrame(schema={**keys, "round_seconds": pl.Float64})
    return answers.find_answers(
        found, casts, rounds, no_plants, groups=groups, comparisons=comparisons, throws=throws
    )


def made_up_after(records, places):
    """Script five made-up walks along the same routes each practice map offers."""
    picks, rounds, steps = [], [], []
    for n, record in enumerate(records):
        scene = record["scene"]
        key = ("made-up", 1, scene["map"], n)
        start, end = scene["freezeSecond"], record["roundEndsAt"]
        seats = {i: f"walker-{i}" for i in range(1, 6)}
        picks.append((scene["id"], key, start, seats))
        rounds.append((*key, scene["map"], start + end))
        centre = np.mean([[p["x"], p["y"]] for p in record["spot"]], axis=0)
        routes = sorted(places[scene["id"]], key=lambda p: math.dist(centre, (p["at"]["x"], p["at"]["y"])))
        # One goes to the ring. The others head for different landmarks.
        for seat, destination in enumerate(routes[:2] + routes[2 + n % 3 : 5 + n % 3], 1):
            route = destination["routeFrom"][str(seat)]
            xy = np.array([[p["x"], p["y"]] for p in route])
            length = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
            at = np.arange(end + 1)
            distance = np.minimum(at / (record["entryAt"] + seat - 1), 1) * length[-1]
            x, y = (np.interp(distance, length, axis) for axis in xy.T)
            steps.extend(
                (*key, seats[seat], start + t, a, b) for t, (a, b) in enumerate(zip(x, y, strict=True))
            )
    games = pl.DataFrame(rounds, schema=[*load.ROUND, "map", "live_seconds"], orient="row")
    positions = pl.DataFrame(
        steps, schema=[*load.ROUND, "player_id", "round_seconds", "x", "y"], orient="row"
    )
    return clips.after(picks, games, positions)


def page_files() -> dict[str, str]:
    """What the habit page reads. The season's numbers come out of the same code as the real ones."""
    s, pond = made_up.read_season(), pondside()
    casts, rounds = s.loaded()
    casts = casts.with_row_index("cast")
    found = habits.find_habits(casts, rounds) + habits.find_habits(casts, rounds, "attack")
    counted: list[dict] = []
    views = weapons.find_views(s.tables()["player_round"], rounds, s.positions(), None, counted)
    fields = ("mainPlayerRounds", "someoneElseRounds", "missingMovement", "change", "windows")
    main_player = {
        "/".join((c["team"], c["map"], c["side"], c["weapon"].lower())):
            {k: c[k] for k in fields if k in c}
        for c in counted
    }  # fmt: skip
    # The page looks these up by name. Two made-up teams never share one.
    assert len(main_player) == len(counted) == len(views)
    bases, throws = {}, {}
    standing = stands.search(casts, rounds, s.positions(), bases=bases)
    looked, abilities = tried.look(casts, rounds, stands=standing)
    comparisons = []
    tries = season_answers(found, casts, rounds, comparisons=comparisons, throws=throws)
    _, missing = load.team_rounds(s.tables())
    _, skipped = load.good_casts(s.tables(), rounds, dict.fromkeys(made_up.MAPS, made_up.BOX))
    by_side = {
        side: (
            habits.count_cases(casts, rounds, side),
            build_all.checks(casts, rounds, side, [h for h in found if h["side"] == side]),
            habits.passes(habits.luck_units(casts, rounds, side), "match"),
        )
        for side in ("defence", "attack")
    }
    depth = build_all.evidence(casts, rounds, found, comparisons, missing | dict(skipped), by_side)
    lineups = rounds.select(*made_up.LATER_LINEUP).vstack(pl.DataFrame([made_up.LATER_LINEUP]))
    matches = build_all.last_matches(lineups, (c for cases, _, _ in by_side.values() for c in cases))
    last = season_page.last_matches(found, matches, ["Made-up Cup"])
    picks = [
        pick
        for side, (cases, _, _) in by_side.items()
        for pick in clips.examples(habits.Table(casts, rounds, side), cases)
    ]
    starts: dict[tuple, set[tuple[int, str]]] = {}
    for pick in picks:
        starts.setdefault(pick.key, set()).add((int(pick.start), pick.ability))
    walks = s.example_walks(casts, starts)
    film = clips.build(picks, rounds, walks, made_up=True)
    landings = landing.build(
        s.tables(),
        casts,
        rounds,
        dict.fromkeys(made_up.MAPS, made_up.BOX),
        walks.lazy(),
        by_side,
        bases,
        throws,
        drawn=made_up.read_maps(),
    )
    for row in landings["looks"]:
        del row["events"]
    depth.update(stands.export(standing))
    for row in depth["common"] + depth["newSpots"] + depth["stands"] + depth["picks"]["calls"]:
        del row["events"]  # season_page.py reads the names and drops them too
    for h, plan in zip(pond["habits"], PONDSIDE, strict=True):
        depth["next"][h["id"]] = next_spots.pondside(h, plan)
        last[h["id"]] = {"date": DAYS[-1], "agentPlayed": h["agent"] in POND_LINEUPS[-1]}
    season = made_up.CONTENT / "season"
    scenes = json.loads((season / "scenes.json").read_text())
    roof = json.loads((season / "rooftops.json").read_text())
    scenes += roof["scenes"]
    pond_scenes = json.loads((made_up.CONTENT / "scenes.json").read_text())
    places = json.loads((made_up.CONTENT / "places.json").read_text())
    places.update(json.loads((season / "places.json").read_text()))
    film["after"] = made_up_after(pond_scenes + scenes, places | roof["places"])
    played = {scene["habitId"] for scene in scenes}
    second = "swans-pondside-alarm"
    own = [
        "teapots-courtyard-defence-turret",
        "teapots-courtyard-attack-trapwire",
        "teapots-rooftops-attack-trapwire",
    ]
    choices = [
        {k: h[k] for k in ("id", "team", "map", "side", "ability")} for h in found if h["id"] in played
    ]
    return {
        "habits.json": _saved(habits=pond["habits"]),
        "season/habits.json": _saved(ownTeam="Teapots", secondHabit=second, ownHabits=own,
                                    lastMatch=last, landings=landings, habits=found),
        "season/clips.json": json.dumps(film, separators=(",", ":")) + "\n",
        "season/choices.json": _saved(secondHabit=second, choices=choices),
        # A practice round needs its own habit only, and a slow phone waits for this file.
        "season/practice.json": _saved(habits=[h for h in found if h["id"] in played]),
        "answers.json": _saved(answers=pond["answers"] + tries),
        "weapons.json": _saved(weapons=pond["weapons"] + views, mainPlayer=pond["mainPlayer"] | main_player),
        "tried.json": _saved(abilities=pond["abilities"] + abilities, tried=pond["tried"] + looked,
                             oldNotes=season_page.old_notes(found, "Teapots", build_all.opponents(rounds)),
                             depth=depth),
    }  # fmt: skip


RECOUNTS = made_up.CONTENT.parents[1] / "web/src/habits/recounts.json"


def left_out(casts: pl.DataFrame, rounds: pl.DataFrame) -> dict:
    # Every Pondside round in the plan has Fixer and all three setups are early.
    out = {
        p["id"]: {"lateSecond": None, "early": {"noAgent": 0, "tooShort": 0},
                  "later": {"noAgent": 0, "tooShort": 0}}
        for p in PONDSIDE
    }  # fmt: skip
    for side in ("defence", "attack"):
        table = habits.Table(casts, rounds, side)
        out.update(_excluded(table, habits.count_cases(casts, rounds, side)))
    return out


def _excluded(table, cases):
    out = {}
    for case in cases:
        if not case.is_habit:
            continue
        mine = case.rows["all"]
        cut = habits.later_matches(sorted({(table.start[i], table.match[i]) for i in mine}))[0]
        other_hits = case.rows["hits"]["others"]
        totals = {
            "lateSecond": case.late_second,
            "otherLast": max((str(table.day[i]) for i in other_hits), default=None),
        }
        for part in ("early", "later"):
            rows = [
                i
                for i in range(len(table.team))
                if table.team[i] == case.team_id
                and table.map[i] == case.map
                and ((table.start[i], table.match[i]) >= cut) == (part == "later")
            ]
            missing = sum(case.agent not in table.agents[i] for i in rows)
            short = len(rows) - missing - len(case.rows["base"][part])
            totals[part] = {"noAgent": missing, "tooShort": short}
        out[case.habit_id] = totals
    return out


def recounts() -> str:
    casts, rounds = made_up.read_season().loaded()
    found = habits.find_habits(casts, rounds)
    rows = build_all.checks(casts, rounds, "defence", found)
    rows += build_all.checks(casts, rounds, "attack", habits.find_habits(casts, rounds, "attack"))
    earlier = {r["habitId"]: r["again"]["cut one match earlier"]["state"] for r in rows}
    groups = []
    season_answers(found, casts, rounds, groups)
    groups.sort(key=lambda g: (g["habitId"], g["ability"], g["agent"], g["window"]))
    return _saved(earlier=earlier, leftOut=left_out(casts, rounds), answerGroups=groups)


def write_page() -> None:
    RECOUNTS.write_text(recounts())
    for name, text in page_files().items():
        (made_up.CONTENT / name).write_text(text)


if __name__ == "__main__":
    made_up.write_season()
    write_page()
    sys.exit(0)
