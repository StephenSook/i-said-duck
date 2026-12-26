"""The whole build, from tables on disk to files in a private folder, on the made-up season."""

import dataclasses
import json

import polars as pl
import pytest

import build_all
import load
import made_up


@pytest.fixture
def folders(tmp_path, monkeypatch):
    data, out = tmp_path / "data", tmp_path / "out"
    data.mkdir()
    out.mkdir()
    s = made_up.read_season()
    t = s.tables()
    for name, frame in t.items():
        frame.write_parquet(data / f"{name}.parquet")
    keys = {k: v for k, v in made_up.SCHEMA["rounds"].items() if k in load.ROUND}
    pl.DataFrame(schema={**keys, "round_seconds": pl.Float64}).write_parquet(data / "plants.parquet")
    (out / "bounds.json").write_text(json.dumps({m: dataclasses.asdict(made_up.BOX) for m in made_up.MAPS}))
    here = t["player_round"].select(*load.ROUND, "player_id").with_columns(
        map=pl.lit("courtyard"), second=pl.lit(0, pl.Int32), round_seconds=pl.lit(0.0),
        x=pl.lit(5.0), y=pl.lit(5.0),
    )  # fmt: skip
    here.write_parquet(out / "positions_map.parquet")
    monkeypatch.setenv("DUCK_DATA", str(data))
    monkeypatch.setenv("DUCK_OUT", str(out))
    return out


def test_the_whole_build(folders, capsys):
    assert build_all.main() == 0
    totals = json.loads(capsys.readouterr().out)
    assert totals["defence"]["habits"] == 5
    assert totals["attack"]["habits"] == 0
    early = json.loads((folders / "habits-defence-early.json").read_text())
    assert len(early) == 5
    assert not any({"later", "state"} & set(h) for h in early)
    again = json.loads((folders / "checks-defence.json").read_text())
    assert all(set(c["again"]) == {"2 m", "3 m", "4 m", "cut one match earlier"} for c in again)


def test_nothing_is_written_when_sql_and_python_differ(folders, monkeypatch):
    monkeypatch.setattr(build_all.check_counts, "differences", lambda a, b: 1)
    with pytest.raises(ValueError, match="Nothing was written"):
        build_all.main()
    assert not list(folders.glob("habits*"))
