"""The habit model: can a careful model say better than a plain rate what a team does in later matches?

The plan was written and hashed before the first fit. It says what is predicted, how it is scored, which
matches are held back and when the model may be used. This file follows it. It prints totals only. The
fitted model, its draws and every score stay in the private folder.

    uv run python fit.py early     fit on early rounds and run the health checks. No later match is scored.
    uv run python fit.py score     score all three methods on the later matches, once.

If it won, `with_model_ranges` puts its ranges in the habits. If not, the simple ranges stay.
"""

import json
import shutil
import sys
from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
from pathlib import Path

import numpy as np
from scipy import special, stats

import habits
import load
from stats import RANGE, fit_prior, shrink_range

MODEL = Path(__file__).with_name("model.stan")
SEED = 20261226
SETTINGS = {"chains": 4, "iter_warmup": 1000, "iter_sampling": 1000, "adapt_delta": 0.95, "seed": SEED}
RESAMPLES = 4000
TOP_RHAT, LEAST_DRAWS, LEAST_EBFMI, TAIL = 1.01, 400, 0.3, 0.05


@dataclass(frozen=True)
class Rows:
    """One tested case. Early rounds are split by match. Of the later rounds the model never sees the hits."""

    habit_id: str
    team: str
    ability: str
    habit: bool
    early_hits: list[int]
    early_rounds: list[int]
    later_hits: int
    later_rounds: list[int]
    other_hits: list[int]
    other_rounds: list[int]


@dataclass(frozen=True)
class Data:
    cases: list[Rows]

    def stan(self) -> dict:
        """What the model is given. Early matches only."""
        teams, abilities = (sorted({getattr(c, k) for c in self.cases}) for k in ("team", "ability"))
        x = np.array([
            special.logit((sum(c.other_hits) + 0.5) / (sum(c.other_rounds) + 1)) for c in self.cases
        ])  # fmt: skip
        return {
            "C": len(self.cases), "M": sum(len(c.early_rounds) for c in self.cases),
            "A": len(abilities), "T": len(teams),
            "which": [i for i, c in enumerate(self.cases, 1) for _ in c.early_rounds],
            "hits": [h for c in self.cases for h in c.early_hits],
            "rounds": [n for c in self.cases for n in c.early_rounds],
            "ability": [abilities.index(c.ability) + 1 for c in self.cases],
            "team": [teams.index(c.team) + 1 for c in self.cases],
            "x": ((x - x.mean()) / (x.std() or 1.0)).tolist(),
        }  # fmt: skip


def gather(casts, rounds, side: str = "defence") -> Data:
    t = habits.Table(casts, rounds, side)

    def split(case: habits.Case, part: str, by: np.ndarray) -> tuple[list[int], list[int]]:
        """Hits and rounds of one part, for each match or each team."""
        base, hit = case.rows["base"][part], case.rows["hits"][part]
        groups, size = np.unique(by[base], return_counts=True)
        hits = [int((by[hit] == g).sum()) for g in groups]
        return hits, size.tolist()

    out = []
    for c in habits.count_cases(casts, rounds, side):
        early, later, others = (
            split(c, *w) for w in (("early", t.match), ("later", t.match), ("others", t.team))
        )
        out.append(
            Rows(c.habit_id, c.team_id, c.ability, c.is_habit, *early, sum(later[0]), later[1], *others)
        )
    return Data(out)


def later_chances(mu: np.ndarray, phi: np.ndarray, sizes: list[int]) -> np.ndarray:
    """The chance of every later total from 0 up. Each later match gets its own rate. Exact for each draw."""
    a, b = (mu * phi)[:, None], ((1 - mu) * phi)[:, None]
    total = np.ones((len(mu), 1))
    for n in sizes:
        k = np.arange(n + 1)
        ways = special.gammaln(n + 1) - special.gammaln(k + 1) - special.gammaln(n - k + 1)
        one = np.exp(ways + special.betaln(a + k, b + n - k) - special.betaln(a, b))
        longer = np.zeros((len(mu), total.shape[1] + n))
        for j in k:
            longer[:, j : j + total.shape[1]] += total * one[:, [j]]
        total = longer
    return total.mean(0)


