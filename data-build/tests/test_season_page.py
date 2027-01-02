"""Only the generator and its made-up rounds. Nothing here uses a private build."""

import json
import subprocess
from collections import Counter
from dataclasses import asdict
from hashlib import sha256
from pathlib import Path
from shutil import copytree

import polars as pl
import pytest

import build_all
import floor
import habits
import load
import made_up
import mark_known
import scenes
import season_page as page
import tried
from second.count import Season

ROOT = Path(__file__).resolve().parents[2]


def save(path, value):
    path.write_text(json.dumps(value))


def read(path):
    return json.loads(path.read_text())


@pytest.fixture(scope="module")
def sample(tmp_path_factory):
    root = tmp_path_factory.mktemp("page")
    data, out, drawn = (root / name for name in ("tables", "counts", "drawn"))
    for folder in (data, out, drawn, out / "candidates"):
        folder.mkdir()
    made_up.write_season(root)
    season = made_up.read_season(root)
    tables = season.tables()
    for name, frame in tables.items():
        frame.write_parquet(data / f"{name}.parquet")
    empty = tables["rounds"].select(load.ROUND).head(0).with_columns(round_seconds=pl.lit(0.0))
    empty.write_parquet(data / "plants.parquet")
    save(out / "bounds.json", dict.fromkeys(made_up.MAPS, asdict(made_up.BOX)))
    positions = season.positions().with_columns(round_seconds=pl.col("second").cast(pl.Float64))
    positions.write_parquet(out / "positions_map.parquet")
    # Model two sibling folders even on a runner that keeps all scratch space in the checkout.
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(load, "REPO", root / "repo")
        patch.setenv("DUCK_DATA", str(data))
        patch.setenv("DUCK_OUT", str(out))
        assert build_all.main() == 0
        # Add a little shared floor. Weapon tracks alone can leave no connected squares.
        steps = pl.DataFrame(
            [(m, p, x, y) for m in made_up.MAPS for p in "abc" for x in range(9, 12) for y in range(24, 31)],
            schema=["map", "player_id", "x", "y"],
            orient="row",
        )
        steps.write_parquet(out / "positions_map.parquet")
        assert floor.main() == 0
        positions.write_parquet(out / "positions_map.parquet")
    add_pair(out, season, empty, "Teapots")
    settings = {
        "maps": {name: ["Gate", "Bench"] for name in made_up.MAPS},
        "teams": made_up.TEAMS,
        "events": ["Made-up Cup"],
        "ownTeam": "Teapots",
        "dates": True,
        "opponents": True,
        "habitsPerTeam": 5,
        "boxesPerHabit": 60,
    }
    save(root / "settings.json", settings)
    for name in made_up.MAPS:
        path = drawn / f"{name}.json"
        with pytest.MonkeyPatch.context() as patch:
            patch.setattr(load, "REPO", root / "repo")
            assert page.main(["--from", str(out), "--drawn", str(drawn), "--init", name, "--made-up"]) == 0
        drawing = read(path)
        drawing.update(
            starts=made_up.read_maps()[name]["starts"],
            walls=[[{"x": 15, "y": 23}, {"x": 17, "y": 23}, {"x": 17, "y": 32}, {"x": 15, "y": 32}]],
            doorways=[{"name": "Gate", "at": {"x": 16, "y": 20}, "level": 0}],
            places=[{"name": "Bench", "at": {"x": 24, "y": 27}, "level": 0}],
        )
        save(path, drawing)
    return root


def add_pair(out, season, empty, team):
    casts, rounds = season.loaded()
    habit = next(h for h in read(out / "habits-defence.json") if h["team"] == team)
    # The generator only tracks weapon holders. Give ten dots to a few complete rounds for review.
    x0, y0 = map(round, scenes.middle(habit))
    keys = (
        casts.filter(
            (pl.col("team_id") == team)
            & (pl.col("map") == habit["map"])
            & (pl.col("round_seconds") < 0)
            & (pl.col("ability") == habit["ability"])
            & (pl.col("x") - x0).abs().le(3)
            & (pl.col("y") - y0).abs().le(3)
        )
        .unique(load.MATCH, maintain_order=True)
        .select(load.ROUND)
    )
    rows = []
    for r in rounds.join(keys, on=load.ROUND).iter_rows(named=True):
        for i, player in enumerate(r["players"]):
            for sec in (8, 16):
                x = 10 if r["side"] == "attack" and sec == 8 else x0
                rows.append([*(r[k] for k in load.ROUND), player, float(sec), x, y0 + i])
    tracks = pl.DataFrame(rows, schema=[*load.ROUND, "player_id", "round_seconds", "x", "y"], orient="row")
    known = mark_known.read(out)
    sc = scenes.Scenes(casts, rounds, tracks, empty, known, b"made up")
    pairs = sc.candidates(habit, False, [10])
    assert len(pairs) >= 2
    for i, half in enumerate(pairs[0]["rounds"]):
        key = half["record"]["scene"]["id"]
        known[key] = [half["private"]["enemies"][0]["player"]] if not i else []
    save(out / "known.json", known)
    sc = scenes.Scenes(casts, rounds, tracks, empty, known, b"made up")
    pairs = mark_known.with_approvals(sc.candidates(habit, False, [10]), out)
    mark_known.approve(out, pairs[0], pairs[0]["print"])
    save(out / ("candidates/example-1.json" if team == "Teapots" else "candidates/example-2.json"), pairs)


def test_changed_circles_keep_their_own_later_counts():
    # madeUp: true. Later uses are just inside and just outside the usual circle.
    season = made_up.Season()
    for day in range(5):
        use = made_up.first(8, 30, 40) if day < 4 else lambda n: (32.5 if n < 3 else 33.5, 40, -5)
        season.match("Teapots", "Mugs", day, uses={("Teapots", "turret"): use})
    casts, rounds = season.loaded()
    found = habits.find_habits(casts, rounds)
    cases = habits.count_cases(casts, rounds)
    seen = build_all.checks(casts, rounds, "defence", found)
    by_side = {"defence": (cases, seen, habits.passes(habits.luck_units(casts, rounds), "match"))}
    depth = build_all.evidence(casts, rounds, found, [], {}, by_side)
    (h,) = found
    row = depth["checks"][h["id"]]
    assert (row["small"], h["state"], row["large"]) == ("dead", "unclear", "alive")
    assert row["smallLater"] == h["later"] | {"hits": 0}
    assert row["largeLater"] == h["later"] | {"hits": 12}


def test_changed_circle_counts_follow_date_permission(copy, capsys):
    h = next(h for h in read(copy / "counts/habits-defence.json") if h["state"] == "alive")
    tried = read(copy / "counts/tried.json")
    small = h["later"] | {"hits": 0}
    tried["depth"]["checks"][h["id"]].update(small="dead", smallLater=small)
    recount(copy, "tried", tried)
    for dates in (True, False):
        call(copy, capsys, success=True, dates=dates)
        row = read(copy / "output/tried.json")["depth"]["checks"][h["id"]]
        assert row["small"] == "dead"
        assert row.get("smallLater") == (small if dates else None)


def test_one_arrow_to_one_place_wins_both_rounds(copy, capsys):
    path = copy / "drawn/courtyard.json"
    drawing = read(path)
    drawing["places"][0]["at"] = {"x": 30, "y": 25}
    save(path, drawing)
    _, error = call(copy, capsys)
    assert "solo-1, solo-2" in error
    assert "one arrow" in error.lower()


