"""Check aim against the first player hurt. Only aggregate counts leave the build."""

import math
from dataclasses import dataclass

import numpy as np
import polars as pl
from scipy.spatial import cKDTree

import floor
import habits
import load
import made_up
from next_spots import events, point

ABILITIES = (
    "snake-bite",
    "incendiary",
    "hot-hands",
    "nanoswarm",
    "paint-shells",
    "shock-bolt",
    "frag-ment",
    "mosh-pit",
    "special-delivery",
    "razorvine",
    "aftershock",
)
LOOK = ("team", "map", "side", "ability")
ANSWER = ("habitId", "ability", "agent", "window")


def eligible(casts):
    return casts.filter(
        pl.col("ability").is_in(ABILITIES),
        ~pl.col("low_rate"),
        pl.all_horizontal(pl.col(k).is_finite() for k in ("x", "y", "aim_x", "aim_y", "aim_z")),
        (pl.col("aim_x") != 0) | (pl.col("aim_y") != 0),
    )


def link(casts, damage, bounds):
    uses = eligible(casts).with_row_index("_use").sort("occurred_at", maintain_order=True)
    hits = (
        damage.filter(pl.col("kind") == "damaged", pl.col("source").is_in(ABILITIES))
        .select(
            "series_id",
            player_id="attacker",
            ability="source",
            vx="vx",
            vy="vy",
            at=pl.col("at").str.to_datetime(time_zone="UTC").cast(uses.schema["occurred_at"]),
        )
        .sort("at", maintain_order=True)
        .join_asof(
            uses,
            left_on="at",
            right_on="occurred_at",
            by=["series_id", "player_id", "ability"],
            allow_exact_matches=False,
            check_sortedness=False,
        )
        .filter(
            pl.col("at") - pl.col("occurred_at")
            <= pl.duration(seconds=pl.when(pl.col("ability") == "nanoswarm").then(60).otherwise(9))
        )
        .unique("_use", keep="first", maintain_order=True)
        .filter(pl.col("vx").is_finite(), pl.col("vy").is_finite())
    )
    target = load.with_map_units(hits.select("map", x="vx", y="vy"), bounds)
    return hits.with_columns(vx=target["x"], vy=target["y"])


def aim(rows):
    x, y, z = rows.select("aim_x", "aim_y", "aim_z").to_numpy().T
    flat = np.hypot(x, y)
    return np.column_stack((x / flat, y / flat)), np.arctan2(z, flat)


@dataclass
class Model:
    cuts: np.ndarray
    lengths: np.ndarray

    def distance(self, angle):
        return self.lengths[np.searchsorted(self.cuts, angle)]

    def predict(self, rows, shuffle=False):
        direction, angle = aim(rows)
        step = direction * self.distance(angle)[:, None]
        if shuffle:
            step = np.random.default_rng(42).permutation(step)
        return rows.select("x", "y").to_numpy() + step


def fit(rows):
    direction, angle = aim(rows)
    delta = rows.select("vx", "vy").to_numpy() - rows.select("x", "y").to_numpy()
    along = (delta * direction).sum(axis=1)
    cuts = np.quantile(angle, np.arange(1, 12) / 12)
    bins = np.searchsorted(cuts, angle)
    lengths = np.full(12, np.median(along))
    for i in range(12):
        values = along[bins == i]
        if len(values) > 5:
            lengths[i] = np.median(values)
    return Model(cuts, lengths)


