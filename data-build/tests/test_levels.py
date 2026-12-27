import polars as pl
import pytest

import levels
from made_up import Season

FLOORS = levels.Floors({"tower": [30.0]})


def test_only_listed_maps_have_floors():
    assert (FLOORS.level("tower", 10), FLOORS.level("tower", 50)) == (0, 1)
    assert (FLOORS.level("yard", 50), FLOORS.level("tower", None)) == (0, 0)


def casts(*heights):
    n = len(heights)
    return pl.DataFrame(
        {"map": ["tower"] * n, "x": [10.0] * n, "y": [10.0] * n, "z": [float(h) for h in heights]}
    )


def test_the_floor_under_a_player_comes_from_uses_nearby():
    ground = levels.Ground(casts(*[10] * 10), FLOORS)
    assert ground.at("tower", 10.5, 10.5) == (0, True)
    assert ground.at("yard", 1, 1) == (0, True)


def test_it_says_when_it_is_not_sure():
    both = levels.Ground(casts(*[10] * 6, *[50] * 5), FLOORS)
    assert both.at("tower", 10, 10) == (0, False)
    assert both.at("tower", 60, 60) == (0, False)  # nobody ever used anything there


def two_floors(low=100, high=500, n=6, x=10.0):
    z = [low + i for i in range(n)] + [high + i for i in range(n)]
    return pl.DataFrame({"map": ["tower"] * 2 * n, "x": [x] * 2 * n, "y": [10.0] * 2 * n, "z": map(float, z)})


def test_the_cut_goes_between_the_floors():
    c = pl.concat([two_floors(), two_floors(150, 420, x=20.0), two_floors(300, 700, x=30.0)])
    squares = levels.stacked(c, "tower")
    assert [(s["below"], s["above"]) for s in squares] == [(105, 500), (155, 420), (305, 700)]
    cut, parted = levels.propose(squares)
    assert parted == 3
    assert 305 < cut <= 420


@pytest.mark.parametrize("change", [{"high": 200}, {"n": 4}, {"n": 0}])
def test_a_slope_or_a_few_uses_is_not_a_second_floor(change):
    assert levels.stacked(two_floors(**change), "tower") == []
    assert levels.propose([]) is None


def test_ten_cases_are_pairs_from_ten_matches():
    s = Season()
    for day in range(24):
        spot = lambda n, d=day: (10.5 + 4 * (d // 2 % 6), 40.5, -5.0) if n < 6 else None  # noqa: E731
        s.match("Teapots", "Lanterns", day, uses={("Teapots", "turret"): spot})
    casts, rounds = s.loaded()
    match = casts["series_id"].rle_id()
    casts = casts.with_columns(z=pl.when(match % 2 == 0).then(100.0).otherwise(500.0))
    cases = levels.ten_cases(casts, rounds, "yard", 300)
    assert [c["weSay"] for c in cases] == [1, 0] * 5
    assert [c["height"] for c in cases] == [500, 100] * 5
    assert len({c["date"] for c in cases}) == 10
    assert all(a["x"] == b["x"] for a, b in zip(cases[::2], cases[1::2], strict=True))
