"""Round examples from the made-up season."""

import json

import polars as pl
import pytest

import clips
import habits
import load
import made_up
import made_up_page


def test_after_uses_seats_rounds_forward_and_stops_at_the_round_end():
    key = ("made-up", 1, "game", 1)
    seats = {i: f"actor-{6 - i}" for i in range(1, 6)}
    rounds = pl.DataFrame([(*key, "pond", 15.0)], schema=[*load.ROUND, "map", "live_seconds"], orient="row")
    rows = [(*key, who, t, 10.2, i + 0.8) for i, who in seats.items() for t in (9.9, 10.0, 10.01, 14.4, 15.1)]
    positions = pl.DataFrame(rows, schema=[*load.ROUND, "player_id", "round_seconds", "x", "y"], orient="row")
    picks = [("solo-1", key, 10, seats)]
    result = clips.after(picks, rounds, positions.lazy())
    assert result == {
        "solo-1": {
            "map": "pond",
            "end": 5,
            "players": [
                {"seat": i, "track": [[0, 10, i + 1], [0.1, 10, i + 1], [4.4, 10, i + 1]]} for i in seats
            ],
        }
    }
    assert not clips.after(picks, rounds, positions.filter(pl.col("player_id") != seats[1]))
    # A match file with no sample at the freeze starts from the place on the page.
    late = positions.filter(pl.col("round_seconds") != 10.0)
    assert not clips.after(picks, rounds, late)
    stood = {"solo-1": {i: (7, i) for i in seats}}
    film = clips.after(picks, rounds, late, stood)["solo-1"]
    assert [p["track"][:2] for p in film["players"]] == [[[0, 7, i], [0.1, 10, i + 1]] for i in seats]


def test_clips_match_the_rounds_on_the_page():
    page = made_up_page.page_files()
    doc = json.loads(page["season/clips.json"])
    assert doc["madeUp"] is True
    records = json.loads((made_up.CONTENT / "scenes.json").read_text())
    records += json.loads((made_up.FOLDER / "scenes.json").read_text())
    records += json.loads((made_up.FOLDER / "rooftops.json").read_text())["scenes"]
    assert doc["after"].keys() == {r["scene"]["id"] for r in records}
    for r in records:
        scene = r["scene"]
        clip = doc["after"][scene["id"]]
        assert clip["end"] == min(20, r["roundEndsAt"])
        assert clip["map"] == scene["map"]
        assert [p["seat"] for p in clip["players"]] == [1, 2, 3, 4, 5]
        for player in clip["players"]:
            start = next(p for p in scene["players"] if p["seat"] == player["seat"])
            assert player["track"][0] == [0, start["x"], start["y"]]
            assert player["track"][-1][0] == clip["end"]
    found = json.loads((made_up.FOLDER / "habits.json").read_text())["habits"]
    maps = made_up.read_maps()
    assert doc["clips"].keys() == {h["id"] for h in found}
    for h in found:
        pair = doc["clips"][h["id"]]
        assert sum(map(len, pair.values())) == 2
        for hit in (True, False):
            box = max(
                (b for b in h["boxes"] if b["part"] == "early" and b["hit"] == hit),
                key=lambda b: (b["date"], b["roundNumber"]),
            )
            clip = pair[box["match"]][str(box["roundNumber"])]
            assert clip["map"] == h["map"]
            for field in ("date", "stood", "hit"):
                assert clip[field] == box[field]
            players = clip["players"]
            assert len(players) == 10
            assert sorted(p["agent"] for p in players if p["side"] == h["side"]) == sorted(box["comp"])
            for p in players:
                assert set(p) == {"agent", "side", "track"}
                assert p["track"][0][0] == 0
                assert p["track"][-1][0] == 10
                for _, x, y in p["track"]:
                    assert isinstance(x, int)
                    assert isinstance(y, int)
                    assert 0 <= x <= 120
                    assert 0 <= y <= 90
                    assert not made_up.in_wall(x, y, maps[h["map"]]["walls"])
            if hit and box["window"] == "buy":
                assert clip["useAt"] is None
            elif hit:
                assert clip["useAt"] == 2
                caster = next(p for p in players if p["side"] == h["side"] and p["agent"] == h["agent"])
                assert [2, box["stood"]["x"], box["stood"]["y"]] in caster["track"]


