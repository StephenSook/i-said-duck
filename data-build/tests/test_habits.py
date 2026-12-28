"""The frozen counting rule. Every team, map and match is made up."""

import random

import numpy as np
import pytest

import check_counts
import habits
from made_up import AGENTS, Season, always, first

T, L = "Teapots", "Lanterns"
SPOT = (30.0, 40.0)


def season(per_match, later, rounds=(12, 12, 12, 12, 12), later_rounds=(10, 10), **more):
    """Teapots put the turret on SPOT in the first n defence rounds of each match."""
    s = Season()
    for day, (hits, size) in enumerate(zip((*per_match, *later), (*rounds, *later_rounds), strict=True)):
        s.match(T, L, day, uses={(T, "turret"): first(hits, *SPOT)}, defence_rounds=size, **more)
    return s


def only(found):
    assert len(found) == 1
    return found[0]


def counts(h):
    return (h["early"]["hits"], h["early"]["rounds"], h["later"]["hits"], h["later"]["rounds"])


def test_30_of_60_then_0_of_20_is_dead():
    h = only(habits.find_habits(*season((6, 6, 6, 6, 6), (0, 0)).loaded()))
    assert counts(h) == (30, 60, 0, 20)
    assert h["state"] == "dead"
    assert (h["team"], h["map"], h["side"], h["agent"], h["ability"]) == (
        T,
        "yard",
        "defence",
        "killjoy",
        "turret",
    )


@pytest.mark.parametrize(
    ("later", "state"),
    [((4, 4), "alive"), ((4, 3), "unclear"), ((2, 1), "unclear"), ((1, 1), "dead")],
)
def test_later_rate_decides_the_state(later, state):
    h = only(habits.find_habits(*season((6, 6, 6, 6, 6), later).loaded()))
    assert h["state"] == state


def test_alive_must_still_be_twice_the_others():
    s = season((12, 12, 12, 12, 12), (5, 5))
    # Lanterns use the same spot in 3 of 10 rounds. Teapots later: 50%, others: 30%.
    for day in range(4):
        s.match(L, "Kettles", day, uses={(L, "turret"): first(9, *SPOT)}, defence_rounds=10)
    h = only([h for h in habits.find_habits(*s.loaded()) if h["team"] == T])
    assert h["others"]["hits"] / h["others"]["rounds"] < 0.5
    assert 2 * h["others"]["hits"] / h["others"]["rounds"] > 10 / 20
    assert h["state"] == "unclear"


@pytest.mark.parametrize("early", [(4, 5, 5, 5, 4), (0, 0, 0, 0, 0)])
def test_under_40_percent_is_no_habit(early):
    assert habits.find_habits(*season(early, (5, 5)).loaded()) == []


def test_40_percent_exactly_is_a_habit():
    assert only(habits.find_habits(*season((5, 5, 5, 5, 4), (5, 5)).loaded()))["early"]["hits"] == 24


def test_the_others_rate_must_be_half_or_less():
    s = season((6, 6, 6, 6, 6), (5, 5))
    for day in range(4):
        s.match(
            "Kettles",
            "Mugs",
            day,
            uses={("Kettles", "turret"): always(*SPOT), ("Mugs", "turret"): always(*SPOT)},
        )
    assert [h["team"] for h in habits.find_habits(*s.loaded())].count(T) == 0


@pytest.mark.parametrize(
    ("early_rounds", "later_rounds"),
    [((12, 12), (12,)), ((7, 7, 7, 8), (10, 10)), ((12, 12, 12), (9,))],
)
def test_too_few_rounds_is_not_tested(early_rounds, later_rounds):
    hits = tuple(early_rounds)
    s = season(hits, tuple(later_rounds), rounds=early_rounds, later_rounds=later_rounds)
    assert [c for c in habits.count_cases(*s.loaded()) if c.team == T] == []


def test_every_round_with_the_agent_counts_even_without_a_use():
    s = season((6, 6, 6, 6, 6), (0, 0))
    no_killjoy = ["chamber", *AGENTS[1:]]
    s.match(T, L, 2, agents={T: no_killjoy})  # they did not field the agent, so nothing changes
    assert counts(only(habits.find_habits(*s.loaded()))) == (30, 60, 0, 20)


def test_last_third_is_rounded_down():
    h = only(
        habits.find_habits(*season((12, 12, 12, 12), (6,), rounds=(12,) * 4, later_rounds=(12,)).loaded())
    )
    assert (h["early"]["series"], h["later"]["series"]) == (4, 1)


def test_two_uses_in_one_round_are_one_hit():
    s = season((6, 6, 6, 6, 6), (0, 0))
    for row in list(s.rows["ability_casts"]):
        s.rows["ability_casts"].append({**row, "event_id": row["event_id"] + "-again"})
    h = only(habits.find_habits(*s.loaded()))
    assert counts(h) == (30, 60, 0, 20)


