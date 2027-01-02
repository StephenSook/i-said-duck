"""Turn one counted season into solo files. See docs/SEASON-PAGE.md."""

import argparse
import json
import math
import os
import re
import subprocess
import sys
from collections import Counter
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

import polars as pl

import answers
import build_all
import clips
import landing
import load
import mark_known
import questions
import scenes
import stale

ROOT = Path(__file__).resolve().parents[1]
WEAPONS = {
    "classic", "shorty", "frenzy", "ghost", "bandit", "sheriff", "stinger", "spectre", "bucky", "judge",
    "bulldog", "guardian", "phantom", "vandal", "marshal", "outlaw", "operator", "ares", "odin", "melee",
    "knife",
}  # fmt: skip


class Stop(ValueError):
    """A message safe to print even when the input is private."""


def need(ok, message):
    if not ok:
        raise Stop(message)


def unique(items):
    obj = dict(items)
    need(len(obj) == len(items), "Remove a repeated JSON key.")
    return obj


def read(path, label, digest=None, sample=False):
    need(path.is_file(), f"Missing {label}.")
    data = path.read_bytes()
    if digest is not None:
        need(sha256(bytes([sample]) + data).hexdigest() == digest, f"Rebuild the changed {label}.")
    try:
        return json.loads(data, object_pairs_hook=unique)
    except ValueError:
        raise Stop(f"Check the JSON in {label}.") from None


def counts(folder, sample):
    receipt = read(folder / "page-inputs.json", "page-inputs.json")
    need(
        set(receipt) == {"madeUp", "files"}
        and set(receipt["files"]) - {"clips"} == set(build_all.PAGE_FILES),
        "Rebuild page-inputs.json.",
    )
    need(receipt["madeUp"] is sample, "The made-up option must match the counted season.")
    result = {}
    for key, digest in receipt["files"].items():
        need(isinstance(digest, str), "Check the file list in page-inputs.json.")
        name = key + ".json"
        result[key] = read(folder / name, name, digest, sample)
    return result


def settings(path, data):
    rules = {
        "maps": {},
        "teams": [],
        "events": [],
        "ownTeam": None,
        "dates": False,
        "opponents": False,
        "singleRounds": True,
        "clips": False,
        "clipsWithoutName": False,
        "roundPairs": True,
        "habitsPerTeam": 0,
        "boxesPerHabit": 0,
    }
    given = read(path, "settings file")
    need(
        isinstance(given, dict) and given.keys() <= rules.keys() | {"secondHabit", "ownHabits"},
        "Check the setting names.",
    )
    rules.update(given)
    for key in ("dates", "opponents", "singleRounds", "roundPairs", "clips", "clipsWithoutName"):
        need(type(rules[key]) is bool, f"Set {key} to true or false.")
    for key in ("habitsPerTeam", "boxesPerHabit"):
        need(type(rules[key]) is int and rules[key] >= 0, f"Set {key} to a whole number of zero or more.")
    teams = {r["team"] for r in data["tried"]["tried"] + data["weapons"]}
    allowed = rules["teams"]
    need(isinstance(allowed, list) and set(allowed) <= teams, "Check the list of teams against the counts.")
    events = {b["event"] for h in data["habits-defence"] + data["habits-attack"] for b in h["boxes"]}
    for stand in data["tried"].get("depth", {}).get("stands", []):
        events.update(stand["events"])
    need(
        isinstance(rules["events"], list) and set(rules["events"]) <= events,
        "Check the event names against the counts.",
    )
    need(rules["ownTeam"] is None or rules["ownTeam"] in teams, "Check ownTeam against the counts.")
    need(
        isinstance(rules["maps"], dict) and rules["maps"].keys() <= data["bounds"].keys(),
        "Check the maps against bounds.json.",
    )
    return rules