def raw_chances(c: Rows) -> np.ndarray:
    n = sum(c.later_rounds)
    return stats.binom(n, (sum(c.early_hits) + 0.5) / (sum(c.early_rounds) + 1)).pmf(np.arange(n + 1))


def simple_chances(c: Rows) -> np.ndarray:
    n, hits, rounds = sum(c.later_rounds), sum(c.early_hits), sum(c.early_rounds)
    a, b = fit_prior(c.other_hits, c.other_rounds)
    return stats.betabinom(n, a + hits, b + rounds - hits).pmf(np.arange(n + 1))


def middle(chances: np.ndarray) -> tuple[int, int]:
    """The method's own 90% range for the later total."""
    up = np.cumsum(chances)
    return tuple(int(np.searchsorted(up, q - 1e-12)) for q in ((1 - RANGE) / 2, (1 + RANGE) / 2))


def interval(gap: np.ndarray, teams: np.ndarray) -> tuple[float, float]:
    """A 95% interval for the mean gap. Whole teams are drawn again, because one team has many cases."""
    _, who = np.unique(teams, return_inverse=True)
    total, size = np.bincount(who, gap), np.bincount(who)
    pick = np.random.default_rng(SEED).integers(0, len(size), (RESAMPLES, len(size)))
    low, high = np.quantile(total[pick].sum(1) / size[pick].sum(1), [0.025, 0.975])
    return float(low), float(high)


def sample(given: dict, folder: Path):
    """Compile and fit. The program, the model file and every draw go to `folder`, never into the repo."""
    import cmdstanpy

    copy = folder / MODEL.name
    shutil.copyfile(MODEL, copy)
    model = cmdstanpy.CmdStanModel(stan_file=copy)
    return model.sample(data=given, parallel_chains=4, output_dir=folder, show_progress=False, **SETTINGS)


def _tail(made: np.ndarray, real: float) -> float:
    """The share of made-again seasons above the real one. A tie counts as half."""
    return float(np.mean(made > real) + np.mean(made == real) / 2)


def _looks(hits: np.ndarray, given: dict) -> dict[str, np.ndarray]:
    """Three things about a season, for each row of `hits`: they show if matches differ as much as we say."""
    n, which = np.array(given["rounds"]), np.array(given["which"]) - 1
    size = np.bincount(which)
    rate = hits / n
    add = lambda v: np.stack([np.bincount(which, row, minlength=len(size)) for row in v])  # noqa: E731
    spread = np.sqrt(np.maximum(add(rate**2) / size - (add(rate) / size) ** 2, 0))
    return {"matches with no hit": (hits == 0).sum(1), "matches with a hit every round": (hits == n).sum(1),
            "spread inside a case": spread[:, size > 1].mean(1)}  # fmt: skip


def health(draws, given: dict) -> dict:
    """The checks from the plan. `sampler` asks if we may trust the draws, `early` if the model fits."""
    table = draws.summary(sig_figs=6)
    table = table[(table.index != "lp__") & table["StdDev"].gt(0)]
    energy = draws.method_variables()["energy__"]
    ebfmi = (np.diff(energy, axis=0) ** 2).sum(0) / ((energy - energy.mean(0)) ** 2).sum(0)
    sampler = {
        "divergences": int(np.sum(draws.divergences)), "at largest tree": int(np.sum(draws.max_treedepths)),
        "worst R-hat": float(table["R_hat"].max()), "fewest bulk draws": float(table["ESS_bulk"].min()),
        "fewest tail draws": float(table["ESS_tail"].min()), "worst E-BFMI": float(ebfmi.min()),
        "parameters": len(table),
    }  # fmt: skip
    sampler["passed"] = bool(
        sampler["divergences"] == sampler["at largest tree"] == 0
        and sampler["worst R-hat"] < TOP_RHAT
        and min(sampler["fewest bulk draws"], sampler["fewest tail draws"]) > LEAST_DRAWS
        and sampler["worst E-BFMI"] > LEAST_EBFMI
    )
    rng = np.random.default_rng(SEED)
    mu, phi = draws.stan_variable("mu")[:, np.array(given["which"]) - 1], draws.stan_variable("phi")[:, None]
    again = rng.binomial(np.array(given["rounds"]), rng.beta(mu * phi, (1 - mu) * phi))
    real, made = _looks(np.array([given["hits"]]), given), _looks(again, given)
    early = {name: {"real": float(real[name][0]), "made again": float(np.mean(made[name])),
                    "tail": _tail(made[name], real[name][0])} for name in real}  # fmt: skip
    fits = all(TAIL <= line["tail"] <= 1 - TAIL for line in early.values())
    return {"sampler": sampler, "early": early, "passed": sampler["passed"] and fits}


