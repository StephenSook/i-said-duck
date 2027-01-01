"""The habit model and how it is scored. Every row here is made up."""

import copy
import json
import os
from hashlib import sha256
from pathlib import Path

import numpy as np
import pytest
from scipy import stats

import fit
import habits
from made_up import Season, first

T, L = "Teapots", "Lanterns"


def season(later=9):
    s = Season()
    for n in range(9):
        s.match(
            T,
            L,
            n,
            uses={(T, "turret"): first(9 if n < 6 else later, 30, 40), (L, "turret"): first(2, 30, 40)},
        )
    return s


def test_the_model_sees_early_matches_only():
    a, b = (fit.gather(*season(later).loaded()) for later in (9, 0))
    assert a.stan() == b.stan()  # only later rounds differ between the two seasons
    assert [c.later_hits for c in a.cases] != [c.later_hits for c in b.cases]


def test_each_case_is_split_by_match():
    d = fit.gather(*season().loaded())
    cases = habits.count_cases(*season().loaded())
    assert len(d.cases) == len(cases) > 0
    for c, case in zip(d.cases, cases, strict=True):
        assert (sum(c.early_hits), sum(c.early_rounds)) == (case.early.hits, case.early.rounds)
        assert (c.later_hits, sum(c.later_rounds)) == (case.later.hits, case.later.rounds)
        assert (len(c.early_rounds), len(c.later_rounds)) == (case.early.series, case.later.series) == (6, 3)
    given = d.stan()
    assert given["M"] == len(given["which"]) == sum(len(c.early_rounds) for c in d.cases)
    assert abs(np.mean(given["x"])) < 1e-9


def by_hand(mu, phi, sizes):
    """The same chances by adding up every way to split the hits over two matches."""
    a, b = (stats.betabinom(n, mu * phi, (1 - mu) * phi) for n in sizes)
    return [sum(a.pmf(i) * b.pmf(k - i) for i in range(k + 1)) for k in range(sum(sizes) + 1)]


def test_the_chance_of_a_later_total_is_exact():
    got = fit.later_chances(np.array([0.3]), np.array([5.0]), [4, 7])
    assert got == pytest.approx(by_hand(0.3, 5.0, [4, 7]))
    mixed = fit.later_chances(np.array([0.3, 0.8]), np.array([5.0, 50.0]), [4, 7])
    assert mixed == pytest.approx(np.mean([by_hand(0.3, 5.0, [4, 7]), by_hand(0.8, 50.0, [4, 7])], axis=0))
    assert mixed.sum() == pytest.approx(1)


CASE = {
    "habit_id": "t-yard-defence-turret", "team": "t", "ability": "turret", "habit": True,
    "early_hits": [3, 4], "early_rounds": [10, 10], "later_hits": 2, "later_rounds": [6, 6],
    "other_hits": [1, 3], "other_rounds": [40, 30],
}  # fmt: skip


def case(**more):
    return fit.Rows(**CASE | more)


def test_the_raw_and_the_simple_method():
    raw = fit.raw_chances(case())
    assert raw == pytest.approx(stats.binom(12, 7.5 / 21).pmf(range(13)))
    simple = fit.simple_chances(case())
    a, b = fit.fit_prior([1, 3], [40, 30])
    assert simple == pytest.approx(stats.betabinom(12, a + 7, b + 13).pmf(range(13)))


def test_the_prediction_range_holds_nine_in_ten():
    chances = stats.binom(20, 0.5).pmf(range(21))
    low, high = fit.middle(chances)
    assert (low, high) == (6, 14)
    assert chances[low : high + 1].sum() >= 0.9


def test_whole_teams_are_drawn_again():
    teams = np.array(["a"] * 50 + ["b"])
    gap = np.array([1.0] * 50 + [-1.0])
    low, high = fit.interval(gap, teams)
    assert (low, high) == (-1.0, 1.0)  # two teams, so it can happen that only one of them is drawn
    assert fit.interval(np.full(51, 0.5), teams) == (0.5, 0.5)


GOOD = {
    "health": {"passed": True},
    "all": {"simple": {"gap": 0.2, "interval": [0.1, 0.3]}, "raw": {"gap": 0.4, "interval": [0.2, 0.6]}},
    "habits": {"simple": {"gap": 0.1, "interval": [-0.1, 0.3]}, "raw": {"gap": 0.1, "interval": [-0.1, 0.3]}},
}


def test_it_ships_only_when_every_part_of_the_rule_holds():
    assert fit.ships(GOOD)
    for path, bad in (
        (("health", "passed"), False), (("all", "simple", "interval"), [-0.01, 0.3]),
        (("all", "raw", "interval"), [0.0, 0.3]), (("habits", "simple", "gap"), 0.0),
        (("habits", "raw", "gap"), -0.1), (("all", "raw", "gap"), -0.1),
    ):  # fmt: skip
        other = copy.deepcopy(GOOD)
        spot = other
        for step in path[:-1]:
            spot = spot[step]
        spot[path[-1]] = bad
        assert not fit.ships(other), path


