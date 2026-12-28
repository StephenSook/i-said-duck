"""Frozen rounds. Every player, place and round is made up."""

import copy
import dataclasses
import json

import polars as pl
import pytest
from py_mini_racer import mini_racer

import habits
import mark_known
import review
import scenes
from made_up import BOX, Season, first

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


def test_nobody_can_work_out_the_entry_from_the_end_of_the_round():
    a, b = make(), make()
    b.salt = b"another"
    keys = [("made-up", 1, 1, n) for n in range(1, 60)]
    gaps = [a.round_end(k, 10, 17) - 17 for k in keys]
    assert set(gaps) == {9, 10, 11, 12}
    assert gaps == [a.round_end(k, 10, 17) - 17 for k in keys] != [b.round_end(k, 10, 17) - 17 for k in keys]


def test_a_round_carries_its_end_and_the_floor_of_the_spot(tmp_path):
    pair, habit = one_pair(tmp_path)
    for r in pair["rounds"]:
        record = r["record"]
        assert record["spotLevel"] == habit["spotLevel"]
        assert 9 <= record["roundEndsAt"] - record["entryAt"] <= 12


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
        assert "we first saw an attacker within 6 metres 24 seconds after the freeze" in p["why"]
        assert "turret use near the spot in both rounds" in p["why"]
        assert "17,500" in a["pickedBecause"]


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
        assert "turret use near the spot only in the first round" in p["why"]


def test_only_prior_matches_before_the_later_cut_can_supply_a_missing_entry():
    sc = make()
    habit = habits.find_habits(sc.casts, sc.rounds)[0]
    matches = sc.rounds.sort("match_start")["series_id"].unique(maintain_order=True).to_list()
    # The first six matches are early. The seventh must never affect the eighth.
    times = dict(zip(matches, [None, 9, None, None, None, None, 27, None], strict=True))
    sc.entry = lambda key, spot, freeze: times[key[0]]
    pool = sc.pool(habit, 10)["set"]
    assert all(k[0] != matches[0] for k in pool)
    assert {v for k, v in pool.items() if k[0] == matches[-1]} == {(9, "usual")}
    assert {v for k, v in pool.items() if k[0] == matches[-2]} == {(27, "seen")}


def test_when_nobody_went_there_the_usual_time_is_used_and_said():
    s = season()
    casts, rounds = s.loaded()
    habit = habits.find_habits(casts, rounds)[0]
    quiet = set(rounds.select(KEYS).unique().sort(KEYS).rows()[24:])

    def some_stay_back(r):
        p = walk(r)
        stay = pl.Series([tuple(k) in quiet for k in p.select(KEYS).rows()])
        return p.with_columns(x=pl.when(stay & (pl.col("x") < 65)).then(20.0).otherwise(pl.col("x")))

    pairs = make(s, positions=some_stay_back).candidates(habit, flip=False)
    usual = [(p, r) for p in pairs for r in p["rounds"] if r["private"]["entry"] == "usual"]
    assert usual
    for p, r in usual:
        assert r["record"]["entryAt"] == 24
        assert "no attacker seen within 6 metres" in p["why"]
        assert "estimated" in p["why"]
        assert "estimated" in r["record"]["pickedBecause"]


def test_review_labels_estimates_next_to_the_time_only_for_missing_arrivals():
    assert "24 s" in rules("entry", {"entry": "usual", "entryAt": 24})
    assert "estimated" in rules("entry", {"entry": "usual", "entryAt": 24})
    assert (
        rules("entry", {"entry": "seen", "entryAt": 24})
        == "First seen within 6 metres after the freeze at 24 s."
    )


def test_a_flip_pair_has_the_device_in_one_round_only():
    s = season()
    casts, rounds = s.loaded()
    habit = habits.find_habits(casts, rounds)[0]
    pairs = make(s).candidates(habit, flip=True)
    assert pairs
    assert all([r["private"]["deviceSet"] for r in p["rounds"]] == [True, False] for p in pairs)


