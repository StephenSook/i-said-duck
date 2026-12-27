"""Which enemies a team could really know about in a frozen round. A person decides, one round at a time.

`python scenes.py` writes `candidates/review.html` in the private folder. Open it, tick the enemies, and it
gives you the commands to run. By hand they look like this:

    python mark_known.py round-id 2 5         enemies 2 and 5 are known in this round
    python mark_known.py round-id             nobody is
    python mark_known.py use habit-id round-id twin    a person approves this pair for this habit

The marks stay in the private folder. An enemy without a mark never leaves this Mac. Nothing but the third
command can approve a pair, and it refuses a pair with an unmarked round. If a scene changes after that,
the approval no longer counts. Run scenes.py again to rebuild.
"""

import json
import sys
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path

FILE = "known.json"
APPROVED = "approved.json"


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


def _print_of(pair: dict, known: dict) -> str:
    """Changes when a place, a seat or a mark changes, so an old approval cannot cover a new scene."""
    seats = [[p for p in r["record"]["scene"]["players"] if p["ours"]] for r in pair["rounds"]]
    marks = [known.get(i) for i in _ids(pair)]
    return sha256(json.dumps([_ids(pair), seats, marks], sort_keys=True).encode()).hexdigest()


def approve(folder: Path, pair: dict, by: str = "us") -> None:
    known = read(folder)
    if by not in ("us", "coach"):
        raise ValueError("A pair is approved by us or by coach.")
    if any(i not in known for i in _ids(pair)):
        raise ValueError("Mark both rounds first. If nobody is known, run the command with no numbers.")
    now = datetime.now(UTC).isoformat(timespec="seconds")
    line = {"by": by, "at": now, "print": _print_of(pair, known)}
    _write(folder, APPROVED, read(folder, APPROVED) | {_name(pair): line})


def with_approvals(found: list[dict], folder: Path) -> list[dict]:
    """The same pairs, with what a person already approved filled in."""
    known, approved = read(folder), read(folder, APPROVED)
    for pair in found:
        line = approved.get(_name(pair))
        if line and line["print"] == _print_of(pair, known):
            pair["status"] = "APPROVED BY A PERSON"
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
        if pair:
            approve(folder, pair, *words[4:5])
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
    print("No candidate has that id.")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
