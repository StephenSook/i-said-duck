import numpy as np
import pytest

import stats


def test_the_range_holds_the_raw_rate_when_there_is_a_lot_of_data():
    low, high = stats.shrink_range(500, 1000, [400, 520, 610], [1000, 1000, 1000])
    assert low < 0.5 < high
    assert high - low < 0.06


def test_a_small_sample_is_pulled_towards_the_other_teams():
    others = ([1] * 20, [20] * 20)
    small = stats.shrink_range(6, 10, *others)
    large = stats.shrink_range(60, 100, *others)
    assert sum(small) < sum(large)


def test_a_smaller_sample_has_a_wider_range():
    others = ([0, 5, 10, 15, 20], [20] * 5)
    small, large = stats.shrink_range(5, 10, *others), stats.shrink_range(50, 100, *others)
    assert small[1] - small[0] > large[1] - large[0]


def test_a_spot_nobody_else_used_still_gives_a_range():
    low, high = stats.shrink_range(20, 40, [0, 0, 0], [50, 60, 70])
    assert 0 < low < high < 1


def test_luck_is_the_chance_of_this_many_or_more():
    # Two heads or more in three fair throws: 4 of 8.
    assert stats.luck([2], [3], [5], [10])[0] == pytest.approx(0.5)


def test_benjamini_hochberg_on_a_worked_example():
    p = [0.041, 0.001, 0.5, 0.008, 0.039]
    # 0.05 times 1/5, 2/5, 3/5, 4/5, 1. In order: 0.001, 0.008 pass. 0.039 and 0.041 do not.
    assert stats.beats_luck(p).tolist() == [False, True, False, True, False]
    assert stats.beats_luck([0.04, 0.05]).tolist() == [True, True]
    assert stats.beats_luck(np.array([])).tolist() == []