def drawn(rng, cases=300, matches=6, phi=4.0):
    """Cases whose matches differ a lot, so a method that treats rounds as separate is too sure of itself."""
    out, mu = [], rng.uniform(0.1, 0.8, cases)
    for i, m in enumerate(mu):
        n = [12] * (matches + 3)
        hits = rng.binomial(n, rng.beta(m * phi, (1 - m) * phi, matches + 3)).tolist()
        out.append(case(habit_id=str(i), team=f"team {i % 30}", habit=i % 3 == 0, early_hits=hits[:matches],
                        early_rounds=n[:matches], later_hits=sum(hits[matches:]), later_rounds=n[matches:],
                        other_hits=[20, 60, 100, 5], other_rounds=[150] * 4))  # fmt: skip
    return fit.Data(out), mu


def test_the_score_rewards_the_truth_and_punishes_a_wrong_model():
    d, mu = drawn(np.random.default_rng(3))
    good = fit.score(d, np.tile(mu, (50, 1)), np.full(50, 4.0))
    assert (good["all"]["cases"], good["habits"]["cases"], good["all"]["teams"]) == (300, 100, 30)
    assert good["all"]["raw"]["interval"][0] > 0
    assert good["all"]["simple"]["interval"][0] > 0
    assert good["all"]["model"]["inside its 90% range"] >= 0.88 > good["all"]["raw"]["inside its 90% range"]
    assert good["all"]["raw"]["gap"] == pytest.approx(
        good["all"]["model"]["score"] - good["all"]["raw"]["score"]
    )
    assert fit.ships(good | {"health": {"passed": True}})
    bad = fit.score(d, np.tile(1 - mu, (50, 1)), np.full(50, 4.0))
    assert not fit.ships(bad | {"health": {"passed": True}})
    assert bad["all"]["raw"]["score"] == good["all"]["raw"]["score"]


def test_a_simple_range_that_leaves_out_its_own_rate_is_counted():
    odd = case(early_hits=[20, 20], early_rounds=[30, 30], other_hits=[10] * 9, other_rounds=[100] * 9)
    fine = case(early_hits=[3, 3], early_rounds=[30, 30], other_hits=[10] * 9, other_rounds=[100] * 9)
    got = fit.left_out(fit.Data([odd, fine, case(habit=False)]))
    assert got == {"habits": 2, "range sits below": 1, "range sits above": 0}


def test_the_plan_is_checked_and_the_score_happens_once(tmp_path, monkeypatch):
    monkeypatch.setenv("DUCK_OUT", str(tmp_path))
    d, mu = drawn(np.random.default_rng(3), cases=60)
    monkeypatch.setattr(fit.load, "load", lambda: (None, None, None))
    monkeypatch.setattr(fit, "gather", lambda *_: d)
    (tmp_path / "plans").mkdir()
    plan = tmp_path / "plans" / "model-plan.md"
    plan.write_text("what we will do")
    seal = plan.with_suffix(".sha256.json")
    seal.write_text(json.dumps({"sha256": sha256(b"something else").hexdigest()}))
    with pytest.raises(ValueError, match="plan changed"):
        fit.main(["score"])
    seal.write_text(json.dumps({"sha256": sha256(plan.read_bytes()).hexdigest()}))
    folder = tmp_path / "model"
    folder.mkdir()
    np.savez(folder / "draws.npz", mu=np.tile(mu, (50, 1)), phi=np.full(50, 4.0))
    early = {"model": "another model", "data": fit._data_print(d.stan()), "health": {"passed": True}}
    (folder / "early.json").write_text(json.dumps(early))
    with pytest.raises(ValueError, match="model or the counts changed"):
        fit.main(["score"])
    early["model"] = sha256(fit.MODEL.read_bytes()).hexdigest()
    (folder / "early.json").write_text(json.dumps(early))
    assert fit.main(["score"]) == 0
    assert json.loads((folder / "score.json").read_text())["ships"] in (True, False)
    with pytest.raises(ValueError, match="scored already"):
        fit.main(["score"])
    assert fit.main([]) == 1