def template(folder, bounds, name, sample):
    need(name in bounds and re.fullmatch(r"[\w -]+", name), "Missing map in bounds.json.")
    b = load.Bounds(**bounds[name])
    w, h = math.ceil(b.width), math.ceil(b.height)
    need(1 <= w <= 1000 and 1 <= h <= 1000, "Check the map size in bounds.json.")
    picture = folder / "floors" / (name + ".svg")
    need(picture.is_file(), "Missing floor SVG for a selected map.")
    svg = picture.read_bytes()
    need(
        re.fullmatch(
            rf'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">'
            r'<path fill="currentColor" fill-rule="evenodd" d="M[MLZ0-9 ]+Z"/></svg>',
            svg.decode(),
        ),
        "Rebuild the floor SVG to match bounds.json.",
    )
    corners = [(b.max_x, b.min_y), (b.max_x, b.max_y), (b.min_x, b.min_y)]
    return {
        "madeUp": sample,
        "name": name,
        "size": {"w": w, "h": h},
        "floor": sha256(svg).hexdigest(),
        "bounds": bounds[name],
        "corners": [dict(zip("xy", load.to_map(x, y, b), strict=True)) for x, y in corners],
        "starts": {"attack": None, "defence": None},
        "walls": [],
        "doorways": [],
        "places": [],
    }


def drawing(path, base, permitted):
    art = read(path, "drawing for a selected map")
    for field in ("walls", "doorways", "places", "starts"):
        need(art.get(field), f"Add the missing {field} to the drawing.")
    need(all(art["starts"].get(s) for s in ("attack", "defence")), "Draw both starts.")
    need(art.keys() == base.keys(), "Check the fields in the drawing.")
    need(
        all(art[k] == base[k] for k in ("name", "size", "floor", "bounds", "corners", "madeUp")),
        "Match the drawing to the original floor and its three corners.",
    )
    places = art["places"] + art["doorways"]
    need(
        isinstance(permitted, list) and sorted(p["name"] for p in places) == sorted(permitted),
        "Match each place and doorway name to the settings.",
    )
    for p in [*art["starts"].values(), *(v["at"] for v in places), *(p for w in art["walls"] for p in w)]:
        need(
            0 <= p["x"] <= base["size"]["w"] and 0 <= p["y"] <= base["size"]["h"],
            "A wall, start, place or doorway is outside the map.",
        )
    return {k: art[k] for k in ("name", "madeUp", "size", "walls", "starts")} | {"places": places}


def outcomes(found):
    states = Counter(h["state"] for h in found)
    return {
        "total": len(found),
        "held": states["alive"],
        "faded": states["dead"],
        "unclear": states["unclear"],
    }


def one_team(h, tried):
    return "proof" not in tried or tried["proof"][h["id"]]["oneTeam"] is True


def our_counts(team, found, tried):
    ours = [h for h in found if h["team"] == team and one_team(h, tried)]
    states = outcomes(ours)
    short = tried["short"].get(team, 0)
    return {
        "pass": states["total"],
        "alive": states["held"],
        "unclear": states["unclear"],
        "gone": states["faded"],
        "short": short,
        "answered": sum(h["id"] in tried["answeredByOthers"] for h in ours),
    }


METHODS = ("simple", "raw", "model")


def season_tests(kept, tried, sample, dates, scored=None):
    def span(*parts):
        counts = [h[k] for h in kept for k in parts]
        return {
            "from": min(c["from"] for c in counts) if dates else "",
            "to": max(c["to"] for c in counts) if dates else "",
            "countedBy": "habits.py",
        }

    tests = {"madeUp": sample, "habits": outcomes(kept) | span("later")}
    if dates and "proof" in tried:
        proof = [tried["proof"][h["id"]] for h in kept]
        checks = tried["depth"]["checks"]
        tests["luck"] = {
            **span("early", "others"),
            "total": len(kept),
            "round": sum(p["round"] for p in proof),
            "team": sum(p["team"] for p in proof),
            "match": sum(checks[h["id"]]["moreThanChance"] for h in kept),
        }
    need(
        sample or scored or not tried.get("scored", {}).get("print"),
        "The count used a score that is gone. Put model/score.json back, or count again.",
    )
    need(
        not scored or tried["scored"].get("print") == scored["print"],
        "Count again. This score is not the one the count checked.",
    )
    if dates and scored:
        # The score covers every tested defence case, so its dates are theirs, not the listed teams'.
        cases = tried["scored"]
        held = {
            part: {m: round(scored[part][m]["inside its 90% range"] * scored[part]["cases"]) for m in METHODS}
            for part in ("all", "habits")
        }
        tests["methods"] = {
            "from": cases["from"],
            "to": cases["to"],
            "countedBy": "fit.py",
            "total": scored["all"]["cases"],
            **{m: round(scored["all"][m]["score"], 6) for m in METHODS},
            "inside": held["all"],
            "habits": {"total": scored["habits"]["cases"], "inside": held["habits"]},
        }
    return tests


