"""What attackers did about a setup. Every row is made up."""

import polars as pl
import pytest

import answers
import habits
from made_up import AGENTS, Season, first
from second.count import NOT_AIMED

T, L, K, M = "Teapots", "Lanterns", "Kettles", "Mugs"
SPOT = (60.0, 40.0)
NO_PLANTS = pl.DataFrame(schema={**dict.fromkeys(["series_id", "game_id"], pl.String), "session": pl.Int32,
                                 "round_number": pl.Int32, "round_seconds": pl.Float64})  # fmt: skip


def build(where, aim=(1.0, 0.0), ability="recon-bolt", second=12.0, teams=(L, K)):
    """Teapots hold SPOT in every defence round. The other teams answer from `where`."""
    s = Season()
    for day in range(8):
        other = teams[day % len(teams)]
        s.match(T, other, day, uses={(T, "turret"): first(12, *SPOT)}, defence_rounds=12,
                attack_uses={(other, ability): first(6, *where, second)})  # fmt: skip
    for row in s.rows["ability_casts"]:
        if row["ability"] == ability:
            # map right is game y, map down is minus game x
            row["aim_x"], row["aim_y"] = -aim[1], aim[0]
    casts, rounds = s.loaded()
    return habits.find_habits(casts, rounds), casts, rounds


def test_a_use_aimed_at_the_spot_is_an_answer():
    found, casts, rounds = build((45.0, 40.0))
    a = answers.find_answers(found, casts, rounds, NO_PLANTS)
    assert len(a) == 1
    assert (a[0]["ability"], a[0]["agent"], a[0]["window"], a[0]["teams"]) == (
        "recon-bolt",
        "sova",
        "s0to20",
        2,
    )
    assert a[0]["from"] == {"x": 45, "y": 40}
    assert (a[0]["count"]["hits"], a[0]["count"]["rounds"], a[0]["count"]["series"]) == (48, 96, 8)
    assert set(a[0]) == {"habitId", "ability", "agent", "from", "window", "teams", "count"}


@pytest.mark.parametrize(
    "change",
    [
        {"aim": (-1.0, 0.0)},  # aimed away
        {"where": (20.0, 40.0)},  # too far
        {"ability": "healing-orb"},  # not an answer to a device
        {"second": -3.0},  # before the round is live
    ],
)
def test_what_is_not_an_answer(change):
    found, casts, rounds = build(**{"where": (45.0, 40.0), **change})
    assert answers.find_answers(found, casts, rounds, NO_PLANTS) == []


def test_after_the_plant_does_not_count():
    found, casts, rounds = build((45.0, 40.0))
    keys = ["series_id", "session", "game_id", "round_number"]
    plants = rounds.select(keys).unique().with_columns(round_seconds=pl.lit(5.0))
    assert answers.find_answers(found, casts, rounds, plants) == []


def test_only_rounds_where_the_device_was_set_count():
    found, casts, rounds = build((45.0, 40.0))
    gone = casts.filter(~((pl.col("ability") == "turret") & (pl.col("round_number") <= 3)))
    a = answers.find_answers(found, gone, rounds, NO_PLANTS)
    assert (a[0]["count"]["hits"], a[0]["count"]["rounds"]) == (3 * 8, 9 * 8)


def test_an_answer_seen_in_one_match_only_is_left_out():
    found, casts, rounds = build((45.0, 40.0))
    one = casts["series_id"].min()
    few = casts.filter((pl.col("ability") == "turret") | (pl.col("series_id") == one))
    assert answers.find_answers(found, few, rounds, NO_PLANTS) == []
    assert AGENTS[2] == "sova"


def test_every_ability_is_either_counted_or_left_out_in_writing():
    assert not NOT_AIMED & set(answers.KIND_OF)
    assert {"blast-pack", "relay-bolt", "meddle", "dark-cover"} <= set(answers.KIND_OF)
    assert {"seekers", "m-pulse", "lockdown", "sky-smoke"} <= NOT_AIMED
    assert sum(map(len, answers.KINDS.values())) == len(answers.KIND_OF)
