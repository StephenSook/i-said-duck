"""Which floor a use was on.

A few maps have walkable floors above each other. Which maps, and the heights that part the floors, come
from the data, so they stay in `levels.json` in the private folder. Every other map is level 0.

`python levels.py` looks for the height that parts two floors best, on every map, and lists ten uses for a
person to check by eye. It writes `levels-check.md` and never changes `levels.json`.
"""

import json
import sys
from bisect import bisect_right
from pathlib import Path

import numpy as np
import polars as pl

import load


class Floors:
    def __init__(self, cuts: dict[str, list[float]]) -> None:
        self.cuts = {name: sorted(heights) for name, heights in cuts.items()}

    def level(self, map_name: str, z: float | None) -> int:
        heights = self.cuts.get(map_name)
        if not heights or z is None or z != z:
            return 0
        return bisect_right(heights, z)


def read(folder: Path) -> Floors:
    path = folder / "levels.json"
    return Floors(json.loads(path.read_text()) if path.exists() else {})


class Ground:
    """The floor at a place where we know no height: what uses within 1.5 metres of it say."""

    NEAR = 1.5
    AGREE = 0.9
    FEWEST = 5

    def __init__(self, casts, floors: Floors) -> None:
        self.floors = floors
        self.known = {}
        for name in floors.cuts:
            c = casts.filter((casts["map"] == name) & casts["z"].is_not_null())
            level = np.array([floors.level(name, z) for z in c["z"]], int)
            self.known[name] = (c["x"].to_numpy(), c["y"].to_numpy(), level)

    def at(self, map_name: str, x: float, y: float) -> tuple[int, bool]:
        """(level, whether we are sure)."""
        if map_name not in self.known:
            return 0, True
        cx, cy, level = self.known[map_name]
        here = level[(cx - x) ** 2 + (cy - y) ** 2 <= self.NEAR**2]
        if len(here) < self.FEWEST:
            return 0, False
        votes = np.bincount(here)
        return int(votes.argmax()), bool(votes.max() >= self.AGREE * len(here))


SQUARE = 2.0  # metres
STACKED = 150  # game units: two floors are at least this far apart


def stacked(casts: pl.DataFrame, map_name: str) -> list[dict]:
    """Squares of 2 metres where uses come from two separate heights, one above the other."""
    c = casts.filter((pl.col("map") == map_name) & pl.col("z").is_not_null()).sort("z")
    c = c.with_columns(cx=(pl.col("x") / SQUARE).floor(), cy=(pl.col("y") / SQUARE).floor())
    out = []
    for (cx, cy), square in c.group_by("cx", "cy", maintain_order=True):
        z = square["z"].to_numpy()
        if len(z) < 10:
            continue
        jump = np.diff(z)
        i = int(jump.argmax())
        if jump[i] >= STACKED and min(i + 1, len(z) - i - 1) >= 3:
            out.append({"x": cx, "y": cy, "below": float(z[i]), "above": float(z[i + 1]), "uses": len(z)})
    return out


def propose(squares: list[dict]) -> tuple[int, int] | None:
    """(height, how many stacked squares it parts). The middle of the best run, in steps of 10 units."""
    if not squares:
        return None
    low, high = np.array([[s["below"], s["above"]] for s in squares]).T
    tries = np.arange(int(low.min()) // 10 * 10, int(high.max()) + 10, 10)
    parts = ((low[:, None] < tries) & (tries <= high[:, None])).sum(0)
    best = np.flatnonzero(parts == parts.max())
    return int(tries[best[len(best) // 2]]), int(parts.max())


def ten_cases(casts: pl.DataFrame, rounds: pl.DataFrame, map_name: str, cut: float) -> list[dict]:
    """Five squares, and in each the newest use above the cut and the newest below it. Devices only."""
    parted = [s for s in stacked(casts, map_name) if s["below"] < cut <= s["above"]]
    who = rounds.select(*load.ROUND, "team_id", "team", "opponent")
    c = casts.filter((pl.col("map") == map_name) & pl.col("ability").is_in(load.CLOSE_PLACED))
    c = c.filter(pl.col("z").is_not_null()).join(who, on=[*load.ROUND, "team_id"]).sort("occurred_at")
    out, matches = [], set()
    for s in sorted(parted, key=lambda s: -s["uses"]):
        here = c.filter(
            ((pl.col("x") / SQUARE).floor() == s["x"]) & ((pl.col("y") / SQUARE).floor() == s["y"])
        )
        here = here.filter(~pl.col("series_id").is_in(list(matches)))
        pair = [here.filter(pl.col("z") >= s["above"]), here.filter(pl.col("z") <= s["below"])]
        if min(p.height for p in pair) == 0:
            continue
        for level, p in zip((1, 0), pair, strict=True):
            u = p.row(-1, named=True)
            matches.add(u["series_id"])
            out.append({
                "date": str(u["match_start"].date()), "map": map_name, "round": u["round_number"],
                "team": u["team"], "opponent": u["opponent"], "agent": u["agent"], "ability": u["ability"],
                "second": round(u["round_seconds"], 1), "x": round(u["x"]), "y": round(u["y"]),
                "height": round(u["z"]), "weSay": level,
            })  # fmt: skip
        if len(out) == 10:
            break
    return out


TOP = """## Ten uses on {} for a person to look up in the match video

We say 1 for the upper floor and 0 for the lower one. Write what you see in the last column.
Two lines in a row share one square, seen from above. If one line is wrong, the cut is wrong there.

| # | Date | Map | Round | Team | Against | Agent | Device | Second | Height | We say | You saw |"""


def main() -> int:
    casts, rounds, _ = load.load()
    folder = load.out_dir()
    used, lines = read(folder).cuts, ["# Floors by height. Nobody has checked these by eye yet.", ""]
    for name in sorted(casts["map"].unique()):
        squares = stacked(casts, name)
        found = propose(squares)
        words = f"best height {found[0]}, it parts {found[1]} of them" if found else "no height needed"
        lines.append(f"- {name}: {len(squares)} squares with two floors, {words}. In use: {used.get(name)}")
        print(lines[-1][2:])
    for name, cuts in used.items():
        z = casts.filter(pl.col("map") == name)["z"].drop_nulls().to_numpy()
        near = int((abs(z - cuts[0]) <= 50).sum())
        lines += [
            "",
            f"{name}: {near} of {len(z)} uses are within half a metre of the cut, so least sure.",
            "",
        ]
        lines += [*TOP.format(name).splitlines(), "|---" * 12 + "|"]
        keys = ("date", "map", "round", "team", "opponent", "agent", "ability", "second", "height", "weSay")
        cases = ten_cases(casts, rounds, name, cuts[0])
        lines += [f"| {i} | " + " | ".join(str(c[k]) for k in keys) + " | |" for i, c in enumerate(cases, 1)]
        print(f"{name}: {len(cases)} cases to check by eye, {near} of {len(z)} uses close to the cut")
    (folder / "levels-check.md").write_text("\n".join(lines) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