def video_checks(folder, found, sample):
    path = folder / "video-checks.json"
    if not path.exists():
        return {}
    doc = read(path, path.name)
    need(
        isinstance(doc, dict)
        and set(doc) == {"madeUp", "checks"}
        and doc["madeUp"] is sample
        and isinstance(doc["checks"], list),
        "Check the season and list in video-checks.json.",
    )
    ids = {h["id"] for h in found}
    checks = {}
    for row in doc["checks"]:
        need(isinstance(row, dict) and set(row) == {"habitId", "verdict"}, "Give a habitId and verdict.")
        key, verdict = row["habitId"], row["verdict"]
        need(isinstance(key, str) and key in ids, "Video check for an unknown habit.")
        need(verdict in ("confirmed", "disagreed"), "Use confirmed or disagreed for the video verdict.")
        need(key not in checks, "A habit appears twice in the video checks.")
        checks[key] = {"watched": 1, "confirmed": int(verdict == "confirmed")}
    return checks


def old_notes(kept, own, faced):
    rivals = {other for team, other in faced if team == own}
    return [{"keptBy": own, "habitId": h["id"]} for h in kept if h["state"] == "dead" and h["team"] in rivals]


def approved_events(rows, rules, left):
    kept = []
    for row in rows:
        need(isinstance(row.get("events"), list) and row["events"], "Count the season again.")
        if row["team"] not in rules["teams"] or row["map"] not in rules["maps"]:
            continue
        if row.get("oneTeam", True) is not True:
            left["roster"] += 1
            continue
        if not set(row["events"]) <= set(rules["events"]):
            left["events"] += 1
            continue
        kept.append({k: v for k, v in row.items() if k not in ("events", "oneTeam")})
    return kept


def other_spots(row, rules):
    """One use at a spot is one round. It stays out when single rounds do."""
    if rules["singleRounds"]:
        return row
    return row | {part: None for part in ("early", "later") if row[part] and row[part]["hits"] < 2}


