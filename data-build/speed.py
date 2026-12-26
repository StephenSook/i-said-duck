"""How fast players run, measured from real movement. Prints two numbers and how much they can move.

The match data carries the player's own speed in movement samples taken about five times a second around
each ability use. The game moves a running player at a few fixed speeds, one for each kind of item in
hand, so the samples pile up in sharp peaks. Normal is the lowest sharp peak, a player with a rifle out.
Top is the highest, a player with only a knife out.

Left out: the feeds that record once a second, jumps, falls and stairs, the seconds after a dash,
teleport or boost, and the one agent who can sprint for as long as her energy lasts.
"""

import csv
import io
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime

import numpy as np
import orjson
import polars as pl
import zstandard

import load

SPRINTER = "neon"
MOVES = (
    "tailwind", "updraft", "high-gear", "blast-pack", "shrouded-step", "from-the-shadows", "gatecrash",
    "dimensional-drift", "rendezvous", "refract", "light-speed", "stim-beacon", "rolling-thunder",
)  # fmt: skip
SKIP_AFTER = 5.0  # seconds after a move
FLAT = 0.01  # metres a second up or down
SLOWEST_RUN = 4.5  # below this a player walks, crouches or has only started to move
PEAK_SHARE = 0.02  # a peak holds at least this share of the running samples
BIN = 0.02


def _samples(file: str) -> list[tuple]:
    out = []
    with io.BufferedReader(zstandard.open(load.raw_dir() / file, "rb"), 1 << 18) as src:
        for line in src:
            s = orjson.loads(line)
            at = datetime.fromisoformat(s["occurred_at"]).timestamp()
            for name in ("frame_before", "frame_after"):
                f = s[name]
                if f and abs(f["offset_ms"]) <= 250:
                    v = f["velocity"]
                    pace = float(np.hypot(v["x"], v["y"])) / load.UNITS_PER_METRE
                    when = round(at + f["offset_ms"] / 1000, 3)
                    out.append((s["series_id"], s["game_id"], s["player_id"], when, pace, v["z"] / 100))
    return out


def on_foot(samples: pl.DataFrame, moves: pl.DataFrame) -> pl.DataFrame:
    """Only samples of a player running on flat ground at the faster feed."""
    kept = samples.filter(
        ~pl.col("low_rate") & (pl.col("agent") != SPRINTER) & (pl.col("climb").abs() < FLAT)
    ).sort("at")
    near = kept.join_asof(
        moves.sort("moved_at"), left_on="at", right_on="moved_at", by=["game", "player"], strategy="backward",
        check_sortedness=False,
    )  # fmt: skip
    # A sample in the instant of the dash already shows the dash.
    return near.filter(((pl.col("at") - pl.col("moved_at")) > SKIP_AFTER).fill_null(True)).drop("moved_at")


def peaks(samples: pl.DataFrame, slowest: float = SLOWEST_RUN, share: float = PEAK_SHARE) -> list[float]:
    """Speeds where samples pile up: a bin that holds its share and stands well above its neighbours."""
    pace = samples["pace"].to_numpy()
    pace = pace[pace >= slowest]
    if not len(pace):
        return []
    slot = np.round(pace / BIN).astype(int)
    count = np.bincount(slot, minlength=slot.max() + 6)
    found = []
    for i in np.flatnonzero(count >= share * len(pace)):
        around = [count[j] for j in (i - 5, i - 4, i - 3, i + 3, i + 4, i + 5) if 0 <= j < len(count)]
        if count[i] == count[max(0, i - 2) : i + 3].max() and count[i] >= 5 * max(
            1.0, float(np.mean(around))
        ):
            found.append(round(float(np.median(pace[slot == i])), 2))
    return found


def measure(samples: pl.DataFrame, slowest: float = SLOWEST_RUN, share: float = PEAK_SHARE):
    """(normal, top) in metres a second."""
    found = peaks(samples, slowest, share)
    if len(found) < 2:
        raise ValueError(f"Found {len(found)} peaks, no sharp peak for both speeds. Not guessing.")
    return found[0], found[-1]