def score(d: Data, mu: np.ndarray, phi: np.ndarray) -> dict:
    """All three methods on the held-back matches. Log score, higher is better."""
    methods = {
        "raw": [raw_chances(c) for c in d.cases],
        "simple": [simple_chances(c) for c in d.cases],
        "model": [later_chances(mu[:, i], phi, c.later_rounds) for i, c in enumerate(d.cases)],
    }
    real = [c.later_hits for c in d.cases]
    logs = {m: np.log([p[k] for p, k in zip(all_, real, strict=True)]) for m, all_ in methods.items()}
    inside = {
        m: np.array([low <= k <= high for (low, high), k in zip(map(middle, all_), real, strict=True)])
        for m, all_ in methods.items()
    }
    teams, out = np.array([c.team for c in d.cases]), {}
    for name, pick in (("all", np.ones(len(real), bool)), ("habits", np.array([c.habit for c in d.cases]))):
        out[name] = {"cases": int(pick.sum()), "teams": len(set(teams[pick]))}
        for m in methods:
            out[name][m] = {
                "score": float(logs[m][pick].mean()),
                "inside its 90% range": float(inside[m][pick].mean()),
            }
        for m in ("raw", "simple"):
            gap = (logs["model"] - logs[m])[pick]
            out[name][m] |= {"gap": float(gap.mean()), "interval": list(interval(gap, teams[pick]))}
    plain = [(sum(c.early_hits), sum(c.early_rounds), c.later_hits, sum(c.later_rounds)) for c in d.cases]
    out["plain rate would score minus infinity"] = sum(
        (h == 0 and k > 0) or (h == n and k < m) for h, n, k, m in plain
    )
    return out


def ships(result: dict) -> bool:
    """The rule from the plan, word for word."""
    rivals = ("raw", "simple")
    return bool(
        result["health"]["passed"]
        and all(result[some][m]["gap"] > 0 for some in ("all", "habits") for m in rivals)
        and all(result["all"][m]["interval"][0] > 0 for m in rivals)
    )


def left_out(d: Data) -> dict:
    """How many simple ranges, as shown for habits today, do not even hold the team's own early rate?"""
    below = above = 0
    for c in (c for c in d.cases if c.habit):
        hits, rounds = sum(c.early_hits), sum(c.early_rounds)
        low, high = shrink_range(hits, rounds, c.other_hits, c.other_rounds)
        below += hits / rounds > high
        above += hits / rounds < low
    return {"habits": sum(c.habit for c in d.cases), "range sits below": below, "range sits above": above}


def _data_print(given: dict) -> str:
    return sha256(json.dumps(given).encode()).hexdigest()


def _draws_print(kept) -> str:
    """One print for the draws of a fit. The same fit made twice has the same print."""
    return sha256(b"".join(kept[k].tobytes() for k in ("mu", "phi"))).hexdigest()


