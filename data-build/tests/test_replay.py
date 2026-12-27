"""Undo events, and who is alive. Every row is made up."""

import json
from collections import Counter

import polars as pl
import zstandard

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


def write_feed(folder, *lines):
    """A made-up match file in the shape of the feed: one line for each moment, each with its events."""
    out = []
    for second, *events in lines:
        out.append({"occurredAt": f"2020-01-01T00:00:{second:02}Z", "events": events})
    text = "\n".join(json.dumps(line) for line in out)
    (folder / "match.jsonl.zst").write_bytes(zstandard.compress(text.encode()))
    return ("s1", "match.jsonl.zst")


def did(kind, actor="p1", target="p6", **more):
    return {"type": kind, "actor": {"id": actor}, "target": {"id": target}, **more}


def test_a_whole_match_file_with_events_taken_back(tmp_path, monkeypatch):
    monkeypatch.setenv("DUCK_RAW", str(tmp_path))
    box = {"min": {"x": 0, "y": 1}, "max": {"x": 2, "y": 3}}
    state = {"games": [{"map": {"name": "yard", "bounds": box}}, {"map": None}]}
    job = write_feed(
        tmp_path,
        (0, did("grid-started-feed")),
        (1, did("series-started-game", target="g1", seriesState=state)),
        (2, did("player-used-ability", target="turret"), did("player-used-ability", target="turret")),
        (3, did("player-!used-ability", target="turret")),
        (4, did("player-killed-player")),
        (5, did("player-killed-player", target="p7")),
        (6, did("player-!killed-player", target="p7")),
        (7, did("player-revived-player", actor="p8")),
        (8, did("player-moved")),
        (9, did("series-!started-game", target="g1")),
        # The feed starts again. This is a new session, and nothing from the old one is taken back.
        (10, did("grid-started-feed")),
        (11, did("series-started-game", target="g2")),
        (12, did("player-!killed-player")),
        (13, did("player-selfkilled-player", actor="p6")),
    )
    rows, boxes, seen = replay.scan(job)
    assert [(r[1], r[2], r[3], r[4].second, r[5]) for r in rows] == [
        (1, "g1", "p6", 4, False),
        (1, "g1", "p6", 7, True),
        (2, "g2", "p6", 13, False),
    ]
    assert boxes == {"yard": {(0, 1, 2, 3)}}
    assert seen == Counter({("uses", "s1", 1, "g1"): 1, "undone": 3})