def select(data, rules, left):
    def allowed(row):
        for key, names in (("map", rules["maps"]), ("team", rules["teams"])):
            if row[key] not in names:
                left[key] += 1
                return False
        return True

    found = data["habits-defence"] + data["habits-attack"]
    kept, hidden, per_team = [], set(), Counter()
    for h in sorted(found, key=lambda h: (-h["range"][0], -h["early"]["rounds"], h["id"])):
        if not allowed(h):
            continue
        if not one_team(h, data["tried"]):
            left["roster"] += 1
        elif any(b["event"] not in rules["events"] for b in h["boxes"]):
            left["events"] += 1
        elif rules["singleRounds"] and len(h["boxes"]) > rules["boxesPerHabit"]:
            left["boxesPerHabit"] += 1
            left["boxes"] += len(h["boxes"])
        elif per_team[h["team"]] >= rules["habitsPerTeam"]:
            left["habitsPerTeam"] += 1
        else:
            per_team[h["team"]] += 1
            h = {**h, "boxes": [b.copy() for b in h["boxes"]]}
            for box in h["boxes"]:
                need(
                    set(box["comp"]) <= scenes.ROLE_OF.keys()
                    and (box["weapon"] is None or box["weapon"] in WEAPONS)
                    and re.fullmatch(r"\d+(?:\.\d+)*", box["patch"]),
                    "Check the lineup, weapon or patch.",
                )
                if box["opponent"] and (not rules["opponents"] or box["opponent"] not in rules["teams"]):
                    left["opponents"] += 1
                    box["opponent"] = None
            kept.append(h)
            continue
        hidden.add(tuple(h[k] for k in ("team", "map", "side", "ability")))

    depth = data["tried"].get("depth")
    spots = {k: approved_events(depth[k], rules, left) for k in ("common", "newSpots")} if depth else {}
    if depth and "stands" in depth:
        # Devices keep their places under the limit. Only aggregate standing spots can follow.
        spots["stands"] = []
        for row in depth["stands"]:
            key = tuple(row[k] for k in ("team", "map", "side", "ability"))
            approved = approved_events([row], rules, left)
            if not approved:
                hidden.add(key)
            elif per_team[row["team"]] >= rules["habitsPerTeam"]:
                left["habitsPerTeam"] += 1
                hidden.add(key)
            else:
                per_team[row["team"]] += 1
                spots["stands"].extend(approved)

    tried = []
    for t in data["tried"]["tried"]:
        if allowed(t):
            # A hidden habit must not turn into a claim that the team had no habit.
            if tuple(t[k] for k in ("team", "map", "side", "ability")) in hidden:
                left["linked"] += 1
            else:
                tried.append(t)
    views, main = [], {}
    for view, extra in zip(data["weapons"], data["weapons-main-player"], strict=True):
        if allowed(view):
            need(all(p["agent"] in scenes.ROLE_OF for p in view["agents"]), "Check weapon agents.")
            key = "/".join([view["team"], view["map"], view["side"], view["weapon"].lower()])
            need(key not in main, "Two weapon rows share one public name.")
            main[key] = {k: extra[k] for k in ("mainPlayerRounds", "someoneElseRounds")}
            # A window taken from the whole 40 seconds could leave the place of one round.
            for field in ("missingMovement", "windows") if rules["singleRounds"] else ("missingMovement",):
                if field in extra:
                    main[key][field] = extra[field]
            if rules["dates"] and rules["singleRounds"] and "change" in extra:
                main[key]["change"] = extra["change"]
            views.append(view)
    ids = {h["id"] for h in kept}
    replies = [a for a in data["answers"] if a["habitId"] in ids]
    left["linked"] += len(data["answers"]) - len(replies)
    agents = {t["agent"] for t in tried + replies}
    agents |= {load.AGENT_OF[row["ability"]] for row in spots.get("newSpots", [])}
    info = [a for a in data["tried"]["abilities"] if a["agent"] in agents]
    need(
        all(a["agent"] in scenes.ROLE_OF and a["ability"] in answers.KIND_OF for a in info),
        "Check the agents and abilities in tried.json.",
    )
    own = rules["ownTeam"]
    notes = []
    if rules["opponents"] and own in {t["team"] for t in tried + views}:
        notes = old_notes(kept, own, data["tried"].get("faced", []))
    doc = {"tried": tried, "abilities": info, "oldNotes": notes}
    if depth:
        picks = depth.get("picks", {})
        if "calls" in picks:
            keys = ("team", "map", "side", "ability")
            visible = {tuple(t[k] for k in keys) for t in tried}
            calls = approved_events(picks["calls"], rules, left)
            shown = [c for c in calls if tuple(c[k] for k in keys) in visible]
            if not rules["singleRounds"]:
                # A spot used once is the place of one round.
                several = [c for c in shown if c["early"]["hits"] > 1]
                left["oneUse"] += len(shown) - len(several)
                shown = several
            spots["picks"] = picks | questions.score(shown)
            # The list names approved teams only. Its score must not stand in for the whole season.
            # With a few calls left out, the difference would give their results away.
            if len(picks["calls"]) - len(shown) >= 10:
                spots["picks"]["season"] = {k: picks[k] for k in ("ours", "plain", "tried", "from", "to")}
        doc["depth"] = {
            **depth,
            "stale": stale.follow(kept),
            # Watch totals follow the counts even when dates and single rounds are hidden.
            "checks": {k: v for k, v in depth["checks"].items() if k in ids},
            "comparisons": [a for a in depth["comparisons"] if a["habitId"] in ids],
            "next": {k: other_spots(v, rules) for k, v in depth["next"].items() if k in ids},
            **spots,
        }
    if not rules["singleRounds"]:
        # What is left beside a large group, or between two circles, could be one round.
        doc.get("depth", {}).pop("comparisons", None)
        for check in doc.get("depth", {}).get("checks", {}).values():
            for key in ("after", "smallLater", "largeLater", "full", "wider", "sameEvent"):
                check.pop(key, None)
        for h in kept:
            left["boxes"] += len(h["boxes"])
            h["boxes"] = []
    return (
        kept,
        doc,
        replies,
        {"weapons": views, "mainPlayer": main},
    )


