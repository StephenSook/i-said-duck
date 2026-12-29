import pytest

import made_up

from .__main__ import main
from .count import Season, adjust, interval, state


def test_planted():
    cases = Season(made_up.read_season().rows).cases()
    assert sorted((v["early"], v["later"], v["state"]) for v in cases.values() if v["habit"]) == [
        ((20, 48), (5, 12), "alive"),
        ((21, 48), (0, 12), "dead"),
        ((21, 48), (6, 12), "alive"),
        ((22, 48), (5, 12), "alive"),
        ((23, 48), (6, 12), "alive"),
        ((24, 48), (7, 12), "alive"),
        ((25, 44), (6, 11), "alive"),
        ((26, 48), (1, 12), "dead"),
        ((28, 48), (3, 12), "unclear"),
        ((29, 48), (0, 12), "dead"),
        ((30, 48), (8, 12), "alive"),
    ]
    assert all(len(v["q"]) == 3 for v in cases.values())


def test_boundaries():
    assert state(4, 10, 2, 10) == "alive"
    assert state(1, 10, 0, 10) == "dead"
    assert state(4, 10, 3, 10) == "unclear"
    assert adjust(dict(enumerate([0.01, 0.03, 0.03, 0.9]))) == pytest.approx(
        {0: 0.04, 1: 0.04, 2: 0.04, 3: 0.9}
    )
    assert sum(interval(5, 10, [(5, 10)])) == pytest.approx(1)


def test_private_failure(tmp_path, capsys):
    assert main([str(tmp_path / "private")]) == 1
    assert capsys.readouterr().out == "{'completed': 0}\n"
    with pytest.raises(ValueError, match=r"^$"):
        Season({"rounds": [], "maps": [], "series": []})


@pytest.mark.parametrize("weapon", ["odin", "operator"])
def test_weapons(weapon):
    tables = made_up.read_season().rows
    first = tables["player_round"][0]
    pair = [
        r
        for r in tables["player_round"]
        if r["series_id"] == first["series_id"] and r["player_id"] == first["player_id"]
    ][:2]
    for r in tables["player_round"]:
        r["weapon"] = "vandal"  # the made-up season has holders of its own
    for r in pair:
        r["weapon"] = weapon
    tables["positions"] = [dict(r, round_seconds=s, x=0, y=s * 30) for r in pair for s in (0, 20, 40)]
    (counts,) = Season(tables).weapons.values()
    assert counts["kept"] == counts["bought"] == 1
    assert counts["moved"] == counts["early"] == counts["late"] == 2
    assert sum(v for k, v in counts.items() if isinstance(k, tuple)) == 6


def test_exact_radius_and_duplicate_casts():
    sample = made_up.Season()
    for day in range(5):
        sample.match(
            "A",
            "B",
            day,
            uses={("A", "turret"): made_up.always(10.1, 10.1), ("B", "turret"): made_up.always(11.9, 12.5)},
        )
    rows = sample.rows
    rows["ability_casts"] *= 2
    result = Season(rows).cases()
    assert len(result) == 2
    for case in result.values():
        assert case["early"] == case["others"] == (48, 48)
        assert not case["habit"]


def test_parquet(tmp_path, capsys):
    sample = made_up.read_season()
    for name, frame in sample.tables().items():
        frame.write_parquet(tmp_path / (name + ".parquet"))
    assert main([str(tmp_path)]) == 0
    output = capsys.readouterr()
    assert not output.err
    assert "'habits': 11" in output.out
    assert all(p not in output.out for p in sample.players)
    sample.tables()["rounds"].head(0).write_parquet(tmp_path / "rounds.parquet")
    assert main([str(tmp_path)]) == 1
    assert capsys.readouterr().out == "{'completed': 0}\n"


def test_thin_and_refitting():
    sample = made_up.Season()
    for day, n in enumerate((12, 4, 3, 2, 0)):
        sample.match("A", "B", day, uses={("A", "turret"): made_up.first(n, 10, 10)})
    (case,) = Season(sample.rows).cases().values()
    assert case["thin"]
    assert case["early"] == (21, 48)
    assert case["state"] == "dead"
    assert case["steady"]["cut one match earlier"] == ("dead", (19, 36), (2, 24), (0, 36))


