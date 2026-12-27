"""The second luck script against the first one, on made-up rows."""

import math

import pytest

import luck_again
import made_up
import stats
from made_up import Season, first

T, L, K = "Teapots", "Lanterns", "Kettles"


def season():
    s = Season()
    for n in range(12):
        uses = {
            (T, "turret"): first(8, 30, 40),
            (L, "turret"): first(n % 3, 30, 40),
            (K, "turret"): first(2, 80, 40),
        }
        s.match(T, (L, K)[n % 2], n, uses=uses)
    return s


@pytest.mark.parametrize(
    ("hits", "tried", "others"), [(1, 5, (1, 10)), (4, 6, (30, 400)), (60, 90, (20, 100)), (6, 6, (5, 10))]
)
def test_the_chance_added_by_hand(hits, tried, others):
    rate = others[0] / others[1]
    want = sum(math.comb(tried, k) * rate**k * (1 - rate) ** (tried - k) for k in range(hits, tried + 1))
    assert luck_again.chance(hits, tried, *others) == pytest.approx(want, rel=1e-9)
    assert luck_again.chance(hits, tried, *others) == pytest.approx(stats.luck([hits], [tried], *others)[0])


def test_the_edges_of_the_chance():
    assert luck_again.chance(0, 5, 1, 10) == luck_again.chance(3, 5, 10, 10) == 1
    assert luck_again.chance(1, 5, 0, 10) == 0


def test_the_correction_counts_every_try():
    chances = {"a": 0.2, "b": 0.01, "c": 0.04, "d": 0.02, "e": 0.9}
    assert luck_again.passing(chances) == {"b", "d"}
    assert luck_again.passing({"a": 0.05, "b": 0.05}) == {"a", "b"}
    assert luck_again.passing({"a": 0.06}) == luck_again.passing({}) == set()


def test_both_scripts_agree():
    s = season()
    a, b = luck_again.first(*s.loaded()), luck_again.again(s.tables())
    assert luck_again.gaps(a, b) == []
    units = ("round", "team in each match", "match")
    assert set(a) == set(units)
    # Eight matches are early, and the Teapots hit in all of them. By round there are 96 tries.
    case = next(k for k, v in b["round"].items() if v[2])
    assert [b[u][case][0][:2] for u in units] == [(64, 96), (8, 8), (8, 8)]


def test_a_side_with_no_case_has_no_answer():
    s = season()
    assert luck_again.first(*s.loaded(), "attack") == luck_again.again(s.tables(), "attack") == {}


def test_both_scripts_agree_on_the_saved_season():
    s = made_up.read_season()
    a, b = luck_again.first(*s.loaded()), luck_again.again(s.tables())
    assert sum(v[2] for v in b["round"].values()) > 0
    assert luck_again.gaps(a, b) == []


def test_a_gap_is_seen():
    s = season()
    a, b = luck_again.first(*s.loaded()), luck_again.again(s.tables())
    key = next(iter(b["match"]))
    counts, p, habit, good = b["match"][key]
    for other in (
        (counts, p * 1.001 + 1e-6, habit, good),
        (counts, p, habit, not good),
        ((0, 1, 0, 1), p, habit, good),
    ):
        assert luck_again.gaps(a, b | {"match": b["match"] | {key: other}}) == [("match", key)]
    assert luck_again.gaps(a, b | {"match": {}})
