"""Running speed, from made-up movement samples. 4.0 and 5.0 metres a second are invented on purpose."""

import polars as pl
import pytest

import speed


def samples(*groups):
    """(how many, speed, more columns)"""
    rows = []
    for count, pace, more in groups:
        for i in range(count):
            base = {"player": f"p{i % 7}", "game": "g1", "at": 1000.0 * len(rows), "pace": pace, "climb": 0.0,
                    "agent": "sova", "low_rate": False}  # fmt: skip
            rows.append({**base, **more})
    return pl.DataFrame(rows)


NO_MOVES = pl.DataFrame(schema={"player": pl.String, "game": pl.String, "moved_at": pl.Float64})


def test_normal_is_the_lowest_sharp_peak_and_top_the_highest():
    s = samples((300, 4.0, {}), (300, 5.0, {}), *((1, 3 + i / 100, {}) for i in range(250)))
    assert speed.measure(speed.on_foot(s, NO_MOVES), slowest=3.0) == pytest.approx((4.0, 5.0))


def test_a_small_bump_is_not_a_peak():
    s = samples((300, 4.0, {}), (300, 5.0, {}), (3, 7.7, {}))
    assert speed.measure(speed.on_foot(s, NO_MOVES), slowest=3.0) == pytest.approx((4.0, 5.0))


@pytest.mark.parametrize("more", [{"agent": "neon"}, {"low_rate": True}, {"climb": 2.0}])
def test_what_is_not_running_is_left_out(more):
    s = samples((300, 4.0, {}), (300, 5.0, {}), (300, 9.0, more))
    assert speed.on_foot(s, NO_MOVES).height == 600


def test_the_seconds_after_a_dash_are_left_out():
    s = samples(
        (1, 9.0, {"at": 100.0}), (1, 9.0, {"at": 104.0}), (1, 5.0, {"at": 106.0}), (1, 5.0, {"at": 99.0})
    )
    moves = pl.DataFrame({"player": ["p0"], "game": ["g1"], "moved_at": [100.0]})
    assert speed.on_foot(s, moves)["pace"].to_list() == [5.0, 5.0]


def test_no_peak_is_an_error_not_a_guess():
    s = samples(*((1, 3 + i / 50, {}) for i in range(300)))
    with pytest.raises(ValueError, match="no sharp peak"):
        speed.measure(s, slowest=3.0)
