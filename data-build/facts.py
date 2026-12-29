"""Every real number the page needs, in one private file. Only this script writes it.

Run it last, after build_all.py and scenes.py. It writes two files in the private folder:

    facts.real.json    each fact with its count, dates, patch, matches and tag
    filters.json       how many rows each filter dropped, for METHOD.md when the entry opens

It stops if the files it reads do not fit the contract or do not agree with each other. `facts-habits.json`
says which habits the page shows and what for. No player is named, and no match id is in either file.
"""

import json
import sys
from datetime import datetime
from hashlib import sha256
from pathlib import Path

import polars as pl

import contract
import fit
import habits
import levels
import load

TAGS = ("counted in matches", "drawn by us", "answered by real people")
COUNTED = TAGS[0]
HERE = Path(__file__).parent
RULE = ("habits.py", "checks.sql", "load.py")
INPUTS = ("habits-defence", "habits-attack", "checks-defence", "answers", "weapons", "weapons-main-player",
          "totals", "speed", "tried")  # fmt: skip


def span(rounds: pl.DataFrame) -> dict:
    """The dates, patches and matches behind a number."""
    days = rounds["match_start"].dt.date()
    dates = {"from": str(days.min()), "to": str(days.max())}
    return dates | {"matches": rounds.unique(load.MATCH).height, "patch": habits._patches(rounds["patch"])}


def three_rounds(habit: dict) -> list[dict]:
    """Three rounds a person can look up in public video, with why we picked each one.

    Always the newest ones: two early hits near the spot, from two matches if we can, then
    the newest later round that shows how it ended.
    """
    early = [b for b in habit["boxes"] if b["part"] == "early" and b["hit"]][::-1]
    second = next((b for b in early[1:] if b["match"] != early[0]["match"]), early[1])
    gone = habit["state"] == "dead"
    last = [b for b in habit["boxes"] if b["part"] == "later" and b["hit"] != gone][-1:]
    why = (
        "newest early round with a recorded use near the spot",
        "another hit in the same early match"
        if second["match"] == early[0]["match"]
        else "newest one from another early match",
        f"newest later round {'without' if gone else 'with'} a recorded use near the spot",
    )
    return [
        {"date": b["date"], "opponent": b["opponent"], "map": habit["map"], "round": b["roundNumber"],
         "event": b["event"], "patch": b["patch"], "there": b["hit"], "pickedBecause": w}
        for b, w in zip([early[0], second, *last], why, strict=False)
    ]  # fmt: skip


def habit_fact(habit: dict, check: dict, method: str) -> dict:
    later = [b for b in habit["boxes"] if b["part"] == "later"]
    return {
        "tag": COUNTED,
        **{k: habit[k] for k in ("team", "map", "side", "agent", "ability", "early", "later", "others",
                                 "state", "thin", "roster", "quality")},
        "earlyPatch": habit["patch"], "laterPatch": habits._patches(b["patch"] for b in later),
        "events": list(dict.fromkeys(b["event"] for b in habit["boxes"])),
        "range": habit["range"], "rangeFrom": method, "timing": habit["timing"],
        "again": check["again"], "sameAnswerEachWay": check["sameAnswerEachWay"],
        "playersKept": check["roster"]["kept"], "playersNow": check["roster"]["now"],
        "setterStays": check["roster"]["setterStays"], "newName": check["roster"]["renamed"],
    }  # fmt: skip


def weapon_facts(views: list[dict], main_player: list[dict], shown: list[dict]) -> list[dict]:
    """Operator and Odin numbers for the teams and maps the page shows. The squares stay in weapons.json."""
    wanted = {(h["team"], h["map"]) for h in shown}
    return [{"tag": COUNTED, **{k: v for k, v in view.items() if k != "cells"},
             **{k: main[k] for k in ("mainPlayerRounds", "someoneElseRounds")},
             **{k: main[k] for k in ("missingMovement", "change") if k in main}}
            for view, main in zip(views, main_player, strict=True)
            if (view["team"], view["map"]) in wanted]  # fmt: skip


def model_facts(out: Path, found: list[dict]) -> dict:
    path = out / "model" / "score.json"
    if not path.exists():
        return {}
    s = json.loads(path.read_text())
    keys = ("cases", "teams", "raw", "simple", "model")
    sets = {name: {k: s[name][k] for k in keys} for name in ("all", "habits")}
    outside = sum(
        not h["range"][0] <= h["early"]["hits"] / h["early"]["rounds"] <= h["range"][1] for h in found
    )
    return {
        "ships": s["ships"], "scoredAt": s["at"], "planAt": s["plan"]["at"], "planPrint": s["plan"]["sha256"],
        "logScore": sets, "simpleRangesWithoutTheirOwnRate": s["simple ranges"],
        "rangesInUseWithoutTheirOwnRate": outside,
    }  # fmt: skip


def scene_facts(out: Path) -> dict:
    """How close the pairs are, and how many are approved. Not one round is shown here."""
    lists = {}
    for file in sorted((out / "candidates").glob("*-*.json")):
        pairs = json.loads(file.read_text())
        first = pairs[0]["rounds"][0]["record"]["habitId"]
        lists[file.stem] = {
            "habitId": first, "pairs": len(pairs), "closest": min(p["metresApart"] for p in pairs),
            "approved": sum(p["status"] != "NOT APPROVED" for p in pairs),
        }  # fmt: skip
    return lists