def test_bad_example_names_the_habit_before_writing_files(copy, capsys):
    _, error = call(copy, capsys, secondHabit="missing-habit")
    assert "missing-habit" in error
    assert "unknown habit" in error


def test_second_approved_map(copy, sample, capsys):
    season = made_up.read_season(sample)
    empty = season.tables()["rounds"].select(load.ROUND).head(0).with_columns(round_seconds=pl.lit(0.0))
    add_pair(copy / "counts", season, empty, "Kettles")
    path = copy / "drawn/rooftops.json"
    drawing = read(path)
    drawing["places"][0]["at"] = {"x": 45, "y": 70}
    save(path, drawing)
    picks = {
        "secondHabit": "kettles-rooftops-defence-alarmbot",
        "ownHabits": ["teapots-courtyard-attack-trapwire", "teapots-courtyard-defence-turret"],
    }
    totals, _ = call(copy, capsys, success=True, **picks)
    site = copy / "output"
    assert picks.items() <= read(site / "season/habits.json").items()
    assert totals["scenes"] == 4
    records = read(site / "scenes.json")
    assert len({r["scene"]["id"] for r in records}) == 4
    assert {r["scene"]["map"] for r in records} == set(made_up.MAPS)
    walks = read(site / "places.json")["places"]
    for r in records:
        scene = r["scene"]
        assert scene["madeUp"] is True
        end = {"x": 45, "y": 70} if scene["map"] == "rooftops" else {"x": 24, "y": 27}
        assert walks[scene["id"]][0]["routeFrom"]["1"][-1] == end
    assert {e["map"] for e in read(site / "maps.json")["examples"]} == set(made_up.MAPS)


def args(root, to):
    return [
        "--from",
        str(root / "counts"),
        "--drawn",
        str(root / "drawn"),
        "--settings",
        str(root / "settings.json"),
        "--to",
        str(to),
        "--made-up",
    ]


def test_after_uses_only_approved_seats_and_public_ids(copy, sample):
    folder = copy / "counts"
    settings = copy / "settings.json"
    save(settings, read(settings) | {"clips": True})
    _, rounds = made_up.read_season(sample).loaded()
    rows = []
    for half in read(folder / "candidates/example-1.json")[0]["rounds"]:
        key = half["private"]["round"]
        scene = half["record"]["scene"]
        attack = rounds.filter(
            *(pl.col(c) == v for c, v in zip(load.ROUND, key, strict=True)), pl.col("side") == "attack"
        ).row(0, named=True)
        players = dict(zip(attack["agents"], attack["players"], strict=True))
        for p in scene["players"]:
            if p["ours"]:
                for t in (0, 1):
                    rows.append((*key, players[p["agent"]], scene["freezeSecond"] + t, p["x"] + t, p["y"]))
    tracks = pl.DataFrame(rows, schema=[*load.ROUND, "player_id", "round_seconds", "x", "y"], orient="row")
    tracks.write_parquet(folder / "positions_map.parquet")
    site = copy / "output"
    assert page.main([*args(copy, site), "--after-tables", str(sample / "tables")]) == 0
    film = read(site / "season/clips.json")
    ids = ["solo-1", "solo-2"]
    assert list(film["after"]) == ids
    assert read(site / "season/habits.json")["clipIndex"]["after"] == ids
    for r in read(site / "scenes.json"):
        scene = r["scene"]
        assert film["after"][scene["id"]]["players"] == [
            {"seat": p["seat"], "track": [[0, p["x"], p["y"]], [1, p["x"] + 1, p["y"]]]}
            for p in scene["players"]
            if p["ours"]
        ]


def test_after_leaves_out_a_team_we_may_not_name(copy, sample):
    """The ten-second clips have this rule. The recording of a whole round needs it too."""
    folder = copy / "counts"
    keys = [h["private"]["round"] for h in read(folder / "candidates/example-1.json")[0]["rounds"]]
    halves = read(folder / "candidates/example-1.json")[0]["rounds"]
    records = [
        h["record"] | {"scene": h["record"]["scene"] | {"id": f"solo-{i}"}} for i, h in enumerate(halves)
    ]
    by_scene = {f"solo-{i}": tuple(key) for i, key in enumerate(keys)}
    seen = []

    def ask(**rules):
        seen.clear()
        page.after_freeze(folder, sample / "tables", records, by_scene, rules)
        return len(seen)

    real, page.clips.after = page.clips.after, lambda picks, *_: seen.extend(picks) or {}
    try:
        assert ask(teams=[], clipsWithoutName=False) == 0
        assert ask(teams=[], clipsWithoutName=True) == 2
        assert ask(teams=read(copy / "settings.json")["teams"], clipsWithoutName=False) == 2
    finally:
        page.clips.after = real


