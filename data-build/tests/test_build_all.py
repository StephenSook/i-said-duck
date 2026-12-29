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
    return write_tables(made_up.read_season(), tmp_path, monkeypatch)


def write_tables(s, tmp_path, monkeypatch):
    data, out = tmp_path / "data", tmp_path / "out"
    data.mkdir()
    out.mkdir()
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


def test_printed_rows_balance_at_each_step(tmp_path, monkeypatch, capsys):
    # madeUp: true. The first three uses lose their round for different reasons.
    s = made_up.Season()
    s.match(
        "Teapots", "Mugs", 0, "courtyard", defence_rounds=4, broken=(3,),
        uses={("Teapots", "turret"): made_up.always(30, 40)},
    )  # fmt: skip
    s.match("Teapots", "Mugs", 1, "courtyard", defence_rounds=1, valid=False)
    s.rows["rounds"][0]["attacker_id"] = "Kettles"
    s.rows["rounds"][1]["game_id"] = "made-up-missing"
    s.rows["player_round"] = [
        r for r in s.rows["player_round"] if r["round_number"] != 5 or r["side"] != "attacker"
    ]
    out = write_tables(s, tmp_path, monkeypatch)
    plants = s.tables()["rounds"].select(load.ROUND).with_columns(round_seconds=pl.lit(20.0))
    plants.write_parquet(load.data_dir() / "plants.parquet")
    assert build_all.main() == 0
    totals = json.loads(capsys.readouterr().out)
    assert totals == json.loads((out / "totals.json").read_text())
    drops = totals["dropped"]
    # A dead player holds no place, so those positions are in the totals and never on the page.
    page = json.loads((out / "tried.json").read_text())["depth"]["dropped"]
    assert "positions while dead" in drops
    assert page == {why: n for why, n in drops.items() if why != "positions while dead"}
    assert drops["rounds with no map"] == drops["rounds with a team not on the map"] == 1
    assert drops["rounds in an invalid session"] == 2
    assert drops["rounds with a broken side order"] == drops["team rounds with no line-up"] == 1
    assert drops["uses in a dropped round"] == 3
    rows = totals["rows"]
    assert rows["rounds"] == {"in": 10, "kept": 5, "left out": 5}
    assert rows["team rounds"] == {"in": 10, "kept": 9, "left out": 1}
    assert rows["uses"] == {"in": 4, "kept": 1, "left out": 3}
    assert rows["player rounds"] == {"in": 95, "kept": 45, "left out": 50}
    assert rows["positions"] == {"in": 95, "kept": 45, "left out": 50}
    assert rows["plants"] == {"in": 10, "kept": 4, "left out": 6}
    for row in rows.values():
        assert row["in"] == row["kept"] + row["left out"]
    assert sum(row["left out"] for row in rows.values()) == sum(drops.values())


def test_positions_without_maps_are_counted_even_on_a_second_build(tmp_path, monkeypatch, capsys):
    s = made_up.Season()
    s.match("Teapots", "Mugs", 0, "courtyard", defence_rounds=1)
    out = write_tables(s, tmp_path, monkeypatch)
    cache = out / "positions_map.parquet"
    here = pl.read_parquet(cache).head(1).drop("map")
    missing = here.with_columns(game_id=pl.lit("made-up-missing"))
    pl.concat([here, missing]).write_parquet(out / "alive.parquet")
    (out / "replay.json").write_text(json.dumps({"madeUp": True, "alive": {"all positions": 3, "ours": 2}}))
    cache.unlink()
    for _ in range(2):
        assert build_all.main() == 0
        totals = json.loads(capsys.readouterr().out)
        assert totals["dropped"]["positions with no map"] == 1
        assert totals["dropped"]["positions while dead"] == 1
        assert totals["rows"]["positions"] == {"in": 3, "kept": 1, "left out": 2}
    here.head(0).write_parquet(cache)
    with pytest.raises(ValueError, match="positions do not add up"):
        build_all.main()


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
