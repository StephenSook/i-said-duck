"""Where the data lives, and the one place that turns game units into map units.

Nothing here writes inside this repo, and no folder is named here. Set three variables first:
DUCK_RAW is the match data as we got it, DUCK_DATA the tables built from it, DUCK_OUT a private folder.
"""

import json
import os
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import polars as pl

REPO = Path(__file__).resolve().parents[1]

MATCH = ["series_id", "session"]
GAME = [*MATCH, "game_id"]
ROUND = [*GAME, "round_number"]

# Every device we count, and the only agent who has it.
AGENT_OF = {
    "trapwire": "cypher",
    "spycam": "cypher",
    "cyber-cage": "cypher",
    "alarmbot": "killjoy",
    "turret": "killjoy",
    "nanoswarm": "killjoy",
    "razorvine": "vyse",
    "shear": "vyse",
    "arc-rose": "vyse",
    "trademark": "chamber",
    "barrier-mesh": "deadlock",
    "sonic-sensor": "deadlock",
    "annihilation": "deadlock",
}
# Set down within reach, so where the player stood is close to where the device is.
CLOSE_PLACED = ("turret", "trapwire", "alarmbot", "trademark")

UNITS_PER_METRE = 100  # the feed gives centimetres


def _folder(name: str) -> Path:
    where = os.environ.get(name)
    if not where:
        raise KeyError(f"Set {name} first. See docs/METHOD.md.")
    return Path(where).expanduser()


def data_dir() -> Path:
    """The tables built from the match data. Read only."""
    return _folder("DUCK_DATA")


def raw_dir() -> Path:
    """The match data as we got it. Read only."""
    return _folder("DUCK_RAW")


def out_dir() -> Path:
    """Where everything we build goes. Refuses to be inside this repo."""
    out = _folder("DUCK_OUT").resolve()
    if out == REPO or REPO in out.parents:
        raise ValueError("DUCK_OUT is inside the repo. Match output never goes there.")
    out.mkdir(parents=True, exist_ok=True)
    return out


@dataclass(frozen=True)
class Bounds:
    """The playable box of one map, in game units, as the feed gives it."""

    min_x: float
    min_y: float
    max_x: float
    max_y: float

    @property
    def width(self) -> float:
        return (self.max_y - self.min_y) / UNITS_PER_METRE

    @property
    def height(self) -> float:
        return (self.max_x - self.min_x) / UNITS_PER_METRE


def to_map(x, y, b: Bounds):
    """Game units to map units: 1 unit is 1 metre, 0,0 is top left, y goes down.

    The same rule serves every map, and only the box changes:
        map x = (game y - lowest game y) / 100
        map y = (highest game x - game x) / 100
    Game x points forward and game y points right, so forward becomes up. That is a turn, not a
    mirror, and distances do not change.
    """
    return (y - b.min_y) / UNITS_PER_METRE, (b.max_x - x) / UNITS_PER_METRE


def read_bounds() -> dict[str, Bounds]:
    path = out_dir() / "bounds.json"
    if not path.exists():
        raise FileNotFoundError("No bounds.json yet. Run `python replay.py` first.")
    return {name: Bounds(**box) for name, box in json.loads(path.read_text()).items()}


def with_map_units(frame: pl.DataFrame, bounds: dict[str, Bounds]) -> pl.DataFrame:
    """Replace game x and y with map x and y. The frame needs a `map` column."""
    missing = set(frame["map"].unique()) - set(bounds)
    if missing:
        raise ValueError(f"No bounds for {sorted(missing)}")
    box = pl.DataFrame(
        [(n, b.min_y, b.max_x) for n, b in bounds.items()], schema=["map", "_y0", "_x1"], orient="row"
    )
    moved = frame.join(box, on="map", how="left", maintain_order="left").with_columns(
        x=(pl.col("y") - pl.col("_y0")) / UNITS_PER_METRE, y=(pl.col("_x1") - pl.col("x")) / UNITS_PER_METRE
    )
    return moved.drop("_y0", "_x1")


def circle(x: float, y: float, radius: float, corners: int = 24) -> list[dict[str, float]]:
    """The spot as points. The middle is rounded to 1 metre before it leaves this Mac."""
    turn = np.linspace(0, 2 * np.pi, corners, endpoint=False)
    cx, cy = round(x), round(y)
    return [
        {"x": round(cx + radius * float(np.cos(t)), 2), "y": round(cy + radius * float(np.sin(t)), 2)}
        for t in turn
    ]


def tables(folder: Path | None = None) -> dict[str, pl.DataFrame]:
    folder = folder or data_dir()
    names = ("series", "maps", "rounds", "player_round", "ability_casts")
    return {n: pl.read_parquet(folder / f"{n}.parquet") for n in names}


