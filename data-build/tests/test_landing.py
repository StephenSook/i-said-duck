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


def ground(walked):
    return landing.Ground(walked, np.zeros((1, 2), int))


OPEN = ground(lambda points: np.ones(len(points), bool))  # Every place is walked.
FLAT = dict.fromkeys(made_up.MAPS, OPEN)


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
    nanoswarms = hits.filter(pl.col("ability") == "nanoswarm")
    _, angle = landing.aim(nanoswarms)
    step = models["nanoswarm"].predict(nanoswarms, FLAT) - nanoswarms.select("x", "y").to_numpy()
    length = np.linalg.norm(step, axis=1)
    assert np.median(length[angle < 0]) == pytest.approx(10, abs=1)
    assert np.median(length[angle > 0]) == pytest.approx(22, abs=1)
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


def throws(n, **columns):
    random = np.random.default_rng(3)
    angle = random.uniform(-np.pi, np.pi, n)
    return pl.DataFrame(
        {
            "ability": ["nanoswarm"] * n,
            "map": ["yard"] * n,
            "x": random.uniform(20, 60, n),
            "y": random.uniform(20, 60, n),
            "z": 0.0,
            "aim_x": np.cos(angle),
            "aim_y": np.sin(angle),
            "aim_z": random.uniform(-0.5, 0.5, n),
        }
        | columns
    )


FENCE = ground(lambda points: points[:, 0] <= 50)  # Nobody walked past x = 50.


def test_the_model_sees_the_floor_ahead():
    rows = throws(2, x=[45.0, 45.0], y=[30.0, 30.0], aim_x=[1.0, -1.0], aim_y=[0.0, 0.0])
    walked = landing.ahead(rows, {"yard": FENCE})
    assert walked[0].tolist() == [True] * 5 + [False] * (landing.REACH - 5)
    assert walked[1].all()
    assert landing.seen(rows, {"yard": FENCE})[:, 9].tolist() == [5, landing.REACH]


def test_throws_that_stop_at_an_edge_and_drift_left_are_learned():
    def planted(rows):
        direction, _ = landing.aim(rows)
        floor = landing.ahead(rows, {"yard": FENCE})
        along = np.where(floor.all(axis=1), 20, np.minimum(20, floor.argmin(axis=1)))[:, None]
        at = rows.select("x", "y").to_numpy() + direction * along + landing.turn(direction) * 3
        return rows.with_columns(vx=at[:, 0], vy=at[:, 1])

    def miss(floors):
        model = landing.fit(rows[:1000], floors)
        gap = model.predict(rows[1000:], floors) - rows[1000:].select("vx", "vy").to_numpy()
        return np.linalg.norm(gap, axis=1).mean()

    rows = planted(throws(1500))
    with_edge, without = miss({"yard": FENCE}), miss({"yard": OPEN})
    assert with_edge < 1
    assert without > 2 * with_edge


def test_off_floor_goes_to_the_nearest_walk():
    steps = pl.DataFrame(
        {
            "player_id": ["a", "b", "c"] * 2,
            "x": [1.9] * 3 + [10.8] * 3,
            "y": [2.8] * 6,
        }
    )
    cells = landing.settle(steps, made_up.BOX)(np.array([[-2, 3], [40, 8]]))
    assert cells.tolist() == [[1, 2], [10, 2]]


def test_the_next_square_is_not_walked_because_it_rounds_the_same():
    steps = pl.DataFrame({"player_id": ["a", "b", "c"], "x": [1.9] * 3, "y": [2.8] * 3})
    yard = landing.settle(steps, made_up.BOX)
    assert yard.walked(np.array([[1.9, 2.8], [2.1, 2.8]])).tolist() == [True, False]


