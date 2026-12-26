"""The SQL recount must agree with the Python one, and must notice when it does not."""

import pytest

import check_counts
import habits
from made_up import Season, first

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
