"""madeUp: true. Check the choices as well as the scores."""

import json

import polars as pl
import pytest

import habits
import made_up
import questions
import stats
import weapons
from second import compare
from second.count import Season


def sample():
    s = made_up.Season()
    for day in range(5):
        s.match(
            "Cups",
            "Pots",
            day,
            uses={
                ("Cups", "turret"): made_up.first(8, 10, 10),
                ("Cups", "alarmbot"): made_up.first(5, 40, 10),
                ("Pots", "turret"): made_up.always(30, 30),
            },
        )
    return s


def both(s):
    result = questions.picks(habits.Table(*s.loaded(), "defence"))
    assert result == Season(s.rows).picks("defender")
    return result


def test_a_renamed_team_keeps_its_first_pick_under_its_newest_name():
    s = sample()
    newest = s.rows["series"][-1]["series_id"]
    for m in s.rows["maps"]:
        for name in ("team1_name", "team2_name"):
            if m["series_id"] != newest and m[name] == "Cups":
                m[name] = "Old Cups"
    calls = questions.summary(both(s).values())["calls"]
    assert {c["team"] for c in calls} == {"Cups", "Pots"}


def test_later_casts_cannot_move_either_pick():
    s = sample()
    before = both(s)
    key = ("Cups", "yard")
    assert before[key]["pick"] == ("turret", (10, 10), (30, 30))
    assert (before[key]["ours"], before[key]["plain"]) == (8, 0)
    for r in s.rows["ability_casts"]:
        if r["series_id"] == s.rows["series"][-1]["series_id"]:
            r["x"], r["y"] = made_up.to_game(30, 30)
    after = both(s)
    assert {k: v["pick"] for k, v in before.items()} == {k: v["pick"] for k, v in after.items()}
    assert (after[key]["ours"], after[key]["plain"]) == (0, 8)
    score = questions.summary(reversed(after.values()))
    calls = score.pop("calls")
    assert score == dict(
        ours=1, plain=2, tried=2, short=0, empty=0, **{"from": "2031-03-05", "to": "2031-03-05"}
    )
    frozen = [{k: v for k, v in c.items() if k not in ("later", "plain")} for c in calls]
    original = questions.summary(before.values())["calls"]
    assert frozen == [{k: v for k, v in c.items() if k not in ("later", "plain")} for c in original]
    assert len(calls) == 2
    cups = next(c for c in calls if c["team"] == "Cups")
    assert cups == {
        "team": "Cups",
        "map": "yard",
        "side": "defence",
        "ability": "turret",
        "at": {"x": 10, "y": 10},
        "low": stats.shrink_range(32, 48, [0], [48])[0],
        "early": {"hits": 32, "rounds": 48, "series": 4, "from": "2031-03-01", "to": "2031-03-04"},
        "later": {"hits": 0, "rounds": 12, "series": 1, "from": "2031-03-05", "to": "2031-03-05"},
        "plain": 8,
    }
    # A late change of lineup must not promote the runner-up.
    for p in s.rows["player_round"]:
        if p["series_id"] == s.rows["series"][-1]["series_id"] and p["agent"] == "killjoy":
            p["agent"] = "fade"
    short = both(s)
    assert short[key]["pick"] == before[key]["pick"]
    assert questions.summary(short.values())["short"] == 2
    assert questions.summary(short.values())["calls"] == []


def test_watch_counts_misses_but_skips_short_rounds_and_another_map():
    s = made_up.Season()
    for day in range(5):
        s.match(
            "Cups",
            "Pots",
            day,
            uses={("Cups", "turret"): made_up.first(7, 10, 10, 55)},
            live_seconds=lambda n, day=day: 30 if n == 11 else (90.25 if day < 4 else 100),
        )
    s.match("Cups", "Pots", 5, "rooftops", defence_rounds=1, live_seconds=lambda n: 300)
    table = habits.Table(*s.loaded(), "defence")
    cases = habits._cases(table)
    case = next(c for c in cases if c.habit_id == "cups-yard-defence-turret")
    assert (case.early.rounds, case.later.rounds) == (44, 11)
    row = questions.recounts(table, cases)[case.habit_id]
    assert row["watch"] == {"early": 44 * 90 + 11, "later": 11 * 100}
    assert not compare.compare(s)[2]


