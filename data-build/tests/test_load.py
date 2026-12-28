"""The filters and the map units. One made-up row for each kind we drop, and one we keep."""

import numpy as np
import polars as pl
import pytest

import load
from made_up import BOX, Season, always


def test_map_units_are_metres_from_the_top_left():
    x, y = load.to_map(np.array([BOX.max_x, BOX.min_x]), np.array([BOX.min_y, BOX.max_y]), BOX)
    assert (x[0], y[0]) == (0, 0)
    assert (x[1], y[1]) == (BOX.width, BOX.height) == (120, 90)


def test_map_units_turn_but_never_mirror_or_stretch():
    # forward (game x) is up, right (game y) is right, and 100 game units are 1 metre
    x, y = load.to_map(np.array([0.0, 100.0, 0.0]), np.array([0.0, 0.0, 100.0]), BOX)
    assert (x[1] - x[0], y[1] - y[0]) == pytest.approx((0, -1))
    assert (x[2] - x[0], y[2] - y[0]) == pytest.approx((1, 0))


def test_the_loader_uses_the_same_rule_as_to_map():
    s = Season()
    s.match(
        "Teapots",
        "Lanterns",
        0,
        uses={("Teapots", "turret"): lambda n: (31.0, 42.0, -3.0) if n == 0 else None},
    )
    casts, _ = s.loaded()
    assert casts.select("x", "y").rows() == [pytest.approx((31.0, 42.0))]


def test_an_unknown_map_stops_the_build():
    s = Season()
    s.match("Teapots", "Lanterns", 0, uses={("Teapots", "turret"): always(30, 40)})
    t = s.tables()
    rounds, _ = load.team_rounds(t)
    with pytest.raises(ValueError, match="No bounds"):
        load.good_casts(t, rounds, {"other": BOX})


def one_match(**more):
    s = Season()
    s.match("Teapots", "Lanterns", 0, uses={("Teapots", "turret"): always(30, 40)}, **more)
    return s


def test_a_space_at_the_end_of_a_team_name_goes():
    t = one_match().tables()
    t["maps"] = t["maps"].with_columns(pl.col("team1_name", "team2_name") + " ")
    rounds, _ = load.team_rounds(t)
    assert set(rounds["team"]) | set(rounds["opponent"]) == {"Teapots", "Lanterns"}


def test_a_team_that_changes_its_name_has_one_name_everywhere():
    s = Season()
    for day in (0, 1):
        s.match("Teapots", "Lanterns", day, uses={("Teapots", "turret"): always(30, 40)})
    t = s.tables()
    first = t["maps"]["series_id"].min()
    old = pl.when(pl.col("series_id") == first).then(pl.lit("Old Pots")).otherwise(pl.col("team1_name"))
    t["maps"] = t["maps"].with_columns(old.alias("team1_name"))
    rounds, _ = load.team_rounds(t)
    assert set(rounds["team"]) == set(rounds["opponent"]) == {"Teapots", "Lanterns"}
    assert set(rounds["team_then"]) == {"Old Pots", "Teapots", "Lanterns"}


def dropped(s):
    t = s.tables()
    rounds, a = load.team_rounds(t)
    casts, b = load.good_casts(t, rounds, {"yard": BOX})
    return casts, rounds, a + b


def test_an_invalid_session_is_dropped():
    casts, rounds, n = dropped(one_match(valid=False))
    assert (casts.height, rounds.height) == (0, 0)
    assert n["rounds in an invalid session"] == 24


def test_a_round_with_a_broken_side_order_is_dropped():
    casts, rounds, n = dropped(one_match(broken=(3,)))
    assert (casts.height, rounds.height) == (11, 46)
    assert n["rounds with a broken side order"] == 1
    assert n["uses in a dropped round"] == 1


def test_missing_map_counts_only_rounds_that_passed_the_side_check():
    s = one_match(defence_rounds=1, broken=(2,))
    s.rows["maps"].clear()
    casts, rounds, n = dropped(s)
    assert (casts.height, rounds.height) == (0, 0)
    assert n == {"rounds with a broken side order": 1, "rounds with no map": 1, "uses in a dropped round": 1}
    assert all(frame.is_empty() for frame in s.loaded())


@pytest.mark.parametrize("side", ["attacker_id", "defender_id"])
@pytest.mark.parametrize("team", ["Mugs", None])
def test_both_sides_go_when_a_team_is_not_on_the_map(side, team):
    s = one_match(defence_rounds=1)
    s.rows["rounds"][0][side] = team
    casts, rounds, n = dropped(s)
    assert rounds["round_number"].to_list() == [2, 2]
    assert casts.is_empty()
    assert n == {"rounds with a team not on the map": 1, "uses in a dropped round": 1}


def test_duplicate_sessions_cannot_multiply_rounds():
    t = one_match(defence_rounds=1).tables()
    t["series"] = pl.concat([t["series"], t["series"]])
    with pytest.raises(pl.exceptions.ComputeError, match="m:1"):
        load.team_rounds(t)


def test_a_team_round_with_no_line_up_is_dropped():
    s = one_match()
    gone = s.rows["player_round"][0]
    same = ("series_id", "session", "game_id", "round_number", "team_id")
    s.rows["player_round"] = [r for r in s.rows["player_round"] if any(r[k] != gone[k] for k in same)]
    _, rounds, n = dropped(s)
    assert (rounds.height, n["team rounds with no line-up"]) == (47, 1)  # 24 rounds, two teams


@pytest.mark.parametrize(
    ("change", "kind", "left"),
    [
        ({"round_number": None}, "uses between rounds", 11),
        ({"quality": "gap_exceeded"}, "uses without a good position", 11),
        ({"quality": None}, "uses without a good position", 11),
        ({"x": None}, "uses with an empty position", 11),
        ({"in_grid": False}, None, 12),
    ],
)
def test_each_kind_of_use(change, kind, left):
    s = one_match()
    s.rows["ability_casts"][0].update(change)
    casts, _, n = dropped(s)
    assert casts.height == left
    assert sum(n.values()) == (1 if kind else 0)
    if kind:
        assert n[kind] == 1


def test_output_never_goes_inside_the_repo(monkeypatch):
    monkeypatch.setenv("DUCK_OUT", str(load.REPO / "data-build" / "out"))
    with pytest.raises(ValueError, match="inside the repo"):
        load.out_dir()
