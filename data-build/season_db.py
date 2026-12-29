"""The made-up season as one database file, so anybody can run the second count by hand.

`uv run python season_db.py` writes out/made-up.duckdb. WebStorm and DataGrip know the file already
(.idea/dataSources.xml). Open checks.sql there and run it: it counts defence at 3 metres.
"""

from pathlib import Path

import duckdb

import check_counts
import made_up

HERE = Path(__file__).parent
SEASON = HERE.parent / "content" / "made-up" / "season"


def write(tables: dict, to: Path) -> Path:
    to.parent.mkdir(exist_ok=True)
    to.unlink(missing_ok=True)
    with duckdb.connect(to) as db:
        for name, frame in {**tables, "device": check_counts.devices()}.items():
            db.register("now", frame.to_arrow())
            db.execute(f"CREATE TABLE {name} AS SELECT * FROM now")
            db.unregister("now")
    return to


if __name__ == "__main__":
    # Only our own season. A real one must never end up in a file inside this folder.
    print(write(made_up.read_season(SEASON).tables(), HERE / "out" / "made-up.duckdb"))