@pytest.mark.parametrize(("use", "start", "at"), [(-5, 0, None), (0, 0, 0), (1.23, 0, 1.3), (6, 4, 2)])
def test_live_window_for_both_examples(use, start, at):
    season = made_up.read_season()
    casts, rounds = season.loaded()
    cases = [c for c in habits.count_cases(casts, rounds) if c.habit_id == "teapots-courtyard-defence-turret"]
    casts = casts.with_columns(round_seconds=pl.lit(float(use)))

    def picks(live):
        table = habits.Table(casts, rounds.with_columns(live_seconds=pl.lit(live)), "defence")
        return list(clips.examples(table, cases))

    pair = picks(start + 10)
    assert sorted(p.box["hit"] for p in pair) == [False, True]
    assert not picks(start + 9.9)
    assert [p.start for p in pair] == [start, start]
    walks = season.example_walks(casts, {p.key: {(start, p.ability)} for p in pair})
    film = clips.build(pair, rounds, walks, made_up=True)
    for p in pair:
        clip = film["clips"][p.habit][p.box["match"]][str(p.box["roundNumber"])]
        assert clip["useAt"] == at


def test_no_name_needed_to_choose_the_same_rounds():
    casts, rounds = made_up.read_season().loaded()
    cases = habits.count_cases(casts, rounds)

    def picks(rows):
        return [(p.habit, p.key) for p in clips.examples(habits.Table(casts, rows, "defence"), cases)]

    expected = picks(rounds)
    assert expected
    assert picks(rounds.with_columns(opponent=pl.lit(None, dtype=pl.String))) == expected


def test_miss_uses_the_hit_clock_and_only_its_own_positions():
    season = made_up.read_season()
    casts, rounds = season.loaded()
    picks = [
        p
        for p in clips.examples(habits.Table(casts, rounds, "defence"), habits.count_cases(casts, rounds))
        if p.habit == "teapots-courtyard-defence-turret"
    ]
    hit, miss = sorted(picks, key=lambda p: not p.box["hit"])
    assert miss.start == hit.start
    # Use the original sparse weapon walks alone. Only one agent has positions here.
    positions = season.positions().with_columns(round_seconds=pl.col("second").cast(pl.Float64))
    assert clips.build(picks, rounds, positions.head(0), made_up=True)["clips"] == {}
    assert clips.build(picks, rounds, positions, made_up=True)["clips"] == {}
    walks = season.example_walks(casts, {p.key: {(int(p.start), p.ability)} for p in picks})
    doc = clips.build(picks, rounds, walks, made_up=True)
    for p in picks:
        clip = doc["clips"][p.habit][p.box["match"]][str(p.box["roundNumber"])]
        rows = [r for r in season.walks if r[:4] == p.key and p.start <= r[5] <= p.start + 10]
        assert rows
        for row in rows:
            assert any(
                [row[5] - p.start, round(row[7]), round(row[8])] in a["track"] for a in clip["players"]
            )


def test_six_distinct_early_positions_in_the_selected_round():
    season = made_up.read_season()
    casts, rounds = season.loaded()
    pick = next(clips.examples(habits.Table(casts, rounds, "defence"), habits.count_cases(casts, rounds)))
    walks = season.example_walks(casts, {pick.key: {(int(pick.start), pick.ability)}})
    start = walks.filter(pl.col("round_seconds") == pick.start, **{k: pick.row[k] for k in load.ROUND})
    start = start.unique("player_id").head(6)
    assert start.height == 6
    late = start.tail(1).with_columns(round_seconds=pl.lit(pick.start + 2.1))
    sparse = pl.concat([start.head(5), start.head(5), late])
    assert clips.build([pick], rounds, sparse, made_up=False) == {"madeUp": False, "clips": {}}
    ready = start.tail(1).with_columns(round_seconds=pl.lit(pick.start + 2))
    film = clips.build([pick], rounds, pl.concat([sparse, ready]).lazy(), made_up=False)
    assert film["madeUp"] is False
    clip = film["clips"][pick.habit][pick.box["match"]][str(pick.box["roundNumber"])]
    assert len(clip["players"]) == 6
    for p in clip["players"]:
        assert set(p) == {"agent", "side", "track"}
        assert all(0 <= t <= 10 and type(x) is type(y) is int for t, x, y in p["track"])
