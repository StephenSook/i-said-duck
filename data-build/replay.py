"""Read the match files themselves: map boxes, deaths and revives, with undone events taken out.

Then build the table of where living players stood. Run once: `python replay.py`.
"""

import csv
import io
import json
import sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime
from pathlib import Path

import orjson
import polars as pl
import zstandard

import load

DIES = {"player-killed-player", "player-selfkilled-player", "player-teamkilled-player"}
RISES = {"player-revived-player", "player-selfrevived-player"}
WATCHED = DIES | RISES | {"player-used-ability"}


def honour_undo(events):
    """Drop each event that the feed later takes back, and the taking back itself.

    An undo is the same name with `-!`. It removes the newest matching event of the same game,
    actor and target.
    """
    kept: list = []
    open_ = defaultdict(list)
    for e in events:
        kind = e["kind"].replace("-!", "-", 1)
        key = (e["game"], kind, e["actor"], e["target"])
        if kind != e["kind"]:
            if open_[key]:
                kept[open_[key].pop()] = None
            continue
        open_[key].append(len(kept))
        kept.append(e)
    return [e for e in kept if e is not None]


def only_alive(positions: pl.DataFrame, changes: pl.DataFrame, rounds: pl.DataFrame, keys: list[str]):
    """Keep a position only if the player was alive then. The instant of death counts as dead.

    `changes` holds `lives` = False for a death and True for a revive. `rounds` gives each round's start
    and end, so a death never carries into the next round.
    """
    who = [*keys, "round_number", "player_id"]
    inside = (
        changes.join(rounds, on=keys, how="inner")
        .filter((pl.col("at") >= pl.col("starts")) & (pl.col("at") <= pl.col("ends")))
        .select(*who, "at", "lives")
        .sort("at")
    )
    out = positions.sort("at").join_asof(inside, on="at", by=who, strategy="backward", check_sortedness=False)
    return out.filter(pl.col("lives").fill_null(True)).drop("lives")


def _read(path: Path):
    with io.BufferedReader(zstandard.open(path, "rb"), 1 << 20) as src:
        for line in src:
            yield orjson.loads(line)


def scan(job: tuple[str, str]):
    """One match file: deaths and revives that stand, ability uses that stand, and map boxes."""
    series_id, file = job
    boxes: dict[str, set] = {}
    seen: Counter = Counter()
    session, game, events, out = 0, None, [], []

    def close():
        for e in honour_undo(events):
            if e["kind"] == "player-used-ability":
                seen["uses", series_id, session, e["game"]] += 1
            else:
                lives = e["kind"] in RISES
                out.append((series_id, session, e["game"], e["target"], e["at"], lives, e["kind"]))

    for env in _read(load.raw_dir() / file):
        at = datetime.fromisoformat(env["occurredAt"])
        for e in env["events"]:
            kind = e["type"]
            if kind == "grid-started-feed":
                close()
                session, game, events = session + 1, None, []
            elif kind == "series-started-game":
                game = e["target"]["id"]
            elif kind == "series-!started-game":
                game = None
            base = kind.replace("-!", "-", 1)
            if base in WATCHED:
                events.append(
                    {"kind": kind, "actor": e["actor"].get("id"), "target": e["target"].get("id"),
                     "at": at, "game": game}
                )  # fmt: skip
                if base != kind:
                    seen["undone"] += 1
            for g in (e.get("seriesState") or {}).get("games") or []:
                m = g.get("map") or {}
                if m.get("bounds"):
                    lo, hi = m["bounds"]["min"], m["bounds"]["max"]
                    boxes.setdefault(m["name"], set()).add((lo["x"], lo["y"], hi["x"], hi["y"]))
    close()
    return out, boxes, seen