@pytest.mark.parametrize("seconds", [None, 0, -1, 300.01, float("nan"), float("inf")])
def test_one_bad_length_hides_both_watch_totals(seconds):
    casts, rounds = sample().loaded()
    last = (pl.col("team_id") == "Cups") & (pl.col("match_start") == pl.col("match_start").max())
    bad = last & (pl.col("round_number") == 12)
    rounds = rounds.with_columns(live_seconds=pl.when(bad).then(seconds).otherwise(pl.col("live_seconds")))
    table = habits.Table(casts, rounds, "defence")
    rows = questions.recounts(table, habits._cases(table))
    assert "watch" not in rows["cups-yard-defence-turret"]
    assert rows["pots-yard-defence-turret"]["watch"] == {"early": 48 * 90, "later": 12 * 90}


def test_wider_is_fixed_at_the_original_centre_and_buys_need_both_teams():
    s = sample()
    for r in s.rows["ability_casts"]:
        if r["team_id"] == "Pots":
            r["x"], r["y"] = made_up.to_game(14 if r["round_number"] % 2 else 14.01, 10)
    s.rows["ability_casts"] *= 2
    s.match("Lids", "Spoons", 1, uses={("Lids", "turret"): made_up.always(10, 10)})
    s.rows["series"][-1]["event"] = "Other Cup"
    for i, side in enumerate(("attacker", "defender")):
        s.rows["rounds"][i][side + "_loadout"] = 17499
    s.rows["rounds"][2]["attacker_loadout"] = 17500
    table = habits.Table(*s.loaded(), "defence")
    cases = habits._cases(table)
    row = questions.recounts(table, cases)["cups-yard-defence-turret"]
    assert (row["teamTries"], row["tries"]) == (2, 3)
    assert row["sameEvent"]
    assert row["wider"] == {"hits": 24, "rounds": 48, "series": 4, "from": "2031-03-01", "to": "2031-03-04"}
    assert (row["full"]["early"]["hits"], row["full"]["early"]["rounds"]) == (30, 46)
    assert row["full"]["later"]["rounds"] == 12
    assert row["full"]["others"]["rounds"] == 72
    assert not compare.compare(s)[2]
    for event in s.rows["series"]:
        event["event"] = None
    table = habits.Table(*s.loaded(), "defence")
    fallback = questions.recounts(table, habits._cases(table))["cups-yard-defence-turret"]
    assert not fallback["sameEvent"]
    assert fallback["wider"]["rounds"] == 72


def test_operator_change_and_ties_are_anonymous():
    s = sample()
    for p in s.rows["player_round"]:
        if p["team_id"] == "Cups" and p["side"] == "defender":
            later = p["series_id"] == s.rows["series"][-1]["series_id"]
            if p["agent"] == ("omen" if later and p["round_number"] <= 8 else "jett"):
                p["weapon"] = "operator"
    _, rounds = s.loaded()
    held = weapons._holders(s.tables()["player_round"], rounds)
    change = weapons.change(
        held, rounds.filter((rounds["team_id"] == "Cups") & (rounds["side"] == "defence"))
    )
    assert change == {"changed": True, "hits": 8, "rounds": 12, "from": "2031-03-05", "to": "2031-03-05"}
    assert change == Season(s.rows).changes["Cups", "yard", "defender", "operator"]
    assert "Cups" not in json.dumps(change)
    for p in s.rows["player_round"]:
        if p["weapon"] == "operator" and p["agent"] == "omen" and p["round_number"] <= 4:
            p["weapon"] = "vandal"
    assert Season(s.rows).changes["Cups", "yard", "defender", "operator"]["changed"] is None
    assert not compare.compare(s)[2]


def test_saved_season_recounts_every_question():
    count, same, differences = compare.compare(made_up.read_season())
    assert count == same > 0
    assert not differences


def test_no_gear_records_and_too_few_live_rounds():
    s = made_up.Season()
    for day in range(5):
        s.match(
            "Cups",
            "Pots",
            day,
            uses={("Cups", "turret"): made_up.first(6, 10, 10, 55)},
            live_seconds=lambda n: 60 if n < 6 else 45,
        )
    results = both(s)
    assert questions.summary(results.values())["short"] == 1
    assert questions.summary(results.values())["empty"] == 1

    s = sample()
    for row in s.rows["rounds"]:
        row["defender_loadout"] = None
    t = habits.Table(*s.loaded(), "defence")
    checked = questions.recounts(t, habits._cases(t))
    assert checked
    assert all("full" not in row for row in checked.values())
    assert not compare.compare(s)[2]