def test_marks_are_kept_in_the_private_folder(tmp_path):
    enemies = ["p5", "p6", "p7", "p8", "p9"]
    mark_known.save(tmp_path, "round-abc", enemies, [2, 5])
    assert mark_known.read(tmp_path) == {"round-abc": ["p6", "p9"]}
    mark_known.save(tmp_path, "round-abc", enemies, [])
    assert mark_known.read(tmp_path) == {"round-abc": []}
    with pytest.raises(ValueError, match="1 to 5"):
        mark_known.save(tmp_path, "round-abc", enemies, [6])


def one_pair(folder, known=None, flip=False):
    s = season()
    casts, rounds = s.loaded()
    habit = habits.find_habits(casts, rounds)[0]
    pair = make(s, known=known).candidates(habit, flip)[0]
    (folder / "candidates").mkdir(exist_ok=True)
    (folder / "candidates" / "example-1.json").write_text(json.dumps([pair]))
    return pair, habit


def test_approve_only_after_marking_and_keep_the_reviewer(tmp_path, monkeypatch):
    monkeypatch.setenv("DUCK_OUT", str(tmp_path))
    pair, habit = one_pair(tmp_path)
    a, b = (r["record"]["scene"]["id"] for r in pair["rounds"])
    name = habit["id"]
    seen = mark_known.seen_print(pair)
    use = ["use", name, a, b, seen]
    assert mark_known.main([a, "2"]) == 0
    with pytest.raises(ValueError, match="both rounds"):
        mark_known.main(use)
    assert mark_known.main([b]) == 0
    with pytest.raises(ValueError, match="built before the marks"):
        mark_known.main(use)

    again, _ = one_pair(tmp_path, known=mark_known.read(tmp_path))
    assert mark_known.seen_print(again) == seen  # marks do not change what the page showed
    for wrong in (["use", name, b, a, seen], ["use", "other", a, b, seen], use[:4], ["round-none"]):
        assert mark_known.main(wrong) == 1
    with pytest.raises(ValueError, match="changed after you looked"):
        mark_known.main([*use[:4], "0" * 16])
    with pytest.raises(ValueError, match="by us, by coach or by agent"):
        mark_known.main([*use, "robot"])
    assert mark_known.read(tmp_path, mark_known.APPROVED) == {}
    assert mark_known.main(use) == 0
    done = mark_known.with_approvals([again], tmp_path)[0]
    assert done["status"] == "APPROVED BY A PERSON"
    assert [r["record"]["approvedBy"] for r in done["rounds"]] == ["us", "us"]
    with pytest.raises(ValueError, match="A person approved this pair already"):
        mark_known.main([*use, "agent"])
    (tmp_path / mark_known.APPROVED).unlink()
    assert mark_known.main([*use, "agent"]) == 0
    looked = mark_known.with_approvals([copy.deepcopy(again)], tmp_path)[0]
    assert looked["status"] == "APPROVED BY AN AI AGENT"  # never told as if a person had looked
    assert [r["record"]["approvedBy"] for r in looked["rounds"]] == ["agent", "agent"]
    enemies = [[p for p in r["record"]["scene"]["players"] if not p["ours"]] for r in done["rounds"]]
    assert [len(e) for e in enemies] == [1, 0]


def approved_pair(folder):
    pair, habit = one_pair(folder)
    ids = [r["record"]["scene"]["id"] for r in pair["rounds"]]
    assert [mark_known.main([ids[0], "3"]), mark_known.main([ids[1]])] == [0, 0]
    pair, _ = one_pair(folder, known=mark_known.read(folder))
    assert mark_known.main(["use", habit["id"], *ids, mark_known.seen_print(pair)]) == 0
    return pair


def status(pair, folder):
    return mark_known.with_approvals([copy.deepcopy(pair)], folder)[0]["status"]