def test_hits_never_exceed_rounds():
    s = season((12, 12, 12, 12, 12), (10, 10))
    for row in list(s.rows["ability_casts"]):
        s.rows["ability_casts"].append({**row, "event_id": row["event_id"] + "-again"})
    h = only(habits.find_habits(*s.loaded()))
    for part in ("early", "later", "others"):
        assert h[part]["hits"] <= h[part]["rounds"]


def test_the_radius_is_3_metres():
    def spread(n):
        return (30.0, 40.0, -5) if n < 4 else (33.0, 40.0, -5) if n < 6 else (33.1, 40.0, -5)

    s = Season()
    for day in range(6):
        s.match(T, L, day, uses={(T, "turret"): lambda n: spread(n) if n < 5 or n > 8 else None})
    c = only([c for c in habits.count_cases(*s.loaded()) if c.team == T])
    # From 33.0 both 30.0 and 33.1 are inside, so the busiest place is 33.0
    assert (c.early.hits, c.early.rounds) == (4 * 8, 4 * 12)
    assert c.x == pytest.approx(33.0)


def test_ties_take_the_earliest_spot():
    s = Season()
    for day in range(6):
        s.match(T, L, day, uses={(T, "turret"): lambda n: (80, 20, -5) if n < 6 else (10, 70, -5)})
    c = only([c for c in habits.count_cases(*s.loaded()) if c.team == T])
    assert (c.x, c.y) == pytest.approx((80, 20))


def test_a_player_who_changed_teams_never_carries_a_habit_across():
    s = Season()
    for day in range(5):
        s.match(T, L, day, uses={(T, "turret"): always(*SPOT)})
    s.players["Mugs"] = [s.five(T)[0], "Mugs 2", "Mugs 3", "Mugs 4", "Mugs 5"]
    for day in range(5, 7):
        s.match("Mugs", L, day, uses={("Mugs", "turret"): always(*SPOT)})
    cases = habits.count_cases(*s.loaded())
    t = only([c for c in cases if c.team == T])
    assert (t.early.rounds + t.later.rounds, t.early.series + t.later.series) == (60, 5)
    assert [c for c in cases if c.team == "Mugs"] == []


def test_changing_only_later_matches_never_moves_an_early_number():
    early_keys = ("early", "others", "range", "timing", "cells", "spot", "thin", "quality", "patch")
    a = only(habits.find_habits(*season((6, 6, 6, 6, 6), (0, 0)).loaded()))
    s = season((6, 6, 6, 6, 6), (0, 0))
    last_two = {m["series_id"] for m in s.rows["maps"][-2:]}
    for m in s.rows["series"]:
        if m["series_id"] in last_two:
            m["low_rate"] = True
    for m in s.rows["maps"][-2:]:
        m["patch"] = "0.9"
    casts, rounds = s.loaded()
    b_season = season((6, 6, 6, 6, 6), (10, 10))
    b = only(habits.find_habits(*b_season.loaded()))
    c = only(habits.find_habits(casts, rounds))
    assert {k: a[k] for k in early_keys} == {k: b[k] for k in early_keys} == {k: c[k] for k in early_keys}
    assert a["later"] != b["later"]


@pytest.mark.parametrize("seed", range(12))
def test_no_later_match_can_move_an_early_count_in_python_or_sql(seed):
    """The later matches are filled with other uses, places and seconds each time. Early must not notice."""

    def build(rng):
        s = Season()
        for day in range(9):
            late = day >= 6
            s.match(T, L, day, uses={
                (team, "turret"): (lambda n, t=team: (30 + rng.uniform(-9, 9), 40 + rng.uniform(-9, 9),
                                                      rng.uniform(-9, 70)) if rng.random() < 0.7 else None)
                if late else first(8 if team == T else 5, *where)
                for team, where in ((T, SPOT), (L, (32.0, 41.0)))
            })  # fmt: skip
        return s

    a, b = build(random.Random(seed)), build(random.Random(seed + 1000))
    one, two = (habits.count_cases(*s.loaded()) for s in (a, b))
    look = lambda c: (c.key, c.x, c.y, c.early, c.others, c.late_second)  # noqa: E731
    assert [look(c) for c in one] == [look(c) for c in two]
    assert len(one) == 2
    assert [c.later for c in one] != [c.later for c in two]
    first_sql, second_sql = (check_counts.sql_counts(s.tables()) for s in (a, b))
    assert {k: (*v[:2], *v[4:6]) for k, v in first_sql.items()} == {
        k: (*v[:2], *v[4:6]) for k, v in second_sql.items()}  # fmt: skip


