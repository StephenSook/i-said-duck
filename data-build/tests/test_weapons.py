"""The Operator and Odin view. Every row is made up."""

import polars as pl
import pytest

import weapons
from made_up import Season

T, L = "Teapots", "Lanterns"
WHO = f"{T} 5"  # the holder


def build(hold, walk, matches=2, defence_rounds=5, dies=(), extras=None, weapon="operator"):
    """`hold(n)` says who has the weapon in round n. `walk` is {second: (x, y)} for the holder."""
    s = Season()
    for day in range(matches):
        s.match(T, L, day, defence_rounds=defence_rounds)
    for p in s.rows["player_round"]:
        if p["side"] == "defender" and p["team_id"] == T:
            if p["player_id"] in hold(p["round_number"]):
                p["weapon"] = weapon
            p["alive"] = p["round_number"] not in dies
    t = s.tables()
    _, rounds = s.loaded()
    rows = []
    for r in rounds.filter((pl.col("team_id") == T) & (pl.col("side") == "defence")).iter_rows(named=True):
        key = (r["series_id"], r["session"], r["game_id"], r["round_number"])
        steps = walk(r) if callable(walk) else walk
        rows += [(*key, player, second, "yard", x, y) for player in hold(r["round_number"])
                 for second, (x, y) in steps.items()]  # fmt: skip
        rows += [(*key, f"{L} {i}", 0, "yard", 100.0, 40.0) for i in range(1, 6)]
    names = ["series_id", "session", "game_id", "round_number", "player_id", "second", "map", "x", "y"]
    positions = pl.DataFrame(rows, schema=names, orient="row").with_columns(
        pl.col("session").cast(pl.Int32), pl.col("round_number").cast(pl.Int32)
    )
    views = weapons.find_views(t["player_round"], rounds, positions, extras=extras)
    return [v for v in views if v["side"] == "defence"]


STILL = {0: (30.0, 40.0), 20: (31.0, 40.0), 40: (31.0, 41.0)}


def test_windows_count_each_round_once_and_split_after_second_20():
    extras = []
    a, b, c = (10.0, 40.0), (20.0, 40.0), (30.0, 40.0)
    walk = {0: a, 1: a, 20: b, 21: c, 39: c, 40: a, 41: b}
    view = build(lambda n: [WHO], walk, extras=extras, weapon="odin")[0]
    cells = [{"x": x, "y": 40, "level": 0, "count": 10} for x in (10, 20, 30)]
    assert view["cells"] == cells
    assert extras[0]["windows"] == {
        "map": view["map"],
        "minCell": weapons.MIN_CELL,
        "s0to20": cells[:2],
        "s20to40": [cells[0], cells[2]],
    }
    assert extras[0]["change"]["changed"] is False
    assert WHO not in str(extras)


def test_one_round_in_each_window_only_reaches_the_minimum_together():
    def walk(r):
        if r["round_number"] != 1:
            return {}
        second = 20 if r["match_start"].day == 1 else 21
        return {second: (30.0, 40.0)}

    extras = []
    view = build(lambda n: [WHO], walk, extras=extras)[0]
    assert view["cells"] == [{"x": 30, "y": 40, "level": 0, "count": 2}]
    assert extras[0]["windows"]["s0to20"] == []
    assert extras[0]["windows"]["s20to40"] == []


@pytest.mark.parametrize(
    ("walk", "moved", "missing"),
    [
        ({}, 0, 10),
        ({0: (30.0, 40.0)}, 0, 10),
        ({0: (30.0, 40.0), 20: (31.0, 40.0)}, 0, 10),
        (STILL, 0, 0),
        ({**STILL, 20: (35.0, 40.0)}, 0, 0),
        ({0: (30.0, 40.0), 20: (36.0, 40.0)}, 10, 0),
        ({20: (30.0, 40.0), 40: (36.0, 40.0)}, 10, 0),
    ],
)
def test_missing_and_small_moves_are_separate(walk, moved, missing):
    extras = []
    view = build(lambda n: [WHO], walk, extras=extras)[0]
    assert view["held"]["hits"] == 10
    assert view["moved"] == moved
    assert extras[0]["missingMovement"] == missing