def leaves(value, path=()):
    """Every single value in a record, with the way to reach it."""
    if isinstance(value, dict | list) and value:
        for k, v in value.items() if isinstance(value, dict) else enumerate(value):
            yield from leaves(v, (*path, k))
    else:
        yield path


def test_changing_any_published_field_ends_the_approval(tmp_path, monkeypatch):
    monkeypatch.setenv("DUCK_OUT", str(tmp_path))
    pair = approved_pair(tmp_path)
    assert status(pair, tmp_path) == "APPROVED BY A PERSON"
    tried = set()
    for n, r in enumerate(pair["rounds"]):
        for path in leaves(r["record"]):
            other = copy.deepcopy(pair)
            spot = other["rounds"][n]["record"]
            for step in path[:-1]:
                spot = spot[step]
            spot[path[-1]] = "something else"
            free = path[0] in ("approvedBy", "approvedAt")
            assert status(other, tmp_path) == ("APPROVED BY A PERSON" if free else "NOT APPROVED"), path
            tried |= {path[0]} | ({"known enemy"} if path[:3] == ("scene", "players", 5) else set())
    assert tried >= {"scene", "spot", "entryAt", "similarId", "habitId", "approvedBy", "known enemy"}


def test_changing_a_mark_ends_the_approval(tmp_path, monkeypatch):
    monkeypatch.setenv("DUCK_OUT", str(tmp_path))
    pair = approved_pair(tmp_path)
    mark_known.main([pair["rounds"][1]["record"]["scene"]["id"], "4"])
    assert status(pair, tmp_path) == "NOT APPROVED"  # the old list, the new marks
    pair, _ = one_pair(tmp_path, known=mark_known.read(tmp_path))
    assert status(pair, tmp_path) == "NOT APPROVED"


def test_the_review_page_is_offline_and_names_no_player(tmp_path):
    floors = tmp_path / "floors"
    floors.mkdir()
    (floors / "yard.svg").write_text('<svg viewBox="0 0 9 9"><path fill="x" d="M0 0L9 0L9 9Z"/></svg>')
    known = {}
    pair, habit = one_pair(tmp_path, flip=True)
    known[pair["rounds"][0]["record"]["scene"]["id"]] = [f"{T} 3"]
    pair, habit = one_pair(tmp_path, known, flip=True)
    mark_known.with_approvals([pair], tmp_path)
    habit["team"] = "</script><b>Teapots"
    text = review.page([{"title": "Main example 1", "steady": True, "habit": habit, "pairs": [pair]}], floors)
    assert "http://www.w3.org/2000/svg" in text
    assert text.count("http") == 1 + text.count("http-equiv")
    assert "default-src 'none'" in text
    assert text.count("</script>") == 2  # the rules and the page, so the planted one was made harmless
    for player in [f"{who} {n}" for who in (T, L) for n in range(1, 6)]:
        assert player not in text
    got = review.data([{"title": "x", "steady": True, "habit": habit, "pairs": [pair]}], floors)
    first, second = got["groups"][0]["pairs"][0]["rounds"]
    assert got["floors"] == {"yard": "M0 0L9 0L9 9Z"}
    assert (len(first["enemies"]), len(first["attackers"])) == (5, 5)
    assert (first["marked"], second["marked"]) == ([5], None)  # player 3 has sova, the last by agent name
    assert (first["deviceSet"], second["deviceSet"]) == (True, False)
    assert first["enemies"][0]["nearest"] == 40
    assert rules("device", "turret", True) == "Recorded turret use near the spot."
    assert rules("device", "turret", False) == "No recorded turret use near the spot."


SETUP = ["cd here"]


def rules(call, *args):
    """Runs the real rules from the page in a small JavaScript engine."""
    html = review.TEMPLATE.read_text()
    script = html[html.index('<script id="rules">') + 19 : html.index("</script>")]
    with mini_racer() as js:
        js.eval(script.replace("const RULES", "var RULES"))
        return json.loads(js.eval(f"JSON.stringify(RULES.{call}(...{json.dumps(args)}))"))