def test_plant_windows_and_close_range():
    sample = made_up.Season()
    for day in range(5):
        sample.match(
            "A",
            "B",
            day,
            uses={("A", "turret"): made_up.always(10, 10)},
            attack_uses={("B", "spycam"): made_up.always(16, 10, 20)},
        )
    rows = sample.rows
    rows["plants"] = [dict(r, round_seconds=20) for r in rows["rounds"] if r["round_number"] > 1]
    case = Season(rows).cases()["A", "yard", "defender", "turret"]
    assert case["answers"] == {("cypher", "spycam", "s20to40"): (5, 60, 1)}


def test_late_setup_rechecks_minimum():
    sample = made_up.Season()
    for day in range(5):
        sample.match(
            "A",
            "B",
            day,
            live_seconds=lambda i: 60 if i < 9 else 45,
            uses={("A", "turret"): made_up.first(9, 10, 10, 60)},
        )
    (case,) = Season(sample.rows).cases().values()
    assert (case["early"], case["later"], case["others"]) == ((36, 36), (9, 9), (0, 36))
    assert not case["habit"]


def test_death_and_revival():
    from datetime import timedelta

    sample = made_up.Season()
    sample.match("A", "B", 0)
    rows = sample.rows
    player = rows["player_round"][0]
    player["weapon"] = "operator"
    start = rows["rounds"][0]["live_at"]
    rows["life"] = [
        dict(player, at=start + timedelta(seconds=s), lives=alive) for s, alive in ((20, False), (40, True))
    ]
    rows["positions"] = [
        dict(player, second=s, occurred_at=start + timedelta(seconds=s), x=0, y=100 * s)
        for s in (0, 20, 30, 40)
    ]
    result = Season(rows)
    assert result.omitted["dead"] == 2
    (counts,) = result.weapons.values()
    assert sum(n for k, n in counts.items() if isinstance(k, tuple)) == 2


@pytest.mark.parametrize("weapon", ["operator", "odin"])
def test_nonempty_weapon_comparison(weapon):
    import polars as pl

    import weapons

    sample = made_up.Season()
    for day in range(2):
        sample.match("A", "B", day)
    positions = []
    for row in sample.rows["player_round"]:
        if row["side"] == "defender" and row["team_id"] == "A" and row["agent"] == "jett":
            row["weapon"] = weapon
            row["alive"] = row["round_number"] != 2
            for s, x in ((0, 12.0), (20, 17.0), (40, 23.0)):
                positions.append(dict(row, second=s, x=x, y=15.0, map="yard", map_units=True, alive=True))
    _, rounds = sample.loaded()
    (reference,) = weapons.find_views(
        sample.tables()["player_round"], rounds, pl.DataFrame(positions).drop("side", "team_id", "weapon")
    )
    (own,) = Season({**sample.rows, "positions": positions}).weapons.values()
    assert own["held"] == reference["held"]["hits"] == 24
    for name in ("bought", "kept", "early", "late", "moved"):
        assert own[name] == reference[name]
    assert {(c["x"], c["y"]): c["count"] for c in reference["cells"]} == {
        k: n for k, n in own.items() if isinstance(k, tuple)
    }


def test_folder_comparison(tmp_path, capsys):
    from .compare import main as verify

    sample = made_up.Season()
    for day in range(5):
        sample.match("A", "B", day, uses={("A", "turret"): made_up.always(10, 10)})
    for name, frame in sample.tables().items():
        frame.write_parquet(tmp_path / (name + ".parquet"))
    assert verify(["--folder", str(tmp_path)]) == 0
    assert capsys.readouterr().out == "{'cases': 1, 'equal': 1}\n"
    assert verify(["--folder", str(tmp_path / "sensitive")]) == 2
    assert capsys.readouterr().out == "{'completed': 0}\n"