def check_players(half, known):
    scene, private = half["record"]["scene"], half["private"]
    players = scene["players"]
    need(
        all(
            p["agent"] in scenes.ROLE_OF
            and 0 <= p["ageSeconds"] <= scenes.SEEN_WITHIN
            and all(type(p[c]) is int for c in "xy")
            for p in players
        ),
        "Check agents, whole metres and the two second limit in the candidates.",
    )
    marked = private["marked"]
    enemies = private["enemies"]
    ids = known.get(scene["id"])
    need(scene["id"] not in known or isinstance(ids, list), "Check the lists in known.json.")
    need(
        marked == ([i for i, p in enumerate(enemies, 1) if p["player"] in ids] if ids is not None else None)
        and (ids is None or len(set(ids)) == len(ids) == len(marked)),
        "Rebuild the candidates with the marks in known.json.",
    )
    shown = [p for p in players if not p["ours"]]
    need(len(shown) == len(marked or []), "Check the known enemy count.")
    for p, i in zip(shown, marked or [], strict=True):
        enemy = enemies[i - 1]
        need(
            p["agent"] == enemy["agent"]
            and p["level"] == enemy["level"]
            and all(abs(p[c] - enemy[c]) <= 0.51 for c in "xy"),
            "Check the known enemy dots.",
        )


def approved(folder, practice, sample, left, keys_by_scene):
    known = read(folder / "known.json", "known.json")
    approvals = read(folder / "approved.json", "approved.json")
    paths = sorted((folder / "candidates").glob("*-*.json"))
    need(paths, "Missing candidate pair files.")
    pairs = [p for path in paths for p in read(path, "candidate pair file")]
    ids, keys, used, records = set(), set(), set(), []
    for pair in pairs:
        halves = pair["rounds"]
        need(
            len(halves) == 2
            and all(set(h) == {"private", "record"} for h in halves)
            and pair["status"] in ("NOT APPROVED", *mark_known.WHO.values())
            and pair["print"] == mark_known.seen_print(pair),
            "Rebuild the changed candidate pair.",
        )
        a, b = (r["record"] for r in halves)
        one, two = a["scene"]["id"], b["scene"]["id"]
        need(
            one != two and a["similarId"] == two and b["similarId"] == one and a["habitId"] == b["habitId"],
            "Check both halves of a candidate pair.",
        )
        ids.update((one, two))
        key = mark_known._name(pair)
        keys.add(key)
        for half in halves:
            check_players(half, known)
        if key not in approvals:
            left["unapproved"] += 2
            continue
        line = approvals[key]
        need(
            set(line) - {"goal"} == {"by", "at", "print"}
            and line.get("goal", mark_known.GOALS[0]) in mark_known.GOALS
            and line["by"] in mark_known.WHO
            and one in known
            and two in known
            and line["print"] == mark_known._published_print(pair, known),
            "Approve both halves again after checking known.json.",
        )
        if a["habitId"] not in practice or used.intersection((one, two)):
            left["otherPairs"] += 2
            continue
        used.update((one, two))
        start = len(records) + 1
        for i, r in enumerate((a, b)):
            scene = r["scene"] | {"madeUp": sample, "id": f"solo-{start + i}"}
            keys_by_scene[scene["id"]] = tuple(halves[i]["private"]["round"])
            records.append(
                r
                | {
                    "scene": scene,
                    "use": "solo",
                    "similarId": f"solo-{start + 1 - i}",
                    "approvedBy": "person" if line["by"] == "us" else line["by"],
                    "approvedAt": datetime.fromisoformat(line["at"]).date().isoformat(),
                }
                | {k: line[k] for k in ("goal",) if k in line}
            )
    need(known.keys() <= ids and approvals.keys() <= keys, "Check unmatched marks or approvals.")
    return records


