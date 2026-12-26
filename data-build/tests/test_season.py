"""The finder test: a made-up season with five planted habits. It must find those five and nothing else."""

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


def test_it_finds_the_five_planted_habits_and_nothing_else(season, planted):
    found = habits.find_habits(*season.loaded())
    got = {(h["team"], h["map"], h["ability"]): h for h in found}
    want = {(p["team"], p["map"], p["ability"]): p for p in planted["habits"]}
    assert len(want) == 5
    assert set(got) == set(want)
    for key, p in want.items():
        h = got[key]
        assert [h["early"]["hits"], h["early"]["rounds"]] == p["early"]
        assert [h["later"]["hits"], h["later"]["rounds"]] == p["later"]
        assert h["state"] == p["state"]
        middle = [sum(q[c] for q in h["spot"]) / len(h["spot"]) for c in "xy"]
        assert middle == pytest.approx(p["spot"], abs=1)
    assert {p["state"] for p in want.values()} == {"alive", "unclear", "dead"}


def test_nothing_is_planted_on_attack(season):
    assert len(habits.count_cases(*season.loaded(), side="attack", no_others=[])) > 10
    assert habits.find_habits(*season.loaded(), side="attack") == []


def test_the_traps_are_tested_and_refused(season, planted):
    cases = {(c.team, c.map, c.ability): c for c in habits.count_cases(*season.loaded())}
    assert len(planted["traps"]) == 3
    for trap in planted["traps"]:
        assert not cases[trap["team"], trap["map"], trap["ability"]].is_habit


def test_sql_agrees_on_the_season(season):
    mine = check_counts.python_counts(habits.count_cases(*season.loaded()))
    assert len(mine) > 50
    assert check_counts.differences(mine, check_counts.sql_counts(season.tables())) == 0


def test_the_saved_files_are_what_the_code_makes_and_say_made_up():
    for name, text in made_up.season_files().items():
        assert (made_up.FOLDER / name).read_text() == text
        assert json.loads(text)["madeUp"] is True
