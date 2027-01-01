"""madeUp: true. Only planted throws and hits."""

import json
from datetime import timedelta

import numpy as np
import polars as pl
import pytest
from test_build_all import write_tables

import build_all
import landing
import load
import made_up

FLAT = dict.fromkeys(made_up.MAPS, np.rint)  # Every place is walked.


def test_planted_distances_and_random_aims():
    sample = made_up.read_season()
    tables = sample.tables()
    casts, _ = sample.loaded()
    bounds = dict.fromkeys(made_up.MAPS, made_up.BOX)
    hits = landing.link(casts, tables["damage"], bounds)
    tests, models = landing.check(hits, casts, FLAT)
    assert len(tests) == 11
    assert list(models) == ["nanoswarm"]
    nano = next(t for t in tests if t["ability"] == "nanoswarm")
    assert nano["passed"]
    assert nano["casts"] >= 100
    assert nano["from"] == "2031-03-14"
    assert nano["to"] == "2031-03-15"
    assert nano["held"] >= 0.75 * nano["casts"]
    assert nano["ring"] <= 15
    assert models["nanoswarm"].distance(np.arctan([-0.5, 0.5])) == pytest.approx([10, 22])
    angle = np.random.default_rng(1).uniform(-np.pi, np.pi, len(hits))
    random = hits.with_columns(aim_x=pl.Series(np.cos(angle)), aim_y=pl.Series(np.sin(angle)))
    failed, models = landing.check(random, casts, FLAT)
    assert not models
    assert all(t["reason"] for t in failed)


def test_first_hit_of_newest_strictly_earlier_throw():
    s = made_up.Season()
    s.match(
        "Cups",
        "Spoons",
        0,
        defence_rounds=1,
        uses={
            ("Cups", "nanoswarm"): made_up.always(20, 30, 0),
            ("Cups", "shock-bolt"): made_up.always(20, 30, 0),
        },
    )
    first, bolt = s.rows["ability_casts"]
    start = first["occurred_at"]
    s.rows["ability_casts"].append(
        {**first, "event_id": "second", "occurred_at": start + timedelta(seconds=2)}
    )
    casts, _ = s.loaded()

    def damage(row, seconds):
        return {
            "series_id": row["series_id"],
            "attacker": row["player_id"],
            "source": row["ability"],
            "kind": "damaged",
            "at": (start + timedelta(seconds=seconds)).isoformat(),
            "vx": made_up.BOX.max_x,
            "vy": made_up.BOX.min_y + seconds * 100,
        }

    events = [damage(first, t) for t in (63, 62, 2, 0)] + [damage(bolt, t) for t in (10, 9, 9.5)]
    events += [damage(bolt, 4) | {"kind": "other"}, damage(first, 3) | {"attacker": "elsewhere"}]
    hits = landing.link(casts, pl.DataFrame(events), {"yard": made_up.BOX})
    assert dict(hits.select("event_id", "vx").rows()) == {
        first["event_id"]: 2,
        "second": 62,
        bolt["event_id"]: 9,
    }
    assert len(hits) == 3


def test_no_table_no_change(tmp_path, monkeypatch):
    sample = made_up.read_season()
    out = write_tables(sample, tmp_path, monkeypatch)
    assert "damage" in load.tables()
    assert build_all.main() == 0
    path = out / "tried.json"
    with_hits = json.loads(path.read_text())
    assert with_hits.pop("landings")["tests"]
    (load.data_dir() / "damage.parquet").unlink()
    assert "damage" not in load.tables()
    assert build_all.main() == 0
    assert json.loads(path.read_text()) == with_hits
    assert json.loads((out / "page-inputs.json").read_text())["madeUp"]


def test_ring_centre_counts_each_round_once():
    import habits

    sample = made_up.Season()
    for day in range(2):
        sample.match("Cups", "Spoons", day, defence_rounds=2)
    casts, rounds = sample.loaded()
    table = habits.Table(casts, rounds, "defence")
    base = np.flatnonzero(table.team == "Cups")
    c = {"x": np.array([5, 10, 15, 15, 40, 40, 40]), "y": np.zeros(7), "row": base[[0, 1, 2, 2, 1, 2, 3]]}
    found = landing.places(table, c, base, 5)
    assert len(found) == 1
    assert found[0]["at"] == {"x": 10, "y": 0}
    assert found[0]["count"]["hits"] == 3
    assert found[0]["count"]["rounds"] == 4