def last_matches(kept, matches, events):
    return {
        h["id"]: {"date": row["date"], "agentPlayed": row["agentPlayed"]}
        for h in kept
        if (row := matches.get(h["id"])) and row["event"] in events
    }


def after_freeze(folder, tables, records, keys_by_scene, rules):
    """Pair each approved seat with its agent on the attacking team, even in a reordered second round.

    A round of a team we may not name stays out, like its ten-second clip, unless the settings allow it.
    """
    try:
        inputs = {
            name: pl.read_parquet(tables / f"{name}.parquet")
            for name in ("series", "maps", "rounds", "player_round")
        }
        rounds, _ = load.team_rounds(inputs)
        attacks = rounds.filter(pl.col("side") == "attack")
        lineups = {
            row[:4]: row[4:] for row in attacks.select(*load.ROUND, "agents", "players", "team").iter_rows()
        }
        picks, stood = [], {}
        for record in records:
            scene = record["scene"]
            key = keys_by_scene[scene["id"]]
            need(key in lineups, "Check the attacking lineup.")
            agents, players, team = lineups[key]
            if team not in rules["teams"] and not rules["clipsWithoutName"]:
                continue
            by_agent = dict(zip(agents, players, strict=True))
            need(len(by_agent) == len(players) == 5, "Check the attacking lineup.")
            seats = {p["seat"]: by_agent[p["agent"]] for p in scene["players"] if p["ours"]}
            stood[scene["id"]] = {p["seat"]: (p["x"], p["y"]) for p in scene["players"] if p["ours"]}
            picks.append((scene["id"], key, scene["freezeSecond"], seats))
        return clips.after(picks, attacks, pl.scan_parquet(folder / "positions_map.parquet"), stood)
    except pl.exceptions.PolarsError:
        raise Stop("Check the lineup and position tables.") from None


