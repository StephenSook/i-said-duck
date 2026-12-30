"""Round examples from the made-up season."""

import json

import polars as pl

import clips
import habits
import load
import made_up
import made_up_page


def test_clips_match_the_rounds_on_the_page():
    page = made_up_page.page_files()
    doc = json.loads(page["season/clips.json"])
    assert doc["madeUp"] is True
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
            if hit:
                caster = next(p for p in players if p["side"] == h["side"] and p["agent"] == h["agent"])
                assert [2, box["stood"]["x"], box["stood"]["y"]] in caster["track"]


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
