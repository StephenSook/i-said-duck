"""The SQL recount must agree with the Python one, and must notice when it does not."""

import duckdb
import pytest

import check_counts
import habits
import season_db
from made_up import Season, first
from second.count import Season as Recount

T, L, K = "Teapots", "Lanterns", "Kettles"


def busy_season():
    s = Season()
    for day in range(7):
        s.match(
            T, L, day, valid=day != 3, broken=(2,) if day == 1 else (),
            uses={(T, "turret"): first(8, 30, 40), (L, "turret"): first(day, 32, 41),
                  (T, "spycam"): first(9, 60, 20, 55)},
            live_seconds=lambda n: 90 if n % 3 else 48,
        )  # fmt: skip
        s.match(K, L, day + 0.5, uses={(K, "turret"): first(12 - day, 31, 40)})
    s.rows["ability_casts"][4]["quality"] = "gap_exceeded"
    s.rows["ability_casts"][5]["round_number"] = None
    s.rows["ability_casts"][6]["in_grid"] = False
    return s


@pytest.mark.parametrize(("radius", "cut"), [(3.0, 0), (2.0, 0), (4.0, 0), (3.0, 1)])
def test_sql_and_python_agree(radius, cut):
    s = busy_season()
    cases = habits.count_cases(*s.loaded(), radius=radius, earlier_cut=cut)
    mine = check_counts.python_counts(cases)
    assert len(mine) >= 4
    assert any(c.late_second for c in cases)
    assert check_counts.differences(mine, check_counts.sql_counts(s.tables(), "defence", radius, cut)) == 0


def test_one_changed_row_is_noticed():
    s = busy_season()
    mine = check_counts.python_counts(habits.count_cases(*s.loaded()))
    s.rows["ability_casts"][20]["x"] += 5000
    assert check_counts.differences(mine, check_counts.sql_counts(s.tables())) > 0


def test_recounts_leave_out_the_whole_round_for_an_unknown_team():
    s = busy_season()
    # Compare against taking the round out by hand, with its original line-ups still present.
    bad = s.rows["rounds"].pop(0)
    expected = check_counts.sql_counts(s.tables())
    assert expected
    s.rows["rounds"].append({**bad, "attacker_id": "Mugs"})
    assert check_counts.sql_counts(s.tables()) == expected
    assert check_counts.python_counts(habits.count_cases(*s.loaded())) == expected
    assert Recount(s.rows).omitted["unknown team"] == 1


def test_orphan_line_up_cannot_join_the_other_teams_in_a_recount():
    s = busy_season()
    expected = check_counts.sql_counts(s.tables())
    before = Recount(s.rows).omitted["player outside"]
    # An extra team has a line-up but did not play this round.
    s.rows["player_round"].append({**s.rows["player_round"][5], "team_id": K})
    assert check_counts.sql_counts(s.tables()) == expected
    assert Recount(s.rows).omitted["player outside"] == before + 1


def test_by_hand_it_needs_no_settings(tmp_path):
    s = busy_season()
    with duckdb.connect(season_db.write(s.tables(), tmp_path / "x" / "by-hand.duckdb")) as db:
        db.execute(check_counts.SQL.read_text())
        rows = db.execute(f"SELECT team_id, map, ability, {check_counts.COLUMNS} FROM result").fetchall()
    assert {r[:3]: r[3:] for r in rows} == check_counts.sql_counts(s.tables())
    assert rows
