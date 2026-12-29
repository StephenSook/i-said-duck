"""Small planted seasons, madeUp: true."""

import pytest

import load
import made_up
from second import compare
from second.count import Season


def sample(ability="recon-bolt", *, crowd=0, second=12, side="attack", days=4):
    s = made_up.Season()
    agent = {"recon-bolt": "sova", "dark-cover": "omen", "slow-orb": "sage", "flashpoint": "breach"}[ability]
    for day in range(days):
        plan = {
            ("Pots", ability): made_up.first(5 if day < 3 else 1, 20, 20, second),
            ("Cups", ability): lambda n: (40 + n * 5, 20, 10),
        }
        s.match("Pots", "Cups", day, **{"attack_uses" if side == "attack" else "uses": plan})
    for row in s.rows["player_round"] + s.rows["ability_casts"]:
        if row["agent"] == "sova":
            row["agent"] = agent
        elif row["agent"] == agent:
            row["agent"] = "sova"
    # A second charge in every hit round must change neither the centre nor its count.
    for r in s.rows["ability_casts"].copy():
        if r["team_id"] == "Pots":
            s.rows["ability_casts"].append(dict(r, event_id="z", round_seconds=60.0))
    for r in s.rows["rounds"]:
        key = tuple(r[k] for k in load.ROUND)
        for j, player in enumerate(s.five("Pots")):
            # Repeated samples by the same player are not extra teammates.
            for sec in (0, 1, 2):
                s.walks.append((*key, player, sec, "yard", 23.0 if j < crowd else 30.0, 20.0))
    return s


def count(s):
    import stands

    return stands.search(*s.loaded(), s.positions())


@pytest.mark.parametrize("ability", ["recon-bolt", "dark-cover", "slow-orb", "flashpoint"])
@pytest.mark.parametrize("side", ["attack", "defence"])
def test_repeat_and_spread(ability, side):
    s = sample(ability, crowd=2, side=side)
    cases = count(s)
    assert len(cases) == 2
    assert not cases["Cups", "yard", side, ability]["habit"]
    case = cases["Pots", "yard", side, ability]
    assert case["habit"]
    assert case["moreThanChance"]
    assert case["at"] == {"x": 20, "y": 20}
    assert case["early"] == {"hits": 15, "rounds": 36, "series": 3, "from": "2031-03-01", "to": "2031-03-03"}
    assert case["later"]["hits"] == 1
    assert case["state"] == "dead"
    assert case["others"]["rounds"] == 36
    assert case["others"]["hits"] == 0
    assert case["small"] == case["large"] == "dead"
    assert case["earlier"] == "too few rounds"
    assert compare.compare(s) == (2, 2, {})


def test_shared_start_and_short_seasons():
    s = sample(crowd=3)
    assert {key[0] for key in count(s)} == {"Cups"}
    assert compare.compare(s) == (1, 1, {})
    assert not count(sample(days=3))


def test_one_teammate_cannot_count_twice_at_the_start():
    s = sample(crowd=2)
    s.rows["player_round"].extend(
        dict(r, weapon="odin") for r in s.rows["player_round"].copy() if r["player_id"] == s.five("Pots")[0]
    )
    assert count(s)["Pots", "yard", "attack", "recon-bolt"]["habit"]


def test_after_play_and_wrong_caster_do_not_count():
    s = sample()
    for r in s.rows["ability_casts"]:
        if r["team_id"] == "Pots":
            if r["event_id"] == "z":
                r["round_seconds"] = 100.0
            else:
                r["player_id"] = s.five("Cups")[2]
    assert {key[0] for key in count(s)} == {"Cups"}
    assert compare.compare(s) == (1, 1, {})


def test_late_stand_and_short_rounds():
    from datetime import timedelta

    s = sample(second=60)
    for r in s.rows["rounds"]:
        if r["round_number"] in (10, 11, 12, 22, 23, 24):
            r["ended_at"] = r["live_at"] + timedelta(seconds=45)
    case = count(s)["Pots", "yard", "attack", "recon-bolt"]
    assert case["early"]["rounds"] == case["others"]["rounds"] == 27
    assert not case["habit"]
    assert compare.compare(s) == (2, 2, {})


def test_comparison_fails_on_changed_stand(monkeypatch):
    s = sample()
    recount = Season.stands

    def changed(self):
        rows = recount(self)
        rows["Pots", "yard", "attack", "recon-bolt"]["later"]["hits"] += 1
        return rows

    assert compare.compare(s) == (2, 2, {})
    monkeypatch.setattr(made_up, "from_plan", lambda _: s)
    assert compare.main(["1"]) == 0
    monkeypatch.setattr(Season, "stands", changed)
    assert compare.main(["1"]) == 1
    assert compare.compare(s) == (2, 1, {"stands": 1})


def test_saved_season_has_one_standing_spot():
    import json
    from math import dist

    import made_up_page

    doc = json.loads(made_up_page.page_files()["tried.json"])
    assert doc["madeUp"]
    (spot,) = doc["depth"]["stands"]
    assert doc["depth"]["standTries"] == {"attack": 15, "defence": 4}
    assert (spot["team"], spot["map"], spot["side"]) == ("Lanterns", "courtyard", "defence")
    assert (spot["agent"], spot["ability"], spot["state"]) == ("sova", "recon-bolt", "alive")
    assert [(spot[p]["hits"], spot[p]["rounds"]) for p in ("early", "later", "others")] == [
        (22, 48),
        (5, 12),
        (0, 204),
    ]
    floor = made_up.read_maps()[spot["map"]]
    at = spot["at"]["x"], spot["at"]["y"]
    assert at == (62, 56)
    assert not made_up.in_wall(*at, floor["walls"])
    assert all(dist(at, (p["x"], p["y"])) > 3 for p in floor["starts"].values())
    assert all(dist(at, p[3]) > 3 for p in made_up.PLANTED + made_up.ATTACK if p[1] == spot["map"])
    assert any(t["ability"] == "recon-bolt" and t["tested"] and t["side"] == "attack" for t in doc["tried"])


def test_device_files_match_their_bytes_before_the_standing_spot():
    from hashlib import sha256

    import made_up_page

    files = made_up_page.page_files()
    for name, digest in {
        "habits.json": "6d484355b0aa39de3659b9521329290d2a7a463430407b1be4603b66af73ca31",
        "season/habits.json": "d57227301a3733c776c3409138000a90a6fa5b992c92282d8f73ec6255a0a7d6",
    }.items():
        # The two example settings were added later. Keep the original byte check on every count.
        before = files[name]
        if name == "season/habits.json":
            before = before[: before.index('"secondHabit"')] + before[before.index('"habits":[') :]
        assert sha256(before.encode()).hexdigest() == digest
        assert (made_up.CONTENT / name).read_bytes() == files[name].encode()