def test_others_are_counted_only_before_the_cut():
    s = season((6, 6, 6, 6, 6), (0, 0))
    before = only(habits.find_habits(*s.loaded()))["others"]
    s.match("Kettles", "Mugs", 5.5, uses={("Kettles", "turret"): always(*SPOT)})
    assert only(habits.find_habits(*s.loaded()))["others"] == before
    s.match("Kettles", "Mugs", 2.5, uses={("Kettles", "turret"): always(*SPOT)})
    after = only(habits.find_habits(*s.loaded()))["others"]
    assert (after["hits"], after["rounds"]) == (before["hits"] + 12, before["rounds"] + 24)


def test_a_missing_others_rate_fails_the_build():
    s = season((6, 6, 6, 6, 6), (0, 0), agents={L: ["chamber", *AGENTS[1:]]})
    with pytest.raises(habits.NoOthers):
        habits.find_habits(*s.loaded())


def test_a_late_habit_divides_by_rounds_still_being_played():
    # Set at second 60. Every other round has already ended by second 50.
    s = Season()
    for day in range(8):
        s.match(
            T, L, day, uses={(T, "turret"): lambda n: (30, 40, 60) if n % 2 == 0 else None},
            defence_rounds=16, live_seconds=lambda n: 90.0 if n % 2 == 0 else 50.0,
        )  # fmt: skip
    h = only(habits.find_habits(*s.loaded()))
    assert counts(h) == (48, 48, 16, 16)
    assert len(h["boxes"]) == 64
    assert h["timing"] == {"buy": 0, "s0to20": 0, "s20to40": 0, "after": 48}


def test_an_early_habit_keeps_every_round():
    s = Season()
    for day in range(8):
        s.match(
            T, L, day, uses={(T, "turret"): lambda n: (30, 40, 39) if n % 2 == 0 else None},
            defence_rounds=16, live_seconds=lambda n: 90.0 if n % 2 == 0 else 38.0,
        )  # fmt: skip
    assert counts(only(habits.find_habits(*s.loaded()))) == (48, 96, 16, 32)


def test_attack_uses_the_same_rule_on_attack_rounds():
    s = Season()
    for day in range(7):
        s.match(T, L, day, attack_uses={(T, "turret"): first(6, *SPOT, 10)})
    assert habits.find_habits(*s.loaded()) == []
    h = only(habits.find_habits(*s.loaded(), side="attack"))
    assert h["side"] == "attack"
    assert counts(h) == (30, 60, 12, 24)


def test_thin_when_it_fails_without_its_biggest_match():
    solid = only(habits.find_habits(*season((6, 6, 6, 6, 6), (5, 5)).loaded()))
    thin = only(habits.find_habits(*season((12, 4, 4, 2, 2), (5, 5)).loaded()))
    assert (solid["thin"], thin["thin"]) == (False, True)


def test_boxes_carry_the_counts_and_no_hidden_keys():
    h = only(habits.find_habits(*season((6, 6, 6, 6, 6), (1, 0)).loaded()))
    for part in ("early", "later"):
        mine = [b for b in h["boxes"] if b["part"] == part]
        assert len(mine) == h[part]["rounds"]
        assert sum(b["hit"] for b in mine) == h[part]["hits"]
        assert len({b["match"] for b in mine}) == h[part]["series"]
    text = str(h)
    assert "made-up-0" not in text  # the match key
    assert "Teapots 1" not in text  # a player
    assert h["boxes"][0]["match"] == "M1"
    assert set(h["boxes"][0]) == {
        "hit", "part", "match", "date", "roundNumber", "stood", "event", "patch", "opponent", "agent",
        "weapon", "comp", "window",
    }  # fmt: skip


def test_the_habit_has_exactly_the_shape_of_the_contract():
    h = only(habits.find_habits(*season((6, 6, 6, 6, 6), (1, 0)).loaded()))
    assert set(h) == {
        "id", "team", "map", "side", "agent", "ability", "patch", "early", "later", "spot", "spotLevel",
        "cells", "others", "range", "boxes", "timing", "state", "thin", "quality", "roster", "byEye",
    }  # fmt: skip
    assert set(h["early"]) == {"hits", "rounds", "series", "from", "to"}
    assert all(c["x"] == int(c["x"]) and c["y"] == int(c["y"]) for c in h["cells"])


def test_the_early_view_hides_everything_later():
    h = only(habits.find_habits(*season((6, 6, 6, 6, 6), (1, 0)).loaded()))
    e = habits.early_only(h)
    assert "later" not in e
    assert "state" not in e
    assert {b["part"] for b in e["boxes"]} == {"early"}