def with_model_ranges(found: list[dict], casts, rounds, out: Path) -> tuple[list[dict], str]:
    """The same defence habits with the model's range, and which method gave it.

    The range is the middle 90% of where the team's early rate sits. Without a model that won its test the
    simple range stays. A model fitted on other counts than today's stops the build.
    """
    folder = out / "model"
    if not (folder / "score.json").exists():
        return found, "simple"
    scored, early = (json.loads((folder / f"{n}.json").read_text()) for n in ("score", "early"))
    if not scored["ships"]:
        return found, "simple"
    d = gather(casts, rounds)
    if early["data"] != _data_print(d.stan()):
        raise ValueError("The model was fitted on other counts. Fit it again, or take the model folder away.")
    if any(early[k] != scored[k] for k in ("model", "settings")):
        raise ValueError("The fitted model is not the one that was scored.")
    kept = np.load(folder / "draws.npz")
    if scored.get("draws") != _draws_print(kept):
        raise ValueError("The score is for another fit than the one we have now.")
    low, high = np.quantile(kept["mu"], [(1 - RANGE) / 2, (1 + RANGE) / 2], axis=0)
    ranges = {c.habit_id: [round(float(a), 3), round(float(b), 3)]
              for c, a, b in zip(d.cases, low, high, strict=True) if c.habit}  # fmt: skip
    return [h | {"range": ranges[h["id"]]} for h in found], "model"


def same_score(casts, rounds, out: Path) -> str | None:
    """The print of score.json while today's matches still give that score. Otherwise the build stops."""
    path = out / "model" / "score.json"
    if not path.exists():
        return None
    saved = path.read_bytes()
    scored, kept = json.loads(saved), np.load(out / "model" / "draws.npz")
    d = gather(casts, rounds)

    def numbers(result):
        parts = [result[part] for part in ("all", "habits")]
        scores = [part[m] for part in parts for m in ("raw", "simple", "model")]
        return [p["cases"] for p in parts] + [s[k] for s in scores for k in ("score", "inside its 90% range")]

    # Any later round that changed moves these numbers, even when the number of cases stays.
    if kept["mu"].shape[1] != len(d.cases) or not np.allclose(
        numbers(score(d, kept["mu"], kept["phi"])), numbers(scored), rtol=1e-9, atol=0
    ):
        raise ValueError("The score is for other matches. Score again, or take the model folder away.")
    return sha256(saved).hexdigest()


def main(words: list[str]) -> int:
    if words not in (["early"], ["score"]):
        print(__doc__)
        return 1
    out = load.out_dir()
    plan = out / "plans" / "model-plan.md"
    promised = json.loads(plan.with_suffix(".sha256.json").read_text())
    if sha256(plan.read_bytes()).hexdigest() != promised["sha256"]:
        raise ValueError("The plan changed after it was hashed.")
    folder = out / "model"
    folder.mkdir(exist_ok=True)
    casts, rounds, _ = load.load()
    d = gather(casts, rounds)
    given = d.stan()
    stamp = {"plan": promised, "model": sha256(MODEL.read_bytes()).hexdigest(), "settings": SETTINGS,
             "data": _data_print(given),
             "at": datetime.now().astimezone().isoformat(timespec="seconds")}  # fmt: skip

    if words == ["early"]:
        draws = sample(given, folder)
        found = stamp | {"health": health(draws, given)}
        values = {k: np.quantile(draws.stan_variable(k), [0.05, 0.5, 0.95]).round(3).tolist()
                  for k in ("alpha", "beta", "s_ability", "s_team", "s_case", "phi")}  # fmt: skip
        found["values"] = values
        np.savez(folder / "draws.npz", mu=draws.stan_variable("mu"), phi=draws.stan_variable("phi"))
        (folder / "early.json").write_text(json.dumps(found, indent=1))
        print(json.dumps({k: found[k] for k in ("health", "values")}, indent=1))
        return 0

    early, scored = json.loads((folder / "early.json").read_text()), folder / "score.json"
    if any(early[k] != stamp[k] for k in ("model", "data")):
        raise ValueError("The model or the counts changed after the last fit. Run `fit.py early` first.")
    if scored.exists():
        raise ValueError("The later matches were scored already. The plan allows one score.")
    kept = np.load(folder / "draws.npz")
    result = stamp | {
        "draws": _draws_print(kept),
        "health": early["health"],
        **score(d, kept["mu"], kept["phi"]),
        "simple ranges": left_out(d),
    }
    result["ships"] = ships(result)
    scored.write_text(json.dumps(result, indent=1))
    print(json.dumps({k: v for k, v in result.items() if k not in stamp}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
