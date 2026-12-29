"""The finder must find exactly the planted habits on each side."""

import json

import pytest

import check_counts
import habits
import made_up


@pytest.fixture(scope="module")
def season():
    return made_up.read_season()


@pytest.fixture(scope="module")
def planted():
    return json.loads((made_up.FOLDER / "planted.json").read_text())


@pytest.mark.parametrize(("side", "count"), [("defence", 5), ("attack", 6)])
def test_it_finds_only_the_planted_habits(season, planted, side, count):
    found = habits.find_habits(*season.loaded(), side)
    got = {(h["team"], h["map"], h["ability"]): h for h in found}
    want = {(p["team"], p["map"], p["ability"]): p for p in planted["habits"] if p["side"] == side}
    assert len(found) == len(want) == count
    assert set(got) == set(want)
    for key, p in want.items():
        h = got[key]
        assert [h["early"]["hits"], h["early"]["rounds"]] == p["early"]
        assert [h["later"]["hits"], h["later"]["rounds"]] == p["later"]
        assert h["state"] == p["state"]
        middle = [sum(q[c] for q in h["spot"]) / len(h["spot"]) for c in "xy"]
        assert middle == pytest.approx(p["spot"], abs=1)
    states = {"alive", "dead"} if side == "attack" else {"alive", "unclear", "dead"}
    assert {p["state"] for p in want.values()} == states


def test_the_traps_are_tested_and_refused(season, planted):
    cases = {(c.team, c.map, c.ability): c for c in habits.count_cases(*season.loaded())}
    assert len(planted["traps"]) == 3
    for trap in planted["traps"]:
        assert not cases[trap["team"], trap["map"], trap["ability"]].is_habit


@pytest.mark.parametrize("side", ["defence", "attack"])
def test_sql_agrees_on_the_season(season, side):
    mine = check_counts.python_counts(habits.count_cases(*season.loaded(), side))
    assert len(mine) > 50
    assert check_counts.differences(mine, check_counts.sql_counts(season.tables(), side)) == 0


def test_the_saved_files_are_what_the_code_makes_and_say_made_up():
    for name, text in made_up.season_files().items():
        assert (made_up.FOLDER / name).read_text() == text
        assert json.loads(text)["madeUp"] is True