def team_rounds(t: dict[str, pl.DataFrame]) -> tuple[pl.DataFrame, Counter]:
    """One row for each team in each round, with its line-up. Bad rounds are dropped and counted."""
    dropped = Counter()
    valid = (
        t["series"]
        .filter(pl.col("valid"))
        .select(*MATCH, "event", "low_rate", pl.col("started_at").alias("match_start"))
    )
    rounds = t["rounds"].join(valid, on=MATCH, how="inner")
    dropped["rounds in an invalid session"] = t["rounds"].height - rounds.height
    good = rounds.filter(pl.col("side_schedule_ok").fill_null(False))
    dropped["rounds with a broken side order"] = rounds.height - good.height

    m = t["maps"].select(*GAME, "map", "patch", "team1_id", "team1_name", "team2_id", "team2_name")
    good = good.join(m, on=GAME, how="inner", validate="m:1").with_columns(
        live_seconds=(pl.col("ended_at") - pl.col("live_at")).dt.total_microseconds() / 1e6
    )
    five = (
        t["player_round"]
        .sort("agent", "player_id")
        .group_by(*ROUND, "team_id", maintain_order=True)
        .agg(
            pl.col("agent").alias("agents"), pl.col("player_id").alias("players"),
            pl.col("weapon").alias("weapons"),
        )
    )  # fmt: skip
    name = {
        i: pl.when(pl.col("team1_id") == pl.col(i))
        .then(pl.col("team1_name"))
        .otherwise(pl.col("team2_name"))
        .str.strip_chars()  # some names in the feed end in a space
        for i in ("attacker_id", "defender_id")
    }
    sides = []
    for side, mine, theirs in (("attack", "attacker", "defender"), ("defence", "defender", "attacker")):
        sides.append(
            good.select(
                *ROUND, "map", "patch", "event", "match_start", "live_at", "live_seconds", "low_rate",
                pl.lit(side).alias("side"),
                pl.col(f"{mine}_id").alias("team_id"), name[f"{mine}_id"].alias("team"),
                pl.col(f"{theirs}_id").alias("opponent_id"), name[f"{theirs}_id"].alias("opponent"),
                pl.col(f"{mine}_loadout").alias("loadout"),
                pl.col(f"{theirs}_loadout").alias("their_loadout"),
                (pl.col("winner_id") == pl.col(f"{mine}_id")).alias("won"),
            )
        )  # fmt: skip
    every = pl.concat(sides).sort("match_start", *ROUND, "side")
    # A team can change its name in the season. It keeps one id, so every file gets its newest name.
    newest = every.group_by("team_id").agg(pl.col("team").last().alias("newest"))
    every = (
        every.rename({"team": "team_then"})
        .join(newest.rename({"newest": "team"}), on="team_id", validate="m:1")
        .drop("opponent")
        .join(
            newest.rename({"team_id": "opponent_id", "newest": "opponent"}), on="opponent_id", validate="m:1"
        )
    )
    out = every.join(five, on=[*ROUND, "team_id"], how="inner", validate="1:1")
    dropped["team rounds with no line-up"] = 2 * good.height - out.height
    return out.sort("match_start", *ROUND, "side"), dropped


def good_casts(
    t: dict[str, pl.DataFrame], rounds: pl.DataFrame, bounds: dict[str, Bounds]
) -> tuple[pl.DataFrame, Counter]:
    """Every ability use we may count, in map units. Uses the feed marks out of grid stay in."""
    dropped = Counter()
    casts = t["ability_casts"]
    step = casts.filter(pl.col("round_number").is_not_null())
    dropped["uses between rounds"] = casts.height - step.height
    casts, step = step, step.filter((pl.col("quality") == "ok").fill_null(False))
    dropped["uses without a good position"] = casts.height - step.height
    casts, step = step, step.filter(pl.col("x").is_not_null() & pl.col("y").is_not_null())
    dropped["uses with an empty position"] = casts.height - step.height
    keys = rounds.select(*ROUND, "team_id", "map", "side", "match_start")
    out = step.drop("side").join(keys, on=[*ROUND, "team_id"], how="inner", validate="m:1")
    dropped["uses in a dropped round"] = step.height - out.height
    out = with_map_units(out, bounds).select(
        *ROUND, "event_id", "occurred_at", "round_seconds", "team_id", "player_id", "agent", "ability",
        "side", "map", "match_start", "x", "y", "z", "in_grid", "low_rate",
        # The aim turns with the map: right on the map is game y, down is minus game x.
        aim_x=pl.col("aim_y"), aim_y=-pl.col("aim_x"),
    )  # fmt: skip
    return out.sort("occurred_at", "event_id", "player_id", "x", "y"), dropped


def load() -> tuple[pl.DataFrame, pl.DataFrame, Counter]:
    """casts, rounds and how many rows each filter dropped."""
    t = tables()
    rounds, a = team_rounds(t)
    casts, b = good_casts(t, rounds, read_bounds())
    # Not a + b, which forgets every filter that dropped nothing.
    return casts, rounds, Counter({**a, **b})


def positions() -> pl.LazyFrame:
    """Where living players stood, once a second, in map units. Cached in the private folder."""
    path = out_dir() / "positions_map.parquet"
    if not path.exists():
        maps = pl.read_parquet(data_dir() / "maps.parquet").select(*GAME, "map")
        alive = pl.read_parquet(out_dir() / "alive.parquet")
        moved = with_map_units(alive.join(maps, on=GAME, how="inner"), read_bounds())
        moved.select(*ROUND, "player_id", "map", "second", "round_seconds", "x", "y").write_parquet(path)
    return pl.scan_parquet(path)