def straight_runs(alive: pl.DataFrame, steps: int) -> np.ndarray:
    """A second look, from where players stood once a second: speed over straight runs of `steps` seconds."""
    who = [*load.ROUND, "player_id"]
    d = alive.sort(*who, "second").with_columns(
        *(pl.col(c).shift(1).over(who).alias(f"{c}_1") for c in ("x", "y")),
        *(pl.col(c).shift(steps).over(who).alias(f"{c}_n") for c in ("x", "y", "second", "round_seconds")),
    )
    step = ((pl.col("x") - pl.col("x_1")) ** 2 + (pl.col("y") - pl.col("y_1")) ** 2).sqrt() / 100
    d = d.with_columns(step=step).with_columns(
        path=pl.col("step").rolling_sum(steps).over(who), least=pl.col("step").rolling_min(steps).over(who),
        net=((pl.col("x") - pl.col("x_n")) ** 2 + (pl.col("y") - pl.col("y_n")) ** 2).sqrt() / 100,
        took=pl.col("round_seconds") - pl.col("round_seconds_n"),
    )  # fmt: skip
    d = d.filter(
        (pl.col("second") - pl.col("second_n") == steps) & (pl.col("least") > 3) & (pl.col("took") > 0.8 * steps)
        & (pl.col("net") > 0.98 * pl.col("path"))
    )  # fmt: skip
    return (d["net"] / d["took"]).to_numpy()


def main() -> int:
    out = load.out_dir()
    path = out / "speed_samples.parquet"
    if not path.exists():
        with (load.raw_dir() / "val/series.csv").open(encoding="utf-8-sig", newline="") as src:
            files = [r["ability_supplement"] for r in csv.DictReader(src) if r["ability_supplement"]]
        with ProcessPoolExecutor(6) as pool:
            rows = [r for part in pool.map(_samples, files, chunksize=8) for r in part]
        names = ["series_id", "game", "player", "at", "pace", "climb"]
        pl.DataFrame(rows, schema=names, orient="row").unique().write_parquet(path)
    t = {
        n: pl.read_parquet(load.data_dir() / f"{n}.parquet")
        for n in ("series", "player_round", "ability_casts")
    }
    slow = t["series"].select("series_id", "low_rate").unique()
    agent = t["player_round"].select(
        pl.col("game_id").alias("game"), pl.col("player_id").alias("player"), "agent"
    )
    samples = (
        pl.read_parquet(path)
        .join(slow, on="series_id")
        .join(agent.unique(), on=["game", "player"], how="inner")
    )
    moves = t["ability_casts"].filter(pl.col("ability").is_in(MOVES)).select(
        pl.col("player_id").alias("player"), pl.col("game_id").alias("game"),
        moved_at=pl.col("occurred_at").dt.epoch("us") / 1e6,
    )  # fmt: skip
    foot = on_foot(samples, moves)
    normal, top = measure(foot)
    running = foot.filter(pl.col("pace") >= SLOWEST_RUN)
    print(f"samples read {samples.height}, on foot {foot.height}, running {running.height}")
    print(f"normal {normal}, top {top}, all peaks {peaks(foot)}")
    over = running.filter(pl.col("pace") > top * 1.01).height / running.height
    print(f"running samples more than 1% above top: {over:.2%}")
    for share in (0.01, 0.03, 0.05):
        print(f"peak needs {share:.0%} of samples: {peaks(foot, share=share)}")
    every = samples.filter(~pl.col("low_rate"))
    print("nothing left out except the slow feed:", peaks(every))
    halves = [foot.filter(pl.col("game").hash(7) % 2 == i) for i in (0, 1)]
    print("two random halves of the games:", [measure(h) for h in halves])
    fast = t["series"].filter(~pl.col("low_rate")).select(load.MATCH)
    alive = pl.read_parquet(out / "alive.parquet").join(fast, on=load.MATCH, how="semi")
    for steps in (3, 4, 5, 6):
        v = straight_runs(alive, steps)
        q = np.quantile(v, [0.25, 0.5, 0.75, 0.95]).round(2).tolist()
        print(f"straight runs of {steps} s: {len(v)}, quarter, middle, three quarters, 95%: {q}")
    (out / "speed.json").write_text(json.dumps({"runSpeed": normal, "topSpeed": top}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
