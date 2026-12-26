"""Three small pieces of statistics: the shrinkage range, the luck test and the correction."""

import numpy as np
from scipy import optimize, special, stats

RANGE = 0.90
# A prior is never allowed to be worth less than 1 round or more than 200.
WEAKEST, STRONGEST = 1.0, 200.0


def fit_prior(hits, rounds) -> tuple[float, float]:
    """How often teams do this, as a Beta(a, b), from every other team's hits and rounds.

    Largest beta-binomial likelihood. One half hit in one extra round is added first, so a spot nobody
    else ever used still gives a small rate and not exactly zero.
    """
    h = np.append(np.asarray(hits, float), 0.5)
    n = np.append(np.asarray(rounds, float), 1.0)

    def cost(p):
        mean, size = special.expit(p[0]), np.exp(p[1])
        a, b = mean * size, (1 - mean) * size
        return -np.sum(special.betaln(a + h, b + n - h) - special.betaln(a, b))

    start = special.logit(np.clip(h.sum() / n.sum(), 1e-4, 1 - 1e-4))
    box = [(-12.0, 12.0), (np.log(WEAKEST), np.log(STRONGEST))]
    tries = [optimize.minimize(cost, (start, np.log(s)), bounds=box, method="L-BFGS-B") for s in (2, 10, 50)]
    best = min(tries, key=lambda t: t.fun).x
    mean, size = float(special.expit(best[0])), float(np.exp(best[1]))
    return mean * size, (1 - mean) * size


def shrink_range(hits: int, rounds: int, other_hits, other_rounds) -> tuple[float, float]:
    """The middle 90% of where the true rate sits, after leaning on the other teams."""
    a, b = fit_prior(other_hits, other_rounds)
    low, high = stats.beta.ppf([(1 - RANGE) / 2, (1 + RANGE) / 2], a + hits, b + rounds - hits)
    return round(float(low), 3), round(float(high), 3)


def luck(hits, tried, other_hits, other_tried):
    """The chance of this many hits or more if the team were like the others. One-sided binomial."""
    hits, tried = np.asarray(hits), np.asarray(tried)
    rate = np.asarray(other_hits, float) / np.asarray(other_tried, float)
    return stats.binom.sf(hits - 1, tried, rate)


def beats_luck(p, share_false: float = 0.05) -> np.ndarray:
    """Benjamini-Hochberg over every case we tested, not only the ones we liked."""
    p = np.asarray(p, float)
    if p.size == 0:
        return np.zeros(0, bool)
    order = np.argsort(p, kind="stable")
    ok = p[order] <= share_false * np.arange(1, p.size + 1) / p.size
    out = np.zeros(p.size, bool)
    if ok.any():
        out[order[: np.flatnonzero(ok)[-1] + 1]] = True
    return out