def test_an_ability_without_newer_hits_does_not_stop_the_build():
    sample = made_up.read_season()
    casts, _ = sample.loaded()
    hits = landing.link(casts, sample.tables()["damage"], dict.fromkeys(made_up.MAPS, made_up.BOX))
    ages = landing.by_age(casts)["series_id"]
    older = hits.filter(pl.col("series_id").is_in(ages[: 4 * len(ages) // 5].to_list()))
    nano = next(t for t in landing.check(older, casts, FLAT)[0] if t["ability"] == "nanoswarm")
    assert (nano["casts"], nano["held"], nano["reason"]) == (0, 0, "few")


def test_what_the_place_tells_does_not_count_as_aim():
    rows = throws(1500, aim_x=1.0, aim_y=0.0, aim_z=0.0)
    rows = rows.with_columns(vx=pl.col("x") * 2, vy=pl.col("y"))
    model = landing.fit(rows, {"yard": OPEN})
    real, mixed = (landing.errors(model, rows, {"yard": OPEN}, shuffle=s) for s in (False, True))
    assert np.array_equal(real, mixed)


def test_newer_walks_do_not_shape_the_floor():
    sample = made_up.read_season()
    casts, _ = sample.loaded()
    ages = landing.by_age(casts)["series_id"]
    box = {made_up.MAPS[0]: made_up.BOX}

    def floor(series, x):
        ids = ["a", "b", "c"]
        steps = {"series_id": series, "map": made_up.MAPS[0], "player_id": ids, "x": x, "y": 5.5}
        return pl.DataFrame(steps)

    walks = pl.concat([floor(ages[0], 3.5), floor(ages[-1], 30.5)]).lazy()
    yard = landing.early_floors(casts, box, walks)[made_up.MAPS[0]]
    assert yard.walked(np.array([[3.5, 5.5], [30.5, 5.5]])).tolist() == [True, False]
    assert not landing.early_floors(casts, box, walks.filter(pl.col("x") > 9))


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
    class Moved(landing.Ground):
        def __call__(self, points):
            return super().__call__(points) + 40

    moved = dict.fromkeys(made_up.MAPS, Moved(OPEN.walked, OPEN.places))
    tests, models = landing.check(hits, casts, moved)
    assert not models
    assert not any(t["passed"] for t in tests)
    casts = casts.with_row_index("cast")
    drawn = landing.estimates(casts, landing.check(hits, casts, FLAT)[1], moved)
    flat = landing.estimates(casts, landing.check(hits, casts, FLAT)[1], FLAT)
    assert (drawn["x"] - flat["x"]).unique().to_list() == [40]
    # A map without a walked floor has no ring, and its throws are not counted.
    some = {k: v for k, v in FLAT.items() if k != hits.sort("occurred_at")["map"][-1]}
    fewer, every = (landing.check(hits, casts, floors)[0] for floors in (some, FLAT))
    assert sum(t["casts"] for t in fewer) < sum(t["casts"] for t in every)
    # It does not move the split, so no walk can push another map out.
    assert {(t["from"], t["to"]) for t in fewer} == {(t["from"], t["to"]) for t in every}


def test_a_drawn_wall_is_not_floor_because_it_rounds_open():
    yard = landing.settle(None, made_up.BOX, {"walls": made_up.read_maps()["courtyard"]["walls"]})
    assert yard.walked(np.array([[14.75, 6], [13.75, 6], [-0.25, 30]])).tolist() == [True, False, False]


def test_a_centre_never_rounds_into_a_wall():
    yard = landing.settle(None, made_up.BOX, {"walls": made_up.read_maps()["courtyard"]["walls"]})
    open_points = np.array([[41.75, 6], [54.51, 39.1]])
    assert yard.walked(open_points).all()
    assert not yard.walked(np.rint(open_points)).any()
    spots = np.random.default_rng(3).uniform(-5, 70, (3000, 2))
    for points in (open_points, spots):
        assert yard.walked(yard(points)).all()


def test_the_last_digits_of_an_aim_do_not_change_the_estimate():
    rows = throws(1500)
    rows = rows.with_columns(vx=pl.col("x") + 9 * pl.col("aim_x"), vy=pl.col("y") + 9 * pl.col("aim_y"))
    near = rows.with_columns(pl.col("aim_x", "aim_y", "aim_z") * (1 + 1e-13))
    one, two = (landing.fit(r, {"yard": FENCE}).predict(r, {"yard": FENCE}) for r in (rows, near))
    assert np.array_equal(one, two)
