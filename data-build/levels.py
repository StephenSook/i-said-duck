"""Which floor a use was on.

A few maps have walkable floors above each other. Which maps, and the heights that part the floors, come
from the data, so they stay in `levels.json` in the private folder. Every other map is level 0.
"""

import json
from bisect import bisect_right
from pathlib import Path

import numpy as np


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
