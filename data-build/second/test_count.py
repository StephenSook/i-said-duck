import pytest

import made_up

from .__main__ import main
from .count import Season, adjust, interval, state


def test_planted():
    cases = Season(made_up.read_season().rows).cases()
    assert sorted((v["early"], v["later"], v["state"]) for v in cases.values() if v["habit"]) == [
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
    assert sum(interval(5, 10, 5, 10)) == pytest.approx(1)


def test_private_failure(tmp_path, capsys):
    assert main([str(tmp_path / "private")]) == 1
    assert capsys.readouterr().out == "{'completed': 0}\n"
    with pytest.raises(ValueError, match=r"^$"):
        Season({"rounds": [], "maps": [], "series": []})


def test_weapons():
    tables = made_up.read_season().rows
    first = tables["player_round"][0]
    pair = [
        r
        for r in tables["player_round"]
        if r["series_id"] == first["series_id"] and r["player_id"] == first["player_id"]
    ][:2]
    for r in pair:
        r["weapon"] = "odin"
    tables["positions"] = [dict(r, round_seconds=s, x=0, y=s * 30) for r in pair for s in (0, 20, 40)]
    assert Season(tables).weapons["odin", "kept", "moved"] == 1