def test_whole_line(sample, tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(load, "REPO", sample / "repo")
    out, packed = tmp_path / "site", tmp_path / "v1"
    assert page.main(args(sample, out)) == 0
    totals = json.loads(capsys.readouterr().out)
    assert (totals["files"], totals["maps"], totals["habits"], totals["scenes"]) == (9, 2, 11, 2)
    subprocess.run(
        ["node", "--experimental-strip-types", "scripts/pack_season.ts", "--from", out, "--to", packed],
        cwd=ROOT,
        check=True,
        timeout=30,
    )
    files = list(packed.rglob("*.json"))
    assert len(files) == 9
    for path in files:
        assert path.read_bytes() == (out / path.relative_to(packed)).read_bytes()
        if path.name != "scenes.json":
            assert read(path)["madeUp"] is True
    records = read(packed / "scenes.json")
    assert len(records) == 2
    assert all(r["scene"]["madeUp"] and r["use"] == "solo" for r in records)
    assert [len(r["scene"]["players"]) for r in records] == [6, 5]
    assert all(p["ageSeconds"] == 2 for r in records for p in r["scene"]["players"])
    assert all(r["similarId"] == records[1 - i]["scene"]["id"] for i, r in enumerate(records))
    assert read(packed / "season/habits.json")["ownTeam"] == "Teapots"
    assert all(w["madeUp"] for w in read(packed / "maps.json")["maps"])
    world = read(packed / "world.json")
    assert world["size"] == {"w": 120, "h": 90}
    assert "M9 24" in (sample / "counts/floors/courtyard.svg").read_text()
    assert world["walls"][0][0] == {"x": 15, "y": 23}
    assert world["starts"] == made_up.read_maps()["courtyard"]["starts"]
    assert read(packed / "tried.json")["tried"] == read(sample / "counts/tried.json")["tried"]
    assert world["places"][1]["at"] == {"x": 16, "y": 20}
    walks = read(packed / "places.json")["places"]
    for r in records:
        path = walks[r["scene"]["id"]][0]["routeFrom"]["1"]
        assert path[0] == {"x": 10, "y": 25}
        assert path[-1] == {"x": 24, "y": 27}
        assert len(path) > 2
    counted = read(sample / "counts/habits-defence.json") + read(sample / "counts/habits-attack.json")
    saved = read(packed / "habits.json")["habits"] + read(packed / "season/habits.json")["habits"]
    assert sorted(saved, key=lambda h: h["id"]) == sorted(counted, key=lambda h: h["id"])
    source = made_up.read_season(sample)
    # When both teams hold weapons the generator also supplies an opposing start at second zero.
    # Keep the first observation there. The independent reader otherwise overwrites it with the last.
    positions = {}
    for r in source.positions().iter_rows(named=True):
        key = tuple(r[k] for k in (*load.ROUND, "player_id", "second"))
        if key in positions:
            assert r["second"] == 0
        positions.setdefault(key, r | {"map_units": True})
    other = Season(source.rows | {"positions": positions.values()})
    all_cases = other.cases()
    depth = read(packed / "tried.json")["depth"]
    assert {
        (r["team"], r["map"], r["side"], r["ability"]): tuple(
            (r[k]["hits"], r[k]["rounds"]) for k in ("early", "others")
        )
        for r in depth["common"]
    } == {
        (team, board, "defence" if side == "defender" else "attack", ability): (c["early"], c["others"])
        for (team, board, side, ability), c in all_cases.items()
        if c["early"][1] >= 30
        and c["later"][1] >= 10
        and c["early"][0] / c["early"][1] >= 0.4
        and not c["habit"]
    }
    cases = {k: v for k, v in all_cases.items() if v["habit"]}
    assert len(cases) == len(saved) == 11
    answers = read(packed / "answers.json")["answers"]
    assert answers == read(sample / "counts/answers.json")
    sides = {"attack": "attacker", "defence": "defender"}
    for h in saved:
        c = cases.pop((h["team"], h["map"], sides[h["side"]], h["ability"]))
        for part in ("early", "later", "others"):
            assert (h[part]["hits"], h[part]["rounds"]) == c[part]
        assert h["state"] == c["state"]
        flags = depth["checks"][h["id"]]
        assert flags["moreThanChance"] == (c["q"][2] <= 0.05)
        for key, check in [("small", "2 m"), ("large", "4 m"), ("earlier", "cut one match earlier")]:
            assert flags[key] == c["steady"][check][0]
        assert {
            (a["agent"], a["ability"], a["window"]): (a["count"]["hits"], a["count"]["rounds"], a["teams"])
            for a in answers
            if a["habitId"] == h["id"]
        } == c["answers"]
    weapons = read(packed / "weapons.json")
    views = weapons["weapons"]
    assert views == read(sample / "counts/weapons.json")
    assert sum(v["held"]["hits"] for v in views) == sum(g["held"] for g in other.weapons.values())
    for v in views:
        main = weapons["mainPlayer"]["/".join((v["team"], v["map"], v["side"], v["weapon"].lower()))]
        assert main["windows"]["map"] == v["map"]
        assert "change" in main
        group = other.weapons[v["team"], v["map"], sides[v["side"]], v["weapon"].lower()]
        assert v["held"]["hits"] == group["held"]
        for key in ("bought", "kept", "early", "late", "moved"):
            assert v[key] == group[key]
    for row in read(packed / "tried.json")["tried"]:
        board, side = row["map"], sides[row["side"]]
        rounds = {i for i, team in other.roster[board, side, row["agent"]].items() if team == row["team"]}
        hits = rounds.intersection(other.uses[board, side, row["ability"]])
        assert row["used"]["hits"] == len(hits)
        assert row["used"]["rounds"] == len(rounds)
        assert row["used"]["series"] == len({i[:2] for i in rounds})


@pytest.fixture
def copy(sample, tmp_path, monkeypatch):
    monkeypatch.setattr(load, "REPO", tmp_path / "repo")
    for folder in ("counts", "drawn"):
        copytree(sample / folder, tmp_path / folder)
    save(tmp_path / "settings.json", read(sample / "settings.json"))
    return tmp_path


def recount(root, name, doc):
    """Change a counted file and its receipt, as a new count would."""
    path = root / "counts" / f"{name}.json"
    save(path, doc)
    receipt = read(root / "counts/page-inputs.json")
    receipt["files"][name] = sha256(bytes([True]) + path.read_bytes()).hexdigest()
    save(root / "counts/page-inputs.json", receipt)


def call(root, capsys, *, success=False, **changes):
    if changes:
        path = root / "settings.json"
        save(path, read(path) | changes)
    to = root / "output"
    if to.exists():
        to.rename(root / f"output-{len(list(root.iterdir()))}")
    assert page.main(args(root, to)) == (0 if success else 1)
    out, err = capsys.readouterr()
    assert to.exists() == success
    assert len(err.splitlines()) == (0 if success else 1)
    assert not any(s in out + err for s in [*made_up.TEAMS, "2031-", "made-up-", "round-", "PlantedName"])
    return json.loads(out) if out else {}, err


@pytest.mark.parametrize("side", ["attack", "defence"])
def test_last_match_uses_either_side_before_filtering_by_agent(side):
    season = made_up.read_season()
    cases = habits.count_cases(*season.loaded(), side)
    case = next(c for c in cases if c.is_habit and c.team == "Teapots" and c.agent == "killjoy")
    five = ["sage", "cypher", "sova", "omen", "jett"]
    season.match("Teapots", "Mugs", 6, case.map, agents={"Teapots": five})
    season.match("Teapots", "Mugs", 7, "yard")
    _, rounds = season.loaded()
    # Only the opposite side survived for the newest match on this map.
    rounds = rounds.filter(pl.col("side") != side).reverse()
    last = build_all.last_matches(rounds, [case])[case.habit_id]
    assert last["date"] == "2031-03-07"
    assert last["agentPlayed"] is False


def test_last_match_leaves_out_an_unknown_lineup():
    casts, rounds = made_up.read_season().loaded()
    cases = habits.count_cases(casts, rounds, "defence")
    case = next(c for c in cases if c.team == "Lanterns" and c.is_habit)
    assert build_all.last_matches(rounds, [case])[case.habit_id]["agentPlayed"] is True
    latest = (pl.col("team_id") == case.team_id) & (pl.col("match_start").dt.day() == 5)
    unknown = rounds.with_columns(agents=pl.when(latest).then(None).otherwise(pl.col("agents")))
    assert build_all.last_matches(unknown, [case]) == {}
    assert build_all.last_matches(rounds.filter(pl.col("map") != case.map), [case]) == {}


def test_last_match_says_nothing_when_a_newer_match_was_dropped():
    season = made_up.read_season()
    casts, rounds = season.loaded()
    case = next(
        c for c in habits.count_cases(casts, rounds, "defence") if c.team == "Lanterns" and c.is_habit
    )
    raw = season.tables()
    # Each map in a match starts later than the match itself.
    raw["maps"] = raw["maps"].with_columns(started_at=pl.lit(None, pl.Datetime("us", "UTC")))
    starts = load.known_starts(raw)
    assert build_all.last_matches(rounds, [case], starts)[case.habit_id]["agentPlayed"] is True
    newest = rounds.filter((pl.col("team_id") == case.team_id) & (pl.col("map") == case.map))[
        "match_start"
    ].max()
    older = rounds.filter(pl.col("match_start") != newest)
    assert build_all.last_matches(older, [case])[case.habit_id]["date"] == "2031-03-04"
    assert build_all.last_matches(older, [case], starts) == {}


def test_last_match_only_for_published_habits_with_dates(copy, capsys):
    call(copy, capsys, success=True, habitsPerTeam=1)
    site = copy / "output"
    season = read(site / "season/habits.json")
    shown = read(site / "habits.json")["habits"] + season["habits"]
    assert season["lastMatch"] == {h["id"]: {"date": h["later"]["to"], "agentPlayed": True} for h in shown}
    call(copy, capsys, success=True, dates=False)
    assert "lastMatch" not in read(site / "season/habits.json")


@pytest.mark.parametrize("limit", [1, 5])
def test_proof_counts_only_published_habits_on_both_maps(copy, capsys, limit):
    call(copy, capsys, success=True, habitsPerTeam=limit)
    site = copy / "output"
    season = read(site / "season/habits.json")
    shown = read(site / "habits.json")["habits"] + season["habits"]
    tests = season["tests"]
    assert tests["madeUp"] is True
    states = Counter(h["state"] for h in shown)
    assert tests["habits"] == {
        "held": states["alive"],
        "faded": states["dead"],
        "unclear": states["unclear"],
        "total": len(shown),
        "from": min(h["later"]["from"] for h in shown),
        "to": max(h["later"]["to"] for h in shown),
        "countedBy": "habits.py",
    }
    luck = tests["luck"]
    assert luck["total"] == len(shown)
    assert luck["from"] == min(min(h["early"]["from"], h["others"]["from"]) for h in shown)
    assert luck["to"] == max(max(h["early"]["to"], h["others"]["to"]) for h in shown)
    depth = read(site / "tried.json")["depth"]
    assert luck["match"] == sum(c["moreThanChance"] for c in depth["checks"].values())
    if limit == 5:
        totals = read(copy / "counts/totals.json")
        for unit, name in [("round", "round"), ("team", "team in each match"), ("match", "match")]:
            assert luck[unit] == sum(totals[side]["beatLuck"][name] for side in ("defence", "attack"))


def test_luck_decisions_are_reused_for_the_page(sample, copy, monkeypatch):
    # madeUp: true. The same set of cases should only go through each correction once.
    import habits

    seen = []
    passes = habits.passes

    def record(units, unit):
        assert not any(previous is units and name == unit for previous, name in seen)
        seen.append((units, unit))
        return passes(units, unit)

    monkeypatch.setattr(habits, "passes", record)
    monkeypatch.setenv("DUCK_DATA", str(sample / "tables"))
    monkeypatch.setenv("DUCK_OUT", str(copy / "counts"))
    assert build_all.main() == 0
    assert {name for _, name in seen} == {"round", "team in each match", "match"}


def test_renamed_team_loses_both_device_and_standing_comparisons(sample, copy, monkeypatch):
    # madeUp: true. Change only the first name, keeping the same team id.
    tables = copy / "tables"
    copytree(sample / "tables", tables)
    maps = pl.read_parquet(tables / "maps.parquet").to_dicts()
    first = next(m for m in maps if "Lanterns" in (m["team1_name"], m["team2_name"]))
    first["team1_name" if first["team1_name"] == "Lanterns" else "team2_name"] = "Old Lanterns"
    pl.DataFrame(maps).write_parquet(tables / "maps.parquet")
    monkeypatch.setenv("DUCK_DATA", str(tables))
    monkeypatch.setenv("DUCK_OUT", str(copy / "counts"))
    assert build_all.main() == 0
    folder = copy / "counts"
    raw = page.counts(folder, read(folder / "page-inputs.json")["madeUp"])
    assert any(h["team"] == "Lanterns" for h in raw["habits-defence"])
    assert any(s["team"] == "Lanterns" for s in raw["tried"]["depth"]["stands"])
    shown, tried, *_ = page.select(raw, page.settings(copy / "settings.json", raw), Counter())
    assert shown
    assert all(h["team"] != "Lanterns" for h in shown)
    assert not tried["depth"]["stands"]


def test_without_dates_publish_totals_only(copy, capsys):
    call(copy, capsys, success=True, dates=False)
    main = read(copy / "output/weapons.json")["mainPlayer"]
    assert main
    assert all("windows" in row and "change" not in row for row in main.values())
    tests = read(copy / "output/season/habits.json")["tests"]
    assert tests["habits"]["from"] == tests["habits"]["to"] == ""
    assert tests["habits"]["total"] == 11
    assert "luck" not in tests


def test_the_model_score_reaches_the_page_as_cases_and_never_from_a_made_up_season(copy, capsys):
    def part(cases, **inside):
        return {"cases": cases} | {
            m: {"score": -1.234, "inside its 90% range": hit / cases} for m, hit in inside.items()
        }

    # madeUp: true. A score file beside a made-up season is ignored.
    scored = {"all": part(20, simple=15, raw=12, model=17), "habits": part(10, simple=7, raw=5, model=8)}
    (copy / "counts/model").mkdir(exist_ok=True)
    (copy / "counts/model/score.json").write_text(json.dumps(scored))
    call(copy, capsys, success=True)
    assert "methods" not in read(copy / "output/season/habits.json")["tests"]
    used = {"from": "2030-01-02", "to": "2030-03-04"}
    tried = {"scored": used | {"cases": 20, "print": "one"}}
    scored["print"] = "one"
    count = {"from": "2030-01-01", "to": "2030-02-01"}
    kept = [{"id": "a", "state": "alive", "later": count}]
    assert page.season_tests(kept, tried, False, True, scored)["methods"] == used | {
        "countedBy": "fit.py", "total": 20, "simple": -1.234, "raw": -1.234, "model": -1.234,
        "inside": {"simple": 15, "raw": 12, "model": 17},
        "habits": {"total": 10, "inside": {"simple": 7, "raw": 5, "model": 8}},
    }  # fmt: skip
    assert "methods" not in page.season_tests(kept, tried, False, False, scored)
    for dates in (True, False):
        with pytest.raises(ValueError, match="a score that is gone"):
            page.season_tests(kept, tried, False, dates)
        with pytest.raises(page.Stop, match="Count again"):
            page.season_tests(kept, {"scored": used | {"cases": 20, "print": "other"}}, False, dates, scored)


def test_an_approved_pair_cannot_override_the_roster_check(copy, capsys):
    doc = read(copy / "counts/tried.json")
    key = read(copy / "counts/candidates/example-1.json")[0]["rounds"][0]["record"]["habitId"]
    assert doc["proof"][key]["oneTeam"]
    doc["proof"][key]["oneTeam"] = False
    recount(copy, "tried", doc)
    totals, err = call(copy, capsys)
    assert "approved pair" in err
    assert totals["leftOut"]["roster"] == 1
    call(copy, capsys, success=True, roundPairs=False)
    site = copy / "output"
    assert key not in read(site / "tried.json")["depth"]["checks"]
    assert key not in {h["id"] for h in read(site / "habits.json")["habits"]}
    assert read(site / "season/habits.json")["tests"]["habits"]["total"] == 10


def test_video_verdicts_reach_the_habit_without_publishing_the_file(copy, capsys):
    folder = copy / "counts"
    a, b = [read(folder / f"habits-{side}.json")[0]["id"] for side in ("defence", "attack")]
    rows = [{"habitId": a, "verdict": "confirmed"}, {"habitId": b, "verdict": "disagreed"}]
    save(folder / "video-checks.json", {"madeUp": True, "checks": rows})
    call(copy, capsys, success=True, singleRounds=False)
    site = copy / "output"
    shown = read(site / "habits.json")["habits"] + read(site / "season/habits.json")["habits"]
    assert {h["id"]: h["byEye"] for h in shown if h["byEye"]["watched"]} == {
        a: {"watched": 1, "confirmed": 1},
        b: {"watched": 1, "confirmed": 0},
    }
    assert not (site / "video-checks.json").exists()


@pytest.mark.parametrize(
    ("change", "reason"),
    [({"habitId": "missing"}, "unknown"), ({}, "twice"), ({"verdict": "maybe"}, "verdict")],
)
def test_bad_video_file_stops_before_export(copy, capsys, change, reason):
    folder = copy / "counts"
    row = {"habitId": read(folder / "habits-defence.json")[0]["id"], "verdict": "confirmed"}
    save(folder / "video-checks.json", {"madeUp": True, "checks": [row, row | change]})
    assert reason in call(copy, capsys)[1]


@pytest.mark.parametrize(("by", "label"), [("us", "person"), ("coach", "coach"), ("agent", "agent")])
def test_pair_credit_comes_from_the_approval_file(copy, capsys, by, label):
    path = copy / "counts/approved.json"
    approvals = read(path)
    (line,) = approvals.values()
    line["by"] = by
    save(path, approvals)
    call(copy, capsys, success=True)
    assert [r["approvedBy"] for r in read(copy / "output/scenes.json")] == [label, label]
    main = read(copy / "output/weapons.json")["mainPlayer"]
    assert main
    assert all("missingMovement" in m for m in main.values())


def test_the_goal_of_an_approved_pair_reaches_both_rounds(copy, sample, capsys):
    path = copy / "counts/approved.json"
    approvals = read(path)
    (line,) = approvals.values()
    call(copy, capsys, success=True)
    assert all("goal" not in r for r in read(copy / "output/scenes.json"))
    line["goal"] = "go-around"
    save(path, approvals)
    # Both scenes now accept the same walk to Gate. Stop before writing the files.
    assert "solo-1, solo-2" in call(copy, capsys)[1]
    season = made_up.read_season(sample)
    empty = season.tables()["rounds"].select(load.ROUND).head(0).with_columns(round_seconds=pl.lit(0.0))
    add_pair(copy / "counts", season, empty, "Kettles")
    call(copy, capsys, success=True)
    records = read(copy / "output/scenes.json")
    assert [r.get("goal") for r in records] == ["go-around", "go-around", None, None]
    line["goal"] = "win"
    save(path, approvals)
    assert "Approve" in call(copy, capsys)[1]


def test_approving_writes_the_goal_and_refuses_another_word(copy):
    counts = copy / "counts"
    pair = read(counts / "candidates/example-1.json")[0]
    mark_known.approve(counts, pair, pair["print"], "us", "ignore")
    (line,) = read(counts / "approved.json").values()
    assert line["goal"] == "ignore"
    with pytest.raises(ValueError, match="goal"):
        mark_known.approve(counts, pair, pair["print"], "us", "win")


def test_private_totals_and_limits(copy, capsys):
    totals, _ = call(
        copy,
        capsys,
        success=True,
        maps={"courtyard": ["Gate", "Bench"]},
        teams=["Teapots"],
        opponents=True,
        habitsPerTeam=1,
    )
    assert totals["own"]["pass"] == 5
    assert totals["own"]["alive"] == 4
    assert totals["own"]["gone"] == totals["own"]["answered"] == 1
    assert totals["own"]["unclear"] == 0
    assert totals["maps"] == totals["habits"] == 1
    left = totals["leftOut"]
    assert left["team"] > 0
    assert left["map"] > 0
    assert left["opponents"] == 60
    assert left["unapproved"] == 2
    site = copy / "output"
    assert read(site / "maps.json")["maps"] == []
    assert read(site / "season/habits.json")["habits"] == []
    assert all(b["opponent"] is None for b in read(site / "habits.json")["habits"][0]["boxes"])
    text = "".join(p.read_text() for p in site.rglob("*.json"))
    for word in [*made_up.TEAMS[1:], "rooftops", "private", "made-up-", "round-", "player_id", "Teapots 1"]:
        assert word not in text


def test_hide_opponents_and_omit_own(copy, capsys):
    totals, _ = call(copy, capsys, success=True, opponents=False, ownTeam=None)
    assert "own" not in totals
    assert "ownTeam" not in read(copy / "output/season/habits.json")
    assert totals["leftOut"]["opponents"] == sum(
        len(h["boxes"]) for side in ("defence", "attack") for h in read(copy / f"counts/habits-{side}.json")
    )
    for file in ("habits.json", "season/habits.json"):
        for h in read(copy / "output" / file)["habits"]:
            assert all(b["opponent"] is None for b in h["boxes"])


@pytest.mark.parametrize(
    ("key", "limit", "reason"),
    [
        ("boxesPerHabit", 59, "all its boxes"),
        ("habitsPerTeam", 0, "practice habit"),
        ("teams", [], "practice habit"),
        ("events", [], "practice habit"),
    ],
)
def test_reader_never_gets_partial_counts(copy, capsys, key, limit, reason):
    totals, err = call(copy, capsys, **{key: limit})
    assert reason in err
    assert totals["leftOut"]["team" if key == "teams" else key] > 0
    if key == "boxesPerHabit":
        assert totals["leftOut"]["boxes"] == 600


def test_limit_is_for_the_whole_team(copy):
    data = page.counts(copy / "counts", True)
    rules = page.settings(copy / "settings.json", data)
    original = data["habits-defence"][0]
    data["habits-attack"].append(original | {"id": "another", "side": "attack", "range": [0, 1]})
    data["tried"]["proof"]["another"] = data["tried"]["proof"][original["id"]]
    left = Counter()
    got, doc, *_ = page.select(data, rules | {"habitsPerTeam": 1}, left)
    assert len(got) == 5
    assert left["habitsPerTeam"] == 8  # Seven devices and the Lanterns' standing spot.
    assert any(h["team"] == "Lanterns" and h["ability"] == "trapwire" for h in got)
    assert doc["depth"]["stands"] == []
    assert not any(h["id"] == "another" for h in got)


def test_defaults_and_flag_types(copy, capsys):
    save(copy / "settings.json", {})
    totals, err = call(copy, capsys)
    assert totals["habits"] == 0
    assert "map" in err
    for key, wrong in (("dates", "false"), ("opponents", 1), ("boxesPerHabit", True), ("habitsPerTeam", -1)):
        assert key in call(copy, capsys, **{key: wrong})[1]
        save(copy / "settings.json", {})


def test_refuse_destinations_and_wrong_season(copy, monkeypatch, capsys):
    monkeypatch.setattr(load, "REPO", ROOT)
    assert page.main(args(copy, ROOT / "no-export-here")) == 1
    assert "outside" in capsys.readouterr().err
    alias = copy / "alias"
    alias.symlink_to(ROOT, target_is_directory=True)
    assert page.main(args(copy, alias / "no-export-here")) == 1
    alias.unlink()
    assert "outside" in capsys.readouterr().err
    monkeypatch.setattr(load, "REPO", copy / "repo")
    assert page.main(args(copy, copy / "counts")) == 1
    assert "exist" in capsys.readouterr().err
    assert page.main(args(copy, copy / "site")[:-1]) == 1
    assert "made-up" in capsys.readouterr().err
    path = copy / "counts/page-inputs.json"
    save(path, read(path) | {"madeUp": False})
    assert "made-up" in call(copy, capsys)[1]
    tables = made_up.read_season().tables()
    assert build_all.is_sample(tables)
    tables["maps"] = tables["maps"].head(1)
    assert not build_all.is_sample(tables)


def inputs(root):
    counts = root / "counts"
    return [
        root / "settings.json",
        *(counts / f"{k}.json" for k in build_all.PAGE_FILES),
        counts / "page-inputs.json",
        counts / "approved.json",
        counts / "known.json",
        *(counts / "candidates").glob("*-*.json"),
        *(root / "counts").rglob("*.svg"),
        *(root / "drawn").glob("*.json"),
    ]


@pytest.mark.parametrize("plant", ["PlantedName", "made-up-series-987654"])
def test_planted_text_stops_every_input(copy, capsys, plant):
    paths = inputs(copy)
    assert len(paths) == 16
    for path in paths:
        original = path.read_bytes()
        if path.suffix == ".svg":
            path.write_bytes(original.replace(b"<path ", f'<path name="{plant}" '.encode()))
        else:
            doc = read(path)
            if isinstance(doc, list):
                doc.append({"name": plant})
            else:
                doc["name"] = plant
            save(path, doc)
        assert plant not in call(copy, capsys)[1]
        path.write_bytes(original)
    call(copy, capsys, success=True)


def test_missing_inputs_leave_nothing(copy, capsys):
    for path in inputs(copy):
        hidden = path.with_suffix(".missing")
        path.rename(hidden)
        assert "Missing" in call(copy, capsys)[1]
        hidden.rename(path)


def test_unapproved_stale_and_old_pairs(copy, capsys):
    path = copy / "counts/approved.json"
    line = read(path)
    stale = read(path)
    next(iter(stale.values()))["print"] = "0" * 64
    save(path, stale)
    assert "Approve" in call(copy, capsys)[1]
    save(path, {})
    assert "approved pair" in call(copy, capsys)[1]
    save(path, line)
    marks = copy / "counts/known.json"
    known = read(marks)
    save(marks, dict.fromkeys(known, None))
    call(copy, capsys)
    save(marks, known)
    candidates = copy / "counts/candidates/example-1.json"
    pairs = read(candidates)
    p = pairs[0]["rounds"][0]["record"]["scene"]["players"][-1]
    p["ageSeconds"] = 3
    save(candidates, pairs)
    assert "two second" in call(copy, capsys)[1]
    p["ageSeconds"] = 2
    p["x"] += 1
    save(candidates, pairs)
    assert "enemy" in call(copy, capsys)[1]
    p["x"] -= 1
    pairs[0]["rounds"].pop()
    save(candidates, pairs)
    assert "pair" in call(copy, capsys)[1]


def test_three_corners_and_drawn_parts(copy, capsys):
    path = copy / "drawn/courtyard.json"
    drawing = read(path)
    assert drawing["corners"] == [{"x": 0, "y": 0}, {"x": 120, "y": 0}, {"x": 0, "y": 90}]
    for move in (lambda x, y: (x + 1, y + 2), lambda x, y: (120 - x, y), lambda x, y: (90 - y, x)):
        corners = [dict(zip("xy", move(p["x"], p["y"]), strict=True)) for p in drawing["corners"]]
        save(path, drawing | {"corners": corners})
        assert "corners" in call(copy, capsys)[1]
    for field in ("places", "doorways", "walls", "starts"):
        save(path, drawing | {field: []})
        assert field in call(copy, capsys)[1]
    drawing["starts"]["attack"]["y"] = 91
    save(path, drawing)
    assert "outside" in call(copy, capsys)[1]


def test_short_later_period_despite_total():
    s = made_up.Season()
    for day, rounds in enumerate((12, 12, 12, 5)):
        s.match(
            "Teapots",
            "Mugs",
            day,
            defence_rounds=rounds,
            uses={("Teapots", "turret"): made_up.always(30, 25)},
        )
    short = Counter()
    tried.look(*s.loaded(), short=short)
    assert short == {"Teapots": 1}


def test_check_only_and_known_fields(copy, capsys):
    cmd = [*args(copy, copy / "site")[:6], "--made-up", "--check"]
    assert page.main(cmd) == 0
    assert not (copy / "site").exists()
    capsys.readouterr()
    path = copy / "drawn/courtyard.json"
    original = read(path)
    for plant in ("PlantedName", "made-up-series-987654"):
        art = read(path)
        art["places"][0]["name"] = plant
        save(path, art)
        assert "place" in call(copy, capsys)[1]
        save(path, original)
        pairs = copy / "counts/candidates/example-1.json"
        before = read(pairs)
        changed = read(pairs)
        changed[0]["rounds"][0]["record"]["pickedBecause"] = plant
        save(pairs, changed)
        assert "pair" in call(copy, capsys)[1]
        save(pairs, before)


def test_normal_flags_in_memory_only(copy, capsys, monkeypatch):
    # Exercise normal output on fictional values without ever saving a false-labelled export.
    data = page.counts(copy / "counts", True)
    rules = page.settings(copy / "settings.json", data)
    read_art = page.read

    def drawing_flag(path, *args):
        doc = read_art(path, *args)
        return doc | {"madeUp": False} if path.parent == copy / "drawn" else doc

    monkeypatch.setattr(page, "read", drawing_flag)
    files, totals = page.prepare(copy / "counts", copy / "drawn", rules, data, False)
    assert totals["files"] == 9
    for name, body in files.items():
        doc = json.loads(body)
        if name == "scenes.json":
            assert all(r["scene"]["madeUp"] is False for r in doc)
        else:
            assert doc["madeUp"] is False
    assert capsys.readouterr().err == ""


def test_method_and_season_guide_follow_the_count():
    import answers
    import speed
    import weapons

    method = (ROOT / "docs/METHOD.md").read_text()
    for line in (
        "where the player stood when using the device",
        "matches with that agent",
        "The highest sharp peak is our usual top speed.",
        f"vertical speed of at least {speed.FLAT:g} metres a second",
        f"the next {speed.SKIP_AFTER:g} seconds",
        "We report separate totals for each way of counting.",
        "The private file records all three checks.",
        "no eligible comparison rounds remain",
        "The early rounds ran from Jan 10 to Apr 10, 2030.",
        "A high count can partly reflect luck.",
        "Without a height or a floor cut, we use floor 0.",
        "lists up to ten uses",
        "The first hit sets the time group.",
        "The dot rounds that position to the nearest metre.",
        "The private count records the method.",
        "the early match that gave it most hits",
        f"We need {weapons.MIN_HELD} rounds with the weapon across {weapons.MIN_MATCHES} matches.",
        f"keep entries from {scenes.ENTRY_FIRST} to {scenes.ENTRY_LAST} seconds",
        "The pair names the reviewer as a person, a coach or an AI agent.",
        "One seat may get a player farther away than its nearest match.",
        f"at least {scenes.FULL_MONEY:,} in gear",
        f"within {scenes.ENTRY_REACH:g} metres after the freeze",
        "before both this match and the later matches",
        "only for defence habits",
        f"within {answers.CLOSE:g} metres even when facing away",
        "The attacker can use it before the device is set.",
        "One letter marks one example position.",
        f"in at least {weapons.MIN_CELL} rounds",
        "A missing position can hide a move.",
        "We cannot count purchases.",
        f"at least {floor.FEWEST_PLAYERS} different players",
        "The outline skips small holes and islands.",
    ):
        assert line in method
    guide = (ROOT / "docs/SEASON-PAGE.md").read_text()
    for key in ("missingMovement", "approvedBy", "`person`", "`agent`", "`coach`", "`us`"):
        assert key in guide


@pytest.mark.parametrize("key", ["dates", "singleRounds", "roundPairs", "opponents"])
def test_partial_permission(copy, capsys, key):
    import re

    if key == "roundPairs":
        (copy / "counts/approved.json").rename(copy / "unused.json")
    totals, _ = call(copy, capsys, success=True, **{key: False})
    site = copy / "output"
    h = read(site / "habits.json")["habits"][0]
    assert totals["habits"] == 11
    assert bool(h["boxes"]) == (key != "singleRounds")
    assert bool(read(site / "scenes.json")) == (key != "roundPairs")
    assert bool(read(site / "places.json")["places"]) == (key != "roundPairs")
    assert bool(h["early"]["from"]) == (key != "dates")
    checks = read(site / "tried.json")["depth"]["checks"]
    source = read(copy / "counts/tried.json")["depth"]["checks"]
    kept = read(site / "habits.json")["habits"] + read(site / "season/habits.json")["habits"]
    assert {k: row["watch"] for k, row in checks.items()} == {
        item["id"]: source[item["id"]]["watch"] for item in kept
    }
    assert source
    assert all("after" in row for row in source.values())
    if key in ("dates", "singleRounds"):
        assert all("after" not in row for row in checks.values())
    else:
        assert {item["id"]: checks[item["id"]]["after"] for item in kept} == {
            item["id"]: source[item["id"]]["after"] for item in kept
        }
    if key == "dates":
        assert not any(re.search(r"\d{4}-\d\d-\d\d", p.read_text()) for p in site.rglob("*.json"))
    if h["boxes"]:
        assert bool(h["boxes"][0]["opponent"]) == (key != "opponents")
    assert bool(read(site / "tried.json")["oldNotes"]) == (key != "opponents")


def test_page_depth(copy, capsys):
    call(copy, capsys, success=True)
    doc = read(copy / "output/tried.json")
    depth = doc["depth"]
    score = depth["picks"]
    assert len(score["calls"]) == score["tried"] > 0
    assert {c["side"] for c in score["calls"]} == {"attack", "defence"}
    assert all("events" not in c for c in score["calls"])
    dropped = read(copy / "counts/totals.json")["dropped"]
    del dropped["positions while dead"]
    assert depth["dropped"] == dropped
    found = read(copy / "counts/habits-defence.json") + read(copy / "counts/habits-attack.json")
    expected = {
        h["id"] for h in found if h["state"] == "dead" and any(b["opponent"] == "Teapots" for b in h["boxes"])
    }
    assert expected
    assert {(n["keptBy"], n["habitId"]) for n in doc["oldNotes"]} == {("Teapots", k) for k in expected}
    assert set(depth["checks"]) == set(depth["next"]) == {h["id"] for h in found}
    assert [s["team"] for s in depth["newSpots"]] == ["Mugs"]
    totals = read(copy / "counts/totals.json")
    for side in ("defence", "attack"):
        checks = [depth["checks"][h["id"]] for h in found if h["side"] == side]
        assert sum(c["moreThanChance"] for c in checks) == totals[side]["beatLuck"]["match"]
    assert len(depth["common"]) > 0
    assert depth["comparisons"]


def test_first_picks_keep_unapproved_events_private(copy, capsys):
    tried = read(copy / "counts/tried.json")
    calls = tried["depth"]["picks"]["calls"]
    calls[0]["events"].append("Other Cup")
    recount(copy, "tried", tried)
    call(copy, capsys, success=True)
    score = read(copy / "output/tried.json")["depth"]["picks"]
    assert score["tried"] == len(calls) - 1 == len(score["calls"])
    assert all(
        c["team"] != calls[0]["team"] or c["map"] != calls[0]["map"] or c["side"] != calls[0]["side"]
        for c in score["calls"]
    )


@pytest.mark.parametrize("extra", [9, 10])
def test_the_whole_season_score_stays_beside_the_listed_first_picks(copy, capsys, extra):
    tried = read(copy / "counts/tried.json")
    picks = tried["depth"]["picks"]
    listed = len(picks["calls"])
    picks["calls"] += [picks["calls"][0] | {"team": f"Other {i}"} for i in range(extra)]
    picks |= page.questions.score(picks["calls"])
    tried["depth"]["picks"] = picks
    recount(copy, "tried", tried)
    call(copy, capsys, success=True)
    score = read(copy / "output/tried.json")["depth"]["picks"]
    assert score["tried"] == len(score["calls"]) == listed
    if extra < 10:
        assert "season" not in score
    else:
        assert score["season"] == {k: picks[k] for k in ("ours", "plain", "tried", "from", "to")}
        assert score["season"]["tried"] == listed + extra


@pytest.mark.parametrize("single", [True, False])
def test_a_first_pick_used_once_follows_the_single_round_permission(copy, capsys, single):
    tried = read(copy / "counts/tried.json")
    calls = tried["depth"]["picks"]["calls"]
    calls[0]["early"]["hits"] = 1
    recount(copy, "tried", tried)
    call(copy, capsys, success=True, singleRounds=single)
    score = read(copy / "output/tried.json")["depth"]["picks"]
    assert any(c["early"]["hits"] == 1 for c in score["calls"]) == single
    assert score["tried"] == len(score["calls"]) == len(calls) - (not single)


def test_one_event_that_nobody_approved_hides_a_setup(copy, capsys):
    # madeUp: true. The habits stay, so only the event of these two rows can hide them.
    call(copy, capsys, success=True)
    before = read(copy / "output/tried.json")["depth"]
    assert before["newSpots"]
    assert before["common"]
    assert not any("events" in row for row in before["newSpots"] + before["common"])
    tried = read(copy / "counts/tried.json")
    for name in ("newSpots", "common"):
        assert all(row["events"] == ["Made-up Cup"] for row in tried["depth"][name])
        tried["depth"][name][0]["events"].append("Other Cup")
    recount(copy, "tried", tried)
    totals, _ = call(copy, capsys, success=True)
    after = read(copy / "output/tried.json")["depth"]
    for name in ("newSpots", "common"):
        assert after[name] == before[name][1:]
    assert totals["leftOut"]["events"] == 2


def test_without_single_rounds_no_spot_stands_for_one_round(copy, capsys):
    tried = read(copy / "counts/tried.json")
    nexts = list(tried["depth"]["next"].values())
    nexts[0]["early"] = {"at": {"x": 4, "y": 5}, "hits": 1}
    nexts[1]["early"] = {"at": {"x": 4, "y": 5}, "hits": 2}
    recount(copy, "tried", tried)
    call(copy, capsys, success=True)
    assert [r["early"] for r in read(copy / "output/tried.json")["depth"]["next"].values()][:2] == [
        nexts[0]["early"], nexts[1]["early"],
    ]  # fmt: skip
    call(copy, capsys, success=True, singleRounds=False)
    rows = list(read(copy / "output/tried.json")["depth"]["next"].values())
    assert rows[0]["early"] is None
    assert rows[1]["early"] == nexts[1]["early"]
    assert all(row[part] is None or row[part]["hits"] > 1 for row in rows for part in ("early", "later"))


@pytest.mark.parametrize("single", [True, False])
def test_two_counts_never_leave_one_round_behind(copy, capsys, single):
    """madeUp: true. A spot with 8 rounds in 40 seconds and 7 in the first 20 shows the one that is left."""
    tried = read(copy / "counts/tried.json")
    key, check = next(iter(tried["depth"]["checks"].items()))
    found = [h for side in ("defence", "attack") for h in read(copy / f"counts/habits-{side}.json")]
    later = next(h["later"] for h in found if h["id"] == key)
    check["smallLater"] = later | {"hits": max(later["hits"] - 1, 0)}
    recount(copy, "tried", tried)
    call(copy, capsys, success=True, singleRounds=single)
    rows = read(copy / "output/weapons.json")["mainPlayer"].values()
    assert rows
    assert all(("windows" in row) == single for row in rows)
    checks = read(copy / "output/tried.json")["depth"]["checks"]
    assert any("change" in row for row in rows) == single
    assert ("comparisons" in read(copy / "output/tried.json")["depth"]) == single
    for names in (("smallLater", "largeLater"), ("full",), ("wider",), ("sameEvent",)):
        assert any(n in c for c in checks.values() for n in names) == single, names


def test_notes_use_all_opponents_even_on_another_map(sample):
    data = page.counts(sample / "counts", True)
    rules = page.settings(sample / "settings.json", data)
    dead = next(h for h in data["habits-defence"] if h["state"] == "dead")
    for b in dead["boxes"]:
        b["opponent"] = None
    _, doc, _, _ = page.select(data, rules, Counter())
    assert {"keptBy": "Teapots", "habitId": dead["id"]} in doc["oldNotes"]


def test_without_pairs_any_selected_map_can_supply_the_first_habit(copy, capsys):
    totals, _ = call(copy, capsys, success=True, roundPairs=False, teams=["Mugs"])
    assert totals["habits"] == 1
    assert read(copy / "output/world.json")["name"] == "rooftops"
    assert read(copy / "output/habits.json")["habits"][0]["team"] == "Mugs"


def test_stands_follow_permissions_and_never_replace_devices(copy, capsys):
    doc = read(copy / "counts/tried.json")
    row = next(
        t
        for t in doc["tried"]
        if t["team"] == "Kettles"
        and t["map"] == "courtyard"
        and t["side"] == "attack"
        and t["ability"] == "recon-bolt"
    )
    assert row["tested"]
    row["used"]["hits"] = 25
    early = row["used"] | {"hits": 24, "rounds": 48, "series": 4, "to": "2031-03-04"}
    spot = {
        **{k: row[k] for k in ("team", "map", "side", "ability", "agent")},
        "early": early,
        "others": early | {"hits": 3},
        "later": row["used"] | {"hits": 1, "rounds": 12, "series": 1, "from": "2031-03-05"},
        "at": {"x": 47, "y": 32},
        "events": ["Made-up Cup"],
        "moreThanChance": True,
        "state": "dead",
        "small": "dead",
        "large": "dead",
        "earlier": "dead",
    }
    doc["depth"]["stands"] = [spot]
    recount(copy, "tried", doc)
    totals, _ = call(copy, capsys, success=True, dates=False, singleRounds=False, opponents=False)
    assert totals["habits"] == 11
    path = copy / "output/tried.json"
    (published,) = read(path)["depth"]["stands"]
    assert "events" not in published
    for part in ("early", "later", "others"):
        assert published[part]["from"] == published[part]["to"] == ""
    call(copy, capsys, success=True, habitsPerTeam=1)
    assert read(path)["depth"]["stands"] == []
    spot["events"].append("Other Cup")
    recount(copy, "tried", doc)
    call(copy, capsys, success=True, habitsPerTeam=5)
    assert read(path)["depth"]["stands"] == []
    assert not any(
        all(r[k] == row[k] for k in ("team", "map", "side", "ability")) for r in read(path)["tried"]
    )


def test_clips_from_tables_only_for_permitted_rounds(sample, copy, monkeypatch, capsys):
    import clips
    import habits

    season = made_up.read_season(sample)
    casts, rounds = season.loaded()
    picks = clips.examples(habits.Table(casts, rounds, "defence"), habits.count_cases(casts, rounds))
    starts = {p.key: {(int(p.start), p.ability)} for p in picks}
    out = copy / "counts"
    season.example_walks(casts, starts).write_parquet(out / "positions_map.parquet")
    monkeypatch.setenv("DUCK_DATA", str(sample / "tables"))
    monkeypatch.setenv("DUCK_OUT", str(out))
    assert build_all.main() == 0
    capsys.readouterr()
    assert page.counts(out, True)["clips"]["clips"]
    totals, _ = call(copy, capsys, success=True, clips=True, habitsPerTeam=1, roundPairs=False)
    assert totals["files"] == 10
    site = copy / "output"
    film = read(site / "season/clips.json")
    doc = read(site / "season/habits.json")
    ids = {h["id"] for h in read(site / "habits.json")["habits"] + doc["habits"]}
    assert film["madeUp"] is True
    assert film["clips"]
    assert film["clips"].keys() <= ids
    assert doc["clipIndex"]
    assert "players" not in json.dumps(doc["clipIndex"])
    # A team we do not name gets a replay only when its own setting says so.
    unnamed = {"teams": ["Teapots"], "habitsPerTeam": 5}
    call(copy, capsys, success=True, **unnamed)
    hidden = "teapots-courtyard-defence-turret"
    film = site / "season/clips.json"
    assert not film.exists() or hidden not in read(film)["clips"]
    totals, _ = call(copy, capsys, success=True, **unnamed, clipsWithoutName=True)
    assert totals["files"] == 10
    shown = read(site / "habits.json")["habits"] + read(site / "season/habits.json")["habits"]
    turret = next(h for h in shown if h["id"] == hidden)
    assert all(b["opponent"] is None for b in turret["boxes"])
    pair = read(site / "season/clips.json")["clips"][turret["id"]]
    assert sum(map(len, pair.values())) == 2
    assert "opponent" not in json.dumps(pair)
    for key in ("dates", "opponents", "singleRounds", "clips"):
        flags = dict.fromkeys(("dates", "opponents", "singleRounds", "clips"), True)
        flags[key] = False
        totals, _ = call(copy, capsys, success=True, **flags)
        assert totals["files"] == 9
        assert "clipIndex" not in read(site / "season/habits.json")
        assert not (site / "season/clips.json").exists()


def test_landings_without_one_checked_throw_stay_out(copy, capsys):
    call(copy, capsys, success=True)
    assert read(copy / "output/season/habits.json")["landings"]["tests"]
    tried = read(copy / "counts/tried.json")
    for row in tried["landings"]["tests"]:
        row |= {"from": "", "to": ""}
    recount(copy, "tried", tried)
    call(copy, capsys, success=True)
    assert "landings" not in read(copy / "output/season/habits.json")