def shown(marked=(None, None), prints=("aa", "bb"), pair_print="cc", state="NOT APPROVED"):
    rounds = [{"id": f"round-{i}", "print": p, "marked": m, "enemies": [{}] * 5}
              for i, p, m in zip("12", prints, marked, strict=True)]  # fmt: skip
    return [{"habitId": "teapots", "print": pair_print, "status": state, "rounds": rounds}]


def test_ticks_come_back_and_become_commands():
    state = {"marks": {"round-1": [2, 5], "round-2": []}, "choice": {"teapots round-1 round-2": "use"}}
    saved = rules("write", state, shown())
    assert rules("read", saved, shown()) == state
    got = rules("commands", state, shown(), SETUP)
    assert got["text"] == (
        "cd here &&\n"
        "uv run python mark_known.py round-1 2 5 &&\n"
        "uv run python mark_known.py round-2 &&\n"
        "uv run python scenes.py &&\n"
        "uv run python mark_known.py use teapots round-1 round-2 cc &&\n"
        "uv run python scenes.py\n"
    )


BAD = "; echo x"


@pytest.mark.parametrize("bad", [BAD, "2", 0, 6, 1.5, -1, None, True, [2], {"a": 2}])
def test_a_planted_mark_never_reaches_a_command(bad):
    name = "teapots round-1 round-2"
    line = lambda what: {"print": "aa", "file": None, "list": what}  # noqa: E731
    saved = {
        "marks": {"round-1": line([2, bad]), "round-2": line([bad]) | {"print": "bb"}, BAD: line([1])},
        "choice": {name: {"print": "cc", "what": "use"}, BAD: {"print": "cc", "what": "use"}},
    }
    # The good mark stays. A list with nothing good in it is no answer, so the pair is not printed.
    state = rules("read", saved, shown())
    assert state == {"marks": {"round-1": [2]}, "choice": {name: "use"}}
    assert rules("commands", state, shown(), SETUP) == {"n": 0, "text": ""}
    # The same again when the state itself is bad at the moment of printing.
    state = {"marks": {"round-1": [2, bad], "round-2": [], BAD: [1]}, "choice": {name: "use", BAD: "use"}}
    got = rules("commands", state, shown(), SETUP)
    assert (got["n"], "echo" in got["text"]) == (1, False)
    assert "mark_known.py round-1 2 &&" in got["text"]


@pytest.mark.parametrize("what", [BAD, "USE", 1, None, ["use"], {"use": 1}])
def test_only_use_and_skip_are_choices(what):
    name = "teapots round-1 round-2"
    saved = {"choice": {name: {"print": "cc", "what": what}}}
    assert rules("read", saved, shown())["choice"] == {}
    state = {"marks": {"round-1": [], "round-2": []}, "choice": {name: what}}
    assert rules("commands", state, shown(), SETUP)["n"] == 0


@pytest.mark.parametrize(
    "saved", [None, 3, "x", [], {"marks": 1, "choice": "use"}, {"marks": {"round-1": 7}}]
)
def test_a_broken_save_is_an_empty_start(saved):
    assert rules("read", saved, shown()) == {"marks": {}, "choice": {}}


def test_saved_ticks_go_when_the_data_changed():
    state = {"marks": {"round-1": [2], "round-2": [3]}, "choice": {"teapots round-1 round-2": "use"}}
    saved = rules("write", state, shown())
    assert rules("read", saved, shown(prints=("new", "bb"))) == {
        "marks": {"round-2": [3]}, "choice": state["choice"]}  # fmt: skip
    assert rules("read", saved, shown(pair_print="new")) == {"marks": state["marks"], "choice": {}}


