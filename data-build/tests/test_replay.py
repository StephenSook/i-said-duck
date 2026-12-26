"""Undo events, and who is alive. Every row is made up."""

import polars as pl

import replay


def ev(kind, actor, target, second, game="g1", **more):
    return {"kind": kind, "actor": actor, "target": target, "at": float(second), "game": game, **more}


def test_an_undone_event_is_removed():
    kept = replay.honour_undo(
        [
            ev("player-used-ability", "p1", "alarmbot", 1),
            ev("player-used-ability", "p1", "alarmbot", 2),
            ev("player-!used-ability", "p1", "alarmbot", 3),
        ]
    )
    assert [e["at"] for e in kept] == [1.0]


def test_an_undo_only_reaches_its_own_game_and_people():
    kept = replay.honour_undo(
        [
            ev("player-killed-player", "p1", "p6", 5),
            ev("player-!killed-player", "p1", "p6", 6, game="g2"),
            ev("player-!killed-player", "p2", "p6", 6),
        ]
    )
    assert len(kept) == 1


def positions(*seconds):
    return pl.DataFrame([("g1", 1, "p6", float(s)) for s in seconds],
                        schema=["game_id", "round_number", "player_id", "at"], orient="row")  # fmt: skip


def life(*rows):
    return pl.DataFrame(rows, schema=["game_id", "player_id", "at", "lives"], orient="row")


ROUND = pl.DataFrame({"game_id": ["g1"], "round_number": [1], "starts": [0.0], "ends": [100.0]})
KEYS = ["game_id"]


def test_a_dead_player_has_no_position():
    kept = replay.only_alive(positions(1, 5, 6, 20), life(("g1", "p6", 5.0, False)), ROUND, KEYS)
    assert kept["at"].to_list() == [1.0]


def test_a_revived_player_comes_back():
    changes = life(("g1", "p6", 5.0, False), ("g1", "p6", 15.0, True))
    kept = replay.only_alive(positions(1, 6, 20), changes, ROUND, KEYS)
    assert kept["at"].to_list() == [1.0, 20.0]


def test_a_death_in_an_earlier_round_does_not_count():
    kept = replay.only_alive(positions(1, 6), life(("g1", "p6", -3.0, False)), ROUND, KEYS)
    assert kept.height == 2
