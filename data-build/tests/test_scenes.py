"""Frozen rounds. Every player, place and round is made up."""

import json

import polars as pl
import pytest

import habits
import mark_known
import scenes
from made_up import Season, first

T, L = "Teapots", "Lanterns"
SPOT = (60.0, 40.0)
KEYS = ["series_id", "session", "game_id", "round_number"]


def season(matches=8):
    s = Season()
    for day in range(matches):
        s.match(T, L, day, uses={(T, "turret"): first(9, *SPOT)})
    return s


def walk(rounds, shift=lambda key: 0.0, start=(20.0, 40.0), seconds=range(0, 41)):
    """Attackers walk right, one metre a second. Defenders stand by the spot."""
    rows = []
    for r in rounds.iter_rows(named=True):
        key = tuple(r[k] for k in KEYS)
        for i, player in enumerate(r["players"]):
            for sec in seconds:
                attack = r["side"] == "attack"
                x = start[0] + sec + shift(key) if attack else 70.0 + i
                rows.append(
                    (*key, player, sec, float(sec), "yard", x, start[1] + 2 * i if attack else 38.0 + i)
                )
    names = [*KEYS, "player_id", "second", "round_seconds", "map", "x", "y"]
    return pl.DataFrame(rows, schema=names, orient="row").with_columns(
        pl.col("session").cast(pl.Int32), pl.col("round_number").cast(pl.Int32)
    )


def kills(*rows):
    names = {"series_id": pl.String, "session": pl.Int32, "game_id": pl.String, "round_number": pl.Int32,
             "round_seconds": pl.Float64}  # fmt: skip
    return pl.DataFrame(rows, schema=names, orient="row")


def make(s=None, positions=None, deaths=None, known=None):
    casts, rounds = (s or season()).loaded()
    here = walk(rounds) if positions is None else positions(rounds)
    return scenes.Scenes(
        casts, rounds, here, kills() if deaths is None else deaths, known or {}, salt=b"made up"
    )


def key_of(sc, number=1):
    r = sc.rounds.filter((pl.col("round_number") == number) & (pl.col("side") == "attack")).sort(
        "match_start"
    )
    return r.select(KEYS).row(0)


def test_the_shape_and_whole_metres():
    sc = make()
    scene = sc.build(key_of(sc))
    assert set(scene) == {
        "schema",
        "madeUp",
        "id",
        "map",
        "side",
        "freezeSecond",
        "quality",
        "floor",
        "players",
    }
    assert (scene["schema"], scene["madeUp"], scene["side"], scene["freezeSecond"]) == (
        1,
        False,
        "attack",
        10,
    )
    assert [p["seat"] for p in scene["players"]] == [1, 2, 3, 4, 5]
    assert all(set(p) == {"seat", "agent", "ours", "x", "y", "level", "ageSeconds"} for p in scene["players"])
    assert scene["players"][0]["x"] == 30
    assert all(isinstance(p["x"], int) and isinstance(p["y"], int) for p in scene["players"])


def test_an_unmarked_enemy_never_leaves():
    plain = make()
    key = key_of(plain)
    scene_id = plain.build(key)["id"]
    known = {scene_id: [f"{T} 2"]}
    scene = make(known=known).build(key)
    enemies = [p for p in scene["players"] if not p["ours"]]
    assert len(enemies) == 1
    assert enemies[0]["seat"] is None
    assert (enemies[0]["agent"], enemies[0]["x"], enemies[0]["y"]) == ("cypher", 70, 38)
    # A mark for one round says nothing about another round.
    other = make(known=known).build(key_of(plain, 2))
    assert all(p["ours"] for p in other["players"])


def test_no_private_word_is_in_a_scene():
    sc = make()
    key = key_of(sc)
    text = json.dumps(sc.build(key))
    assert key[0] not in text
    assert T not in text
    assert L not in text
    assert "2031" not in text


def test_the_id_needs_the_private_salt():
    a, b = make(), make()
    b.salt = b"another"
    key = key_of(a)
    assert a.build(key)["id"] == a.build(key)["id"] != b.build(key)["id"]


def poor(side):
    def change(s):
        s.rows["rounds"][0][f"{side}_loadout"] = 9000
        return s

    return change


@pytest.mark.parametrize("side", ["attacker", "defender"])
def test_a_poor_buy_round_fails(side):
    sc = make(poor(side)(season()))
    with pytest.raises(scenes.Refused, match="money"):
        sc.build(key_of(sc))


@pytest.mark.parametrize(("second", "ok"), [(9.9, False), (10.0, False), (10.1, True)])
def test_a_death_before_the_freeze_fails(second, ok):
    plain = make()
    key = key_of(plain)
    sc = make(deaths=kills((*key, second)))
    if ok:
        sc.build(key)
    else:
        with pytest.raises(scenes.Refused, match="died"):
            sc.build(key)