def check(hits, casts, floors):
    """Split only series with a usable throw, or the newest part would start too early."""
    first = pl.col("occurred_at").min()
    casts = casts.filter(pl.col("map").is_in(list(floors)))
    order = eligible(casts).group_by("series_id").agg(first).sort("occurred_at", "series_id")
    n = len(order)
    hits = hits.filter(pl.col("map").is_in(list(floors)))
    ranked = hits.join(order.with_row_index("rank"), on="series_id", maintain_order="left")
    days = order["occurred_at"][4 * n // 5 :].dt.date()
    tests, models = [], {}
    for ability in ABILITIES:
        rows = ranked.filter(pl.col("ability") == ability)
        rank = pl.col("rank")
        train = rows.filter(rank < 3 * n // 5)
        tune = rows.filter(rank.is_between(3 * n // 5, 4 * n // 5, closed="left"))
        new = rows.filter(rank >= 4 * n // 5)
        result = {
            "ability": ability,
            "casts": len(new),
            "ring": None,
            "held": None,
            "from": str(days.min()) if len(days) else "",
            "to": str(days.max()) if len(days) else "",
        }
        reason = "few"
        if min(len(train), len(tune)) >= 60:
            model = fit(train)
            ring = math.ceil(np.quantile(errors(model, tune, floors), 0.8))
            misses = errors(model, new, floors)
            held = int((misses <= ring).sum())
            result.update(ring=ring, held=held)
            if len(new) >= 100:
                if 4 * held < 3 * len(new):
                    reason = "coverage"
                elif ring > 15:
                    reason = "wide"
                elif 2 * np.median(misses) >= np.median(errors(model, new, floors, shuffle=True)):
                    reason = "aim"
                else:
                    reason = None
                    models[ability] = model
        tests.append({**result, "reason": reason, "passed": reason is None})
    return tests, models


def settle(steps, bounds, drawing=None):
    """Moves a point that nobody can stand on to the nearest walked place. None without a walked floor.

    The sample has a hand-drawn floor. Other maps use the same squares as floor.py.
    """
    w, h = math.ceil(bounds.width), math.ceil(bounds.height)
    if drawing:

        def inside(x, y):
            return 0 <= x <= w and 0 <= y <= h and not made_up.in_wall(x, y, drawing["walls"])

        walked = np.unique(np.rint(steps.select("x", "y").to_numpy()), axis=0)
        walk = np.array([p for p in walked if inside(*p)])
    else:
        grid = floor.walked(steps, w, h)
        walk = (
            steps.filter(
                pl.col("x").is_between(0, w, closed="left"), pl.col("y").is_between(0, h, closed="left")
            )
            .select("x", "y")
            .to_numpy()
        )
        ix, iy = np.floor(walk).astype(int).T
        walk = walk[grid[iy, ix]]
    if not len(walk):
        return None
    tree = cKDTree(walk)

    def move(points):
        cells = np.rint(points).astype(int)
        if drawing:
            outside = np.array([not inside(x, y) for x, y in cells], bool)
        else:
            squares = np.floor(points).astype(int)
            outside = np.array([not (0 <= x < w and 0 <= y < h and grid[y, x]) for x, y in squares], bool)
        cells[outside] = np.rint(walk[tree.query(points[outside])[1]])
        return cells

    return move


def walked_floors(bounds, walks, drawn=None):
    out = {}
    for board, box in bounds.items():
        steps = walks.filter(pl.col("map") == board).select("player_id", "x", "y").collect()
        move = settle(steps, box, (drawn or {}).get(board)) if len(steps) else None
        if move:
            out[board] = move
    return out


def spots(model, rows, floors, shuffle=False):
    """The places the page draws. The ring is checked on these, never on a point that moves later."""
    points, boards = model.predict(rows, shuffle), rows["map"].to_numpy()
    for board in set(boards):
        points[boards == board] = floors[board](points[boards == board])
    return points


def errors(model, rows, floors, shuffle=False):
    actual = rows.select("vx", "vy").to_numpy()
    return np.linalg.norm(actual - spots(model, rows, floors, shuffle), axis=1)


def estimates(casts, models, floors):
    uses = eligible(casts).filter(pl.col("ability").is_in(list(models)), pl.col("map").is_in(list(floors)))
    out = []
    for (ability,), rows in uses.group_by("ability", maintain_order=True):
        x, y = spots(models[ability], rows, floors).astype(int).T
        out.append(rows.with_columns(x=pl.Series(x), y=pl.Series(y)))
    return pl.concat(out).sort("cast") if out else uses


def places(t, c, base, ring):
    available = t.mark(base)
    out = []
    while len(out) < 3:
        indices = np.flatnonzero(available[c["row"]])
        if len(indices) < 3:
            break
        rows = c["row"][indices]
        xy = np.column_stack((c["x"][indices], c["y"][indices]))
        best, centre = [], 0
        for i, group in enumerate(cKDTree(xy).query_ball_point(xy, ring)):
            hit = np.unique(rows[group])
            if len(hit) > len(best) and len(hit) >= 3 and len(np.unique(t.match[hit])) >= 2:
                best = hit
                centre = i
        if not len(best):
            break
        out.append({"at": point(xy[centre]), "count": habits._count(t, best, base).out()})
        available[best] = False
    return out


def looks(predicted, rounds, by_side, bases, radii):
    out = []
    for side, (cases, _, _) in by_side.items():
        t = habits.Table(predicted, rounds, side)
        bases.update({c.key: c.rows["base"] for c in cases if c.is_habit})
        for ability, c in t.casts.items():
            agent = predicted.filter(pl.col("ability") == ability)["agent"][0]
            for board in sorted(set(t.map[c["row"]])):
                fielded = t.with_agent(board, agent)
                for team in sorted(set(t.team[fielded])):
                    mine = fielded[t.team[fielded] == team]
                    groups = bases.get((team, board, side, ability), {"early": mine})
                    for part in ("early", "later"):
                        if part not in groups:
                            continue
                        base = groups[part]
                        found = places(t, c, base, radii[ability])
                        if found:
                            out.append(
                                {
                                    "team": t.rounds["team"][int(mine[-1])],
                                    "map": board,
                                    "side": side,
                                    "ability": ability,
                                    "part": part,
                                    "places": found,
                                    "events": events(t, base),
                                }
                            )
    return out


def nearby(predicted, throws, radii):
    """A ring needs 3 rounds in 2 matches, as every other place on the map does."""
    rows = {r["cast"]: r for r in predicted.select("cast", *load.ROUND, "x", "y").iter_rows(named=True)}
    out = []
    for key, ids in sorted(throws.items()):
        uses = [rows[i] for i in ids if i in rows]
        if len(uses) < 3:
            continue
        points = [(u["x"], u["y"]) for u in uses]
        played = [tuple(u[k] for k in load.ROUND) for u in uses]
        matches = [tuple(u[k] for k in load.MATCH) for u in uses]
        groups = [
            (len(g), i)
            for i, g in enumerate(cKDTree(points).query_ball_point(points, radii[key[1]]))
            if len({played[j] for j in g}) >= 3 and len({matches[j] for j in g}) >= 2
        ]
        if not groups:
            continue
        hits, best = max(groups, key=lambda g: (g[0], -g[1]))
        out.append(
            {
                **dict(zip(ANSWER, key, strict=True)),
                "at": point(points[best]),
                "hits": hits,
                "throws": len(uses),
            }
        )
    return out


def build(raw, casts, rounds, bounds, walks, by_side, bases, throws, drawn=None):
    floors = walked_floors(bounds, walks, drawn)
    tests, models = check(link(casts, raw["damage"], bounds), casts, floors)
    radii = {t["ability"]: t["ring"] for t in tests if t["passed"]}
    predicted = estimates(casts, models, floors)
    return {
        "tests": tests,
        "looks": looks(predicted, rounds, by_side, bases, radii),
        "answers": nearby(predicted, throws, radii),
    }
