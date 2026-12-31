"""The files the habit page reads. Every row is made up."""

import json
from collections import Counter

import pytest

import made_up
import made_up_page


@pytest.fixture(scope="module")
def page():
    names = ("habits", "season/habits", "answers", "weapons", "tried")
    files = {n: json.loads((made_up.CONTENT / f"{n}.json").read_text()) for n in names}
    assert all(f["madeUp"] is True for f in files.values())
    return files


@pytest.fixture(scope="module")
def every_habit(page):
    return page["habits"]["habits"] + page["season/habits"]["habits"]


@pytest.fixture(scope="module")
def walls():
    pond = json.loads((made_up.CONTENT / "world.json").read_text())
    return {m["name"]: m["walls"] for m in [pond, *made_up.read_maps().values()]}


def test_the_saved_files_are_what_the_code_makes():
    for name, text in made_up_page.page_files().items():
        want, got = json.loads(text), json.loads((made_up.CONTENT / name).read_text())
        for a, b in zip(want.get("habits", []), got.get("habits", []), strict=True):
            # The range comes from a search, so another computer may differ in the last digit.
            assert a.pop("range") == pytest.approx(b.pop("range"), abs=0.005)
        assert got == want, name


def test_last_match_can_be_newer_than_the_counted_rounds(page):
    season = page["season/habits"]
    habit = next(h for h in season["habits"] if h["id"] == "lanterns-courtyard-defence-trapwire")
    last = season["lastMatch"][habit["id"]]
    assert last["date"] > habit["later"]["to"]
    assert last["agentPlayed"] is False
    assert season["lastMatch"]["teapots-courtyard-attack-trapwire"]["agentPlayed"] is True


def test_each_count_is_its_boxes(every_habit):
    assert len(every_habit) == 14
    for h in every_habit:
        for part in ("early", "later"):
            boxes = [b for b in h["boxes"] if b["part"] == part]
            assert [sum(b["hit"] for b in boxes), len(boxes)] == [h[part]["hits"], h[part]["rounds"]]
            assert len({b["match"] for b in boxes}) == h[part]["series"]
        assert sum(h["timing"].values()) == h["early"]["hits"]


def test_pondside_follows_the_frozen_rule(page):
    for h in page["habits"]["habits"]:
        early, later, others = (h[k]["hits"] / h[k]["rounds"] for k in ("early", "later", "others"))
        assert h["early"]["rounds"] >= 30
        assert h["later"]["rounds"] >= 10
        assert early >= max(0.4, 2 * others)
        alive = later >= max(0.4, 2 * others)
        assert h["state"] == ("alive" if alive else "dead" if later <= 0.1 else "unclear")
        # Thin means it is no habit without its biggest match.
        per = Counter(b["match"] for b in h["boxes"] if b["hit"] and b["part"] == "early")
        biggest = max(per, key=per.get)
        left = [b["hit"] for b in h["boxes"] if b["part"] == "early" and b["match"] != biggest]
        assert h["thin"] == (sum(left) / len(left) < max(0.4, 2 * others))
        assert h["range"][0] < early < h["range"][1]


def test_the_big_weapon_counts_add_up(page):
    views = page["weapons"]["weapons"]
    assert {v["weapon"] for v in views} == {"Operator", "Odin"}
    assert {v["side"] for v in views} == {"attack", "defence"}
    for v in views:
        held = v["held"]["hits"]
        assert v["bought"] + v["kept"] == held == sum(a["rounds"] for a in v["agents"])
        assert v["forward"] + v["back"] <= v["moved"] <= v["early"] + v["late"]
        assert max(v["moved"], v["early"], v["late"], *(c["count"] for c in v["cells"])) <= held
        key = "/".join((v["team"], v["map"], v["side"], v["weapon"].lower()))
        main = page["weapons"]["mainPlayer"][key]
        assert main["mainPlayerRounds"] + main["someoneElseRounds"] == held
        assert 0 <= main["missingMovement"] <= held - v["moved"]


