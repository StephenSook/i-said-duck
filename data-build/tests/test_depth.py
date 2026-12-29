"""Made-up matches only. Recount the new numbers without using the page builder."""

import numpy as np
import polars as pl
from test_answers import NO_PLANTS

import answers
import habits
import made_up


def test_same_teams_same_agent_and_window():
    s = made_up.Season()
    for day in range(6):
        s.match(
            "Teapots",
            "Mugs",
            day,
            uses={("Teapots", "turret"): made_up.first(7, 30, 30, 55)},
            live_seconds=lambda i: 30 if i == 11 else 90,
            attack_uses={("Mugs", "recon-bolt"): made_up.first(9, 30, 30, 5)},
        )
    # Neither a different team on defence nor a different map belongs in the comparison.
    s.match("Kettles", "Mugs", 7, attack_uses={("Mugs", "recon-bolt"): made_up.first(12, 30, 30, 5)})
    s.match("Teapots", "Mugs", 8, map_name="rooftops")
    casts, rounds = s.loaded()
    casts = pl.concat(
        [casts, casts, casts.filter(pl.col("side") == "attack").with_columns(round_seconds=pl.lit(31.0))]
    )
    comparisons = []
    answers.find_answers(habits.find_habits(casts, rounds), casts, rounds, NO_PLANTS, comparisons=comparisons)
    first = next(c for c in comparisons if c["window"] == "s0to20")
    for with_it, name in enumerate(("without", "with")):
        base = [(day, i) for day in range(6) for i in range(11) if (i < 7) == with_it]
        c = first[name]
        assert (c["hits"], c["rounds"], c["series"]) == (
            sum(i < 9 for _, i in base),
            len(base),
            len({day for day, _ in base}),
        )


def test_weeks_since_the_last_early_match():
    import stale

    s = made_up.Season()
    for day in [*range(8), 21, 35, 63, 100]:
        s.match(
            "Teapots",
            "Mugs",
            day,
            uses={
                ("Teapots", "turret"): made_up.first(6 if day != 35 else 4, 30, 30),
                ("Teapots", "alarmbot"): made_up.first(8 if day < 21 else 5, 60, 60),
                ("Mugs", "alarmbot"): made_up.first(3, 60, 60),
            },
        )
    found = habits.find_habits(*s.loaded())
    assert len(found) == 2
    rows = stale.follow(found)
    for device in (None, "turret", "alarmbot"):
        by_week = {r["weeks"]: r for r in rows if r["device"] == device}
        assert set(by_week) == {2, 4, 8, 12}
        for weeks, row in by_week.items():
            expected = (
                [device != "alarmbot" and weeks != 4, False]
                if not device
                else [device == "turret" and weeks != 4]
            )
            assert (row["held"], row["watched"]) == (sum(expected), len(expected))
            assert row["from"] == row["to"]
    assert not stale.follow(habits.find_habits(*made_up.read_season().loaded()))


def test_whole_search_and_noise():
    import shuffle

    casts, rounds = made_up.read_season().loaded()
    result = shuffle.search(casts, rounds)
    assert result["observed"] == sum(c.is_habit for c in habits.count_cases(casts, rounds)) == 5
    for unit in ("round", "match"):
        assert len(result[unit]) == 200
        assert np.mean(result[unit]) < result["observed"] / 2
    rng = np.random.default_rng(12)
    noise = casts.with_columns(
        x=pl.Series(rng.uniform(0, 100, len(casts))), y=pl.Series(rng.uniform(0, 80, len(casts)))
    )
    null = shuffle.search(noise, rounds, repeats=10)
    assert null == shuffle.search(noise, rounds, repeats=10)
    for unit in ("round", "match"):
        assert abs(null["observed"] - np.mean(null[unit])) < 1


def test_shuffle_draws_against_a_round_by_round_count():
    from collections import Counter

    import shuffle

    s = made_up.Season()
    for day in range(5):
        s.match(
            "Teapots",
            "Mugs",
            day,
            uses={
                ("Teapots", "turret"): made_up.always(30, 30),
                ("Mugs", "turret"): made_up.always(60, 60),
            },
        )
    casts, rounds = s.loaded()
    # Each team used a different, distant spot on every round.
    rows = [(r["match_start"], r["team"] == "Teapots") for r in rounds.to_dicts() if r["side"] == "defence"]
    blocks = sorted(set(rows))
    labels = [int(spot) for _, spot in rows]

    def count(teams):
        habits_found = 0
        for team in [0, 1]:
            games = sorted({date for (date, _), owner in zip(rows, teams, strict=True) if owner == team})
            if len(games) < 3:
                continue
            cut = games[-max(1, len(games) // 3)]
            mine, others, later = [], [], []
            for (date, spot), owner in zip(rows, teams, strict=True):
                if date < cut:
                    (mine if owner == team else others).append(spot)
                elif owner == team:
                    later.append(spot)
            if len(mine) >= 30 and len(later) >= 10 and others:
                spot, n = Counter(mine).most_common(1)[0]
                if n / len(mine) >= 0.4 and n / len(mine) >= 2 * others.count(spot) / len(others):
                    habits_found += 1
        return habits_found

    draws = shuffle.search(casts, rounds, repeats=50, seed=7)
    rng = np.random.default_rng(7)
    assert draws["observed"] == count(labels)
    for a, b in zip(draws["round"], draws["match"], strict=True):
        assert a == count(rng.permutation(labels))
        by_match = dict(zip(blocks, rng.permutation([int(t) for _, t in blocks]), strict=True))
        assert b == count([by_match[r] for r in rows])
    assert max(draws["match"]) > min(draws["match"])


def test_the_shuffle_skips_a_device_nobody_used_there():
    """An agent plays both maps and uses the device on one. The other map has rounds and no spot."""
    import shuffle

    def season(also_there):
        s = made_up.Season()
        for day in range(5):
            s.match("Teapots", "Mugs", day, uses={("Teapots", "turret"): made_up.always(30, 30)})
            if also_there:
                s.match("Teapots", "Mugs", day, "attic")
        return s.loaded()

    one, two = (shuffle.search(*season(there)[:2], repeats=5) for there in (False, True))
    assert one["observed"] == two["observed"] == 1