def prepare(folder, drawn, rules, data, sample, after_tables=None):
    left = Counter(
        dict.fromkeys(
            (
                "map",
                "team",
                "roster",
                "events",
                "dates",
                "habitsPerTeam",
                "boxesPerHabit",
                "boxes",
                "opponents",
                "linked",
                "unapproved",
                "otherPairs",
            ),
            0,
        )
    )
    kept, tried, replies, weapons = select(data, rules, left)
    videos = video_checks(folder, data["habits-defence"] + data["habits-attack"], sample)
    for h in kept:
        if h["id"] in videos:
            h["byEye"] = videos[h["id"]]
    worlds = []
    for name, places in rules["maps"].items():
        base = template(folder, data["bounds"], name, sample)
        worlds.append(drawing(drawn / (name + ".json"), base, places))
    if not rules["roundPairs"]:
        # The first file needs a habit, but practice no longer decides which map comes first.
        used = {h["map"] for h in kept}
        worlds.sort(key=lambda w: w["name"] not in used)
    first = worlds[0]["name"] if worlds else None
    practice = [h for h in kept if h["map"] == first]
    keys_by_scene = {}
    records = (
        approved(folder, {h["id"] for h in kept}, sample, left, keys_by_scene) if rules["roundPairs"] else []
    )
    playable = {r["scene"]["map"] for r in records}
    own = rules["ownTeam"]
    totals = {"files": 0, "maps": 0, "habits": 0, "scenes": 0, "leftOut": dict(left)}
    if own:
        totals["own"] = our_counts(own, data["habits-defence"] + data["habits-attack"], data["tried"])
    if not practice or (rules["roundPairs"] and first not in playable):
        print(json.dumps(totals))
        need(worlds, "Name a practice map in the settings.")
        need(practice, "The reader needs one practice habit with all its boxes under the limits.")
        raise Stop("The first map needs a complete approved pair for a selected habit.")
    season = {"habits": [h for h in kept if h["map"] != first]}
    results = data["tried"].get("landings")
    if rules["dates"] and results and results["tests"][0]["from"]:  # no date: not one throw could be checked
        visible = {tuple(t[k] for k in landing.LOOK) for t in tried["tried"]}
        answers_kept = {tuple(a[k] for k in landing.ANSWER) for a in replies}
        looks = approved_events(results["looks"], rules, left)
        season["landings"] = {
            "tests": results["tests"],
            "looks": [r for r in looks if tuple(r[k] for k in landing.LOOK) in visible],
            "answers": [a for a in results["answers"] if tuple(a[k] for k in landing.ANSWER) in answers_kept],
        }
    if rules["dates"] and "lastMatch" in data["tried"]:
        season["lastMatch"] = last_matches(kept, data["tried"]["lastMatch"], rules["events"])
    path = folder / "model" / "score.json"
    saved = path.read_bytes() if path.exists() and not sample else None
    scored = (
        json.loads(saved, object_pairs_hook=unique) | {"print": sha256(saved).hexdigest()}
        if saved is not None
        else None
    )
    season["tests"] = season_tests(kept, data["tried"], sample, rules["dates"], scored)
    if own in {r["team"] for r in tried["tried"] + weapons["weapons"]}:
        season["ownTeam"] = own
    for key in ("secondHabit", "ownHabits"):
        if key in rules:
            season[key] = rules[key]
    season["permissions"] = {k: rules[k] for k in ("dates", "opponents", "singleRounds", "roundPairs")}
    if not rules["dates"]:
        for h in kept:
            for box in h["boxes"]:
                box["date"] = None
        for record in records:
            record["approvedAt"] = None
        depth = tried.get("depth", {})
        depth.pop("stale", None)
        depth.pop("picks", None)
        for check in depth.get("checks", {}).values():
            for key in ("wider", "sameEvent", "full", "after", "smallLater", "largeLater"):
                check.pop(key, None)
        counts = [h[k] for h in kept for k in ("early", "later", "others")]
        counts.extend(w["held"] for w in weapons["weapons"])
        counts.extend(t["used"] for t in tried["tried"])
        counts.extend(a["count"] for a in replies)
        counts.extend(c[k] for c in depth.get("stands", []) for k in ("early", "later", "others"))
        counts.extend(c[k] for c in depth.get("common", []) for k in ("early", "others"))
        counts.extend(c[k] for c in depth.get("newSpots", []) for k in ("early", "later"))
        counts.extend(c[k] for c in depth.get("comparisons", []) for k in ("with", "without") if c[k])
        for count in counts:
            count.update({"from": "", "to": ""})
        totals["leftOut"]["dates"] = len(counts)
    docs = {
        "places": {"places": {}},
        "habits": {"habits": practice},
        "season": season,
        "tried": tried,
        "answers": {"answers": replies},
        "weapons": weapons,
        "maps": {"maps": worlds[1:]},
    }
    if len(playable) > 1:
        ready = {r["habitId"] for r in records}
        docs["maps"]["examples"] = [
            {"habitId": h["id"], **{k: h[k] for k in ("map", "early", "later", "others")}}
            for h in kept
            if h["id"] in ready
        ]
    for doc in docs.values():
        doc["madeUp"] = sample
    docs.update(world=worlds[0], scenes=records)
    if rules["clips"] and rules["dates"] and rules["singleRounds"] and rules["opponents"]:
        film = data.get("clips")
        need(film and film["madeUp"] is sample, "Rebuild clips.json for this season.")
        selected = {}
        for h in kept:
            for b in h["boxes"]:
                if not b["opponent"] and not rules["clipsWithoutName"]:
                    continue
                key, match, number = h["id"], b["match"], str(b["roundNumber"])
                clip = film["clips"].get(key, {}).get(match, {}).get(number)
                if clip:
                    selected.setdefault(key, {}).setdefault(match, {})[number] = clip
        after = {}
        if after_tables and records:
            after = after_freeze(folder, after_tables, records, keys_by_scene, rules)
        if selected or after:
            docs["clips"] = {"madeUp": sample, "clips": selected}
            if after:
                docs["clips"]["after"] = after
    result = subprocess.run(
        ["node", "--experimental-strip-types", "scripts/season_walks.ts"],
        cwd=ROOT,
        input=json.dumps(docs, allow_nan=False),
        capture_output=True,
        text=True,
    )
    need(
        result.returncode == 0 and result.stdout,
        "The walk builder did not run. Run pnpm install and check Node.",
    )
    files = json.loads(result.stdout)
    if isinstance(files, str):
        raise Stop(files)
    need(len(files) == len(docs), "Check the list of season files.")
    totals.update(files=len(files), maps=len(worlds), habits=len(kept), scenes=len(records))
    return files, totals