def test_the_shape_and_the_counts():
    views = build(lambda n: [WHO] if n <= 4 else [], STILL)
    assert len(views) == 1
    v = views[0]
    assert set(v) == {"team", "map", "side", "weapon", "held", "bought", "kept", "agents", "moved", "forward",
                      "back", "early", "late", "cells"}  # fmt: skip
    assert (v["held"]["hits"], v["held"]["rounds"], v["held"]["series"]) == (8, 10, 2)
    assert v["agents"] == [{"agent": "jett", "rounds": 8}]
    assert (v["moved"], v["forward"], v["back"], v["early"], v["late"]) == (0, 0, 0, 0, 0)


def test_bought_again_after_a_death_and_kept_after_a_round_survived():
    v = build(lambda n: [WHO], STILL, dies=(2,))[0]
    # In each match: round 1 bought, 2 kept, 3 bought after the death, 4 and 5 kept.
    assert (v["bought"], v["kept"]) == (4, 6)


def test_nothing_is_kept_over_the_side_swap_or_in_extra_rounds():
    s = Season()
    s.match(T, L, 0, defence_rounds=14)
    p = [{**r, "weapon": "operator"} for r in s.rows["player_round"] if r["player_id"] == WHO]
    _, rounds = s.loaded()
    kept = weapons._holders(pl.DataFrame(p), rounds).filter(pl.col("kept"))["round_number"].to_list()
    assert sorted(kept) == [*range(2, 13), *range(14, 25)]


@pytest.mark.parametrize(
    ("walk", "want"),
    [
        (
            {0: (30, 40), 20: (50, 40), 40: (50, 40)},
            {"moved": 10, "forward": 10, "back": 0, "early": 10, "late": 0},
        ),
        (
            {0: (30, 40), 20: (30, 40), 40: (10, 40)},
            {"moved": 10, "forward": 0, "back": 10, "early": 0, "late": 10},
        ),
        ({0: (30, 40), 20: (30, 40)}, {"moved": 0, "forward": 0, "back": 0, "early": 0, "late": 0}),
    ],
)
def test_moves(walk, want):
    v = build(lambda n: [WHO], {k: (float(x), float(y)) for k, (x, y) in walk.items()})[0]
    assert {k: v[k] for k in want} == want


def test_two_holders_in_one_round_are_one_round():
    v = build(lambda n: [WHO, f"{T} 4"], STILL)[0]
    assert (v["held"]["hits"], v["held"]["rounds"]) == (10, 10)
    assert v["bought"] + v["kept"] == 10
    assert all(c["count"] <= 10 for c in v["cells"])


def test_the_main_player_is_a_count_and_never_a_name():
    s = build(lambda n: [WHO] if n <= 3 else [f"{T} 4"], STILL)[0]
    assert T + " " not in str(s)
    assert weapons.main_player([WHO, WHO, WHO, "x"]) == {"mainPlayerRounds": 3, "someoneElseRounds": 1}


def test_two_teams_with_one_name_keep_their_own_main_player():
    s = Season()
    for day in range(2):
        s.match(T, L, day, defence_rounds=5)
        s.match("Impostors", L, day + 2, defence_rounds=5, names={"Impostors": T})
    for p in s.rows["player_round"]:
        if p["side"] == "defender" and p["player_id"] in (f"{T} 5", "Impostors 5", "Impostors 4"):
            if p["player_id"] != "Impostors 4" or p["round_number"] == 1:
                p["weapon"] = "operator"
            if p["player_id"] == "Impostors 5" and p["round_number"] == 1:
                p["weapon"] = "vandal"
    _, rounds = s.loaded()
    nowhere = pl.DataFrame(schema={
        "series_id": pl.String, "session": pl.Int32, "game_id": pl.String, "round_number": pl.Int32,
        "player_id": pl.String, "second": pl.Int64, "map": pl.String, "x": pl.Float64, "y": pl.Float64,
    })  # fmt: skip
    extras = []
    views = weapons.find_views(s.tables()["player_round"], rounds, nowhere, extras=extras)
    assert [v["team"] for v in views] == [e["team"] for e in extras] == [T, T]
    assert sorted(e["mainPlayerRounds"] for e in extras) == [8, 10]


def test_one_match_is_too_few():
    assert build(lambda n: [WHO], STILL, matches=1) == []