def test_answers_belong_to_a_habit_and_one_habit_has_none(page, every_habit):
    ids = {h["id"] for h in every_habit}
    answered = {a["habitId"] for a in page["answers"]["answers"]}
    assert answered < ids
    assert all(a["count"]["hits"] <= a["count"]["rounds"] for a in page["answers"]["answers"])
    assert {n["habitId"] for n in page["tried"]["oldNotes"]} <= ids


def test_nobody_stands_in_a_wall(page, every_habit, walls):
    places = [(h["map"], b["stood"]) for h in every_habit for b in h["boxes"] if b["stood"]]
    places += [(v["map"], c) for v in page["weapons"]["weapons"] for c in v["cells"]]
    where = {h["id"]: h["map"] for h in every_habit}
    places += [(where[a["habitId"]], a["from"]) for a in page["answers"]["answers"]]
    assert len(places) > 500
    inside = [(m, p) for m, p in places if made_up.in_wall(p["x"], p["y"], walls[m])]
    assert inside == []
    # The check itself: the middle of the first wall on each map is a wall.
    for w in walls.values():
        middle = [sum(p[c] for p in w[0]) / len(w[0]) for c in "xy"]
        assert made_up.in_wall(*middle, w)


def test_every_team_and_map_has_a_floor(page, every_habit, walls):
    assert {h["map"] for h in every_habit} | {v["map"] for v in page["weapons"]["weapons"]} <= set(walls)
    assert {t["map"] for t in page["tried"]["tried"]} == set(walls)


def test_recount_labels(page):
    import build_all

    found = page["season/habits"]["habits"]
    loaded = made_up.read_season().loaded()
    rows = [
        row
        for side in ("defence", "attack")
        for row in build_all.checks(*loaded, side, [h for h in found if h["side"] == side])
    ]
    earlier = {r["habitId"]: r["again"]["cut one match earlier"]["state"] for r in rows}
    assert {h["id"]: earlier[h["id"]] for h in found if h["state"] != earlier[h["id"]]} == {
        "lanterns-courtyard-defence-trapwire": "unclear",
        "anchors-courtyard-defence-nanoswarm": "unclear",
        "kettles-rooftops-defence-alarmbot": "alive",
        "kettles-rooftops-attack-cyber-cage": "not a habit",
    }
    assert made_up_page.RECOUNTS.read_text() == made_up_page.recounts()
    saved = json.loads(made_up_page.RECOUNTS.read_text())
    assert saved["madeUp"] is True
    assert saved["earlier"] == earlier


def test_page_counts_left_out_rounds_by_reason_and_period(every_habit):
    counts = json.loads(made_up_page.recounts())["leftOut"]
    assert set(counts) == {h["id"] for h in every_habit}
    mugs = counts["mugs-rooftops-defence-spycam"]
    assert mugs["lateSecond"] == 55
    assert mugs["early"] == {"noAgent": 0, "tooShort": 4}
    assert mugs["later"] == {"noAgent": 0, "tooShort": 1}
    assert counts["geese-pondside-alarm"]["early"] == {"noAgent": 0, "tooShort": 0}


def test_no_agent_is_counted_even_if_the_whole_match_is_missing():
    s = made_up.Season()
    for day in range(7):
        agents = {"Mugs": ["sage", *made_up.AGENTS[1:]]} if day in (1, 6) else {}
        uses = {} if agents else {("Mugs", "turret"): made_up.first(8, 22, 30)}
        s.match("Mugs", "Cups", day, agents=agents, uses=uses)
    counts = made_up_page.left_out(*s.loaded())["mugs-yard-defence-turret"]
    assert counts["early"] == counts["later"] == {"noAgent": 12, "tooShort": 0}


def test_answer_groups_count_all_eligible_teams_and_date_the_last_use(page):
    groups = json.loads(made_up_page.recounts())["answerGroups"]
    rows = [a for a in page["answers"]["answers"] if "pondside" not in a["habitId"]]
    assert len(groups) == len(rows) > 0
    for a in rows:
        group = next(g for g in groups if all(g[k] == a[k] for k in ("habitId", "ability", "window")))
        assert a["count"]["from"] <= group["last"] <= a["count"]["to"]
        assert len(group["teams"]) >= a["teams"]
    assert any(g["last"] < g["count"]["to"] for g in groups)
