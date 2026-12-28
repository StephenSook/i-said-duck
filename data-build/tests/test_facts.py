"""The one file with every number, on the made-up season."""

import json

import numpy as np
import pytest
from test_build_all import folders  # noqa: F401

import build_all
import facts
import fit
import load
import made_up


@pytest.fixture
def built(folders):  # noqa: F811
    assert build_all.main() == 0
    (folders / "speed.json").write_text(json.dumps({"runSpeed": 5.0, "topSpeed": 6.0}))
    return folders


def read(folder, name="facts.real"):
    return json.loads((folder / f"{name}.json").read_text())


def pick(folder):
    ids = [h["id"] for h in read(folder, "habits-defence")]
    (folder / "facts-habits.json").write_text(json.dumps({ids[0]: "example", ids[-1]: "spare"}))
    return ids


def tagged(value, path=()):
    """Every part of the file that says it is a fact."""
    if isinstance(value, dict):
        if "tag" in value:
            yield path, value
        for k, v in value.items():
            yield from tagged(v, (*path, k))
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from tagged(v, (*path, i))


def test_every_fact_has_a_count_dates_patch_matches_and_a_tag(built):
    ids = pick(built)
    assert facts.main() == 0
    f = read(built)
    assert f["madeUp"] is False
    assert list(f["habits"]) == ids
    seen = dict(tagged(f))
    assert len(seen) >= 7 + 2 + len(ids)
    for path, fact in seen.items():
        assert fact["tag"] in facts.TAGS
        if path[0] == "habits":
            for part in ("early", "later", "others"):
                assert {"hits", "rounds", "series", "from", "to"} == set(fact[part])
            assert fact["earlyPatch"]
            assert fact["laterPatch"]
        elif path[0] == "weapons":
            assert fact["held"]["series"] >= 1
        else:
            assert fact["from"] <= fact["to"], path
            assert fact["matches"] >= 1
            assert fact["patch"]
    assert f["weapons"]
    for row in f["weapons"]:
        assert row["missingMovement"] + row["moved"] <= row["held"]["hits"]
    assert f["range"]["method"] == "simple"
    assert f["counts"]["defence"]["habits"] == len(ids) == 5


def test_no_player_and_no_match_id_is_in_it(built):
    pick(built)
    facts.main()
    rows = made_up.read_season().rows
    text = (built / "facts.real.json").read_text() + (built / "filters.json").read_text()
    for name in {p["player_id"] for p in rows["player_round"]} | {m["series_id"] for m in rows["maps"]}:
        assert f'"{name}"' not in text


def test_three_rounds_to_look_up(built):
    pick(built)
    facts.main()
    f = read(built)
    for habit_id, line in f["shown"].items():
        rounds = line["seeItYourself"]
        assert [r["there"] for r in rounds] == [True, True, f["habits"][habit_id]["state"] != "dead"]
        assert rounds[0]["date"] > rounds[1]["date"]
        assert rounds[2]["date"] > rounds[0]["date"]
        assert all(r["opponent"] and r["map"] and r["round"] and r["pickedBecause"] for r in rounds)


def test_two_hits_in_one_match_do_not_claim_another_match(built):
    h = read(built, "habits-defence")[0]
    for b in h["boxes"]:
        if b["part"] == "early":
            b["match"] = "only"
    a, b, c = facts.three_rounds(h)
    assert a["pickedBecause"] == "newest early round with a recorded use near the spot"
    assert b["pickedBecause"] == "another hit in the same early match"
    assert c["pickedBecause"] == (
        "newest later round with a recorded use near the spot"
        if c["there"]
        else "newest later round without a recorded use near the spot"
    )


def test_the_filters_are_written_apart(built):
    facts.main()
    got = read(built, "filters")
    assert "uses between rounds" in got["rows dropped by each filter"]
    assert got["rows dropped by each filter"] == read(built, "totals")["dropped"]
    assert got["from the raw files"] == "run replay.py first"


@pytest.mark.parametrize("name", ["totals", "habits-defence", "checks-defence"])
def test_one_changed_number_stops_it(built, name, capsys):
    value = read(built, name)
    if name == "totals":
        value["defence"]["alive"] += 1
    elif name == "habits-defence":
        value[0]["early"]["hits"] -= 1
    else:
        value[0]["again"]["3 m"]["later"][0] += 1
    (built / f"{name}.json").write_text(json.dumps(value))
    assert facts.main() == 1
    assert "Nothing was written" in capsys.readouterr().out
    assert not (built / "facts.real.json").exists()


def test_a_habit_that_does_not_exist_stops_it(built):
    (built / "facts-habits.json").write_text(json.dumps({"no-such-habit": "example"}))
    with pytest.raises(ValueError, match="do not exist"):
        facts.main()


def test_export_after_a_model_wins(built):
    ids = pick(built)
    casts, rounds, _ = load.load()
    data = fit.gather(casts, rounds)
    folder = built / "model"
    folder.mkdir()
    mu = np.tile(np.linspace(0.1, 0.3, 101)[:, None], (1, len(data.cases)))
    np.savez(folder / "draws.npz", mu=mu, phi=np.ones(101))
    same = {"model": "fixture", "settings": {}, "data": fit._data_print(data.stan())}
    (folder / "early.json").write_text(json.dumps(same))
    score = fit.score(data, mu, np.ones(101))
    score["simple ranges"] = 0
    score.update(
        same,
        ships=True,
        draws=fit._draws_print(np.load(folder / "draws.npz")),
        at="today",
        plan={"at": "yesterday", "sha256": "fixture"},
    )
    (folder / "score.json").write_text(json.dumps(score))
    assert facts.main() == 0
    result = read(built)
    assert result["range"]["method"] == "model"
    # The fifth and ninety-fifth steps of a uniform grid of 100 intervals.
    assert [(h["range"], h["rangeFrom"]) for h in result["habits"].values()] == [
        ([0.11, 0.29], "model") for _ in ids
    ]