def test_roster():
    same = only(habits.find_habits(*season((6, 6, 6, 6, 6), (5, 5)).loaded()))
    assert same["roster"] == "same-five"

    s = Season()
    for day in range(5):
        s.match(T, L, day, uses={(T, "turret"): first(6, *SPOT)})
    s.players[T] = [*s.five(T)[:1], *[f"new {i}" for i in range(4)]]
    for day in range(5, 7):
        s.match(T, L, day, uses={(T, "turret"): first(6, *SPOT)})
    h = only(habits.find_habits(*s.loaded()))
    assert h["roster"] == "changed"

    s = season((6, 6, 6, 6, 6), (5, 5))
    for m in s.rows["maps"][-2:]:
        m["team1_name"] = "New Teapots"
    assert only(habits.find_habits(*s.loaded()))["roster"] == "changed"


def test_roster_looks_at_the_newest_match_too():
    def words(s):
        casts, rounds = s.loaded()
        t = habits.Table(casts, rounds, "defence")
        return habits.roster(t, only([c for c in habits.count_cases(casts, rounds) if c.is_habit]))

    # The same five in every counted match. Then the team plays another map, and we count nothing there.
    s = season((6, 6, 6, 6, 6), (5, 5))
    s.match(T, L, 30, map_name="harbour")
    assert words(s) == {
        "roster": "same-five",
        "kept": 5,
        "now": 5,
        "setterStays": True,
        "renamed": False,
        "oneTeam": True,
    }

    # Four new players there: these numbers are about people who left.
    s = season((6, 6, 6, 6, 6), (5, 5))
    s.players[T] = [*s.five(T)[:1], *[f"new {i}" for i in range(4)]]
    s.match(T, L, 30, map_name="harbour")
    after = words(s)
    assert (after["roster"], after["kept"], after["now"], after["oneTeam"]) == ("changed", 5, 1, False)

    # One new player only, but it is the one who set the device.
    s = season((6, 6, 6, 6, 6), (5, 5))
    setter = AGENTS.index("killjoy")
    s.players[T] = [f"new {i}" if i == setter else p for i, p in enumerate(s.five(T))]
    s.match(T, L, 30, map_name="harbour")
    after = words(s)
    assert (after["roster"], after["now"], after["setterStays"], after["oneTeam"]) == (
        "changed",
        4,
        False,
        False,
    )

    # Somebody else left. It is marked, and it still counts as one team.
    s = season((6, 6, 6, 6, 6), (5, 5))
    s.players[T] = [f"new {i}" if i == (setter + 1) % 5 else p for i, p in enumerate(s.five(T))]
    s.match(T, L, 30, map_name="harbour")
    after = words(s)
    assert (after["roster"], after["now"], after["setterStays"], after["oneTeam"]) == (
        "changed",
        4,
        True,
        True,
    )

    # Two leave, then two more. Each step keeps three, but of the first five only the setter is left.
    s = Season()
    five = s.five(T)
    others = [i for i in range(5) if i != setter]
    for day in range(5):
        s.match(T, L, day, uses={(T, "turret"): first(6, *SPOT)})
    s.players[T] = [f"new {i}" if i in others[:2] else p for i, p in enumerate(five)]
    for day in range(5, 7):
        s.match(T, L, day, uses={(T, "turret"): first(5, *SPOT)})
    s.players[T] = [f"new {i}" if i in others else p for i, p in enumerate(five)]
    s.match(T, L, 30, map_name="harbour")
    after = words(s)
    assert (after["kept"], after["now"], after["setterStays"], after["oneTeam"]) == (3, 3, True, False)

    # A new name in the newest match.
    s = season((6, 6, 6, 6, 6), (5, 5))
    s.match(T, L, 30, map_name="harbour", names={T: "New Teapots"})
    assert (words(s)["roster"], words(s)["renamed"]) == ("changed", True)


def test_checks_recount_at_other_sizes_and_an_earlier_cut():
    casts, rounds = season((6, 6, 6, 6, 6), (0, 0)).loaded()
    case = only([c for c in habits.count_cases(casts, rounds) if c.is_habit])
    c = habits.steadiness(casts, rounds)[case.key]
    assert {k: v["state"] for k, v in c.items()} == {
        "2 m": "dead",
        "3 m": "dead",
        "4 m": "dead",
        "cut one match earlier": "unclear",
    }
    assert c["cut one match earlier"]["early"] == [24, 48]


def test_a_use_exactly_on_the_edge_counts():
    """1.8 and 2.4 metres apart is exactly 3 metres, wherever on the map it is."""
    for tenth in range(0, 900):
        x, y = tenth / 10, (tenth * 7 % 800) / 10
        other = {
            "x": np.array([round(x + 1.8, 1), round(x + 1.81, 2)]),
            "y": np.array([round(y + 2.4, 1)] * 2),
        }
        assert habits._near(other, x, y, habits.RADIUS).tolist() == [True, False]


def test_an_id_has_plain_letters_only():
    assert habits._slug("Équipe Ñandú", "yard", "Kay/O box") == "equipe-nandu-yard-kay-o-box"