def disagreements(read: dict, folder: Path) -> list[str]:
    """What must be true before one number is written."""
    out = [f"{n} times: {fault}" for fault, n in contract.folder_faults(folder)[1].items()]
    total, found = read["totals"]["defence"], read["habits-defence"]
    states = [h["state"] for h in found]
    if (len(found), *(states.count(s) for s in ("alive", "unclear", "dead"))) != tuple(
        total[k] for k in ("habits", "alive", "unclear", "dead")
    ):
        out.append("The habits are not the ones in totals.json")
    again = {c["habitId"]: c["again"]["3 m"] for c in read["checks-defence"]}
    for h in found:
        mine = {
            "state": h["state"],
            **{k: [h[k]["hits"], h[k]["rounds"]] for k in ("early", "later", "others")},
        }
        if again.get(h["id"]) != mine:
            out.append("A habit is not what its own recount says")
    return out


def filters(out: Path, casts: pl.DataFrame, dropped: dict) -> dict:
    replay = out / "replay.json"
    return {
        "rows dropped by each filter": dict(sorted(dropped.items())),
        "kept: uses the feed marks out of grid": casts.filter(~pl.col("in_grid")).height,
        "from the raw files": json.loads(replay.read_text()) if replay.exists() else "run replay.py first",
    }


def all_facts(out: Path, read: dict, casts: pl.DataFrame, rounds: pl.DataFrame, uses: dict) -> dict:
    found = read["habits-defence"]
    if missing := uses.keys() - {h["id"] for h in found}:
        raise ValueError(f"{len(missing)} habits in facts-habits.json do not exist")
    found, method = fit.with_model_ranges(found, casts, rounds, out)
    checks = {c["habitId"]: c for c in read["checks-defence"]}
    shown = [h for h in found if h["id"] in uses]
    fast = rounds.filter(~pl.col("low_rate"))
    whole = {"tag": COUNTED, **span(rounds)}
    recorded = casts.group_by("agent").agg(pl.col("ability").unique().sort()).sort("agent")
    numbers = {
        "matches": whole["matches"],
        "maps played": rounds.unique(load.GAME).height,
        "rounds": rounds.unique(load.ROUND).height,
        "teams": rounds["team_id"].n_unique(),
        "ability uses counted": casts.height,
        "matches recorded about five times a second": fast.unique(load.MATCH).height,
        "matches recorded once a second": whole["matches"] - fast.unique(load.MATCH).height,
    }
    # The running speed was measured in the fast feeds only.
    speed = {"tag": COUNTED, **span(fast), **read["speed"]} if fast.height else None
    return {
        "madeUp": False,
        "writtenBy": "data-build/facts.py",
        "countedAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "rule": {name: sha256((HERE / name).read_bytes()).hexdigest() for name in RULE},
        "inputs": {name: sha256((out / f"{name}.json").read_bytes()).hexdigest() for name in INPUTS},
        "data": {name: {**whole, "value": n} for name, n in numbers.items()},
        "counts": {side: {**whole, **read["totals"][side]} for side in ("defence", "attack")},
        "questions": read["tried"]["depth"]["checks"],
        "firstPicks": read["tried"]["depth"]["picks"],
        "answers": {**whole, **read["totals"]["answers"]},
        "speed": speed,
        "range": {**whole, "method": method, **model_facts(out, found)},
        "floors": {
            n: {**whole, "heights": cut, "checkedByEye": 0} for n, cut in levels.read(out).cuts.items()
        },
        "habits": {h["id"]: habit_fact(h, checks[h["id"]], method) for h in found},
        "shown": {h["id"]: {"for": uses[h["id"]], "seeItYourself": three_rounds(h)} for h in shown},
        "weapons": weapon_facts(read["weapons"], read["weapons-main-player"], shown),
        "pairs": scene_facts(out),
        "abilitiesTheDataRecords": {**whole, "agents": dict(recorded.rows())},
    }


def main() -> int:
    out = load.out_dir()
    read = {name: json.loads((out / f"{name}.json").read_text()) for name in INPUTS}
    wrong = disagreements(read, out)
    if wrong:
        print("\n".join(sorted(set(wrong))))
        print("Nothing was written.")
        return 1
    casts, rounds, _ = load.load()
    dropped = read["totals"]["dropped"]
    use = out / "facts-habits.json"
    facts = all_facts(out, read, casts, rounds, json.loads(use.read_text()) if use.exists() else {})
    (out / "filters.json").write_text(json.dumps(filters(out, casts, dropped), indent=1))
    (out / "facts.real.json").write_text(json.dumps(facts, indent=1))
    print(", ".join(f"{len(facts[k])} {k}" for k in ("habits", "shown", "weapons", "pairs")))
    approved = sum(p["approved"] for p in facts["pairs"].values())
    print(f"ranges from the {facts['range']['method']} method, {approved} pairs approved")
    return 0


if __name__ == "__main__":
    sys.exit(main())
