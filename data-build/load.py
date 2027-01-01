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
    if frame.is_empty():
        return frame
    missing = set(frame["map"].unique()) - set(bounds)
    if missing:
        raise ValueError(f"No bounds for {sorted(missing)}")
    box = pl.DataFrame(
        [(n, b.min_y, b.max_x) for n, b in bounds.items()], schema=["map", "_y0", "_x1"], orient="row"
    )
    # The left join keeps every row. Each map has one box and only its helper columns go.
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
    if (folder / "damage.parquet").is_file():
        names += ("damage",)
    return {n: pl.read_parquet(folder / f"{n}.parquet") for n in names}


def balance(rows: dict, kind: str, before: int, kept: int, lost: int) -> None:
    if lost < 0 or before != kept + lost:
        raise ValueError(f"Counts for {kind} do not add up: {before} in, {kept} kept, {lost} left out.")
    rows[kind] = {"in": before, "kept": kept, "left out": lost}


def known_starts(t: dict[str, pl.DataFrame]) -> dict[tuple, object]:
    """When each team last played each map, before any match or round is dropped."""
    # A map has its own started_at. Rounds carry the start of the match, so compare that one.
    starts = t["series"].select(*MATCH, pl.col("started_at").alias("match_start"))
    games = t["maps"].join(starts, on=MATCH, how="left", validate="m:1")
    both = [games.select(pl.col(f"team{n}_id").alias("team_id"), "map", "match_start") for n in (1, 2)]
    newest = pl.concat(both).group_by("team_id", "map").agg(pl.col("match_start").max())
    return {(team, board): start for team, board, start in newest.iter_rows()}


def team_rounds(t: dict[str, pl.DataFrame], *, rows=None) -> tuple[pl.DataFrame, Counter]:
    """One row for each team in each round, with its line-up. Bad rounds are dropped and counted."""
    dropped = Counter()
    valid = (
        t["series"]
        .filter(pl.col("valid"))
        .select(*MATCH, "event", "low_rate", pl.col("started_at").alias("match_start"))
    )
    rounds = t["rounds"].join(valid, on=MATCH, how="inner", validate="m:1")
    dropped["rounds in an invalid session"] = t["rounds"].height - rounds.height
    good = rounds.filter(pl.col("side_schedule_ok").fill_null(False))
    dropped["rounds with a broken side order"] = rounds.height - good.height

    m = t["maps"].select(*GAME, "map", "patch", "team1_id", "team1_name", "team2_id", "team2_name")
    mapped = good.join(m, on=GAME, how="inner", validate="m:1")
    dropped["rounds with no map"] = good.height - mapped.height
    attack, defence = pl.col("attacker_id"), pl.col("defender_id")
    one, two = pl.col("team1_id"), pl.col("team2_id")
    teams_match = ((attack == one) & (defence == two)) | ((attack == two) & (defence == one))
    good = mapped.filter((attack != defence) & teams_match).with_columns(
        live_seconds=(pl.col("ended_at") - pl.col("live_at")).dt.total_microseconds() / 1e6
    )
    dropped["rounds with a team not on the map"] = mapped.height - good.height
    if rows is not None:
        balance(rows, "rounds", t["rounds"].height, good.height, dropped.total())
    five = (
        t["player_round"]
        .sort("agent", "player_id")
        .group_by(*ROUND, "team_id", maintain_order=True)
        .agg(
            pl.col("agent").alias("agents"), pl.col("player_id").alias("players"),
            pl.col("weapon").alias("weapons"),
        )
    )  # fmt: skip
    sides = []
    for side, mine, theirs in (("attack", "attacker", "defender"), ("defence", "defender", "attacker")):
        team = pl.col(f"{mine}_id")
        name = pl.when(team == one).then(pl.col("team1_name")).otherwise(pl.col("team2_name"))
        sides.append(
            good.select(
                *ROUND, "map", "patch", "event", "match_start", "live_at", "live_seconds", "low_rate",
                pl.lit(side).alias("side"),
                team.alias("team_id"), name.str.strip_chars().alias("team_then"),
                pl.col(f"{theirs}_id").alias("opponent_id"),
                pl.col(f"{mine}_loadout").alias("loadout"),
                pl.col(f"{theirs}_loadout").alias("their_loadout"),
                pl.when(pl.col("winner_id") == team).then(True)
                .when(pl.col("winner_id") == pl.col(f"{theirs}_id")).then(False).alias("won"),
            )
        )  # fmt: skip
    every = pl.concat(sides).sort("match_start", *ROUND, "side")
    # Both ids occur in every. Left joins attach the newest name without removing either side.
    newest = every.group_by("team_id").agg(pl.col("team_then").last().alias("team"))
    every = every.join(newest, on="team_id", how="left", validate="m:1").join(
        newest.rename({"team_id": "opponent_id", "team": "opponent"}),
        on="opponent_id",
        how="left",
        validate="m:1",
    )
    out = every.join(five, on=[*ROUND, "team_id"], how="inner", validate="1:1")
    missing = every.height - out.height
    dropped["team rounds with no line-up"] = missing
    if rows is not None:
        balance(rows, "team rounds", 2 * good.height, out.height, missing)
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
    # Replace the side column with the side from the round. Count unmatched uses once.
    out = step.drop("side").join(keys, on=[*ROUND, "team_id"], how="inner", validate="m:1")
    dropped["uses in a dropped round"] = step.height - out.height
    out = with_map_units(out, bounds).select(
        *ROUND, "event_id", "occurred_at", "round_seconds", "team_id", "player_id", "agent", "ability",
        "side", "map", "match_start", "x", "y", "z", "in_grid", "low_rate",
        # The aim turns with the map: right on the map is game y, down is minus game x.
        aim_x=pl.col("aim_y"), aim_y=-pl.col("aim_x"),
        aim_z=pl.col("aim_z") if "aim_z" in out.columns else pl.lit(None, pl.Float64),
    )  # fmt: skip
    return out.sort("occurred_at", "event_id", "player_id", "x", "y"), dropped


def load(t=None, *, rows=None) -> tuple[pl.DataFrame, pl.DataFrame, Counter]:
    """casts, rounds and how many rows each filter dropped."""
    if t is None:
        t = tables()
    rounds, a = team_rounds(t, rows=rows)
    casts, b = good_casts(t, rounds, read_bounds())
    if rows is not None:
        balance(rows, "uses", t["ability_casts"].height, casts.height, b.total())
    # Not a + b, which forgets every filter that dropped nothing.
    return casts, rounds, Counter({**a, **b})


def positions() -> pl.LazyFrame:
    """Where living players stood, once a second, in map units. Cached in the private folder."""
    path = out_dir() / "positions_map.parquet"
    if not path.exists():
        maps = pl.read_parquet(data_dir() / "maps.parquet").select(*GAME, "map")
        alive = pl.read_parquet(out_dir() / "alive.parquet")
        # build_all counts missing maps against alive.parquet even when this cache already exists.
        moved = with_map_units(alive.join(maps, on=GAME, how="inner", validate="m:1"), read_bounds())
        moved.select(*ROUND, "player_id", "map", "second", "round_seconds", "x", "y").write_parquet(path)
    return pl.scan_parquet(path)