def destination(to):
    need(to is not None, "Give a new output folder with --to.")
    need(to.parent.is_dir(), "Missing parent of the output folder.")
    parent = to.parent.resolve(strict=True)
    inside = load.REPO in (parent, *parent.parents)
    if load.REPO.exists():
        inside = inside or any(p.samefile(load.REPO) for p in (parent, *parent.parents))
    need(not inside, "Choose an output folder outside the repo.")
    need(not to.exists() and not to.is_symlink(), "Choose an output folder that does not exist.")
    return parent / to.name


def run(args):
    folder = args.source
    need(folder and folder.is_dir(), "Missing counted folder for --from or DUCK_OUT.")
    need(args.drawn and args.drawn.is_dir(), "Missing folder for --drawn.")
    target = None if args.init or args.check else destination(args.to)
    if args.init:
        bounds = (
            counts(folder, True)["bounds"] if args.made_up else read(folder / "bounds.json", "bounds.json")
        )
        base = template(folder, bounds, args.init, args.made_up)
        path = args.drawn / (args.init + ".json")
        need(not path.exists(), "The drawing already exists.")
        destination(path)
        with path.open("x") as f:
            json.dump(base, f, indent=2)
        print(json.dumps({"files": 1}))
        return
    need(args.settings, "Missing --settings file.")
    data = counts(folder, args.made_up)
    rules = settings(args.settings, data)
    files, totals = prepare(folder, args.drawn, rules, data, args.made_up, args.after_tables)
    if target:
        with TemporaryDirectory(dir=target.parent) as tmp:
            stage = Path(tmp)
            (stage / "season").mkdir()
            for name, body in files.items():
                (stage / name).write_bytes(body.encode())
            destination(target)
            stage.rename(target)
    print(json.dumps(totals))


def main(words=None):
    parser = argparse.ArgumentParser(allow_abbrev=False, exit_on_error=False)
    parser.add_argument("--from", dest="source", type=Path, default=os.getenv("DUCK_OUT"))
    parser.add_argument("--drawn", type=Path)
    parser.add_argument("--settings", type=Path)
    parser.add_argument("--after-tables", type=Path, help="Private lineup tables for approved round clips.")
    parser.add_argument("--made-up", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--to", type=Path)
    mode.add_argument("--init")
    mode.add_argument("--check", action="store_true")
    try:
        run(parser.parse_args(words))
        return 0
    except Stop as error:
        print(error, file=sys.stderr)
    except (ValueError, TypeError, KeyError, AttributeError, IndexError, OSError, argparse.ArgumentError):
        print("Check the input fields and folder permissions.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