def test_sparse_angle_bins_take_the_overall_median():
    x = np.arange(60, dtype=float)
    rows = pl.DataFrame(
        {
            "x": x,
            "y": x,
            "vx": x * 2,
            "vy": x,
            "aim_x": 1.0,
            "aim_y": 0.0,
            "aim_z": x,
        }
    )
    model = landing.fit(rows)
    assert len(model.cuts) == 11
    assert np.all(model.lengths == np.median(x))


def test_off_floor_goes_to_the_nearest_walk():
    steps = pl.DataFrame(
        {
            "player_id": ["a", "b", "c"] * 2,
            "x": [1.9] * 3 + [10.8] * 3,
            "y": [2.8] * 6,
        }
    )
    cells = landing.settle(steps, made_up.BOX)(np.array([[-2, 3], [40, 8]]))
    assert cells.tolist() == [[2, 3], [11, 3]]


def test_nearby_ring_needs_three_rounds_in_two_matches():
    def found(rounds):
        rows = [
            {"cast": i, "series_id": s, "session": 1, "game_id": 1, "round_number": r, "x": x, "y": 0}
            for i, (s, r, x) in enumerate(rounds)
        ]
        key = ("habit", "nanoswarm", "killjoy", "s0to20")
        return landing.nearby(pl.DataFrame(rows), {key: list(range(len(rows)))}, {"nanoswarm": 5})

    assert not found([("a", 1, 0), ("b", 1, 50), ("b", 2, 90)])
    assert not found([("a", 1, 0), ("a", 1, 1), ("b", 1, 2)])
    assert not found([("a", 1, 0), ("a", 2, 1), ("a", 3, 2)])
    (kept,) = found([("a", 1, 0), ("a", 1, 1), ("a", 2, 2), ("b", 1, 3), ("b", 2, 60)])
    assert (kept["hits"], kept["throws"]) == (4, 5)
    # A tight pile in one match must not hide the ring that two matches share.
    (kept,) = found([("a", r, 0) for r in range(1, 6)] + [("a", 9, 40), ("b", 1, 41), ("b", 2, 42)])
    assert kept["at"]["x"] in (40, 41, 42)


def test_a_series_without_a_usable_throw_does_not_move_the_newest_part():
    sample = made_up.read_season()
    casts, _ = sample.loaded()
    hits = landing.link(casts, sample.tables()["damage"], dict.fromkeys(made_up.MAPS, made_up.BOX))
    tests, _ = landing.check(hits, casts, FLAT)
    last = casts["occurred_at"].max()
    empty = casts.head(40).with_columns(
        series_id=pl.Series([f"empty {i}" for i in range(40)]),
        ability=pl.lit("trapwire"),
        occurred_at=pl.lit(last + timedelta(days=9)),
    )
    assert landing.check(hits, pl.concat([casts, empty.cast(casts.schema)]), FLAT)[0] == tests


def test_the_ring_is_checked_where_the_page_draws_it():
    sample = made_up.read_season()
    casts, _ = sample.loaded()
    hits = landing.link(casts, sample.tables()["damage"], dict.fromkeys(made_up.MAPS, made_up.BOX))
    assert landing.check(hits, casts, FLAT)[1]
    # Moving every estimate 40 m breaks the same aim, so the check must see the move.
    moved = dict.fromkeys(made_up.MAPS, lambda p: np.rint(p) + 40)
    tests, models = landing.check(hits, casts, moved)
    assert not models
    assert not any(t["passed"] for t in tests)
    casts = casts.with_row_index("cast")
    drawn = landing.estimates(casts, landing.check(hits, casts, FLAT)[1], moved)
    flat = landing.estimates(casts, landing.check(hits, casts, FLAT)[1], FLAT)
    assert (drawn["x"] - flat["x"]).unique().to_list() == [40]
    # A map without a walked floor has no ring, and its throws are not counted.
    some = {k: v for k, v in FLAT.items() if k != hits.sort("occurred_at")["map"][-1]}
    fewer = landing.check(hits, casts, some)[0]
    here = pl.col("map").is_in(list(some))
    assert fewer == landing.check(hits.filter(here), casts.filter(here), some)[0]
    assert sum(t["casts"] for t in fewer) < sum(t["casts"] for t in landing.check(hits, casts, FLAT)[0])