def test_a_yes_from_an_agent_never_turns_into_a_yes_from_a_person():
    name = "teapots round-1 round-2"
    page = lambda state: shown(marked=([2], []), state=state)  # noqa: E731
    assert rules("read", None, page("APPROVED BY A PERSON"))["choice"] == {name: "use"}
    for state in ("APPROVED BY AN AI AGENT", "NOT APPROVED"):
        got = rules("read", None, page(state))
        assert got == {"marks": {"round-1": [2], "round-2": []}, "choice": {}}
        assert rules("commands", got, page(state), SETUP) == {"n": 0, "text": ""}


def test_the_marks_file_wins_when_it_changed():
    state = {"marks": {"round-1": [2], "round-2": []}, "choice": {"teapots round-1 round-2": "use"}}
    saved = rules("write", state, shown())
    # The commands were run, so the file now says the same. Nothing is lost.
    assert rules("read", saved, shown(marked=([2], []))) == state
    # Somebody marked round 1 another way. The file wins, and the old yes was about other marks.
    got = rules("read", saved, shown(marked=([4], [])))
    assert got == {"marks": {"round-1": [4], "round-2": []}, "choice": {}}
    # New ticks on top of an unchanged file are kept.
    later = rules("write", {"marks": {"round-1": [1], "round-2": []}, "choice": {}}, shown(marked=([4], [])))
    assert rules("read", later, shown(marked=([4], [])))["marks"] == {"round-1": [1], "round-2": []}


def test_the_page_carries_a_print_that_follows_the_data(tmp_path):
    pair, habit = one_pair(tmp_path)
    group = [{"title": "x", "steady": True, "habit": habit, "pairs": [pair]}]
    pair["print"] = mark_known.seen_print(pair)
    first = review.data(group, tmp_path)["groups"][0]["pairs"][0]
    pair["rounds"][0]["private"]["enemies"][0]["x"] += 1
    pair["print"] = mark_known.seen_print(pair)
    second = review.data(group, tmp_path)["groups"][0]["pairs"][0]
    assert first["print"] != second["print"]
    assert [a["print"] == b["print"] for a, b in zip(first["rounds"], second["rounds"], strict=True)] == [
        False, True]  # fmt: skip


def test_rounds_are_found_by_team_id_even_after_a_new_name():
    s = season()
    for m in s.rows["maps"][-2:]:
        m["team1_name"] = "New Teapots"
    s.match("Impostors", L, 3.5, names={"Impostors": T})  # another team with the same name
    casts, rounds = s.loaded()
    habit = next(h for h in habits.find_habits(casts, rounds) if h["ability"] == "turret")
    assert make(s).funnel(habit, 10)["rounds"] == habit["early"]["rounds"] + habit["later"]["rounds"] == 96


def test_the_whole_run_from_tables_to_the_page(tmp_path, monkeypatch, capsys):
    data, out = tmp_path / "data", tmp_path / "out"
    (out / "candidates").mkdir(parents=True)
    data.mkdir()
    s = season()
    for name, frame in s.tables().items():
        frame.write_parquet(data / f"{name}.parquet")
    kills().write_parquet(data / "kills.parquet")
    walk(s.loaded()[1]).write_parquet(out / "positions_map.parquet")
    (out / "bounds.json").write_text(json.dumps({"yard": dataclasses.asdict(BOX)}))
    monkeypatch.setenv("DUCK_DATA", str(data))
    monkeypatch.setenv("DUCK_OUT", str(out))
    scenes.everything.cache_clear()
    assert scenes.main() == 1  # no examples yet

    habit = "teapots-yard-defence-turret"
    (out / "examples.json").write_text(json.dumps([{"id": habit, "flip": True}]))
    (out / "candidates" / "spare-9.json").write_text("[]")
    assert scenes.main() == 0
    folder = out / "candidates"
    assert sorted(f.name for f in folder.iterdir()) == ["example-1.json", "review.html", "why.json"]
    pairs = json.loads((folder / "example-1.json").read_text())
    assert [p["kind"] for p in pairs] == ["similar"] * 6 + ["flip"] * 6
    why = json.loads((folder / "why.json").read_text())[habit]
    assert set(why["funnel"]) == {"8", "10", "12"}
    assert {line["way"] for line in why["similar"]} >= {"best partner by place", "same agent in each seat"}
    assert "Start here. Example 1" in (folder / "review.html").read_text()

    ids = [r["record"]["scene"]["id"] for r in pairs[0]["rounds"]]
    assert [mark_known.main([i]) for i in ids] == [0, 0]
    use = ["use", habit, *ids, pairs[0]["print"]]
    with pytest.raises(ValueError, match="built before the marks"):
        mark_known.main(use)
    scenes.everything.cache_clear()
    assert scenes.main() == 0  # the same steps, in the same order, as the page prints
    assert mark_known.main(use) == 0
    scenes.everything.cache_clear()
    capsys.readouterr()
    assert scenes.main() == 0
    assert "1 approved by a person" in capsys.readouterr().out
    scenes.everything.cache_clear()


