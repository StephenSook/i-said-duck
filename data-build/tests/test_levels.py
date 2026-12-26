import polars as pl

import levels

FLOORS = levels.Floors({"tower": [30.0]})


def test_only_listed_maps_have_floors():
    assert (FLOORS.level("tower", 10), FLOORS.level("tower", 50)) == (0, 1)
    assert (FLOORS.level("yard", 50), FLOORS.level("tower", None)) == (0, 0)


def casts(*heights):
    return pl.DataFrame({"map": ["tower"] * len(heights), "x": [10.0] * len(heights), "y": [10.0] * len(heights),
                         "z": [float(h) for h in heights]})  # fmt: skip


def test_the_floor_under_a_player_comes_from_uses_nearby():
    ground = levels.Ground(casts(*[10] * 10), FLOORS)
    assert ground.at("tower", 10.5, 10.5) == (0, True)
    assert ground.at("yard", 1, 1) == (0, True)


def test_it_says_when_it_is_not_sure():
    both = levels.Ground(casts(*[10] * 6, *[50] * 5), FLOORS)
    assert both.at("tower", 10, 10) == (0, False)
    assert both.at("tower", 60, 60) == (0, False)  # nobody ever used anything there
