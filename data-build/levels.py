"""Which floor a use was on.

A few maps have walkable floors above each other. Which maps, and the heights that part the floors, come
from the data, so they stay in `levels.json` in the private folder. Every other map is level 0.
"""

import json
from bisect import bisect_right
from pathlib import Path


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
