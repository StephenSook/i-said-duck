"""What the page says when there is no habit. Every row is made up."""

import json

import made_up
import tried
from made_up import Season, always, first

T, L, K = "Teapots", "Lanterns", "Kettles"
CHAMBER = ["killjoy", "cypher", "sova", "omen", "chamber"]


def build(matches=5, agents=None, uses=None):
    s = Season()
    for day in range(matches):
        plan = {(T, "turret"): first(6, 30.0, 40.0), (L, "trademark"): always(50.0, 20.0)}
        s.match(T, L, day, uses=plan if uses is None else uses, agents=agents or {T: CHAMBER, L: CHAMBER})
    looked, abilities = tried.look(*s.loaded())
    return {(r["team"], r["side"], r["ability"]): r for r in looked}, {a["ability"]: a for a in abilities}


def test_a_device_the_team_never_used_still_has_its_rounds():
    looked, _ = build()
    row = looked[T, "defence", "trademark"]
    assert (row["used"]["hits"], row["used"]["rounds"], row["used"]["series"]) == (0, 60, 5)
    assert row["used"]["from"] < row["used"]["to"]
    assert looked[L, "defence", "trademark"]["used"]["hits"] == 60


def test_a_round_with_two_uses_is_one_round():
    s = Season()
    s.match(T, L, 0, uses={(T, "turret"): always(30.0, 40.0)})
    again = [{**r, "event_id": "again"} for r in s.rows["ability_casts"]]
    s.rows["ability_casts"] += again
    looked, _ = tried.look(*s.loaded())
    row = next(r for r in looked if (r["team"], r["side"], r["ability"]) == (T, "defence", "turret"))
    assert (row["used"]["hits"], row["used"]["rounds"]) == (12, 12)


def test_an_ability_nobody_ever_used_is_not_recorded_but_only_after_enough_rounds():
    looked, abilities = build()
    assert abilities["turret"]["recorded"]
    assert not abilities["spycam"]["recorded"]
    assert (T, "defence", "spycam") not in looked
    looked, abilities = build(matches=1, agents={T: CHAMBER}, uses={})
    # 12 rounds on each side are too few to say the feed has no such ability.
    assert abilities["trademark"]["recorded"]
    assert looked[T, "defence", "trademark"]["used"]["rounds"] == 12


def test_an_agent_a_team_never_played_has_no_row():
    looked, _ = build(agents={L: CHAMBER})
    assert (T, "defence", "trademark") not in looked


def test_tested_means_the_counting_rule_had_enough_rounds():
    looked, _ = build()
    assert looked[T, "defence", "turret"]["tested"]
    looked, _ = build(matches=2)
    assert not looked[T, "defence", "turret"]["tested"]


def test_only_devices_put_down_close_by_are_placed():
    _, abilities = build()
    assert {n for n, a in abilities.items() if a["placed"]} == {"turret", "alarmbot", "trapwire", "trademark"}


def test_the_season_can_show_every_empty_sentence():
    saved = json.loads((made_up.CONTENT / "tried.json").read_text())
    rows = saved["tried"]
    assert any(r["used"]["hits"] == 0 and r["used"]["rounds"] >= 40 for r in rows)
    assert any(r["used"]["rounds"] < 40 for r in rows)
    assert any(not a["recorded"] for a in saved["abilities"])
    assert any(r["used"]["hits"] > 0 and r["tested"] for r in rows)