def test_the_model_range_is_used_only_after_a_win_on_the_same_counts(tmp_path):
    casts, rounds = season().loaded()
    found, d = habits.find_habits(casts, rounds), fit.gather(casts, rounds)
    assert len(found) == 1
    use = lambda: fit.with_model_ranges(found, casts, rounds, tmp_path)  # noqa: E731
    assert use() == (found, "simple")
    folder = tmp_path / "model"
    folder.mkdir()
    write = lambda name, value: (folder / f"{name}.json").write_text(json.dumps(value))  # noqa: E731
    scored_at = {"at": "2000-01-01T10:00:00+00:00"}
    same = {"model": "m", "settings": {}, "data": fit._data_print(d.stan())} | scored_at
    mu = np.stack([np.linspace(i / 10, i / 10 + 0.2, 101) for i in range(len(d.cases))], axis=1)
    np.savez(folder / "draws.npz", mu=mu, phi=np.ones(101))
    same["draws"] = fit._draws_print(np.load(folder / "draws.npz"))
    write("early", same)
    write("score", same | {"ships": False})
    assert use() == (found, "simple")
    write("score", same | {"ships": True})
    i = [c.habit for c in d.cases].index(True)
    got, how = use()
    assert (how, got[0]["range"]) == ("model", pytest.approx([i / 10 + 0.01, i / 10 + 0.19]))
    assert {k: v for k, v in got[0].items() if k != "range"} == {
        k: v for k, v in found[0].items() if k != "range"
    }
    write("score", same | {"ships": True, "model": "another"})
    with pytest.raises(ValueError, match="not the one that was scored"):
        use()
    write("score", same | {"ships": True})
    for other in ({k: v for k, v in same.items() if k != "draws"}, same | {"draws": "of another fit"}):
        write("score", other | {"ships": True})
        with pytest.raises(ValueError, match="score is for another fit"):
            use()
    write("score", same | {"ships": True})
    write("early", same | {"data": "old"})
    with pytest.raises(ValueError, match="other counts"):
        use()


# From here on the tests need the Stan toolchain. See docs/METHOD.md for how to install it.
def has_stan():
    import cmdstanpy

    try:
        return Path(cmdstanpy.cmdstan_path()).exists()
    except ValueError:
        return False


stan = pytest.mark.skipif(
    not has_stan() and not os.environ.get("NEED_STAN"), reason="CmdStan is not installed"
)

TRUTH = {"alpha": -0.8, "beta": 0.7, "s_ability": 0.5, "s_team": 0.4, "s_case": 0.6, "phi": 8.0}


def made_up_cases(seed=5, cases=240, teams=24, abilities=8, matches=6):
    """Rows drawn from the model itself, so we know the right answer."""
    rng, v = np.random.default_rng(seed), TRUTH
    by_ability, by_team = rng.normal(0, v["s_ability"], abilities), rng.normal(0, v["s_team"], teams)
    team, ability = np.arange(cases) % teams, rng.integers(0, abilities, cases)
    x = rng.normal(0, 1, cases)
    x = (x - x.mean()) / x.std()
    where = (
        v["alpha"] + v["beta"] * x + by_ability[ability] + by_team[team] + rng.normal(0, v["s_case"], cases)
    )
    mu = 1 / (1 + np.exp(-where))
    which = np.repeat(np.arange(cases), matches)
    rounds = rng.integers(9, 14, len(which))
    hits = rng.binomial(rounds, rng.beta(mu[which] * v["phi"], (1 - mu[which]) * v["phi"]))
    given = {"C": cases, "M": len(which), "A": abilities, "T": teams, "which": (which + 1).tolist(),
             "hits": hits.tolist(), "rounds": rounds.tolist(), "ability": (ability + 1).tolist(),
             "team": (team + 1).tolist(), "x": x.tolist()}  # fmt: skip
    return given, mu


@pytest.fixture(scope="module")
def fitted(tmp_path_factory):
    given, mu = made_up_cases()
    return fit.sample(given, tmp_path_factory.mktemp("model")), given, mu


@stan
def test_the_model_finds_the_values_the_rows_were_made_with(fitted):
    draws, _, mu = fitted
    for name, value in TRUTH.items():
        low, high = np.quantile(draws.stan_variable(name), [0.005, 0.995])
        assert low < value < high, name
        assert high - low < 4 * abs(value), name  # and it is not just saying "anything"
    low, high = np.quantile(draws.stan_variable("mu"), [0.05, 0.95], axis=0)
    inside = np.mean((low < mu) & (mu < high))
    # Over 12 other made-up sets this was 0.895 on average, with a spread of 0.0225. One set may sit
    # four spreads away before we call the ranges wrong.
    assert 0.81 <= inside <= 0.99


@stan
def test_the_health_checks_pass_on_rows_from_the_model(fitted):
    draws, given, _ = fitted
    health = fit.health(draws, given)
    assert health["passed"], health


@stan
def test_the_health_checks_notice_rows_that_do_not_fit(fitted):
    draws, given, _ = fitted
    odd = given | {"hits": [n if i % 2 else 0 for i, n in enumerate(given["rounds"])]}  # all or nothing
    health = fit.health(draws, odd)
    assert not health["passed"]
    assert health["sampler"]["passed"]


def test_a_score_from_other_matches_stops_the_build(tmp_path):
    casts, rounds = season(9).loaded()
    assert fit.same_score(casts, rounds, tmp_path) is None
    d, folder = fit.gather(casts, rounds), tmp_path / "model"
    folder.mkdir()
    mu, phi = np.full((50, len(d.cases)), 0.5), np.full(50, 4.0)
    np.savez(folder / "draws.npz", mu=mu, phi=phi)
    (folder / "score.json").write_text(json.dumps(fit.score(d, mu, phi)))
    assert len(fit.same_score(casts, rounds, tmp_path)) == 64
    # As many cases and the same early rounds. Only what came later is different.
    with pytest.raises(ValueError, match="other matches"):
        fit.same_score(*season(0).loaded(), tmp_path)