def test_someone_not_seen_for_more_than_two_seconds_fails():
    def lost(rounds):
        p = walk(rounds)
        return p.filter(~((pl.col("player_id") == f"{T} 3") & (pl.col("second") > 7)))

    sc = make(positions=lost)
    with pytest.raises(scenes.Refused, match="seen"):
        sc.build(key_of(sc))


def test_age_and_place_come_from_before_the_freeze():
    # Seats go in order of agent name, so seat 1 is the cypher player, number 2.
    def late(rounds):
        p = walk(rounds)
        return p.filter(~((pl.col("player_id") == f"{L} 2") & pl.col("second").is_in([9, 10])))

    sc = make(positions=late)
    one = sc.build(key_of(sc))["players"][0]
    assert (one["x"], one["ageSeconds"]) == (28, 2)


def test_distance_does_not_care_who_stands_where():
    a = [(0.0, 0.0), (10.0, 0.0), (20.0, 0.0)]
    assert scenes.apart(a, a[::-1]) == 0
    assert scenes.apart(a, [(x, 3.0) for x, _ in a]) == 3


def test_the_nearest_round_of_another_match_is_the_similar_one():
    def shifted(rounds):
        order = {k: i for i, k in enumerate(rounds.select(KEYS).unique(maintain_order=True).rows())}
        return walk(rounds, shift=lambda key: float(order[key] % 24))

    sc = make(positions=shifted)
    key = key_of(sc, 5)
    every = sc.rounds.filter(pl.col("side") == "attack").select(KEYS).rows()
    best = sc.similar(key, every)
    assert best[0][0] == 0
    assert best[0][1][0] != key[0]
    assert best[0][1][3] == key[3]


def test_pairs_are_never_approved_by_the_code():
    s = season()
    casts, rounds = s.loaded()
    habit = habits.find_habits(casts, rounds)[0]
    pairs = make(s).candidates(habit, flip=False)
    assert pairs
    for p in pairs:
        assert p["status"] == "NOT APPROVED"
        assert p["why"]
        a, b = (r["record"] for r in p["rounds"])
        assert (a["similarId"], b["similarId"]) == (b["scene"]["id"], a["scene"]["id"])
        assert a["approvedBy"] is None
        assert a["approvedAt"] is None
        assert p["rounds"][0]["private"]["round"][0] != p["rounds"][1]["private"]["round"][0]
        # Attackers start at x 20 and walk a metre a second. The spot is at 60, reach is 6.
        assert a["entryAt"] == 24
        assert p["rounds"][0]["private"]["entry"] == "seen"


def test_the_reason_players_read_gives_nothing_away():
    s = season()
    casts, rounds = s.loaded()
    habit = habits.find_habits(casts, rounds)[0]
    for p in make(s).candidates(habit, flip=True):
        for r in p["rounds"]:
            reason = r["record"]["pickedBecause"]
            assert "turret" not in reason
            assert "set at" not in reason
            assert "reached" not in reason
            assert T not in reason
        assert "turret" in p["why"]


def test_when_nobody_went_there_the_usual_time_is_used_and_said():
    s = season()
    casts, rounds = s.loaded()
    habit = habits.find_habits(casts, rounds)[0]
    quiet = set(rounds.select(KEYS).unique().sort(KEYS).rows()[: 24 * 4])

    def some_stay_back(r):
        p = walk(r)
        stay = pl.Series([tuple(k) in quiet for k in p.select(KEYS).rows()])
        return p.with_columns(x=pl.when(stay & (pl.col("x") < 65)).then(20.0).otherwise(pl.col("x")))

    pairs = make(s, positions=some_stay_back).candidates(habit, flip=False)
    usual = [(p, r) for p in pairs for r in p["rounds"] if r["private"]["entry"] == "usual"]
    assert usual
    for p, r in usual:
        assert r["record"]["entryAt"] == 24
        assert "nobody reached the spot" in p["why"]


def test_a_flip_pair_has_the_device_in_one_round_only():
    s = season()
    casts, rounds = s.loaded()
    habit = habits.find_habits(casts, rounds)[0]
    pairs = make(s).candidates(habit, flip=True)
    assert pairs
    assert all([r["private"]["deviceSet"] for r in p["rounds"]] == [True, False] for p in pairs)


def test_marks_are_kept_in_the_private_folder(tmp_path):
    ten = [{"player_id": f"p{i}", "agent": "sova", "ours": i < 5, "x": i, "y": i} for i in range(10)]
    mark_known.save(tmp_path, "round-abc", ten, [2, 5])
    assert mark_known.read(tmp_path) == {"round-abc": ["p6", "p9"]}
    mark_known.save(tmp_path, "round-abc", ten, [])
    assert mark_known.read(tmp_path) == {"round-abc": []}
    with pytest.raises(ValueError, match="1 to 5"):
        mark_known.save(tmp_path, "round-abc", ten, [6])