def spare(name, state, low, ability="turret", map_name="yard"):
    return {"id": f"{name}-{map_name}-{ability}", "team": name, "map": map_name, "ability": ability,
            "state": state, "range": [low, 1.0]}  # fmt: skip


def test_spares_are_the_same_team_with_a_close_device_strongest_first():
    found = [
        spare("Mugs", "alive", 0.3), spare("Kettles", "alive", 0.6), spare("Acorns", "unclear", 0.9),
        spare("Anchors", "alive", 0.8, "spycam"), spare("Lanterns", "alive", 0.7),
        spare("Mugs", "dead", 0.5, "trapwire"), spare("Kettles", "dead", 0.9, "alarmbot", "roof"),
    ]  # fmt: skip
    checks = [{"habitId": h["id"], "roster": {"oneTeam": h["team"] != "Lanterns"}} for h in found]
    alive, dead = scenes.spares(found, checks)
    assert [h["id"] for h in alive] == ["Kettles-yard-turret"]
    # Mugs have one of each on the same map, so both come first.
    assert [h["id"] for h in dead] == ["Mugs-yard-turret", "Mugs-yard-trapwire", "Kettles-roof-alarmbot"]


def person(x, y, agent):
    return {"x": x, "y": y, "agent": agent}


def test_partners_by_place_by_role_and_by_agent():
    a = [person(0, 0, "jett"), person(10, 0, "omen"), person(20, 0, "sova")]
    b = [person(20, 1, "omen"), person(0, 1, "raze"), person(10, 1, "sova")]
    assert scenes.partners(a, b) == [1, 2, 0]
    assert scenes.partners(a, b, "role") == [1, 0, 2]  # jett and raze share a role
    assert scenes.partners(a, b, "agent") is None  # nobody plays jett in the other round
    assert scenes.partners(a, a[::-1], "agent") == [2, 1, 0]


def test_an_agent_we_do_not_know_only_matches_itself():
    a, b = [person(0, 0, "someone-new")], [person(0, 0, "someone-newer")]
    assert scenes.partners(a, b, "role") is None
    assert scenes.partners(a, a, "role") == [0]


def upside_down(rounds):
    """In the later matches the attackers stand in the opposite order."""
    p, order = walk(rounds), rounds.select(KEYS).unique(maintain_order=True)["series_id"].unique().sort()
    late = p["series_id"].is_in(order[4:].to_list()) & (p["x"] < 65)
    return p.with_columns(y=pl.when(late).then(88 - pl.col("y")).otherwise(pl.col("y")))


