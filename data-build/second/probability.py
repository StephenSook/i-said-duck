"""Statistical checks. Peer teams are exchangeable draws from a beta distribution."""

import math
from collections import Counter
from functools import lru_cache

import numpy as np
from scipy.optimize import minimize
from scipy.special import bdtrc, betaincinv, betaln, digamma, expit


@lru_cache(maxsize=4096)
def prior(histogram):
    # Optimize in log odds and log concentration with analytic derivatives.
    # Add one symmetric observation even if every peer count is zero.
    wins, totals = np.array((*histogram, (0.5, 1))).T
    losses = totals - wins

    def objective(theta):
        mean = expit(theta[0])
        size = math.exp(theta[1])
        a, b = size * mean, size * (1 - mean)
        cost = np.sum(betaln(a, b) - betaln(a + wins, b + losses))
        common = digamma(size + totals) - digamma(size)
        da = np.sum(digamma(a) - digamma(a + wins) + common)
        db = np.sum(digamma(b) - digamma(b + losses) + common)
        return cost, ((da - db) * a * b / size, da * a + db * b)

    start = math.log(wins.sum() / losses.sum())
    best = min(
        (
            minimize(
                objective,
                (start, s),
                jac=True,
                bounds=((-12, 12), (0, math.log(200))),
                options={"ftol": 1e-13},
            )
            for s in (0, 4)
        ),
        key=lambda fit: fit.fun,
    )
    odds, scale = best.x
    return math.exp(scale) * expit(odds), math.exp(scale) * expit(-odds)


def interval(h, n, peers):
    a, b = prior(tuple(sorted(peers)))
    return tuple(round(float(betaincinv(h + a, n - h + b, q)), 3) for q in (0.05, 0.95))


def histogram(rows, hits):
    played = Counter(t for _, t in rows)
    scored = Counter(t for i, t in rows if i in hits)
    return [(scored[t], n) for t, n in played.items()]


def luck(early, others, hits):
    def trials(rows, unit):
        attempts = set()
        successes = set()
        for i, t in rows:
            group = (i, (i[:2], t), i[:2])[unit]
            attempts.add(group)
            if i in hits:
                successes.add(group)
        return len(successes), len(attempts)

    for unit in range(3):
        h, n = trials(early, unit)
        b, m = trials(others, unit)
        yield float(bdtrc(h - 1, n, b / m)) if h else 1.0
