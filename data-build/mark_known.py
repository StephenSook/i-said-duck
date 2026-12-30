"""Which enemies a team could really know about in a frozen round. Somebody looks, one round at a time.

`python scenes.py` writes `candidates/review.html` in the private folder. Open it, tick the enemies, and it
gives you the commands to run. By hand they look like this:

    python mark_known.py round-id 2 5         enemies 2 and 5 are known in this round
    python mark_known.py round-id             nobody is
    python scenes.py                          rebuild, so the pair carries the marks
    python mark_known.py use habit-id round-id twin seen
                                              we approve this pair for this habit
    python mark_known.py use habit-id round-id twin seen agent
                                              the same, when an AI agent looked for us and no person did
    python mark_known.py use habit-id round-id twin seen us go-around
                                              the same, and both rounds ask the players to go around it

The marks stay in the private folder. An enemy without a mark never leaves this Mac. Nothing but the last
command can approve a pair. `seen` is the print of what the page showed, so nobody approves a round they did
not look at. It refuses a pair with an unmarked round, and a list that was built before the marks. An
approval covers everything we would publish. If one word or place of it changes, it no longer counts.
"""

import json
import sys
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path

FILE = "known.json"
APPROVED = "approved.json"

GOALS = ("clear-with-ability", "ignore", "go-around")
WHO = {"us": "APPROVED BY A PERSON", "coach": "APPROVED BY A PERSON", "agent": "APPROVED BY AN AI AGENT"}


def read(folder: Path, name: str = FILE) -> dict:
    path = folder / name
    return json.loads(path.read_text()) if path.exists() else {}


def _write(folder: Path, name: str, value: dict) -> None:
    (folder / name).write_text(json.dumps(value, indent=1))


def save(folder: Path, scene_id: str, enemies: list[str], numbers: list[int]) -> None:
    if any(not 1 <= n <= len(enemies) for n in numbers):
        raise ValueError(f"Enemy numbers go from 1 to {len(enemies)}.")
    _write(folder, FILE, read(folder) | {scene_id: [enemies[n - 1] for n in sorted(set(numbers))]})


def pairs(folder: Path) -> list[dict]:
    files = sorted((folder / "candidates").glob("*-*.json"))
    return [pair for path in files for pair in json.loads(path.read_text())]


def _ids(pair: dict) -> list[str]:
    return [r["record"]["scene"]["id"] for r in pair["rounds"]]


def _name(pair: dict) -> str:
    return " ".join([pair["rounds"][0]["record"]["habitId"], *_ids(pair)])


def _hash(value) -> str:
    return sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def seen_print(pair: dict) -> str:
    """What a person looked at on the page, all of it, before any mark or approval."""
    rounds = []
    for r in pair["rounds"]:
        record = {k: v for k, v in r["record"].items() if k not in ("approvedBy", "approvedAt")}
        ours = [p for p in record["scene"]["players"] if p["ours"]]
        private = {k: v for k, v in r["private"].items() if k != "marked"}
        rounds.append([record | {"scene": record["scene"] | {"players": ours}}, private])
    return _hash([{k: v for k, v in pair.items() if k not in ("status", "rounds", "print")}, rounds])[:16]


def _published_print(pair: dict, known: dict) -> str:
    """Everything we would publish, known enemies too, and the marks. Only the approval itself is left out."""
    records = [{k: v for k, v in r["record"].items() if k not in ("approvedBy", "approvedAt")}
               for r in pair["rounds"]]  # fmt: skip
    return _hash([records, [sorted(known.get(i, ["no mark"])) for i in _ids(pair)]])


def _built_with(pair: dict, known: dict) -> bool:
    """Was this list built after the marks we have now?"""
    for i, r in zip(_ids(pair), pair["rounds"], strict=True):
        marked, enemies = r["private"]["marked"], r["private"]["enemies"]
        if marked is None or sorted(enemies[n - 1]["player"] for n in marked) != sorted(known[i]):
            return False
    return True


def approve(folder: Path, pair: dict, seen: str, by: str = "us", goal: str | None = None) -> None:
    known = read(folder)
    if goal is not None and goal not in GOALS:
        raise ValueError("The goal is clear-with-ability, ignore or go-around.")
    if by not in WHO:
        raise ValueError("A pair is approved by us, by coach or by agent.")
    if any(i not in known for i in _ids(pair)):
        raise ValueError("Mark both rounds first. If nobody is known, run the command with no numbers.")
    if not _built_with(pair, known):
        raise ValueError("This list was built before the marks. Run scenes.py, then approve.")
    if seen != seen_print(pair):
        raise ValueError("This pair changed after you looked at it. Open the page again.")
    old = read(folder, APPROVED).get(_name(pair))
    if by == "agent" and old and old["by"] != "agent" and old["print"] == _published_print(pair, known):
        raise ValueError("A person approved this pair already. An agent cannot take that over.")
    now = datetime.now(UTC).isoformat(timespec="seconds")
    line = {"by": by, "at": now, "print": _published_print(pair, known)} | ({"goal": goal} if goal else {})
    _write(folder, APPROVED, read(folder, APPROVED) | {_name(pair): line})


def with_approvals(found: list[dict], folder: Path) -> list[dict]:
    """The same pairs, with what is already approved filled in."""
    known, approved = read(folder), read(folder, APPROVED)
    for pair in found:
        pair["print"] = seen_print(pair)
        line = approved.get(_name(pair))
        if line and line["print"] == _published_print(pair, known):
            pair["status"] = WHO[line["by"]]
            for r in pair["rounds"]:
                r["record"] |= {"approvedBy": line["by"], "approvedAt": line["at"]}
    return found


def main(words: list[str]) -> int:
    import load

    if not words:
        print(__doc__)
        return 1
    folder = load.out_dir()
    if words[0] == "use":
        pair = next((p for p in pairs(folder) if _name(p).split() == words[1:4]), None)
        if pair and len(words) in (5, 6, 7):
            approve(folder, pair, *words[4:])
            print("Approved. Run scenes.py again to rebuild.")
            return 0
    else:
        for pair in pairs(folder):
            for r in pair["rounds"]:
                if r["record"]["scene"]["id"] == words[0]:
                    numbers = [int(w) for w in words[1:]]
                    save(folder, words[0], [e["player"] for e in r["private"]["enemies"]], numbers)
                    print(f"{len(set(numbers))} enemies marked as known. Run scenes.py again to rebuild.")
                    return 0
    print("No candidate matches that.")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