def test_a_seat_stands_in_the_same_place_in_both_rounds():
    s = season()
    sc = make(s, positions=upside_down)
    a, b = key_of(sc), late_key(s)
    c = sc.compare(a, b, 10)
    assert (c["metresApart"], c["worstSeat"], c["order"]) == (0, 0, [4, 3, 2, 1, 0])
    assert c["bySeatNumber"] == pytest.approx((8 + 4 + 0 + 4 + 8) / 5)
    assert (c["sameAgent"], c["sameRole"]) == (1, 1)
    first, second = sc.build(a, 10)["players"], sc.build(b, 10, c["order"])["players"]
    assert [p["seat"] for p in second] == [1, 2, 3, 4, 5]
    assert [(p["x"], p["y"]) for p in first] == [(p["x"], p["y"]) for p in second]
    assert [p["agent"] for p in first] == [p["agent"] for p in second][::-1]


def test_candidates_seat_the_second_round_like_the_first():
    s = season()
    casts, rounds = s.loaded()
    habit = habits.find_habits(casts, rounds)[0]
    pairs = make(s, positions=upside_down).candidates(habit, flip=False)
    assert pairs
    for p in pairs:
        a, b = ([(q["x"], q["y"]) for q in r["record"]["scene"]["players"]] for r in p["rounds"])
        assert a == b


def late_key(s):
    rounds = s.loaded()[1]
    last = rounds.filter((pl.col("round_number") == 1) & (pl.col("side") == "attack")).sort("match_start")
    return last.select(KEYS).row(-1)


def test_only_the_seconds_fixed_in_advance_are_tried():
    assert scenes.FREEZES == (8, 10, 12)
    sc = make()
    with pytest.raises(ValueError, match="fixed"):
        sc.ten(key_of(sc), 11)


@pytest.mark.parametrize(("second", "usable"), [(7.9, ()), (8.1, (8,)), (10.5, (8, 10)), (12.5, (8, 10, 12))])
def test_a_death_refuses_every_later_freeze(second, usable):
    key = key_of(make())
    sc = make(deaths=kills((*key, second)))
    assert tuple(f for f in scenes.FREEZES if key in sc.usable([key], f)) == usable


def test_the_same_round_at_another_second_is_another_scene():
    sc = make()
    key = key_of(sc)
    ids = {sc.build(key, f)["id"] for f in scenes.FREEZES}
    assert len(ids) == 3
    assert [sc.build(key, f)["players"][0]["x"] for f in scenes.FREEZES] == [28, 30, 32]


def test_the_funnel_says_which_filter_costs_what():
    s = season()
    s.rows["rounds"][0]["attacker_loadout"] = 9000
    s.rows["rounds"][1]["defender_loadout"] = 9000
    plain = make(s)
    third = key_of(plain, 3)
    casts, rounds = s.loaded()
    habit = habits.find_habits(casts, rounds)[0]
    f = make(s, deaths=kills((*third, 5.0), (*key_of(plain, 1), 5.0))).funnel(habit, 10)
    assert f["rounds"] == 8 * 12
    assert (f["one team had little money"], f["someone died before the freeze"]) == (2, 1)
    assert f["usable"] == 8 * 12 - 3
    assert f["usable with the device set"] == 8 * 9 - 3
    # Alone, the money rule refuses 2 and the death rule 2, because one round fails both.
    assert (f["alone"]["one team had little money"], f["alone"]["someone died before the freeze"]) == (2, 2)


def test_review_names_only_the_saved_reviewer():
    assert rules("credit", "APPROVED BY AN AI AGENT") == "An AI agent approved this pair."
    assert rules("credit", "APPROVED BY A PERSON") == "A person approved this pair."
    assert rules("credit", "NOT APPROVED") == "This pair has no approval."


def test_candidate_checks_allow_agent_but_do_not_change_room_contract(tmp_path):
    import contract

    pair, _ = one_pair(tmp_path)
    record = pair["rounds"][0]["record"]
    assert not contract.candidate_faults(record)
    record.update(approvedBy="agent", approvedAt="2031-01-01")
    assert not contract.candidate_faults(record)
    assert contract.check(record, "SceneRecord")
    record["approvedBy"] = "bogus"
    assert contract.candidate_faults(record)