def test_every_counted_round_is_split_by_who_won_the_round_before():
    s = made_up.Season()
    for day in range(5):
        s.match(
            "Cups",
            "Pots",
            day,
            uses={
                ("Cups", "turret"): made_up.first(7, 10, 10, 55),
                ("Pots", "turret"): made_up.always(30, 30),
            },
        )
    # Lost: 9 rounds of the first match and 11 of the second. Nobody knows who won one round of the third.
    first, second, third = [row["series_id"] for row in s.rows["maps"]][:3]
    for row in s.rows["rounds"]:
        n = row["round_number"]
        if row["series_id"] in (first, second) and n < 12:
            row["winner_id"] = "Pots"
        if row["series_id"] == first and n == 5:
            row["side_schedule_ok"] = False
        if row["series_id"] == third and n == 1:
            row["winner_id"] = None

    table = habits.Table(*s.loaded(), "defence")
    cases = habits._cases(table)
    case = next(c for c in cases if c.habit_id == "cups-yard-defence-turret")
    checked = questions.recounts(table, cases)
    row = checked[case.habit_id]
    assert row["after"] == {
        "won": {
            "early": {"hits": 11, "rounds": 21, "series": 2, "from": "2031-03-03", "to": "2031-03-04"},
            "later": {"hits": 6, "rounds": 11, "series": 1, "from": "2031-03-05", "to": "2031-03-05"},
        },
        "lost": {
            "early": {"hits": 10, "rounds": 20, "series": 2, "from": "2031-03-01", "to": "2031-03-02"},
            "later": None,
        },
    }
    second_half = checked["pots-yard-defence-turret"]["after"]
    assert second_half["won"]["early"]["rounds"] == 44
    assert second_half["won"]["later"]["rounds"] == 11
    assert second_half["lost"] == {"early": None, "later": None}
    assert not compare.compare(s)[2]


def test_comparison_rejects_changed_counts(monkeypatch):
    from second import holders
    from second import questions as other

    recount, summary, change = other.recount, other.summary, holders.change

    def altered(*args):
        return recount(*args) | {"wider": None}

    monkeypatch.setattr(other, "recount", altered)
    monkeypatch.setattr(other, "summary", lambda rows: summary(rows) | {"short": -1})
    monkeypatch.setattr(holders, "change", lambda *args: change(*args) | {"hits": -1})
    total, same, diff = compare.compare(made_up.read_season())
    assert total > same
    assert set(diff) == {"picks", "questions", "holder change"}


def split(change):
    """Both counters read the same broken season. Returns what the first one says about the later match."""
    s = sample()
    fifth = s.rows["maps"][4]["series_id"]
    change(s, fifth)
    table = habits.Table(*s.loaded(), "defence")
    row = questions.recounts(table, habits._cases(table))["cups-yard-defence-turret"]
    assert not compare.compare(s)[2]
    return row


def test_no_lineup_before_means_no_group():
    def change(s, fifth):
        s.rows["player_round"] = [
            r
            for r in s.rows["player_round"]
            if (r["series_id"], r["round_number"], r["team_id"]) != (fifth, 9, "Cups")
        ]

    # Rounds 1, 9 and 10 have no round before that we can use. Nine are left, one too few.
    assert split(change)["after"]["won"]["later"] is None


def test_a_winner_that_did_not_play_is_no_loss():
    def change(s, fifth):
        for r in s.rows["rounds"]:
            if r["series_id"] == fifth and r["round_number"] < 12:
                r["winner_id"] = "Mugs"

    after = split(change)["after"]
    assert after["won"]["later"] is None
    assert after["lost"]["later"] is None


def test_a_round_with_no_end_hides_the_watch_time_in_both_counters():
    def change(s, fifth):
        for r in s.rows["rounds"]:
            if r["series_id"] == fifth and r["round_number"] == 12:
                r["ended_at"] = None

    assert "watch" not in split(change)