def main() -> int:
    out = load.out_dir()
    with (load.raw_dir() / "val/series.csv").open(encoding="utf-8-sig", newline="") as src:
        jobs = [(r["series_id"], r["file"]) for r in csv.DictReader(src)]
    rows, boxes, seen = [], defaultdict(set), Counter()
    with ProcessPoolExecutor(6) as pool:
        for r, b, s in pool.map(scan, jobs, chunksize=4):
            rows += r
            seen.update(s)
            for name, box in b.items():
                boxes[name] |= box
    split = {n: len(b) for n, b in boxes.items() if len(b) != 1}
    if split or not boxes:
        raise ValueError(f"A map has more than one box, or none was read: {split}")
    names = ("min_x", "min_y", "max_x", "max_y")
    (out / "bounds.json").write_text(
        json.dumps({n: dict(zip(names, next(iter(b)), strict=True)) for n, b in sorted(boxes.items())})
    )
    changes = pl.DataFrame(
        rows, schema=[*load.GAME, "player_id", "at", "lives", "kind"], orient="row", infer_schema_length=None
    ).with_columns(pl.col("session").cast(pl.Int32), pl.col("at").dt.cast_time_unit("us"))
    changes.write_parquet(out / "life.parquet")
    uses = pl.DataFrame(
        [(*k[1:], n) for k, n in seen.items() if k[0] == "uses"], schema=[*load.GAME, "uses"], orient="row"
    ).with_columns(pl.col("session").cast(pl.Int32))
    uses.write_parquet(out / "raw_uses.parquet")
    print(f"read {len(jobs)} files, {len(boxes)} maps, {changes.height} deaths and revives that stand")
    print(f"taken back by the feed: {seen['undone']}")
    stand = dict(changes.group_by("kind").len().sort("kind").rows())
    _note(
        "events", {"files": len(jobs), "taken back": seen["undone"], "deaths and revives that stand": stand}
    )
    print(changes.group_by("kind").len().sort("kind").rows())
    return 0


def _note(name: str, value: dict) -> None:
    """Keep the totals in the private folder, for METHOD.md when the entry opens."""
    path = load.out_dir() / "replay.json"
    kept = json.loads(path.read_text()) if path.exists() else {}
    path.write_text(json.dumps(kept | {name: value}, indent=1))


def build_alive() -> None:
    """Positions of living players from the raw deaths, compared with the older table."""
    out = load.out_dir()
    rounds = pl.read_parquet(load.data_dir() / "rounds.parquet").select(
        *load.ROUND, pl.col("live_at").alias("starts"), pl.col("ended_at").alias("ends")
    )
    pos = pl.read_parquet(load.data_dir() / "positions.parquet").rename({"occurred_at": "at"})
    changes = pl.read_parquet(out / "life.parquet").drop("kind")
    alive = only_alive(pos, changes, rounds, load.GAME).sort(*load.ROUND, "player_id", "second")
    alive.write_parquet(out / "alive.parquet")
    old = pl.read_parquet(load.data_dir() / "positions_alive.parquet")
    keys = [*load.ROUND, "player_id", "second"]
    print("all positions", pos.height, "ours", alive.height, "older table", old.height)
    ours_only = alive.join(old, on=keys, how="anti").height
    print("ours only", ours_only)
    extra = old.join(alive, on=keys, how="anti").rename({"occurred_at": "at"})
    died = changes.filter(~pl.col("lives")).select(*load.GAME, "player_id", "at").unique()
    same = extra.join(died, on=[*load.GAME, "player_id", "at"], how="semi").height
    print("older only", extra.height, "of them at the instant of a death", same)

    casts = pl.read_parquet(load.data_dir() / "ability_casts.parquet").filter(pl.col("in_grid"))
    merged = pl.read_parquet(load.data_dir() / "cast_charges.parquet")
    table = pl.concat([casts.select(load.GAME), merged.select(load.GAME)]).group_by(load.GAME).len()
    raw = pl.read_parquet(out / "raw_uses.parquet")
    both = table.join(raw, on=load.GAME, how="left")
    bad = both.filter(pl.col("len") != pl.col("uses").fill_null(-1)).height
    print("ability uses in the feed that stand:", both["uses"].sum(), "in the tables:", both["len"].sum())
    print("games where the two differ:", bad, "of", both.height)
    _note(
        "alive",
        {
            "all positions": pos.height,
            "ours": alive.height,
            "older table": old.height,
            "ours only": ours_only,
            "older only": extra.height,
            "older only, at the instant of a death": same,
            "uses in the feed that stand": both["uses"].sum(),
            "uses in the tables": both["len"].sum(),
            "games where the uses differ": bad,
            "games": both.height,
        },
    )


if __name__ == "__main__":
    if sys.argv[1:] == ["alive"]:
        build_alive()
    else:
        sys.exit(main())
