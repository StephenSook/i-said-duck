"""The map floor: only squares of 1 metre where three or more different players walked.

Walls, doorways and place names are not in the data. They are drawn by hand, and the page says so.
`python floor.py` writes one SVG for each map into the private folder. None of them enters this repo.
"""

import sys

import numpy as np
import polars as pl

import load

FEWEST_PLAYERS = 3
LOOSE = 0.75  # the outline may cut a corner by this many metres
SMALLEST = 3.0  # square metres. Smaller islands and holes are dropped.


def walked(steps: pl.DataFrame, width: int, height: int) -> np.ndarray:
    """A grid[y, x] of squares with enough different players. `steps` needs player_id, x and y."""
    grid = np.zeros((height, width), bool)
    cells = (
        steps.select(
            "player_id", cx=pl.col("x").floor().cast(pl.Int64), cy=pl.col("y").floor().cast(pl.Int64)
        )
        .filter(pl.col("cx").is_between(0, width - 1) & pl.col("cy").is_between(0, height - 1))
        .group_by("cx", "cy")
        .agg(pl.col("player_id").n_unique().alias("players"))
        .filter(pl.col("players") >= FEWEST_PLAYERS)
    )
    grid[cells["cy"].to_numpy(), cells["cx"].to_numpy()] = True
    return grid


def area(loop: list[tuple[float, float]]) -> float:
    """Signed, so a hole has the other sign."""
    x, y = np.array(loop, float).T
    return float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y) / 2)


def _loops(grid: np.ndarray) -> list[list[tuple[int, int]]]:
    """Walk round every block with the floor on the right hand side. At a corner touch, turn right."""
    g = np.pad(grid, 1)
    edges: dict[tuple[int, int], list[tuple[int, int]]] = {}
    for y, x in zip(*np.nonzero(g), strict=True):
        a, b = int(x) - 1, int(y) - 1
        if not g[y - 1, x]:
            edges.setdefault((a, b), []).append((a + 1, b))
        if not g[y, x + 1]:
            edges.setdefault((a + 1, b), []).append((a + 1, b + 1))
        if not g[y + 1, x]:
            edges.setdefault((a + 1, b + 1), []).append((a, b + 1))
        if not g[y, x - 1]:
            edges.setdefault((a, b + 1), []).append((a, b))
    loops = []
    while edges:
        start = next(iter(edges))
        here, way, loop = start, None, []
        while True:
            ends = edges[here]
            if way is None or len(ends) == 1:
                nxt = ends[0]
            else:
                right = (here[0] - way[1], here[1] + way[0])  # y goes down, so this is a right turn
                nxt = right if right in ends else ends[0]
            ends.remove(nxt)
            if not ends:
                del edges[here]
            loop.append(here)
            way = (nxt[0] - here[0], nxt[1] - here[1])
            here = nxt
            if here == start:
                break
        loops.append(loop)
    return loops


def _simplify(points: np.ndarray, loose: float) -> list[int]:
    """Douglas-Peucker. Which points of an open line to keep, first and last always."""
    keep, todo = {0, len(points) - 1}, [(0, len(points) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        line = points[b] - points[a]
        off = points[a + 1 : b] - points[a]
        length = np.hypot(*line)
        gap = np.abs(line[0] * off[:, 1] - line[1] * off[:, 0]) / length if length else np.hypot(*off.T)
        worst = int(gap.argmax())
        if gap[worst] > loose:
            m = a + 1 + worst
            keep.add(m)
            todo += [(a, m), (m, b)]
    return sorted(keep)


def outlines(grid: np.ndarray) -> list[list[tuple[float, float]]]:
    out = []
    for loop in _loops(grid):
        if abs(area(loop)) < SMALLEST:
            continue
        p = np.array(loop, float)
        # Split at two far corners, so a closed line can be treated as two open ones.
        a = int((p[:, 0] + p[:, 1]).argmin())
        p = np.roll(p, -a, axis=0)
        b = int(np.hypot(*(p - p[0]).T).argmax())
        ring = np.vstack([p, p[:1]])
        first, second = _simplify(ring[: b + 1], LOOSE), _simplify(ring[b:], LOOSE)
        chosen = [*first[:-1], *(b + i for i in second[:-1])]
        if len(chosen) >= 3:
            out.append([(float(x), float(y)) for x, y in ring[chosen]])
    return out


def path(grid: np.ndarray) -> str:
    return "".join("M" + "L".join(f"{x:g} {y:g}" for x, y in loop) + "Z" for loop in outlines(grid))


def to_svg(grid: np.ndarray) -> str:
    height, width = grid.shape
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}">'
        f'<path fill="currentColor" fill-rule="evenodd" d="{path(grid)}"/></svg>'
    )


def grid_of(map_name: str) -> np.ndarray:
    bounds = load.read_bounds()[map_name]
    steps = load.positions().filter(pl.col("map") == map_name).select("player_id", "x", "y").collect()
    return walked(steps, int(np.ceil(bounds.width)), int(np.ceil(bounds.height)))


def draw_floor(map_name: str) -> str:
    return to_svg(grid_of(map_name))


def main() -> int:
    folder = load.out_dir() / "floors"
    folder.mkdir(exist_ok=True)
    for name in load.read_bounds():
        svg = draw_floor(name)
        (folder / f"{name}.svg").write_text(svg)
        print(f"{len(svg) / 1000:.0f} KB, {svg.count('M')} shapes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
