"""Repeat the search with team labels permuted within map, side and agent."""

import sys
from time import perf_counter

import numpy as np

import habits
import load

SEED = 781


def _spots(table, rows, ability):
    """Cache first use times by candidate and round. The winning candidate changes on every draw.
    Keep only rounds with a use near the candidate. A cell for every pair could fill the memory."""
    casts = table.casts[ability]
    ids = np.flatnonzero(table.mark(rows)[casts["row"]])
    if not ids.size:
        return None
    row = np.searchsorted(rows, casts["row"][ids])
    x, y, seconds = (casts[k][ids] for k in ("x", "y", "second"))
    # Keep cast order for ties, even when the same round supplies several candidates.
    found = []
    for start in range(0, len(ids), 256):
        chunk = slice(start, start + 256)
        near = (x[chunk, None] - x) ** 2 + (y[chunk, None] - y) ** 2 <= habits.RADIUS**2 + habits.EDGE
        i, j = np.nonzero(near)
        first = np.full((len(near), len(rows)), np.inf)
        np.minimum.at(first, (i, row[j]), seconds[j])
        i, j = np.nonzero(np.isfinite(first))
        found.append((i + start, j, first[i, j]))
    candidate, used, second = (np.concatenate(part) for part in zip(*found, strict=True))
    return row, candidate, used, second, np.searchsorted(candidate, np.arange(len(ids) + 1))


def _count(team, match, start, live, devices):
    total = 0
    sides = []
    known = np.zeros(len(team), dtype=bool)
    for label in np.unique(team):
        mine = team == label
        games = np.unique(match[mine])
        if games.size < habits.MIN_MATCHES:
            continue
        cut = games[-max(1, games.size // 3)]
        early, later = mine & (match < cut), mine & (match >= cut)
        if early.sum() < habits.MIN_EARLY_ROUNDS or later.sum() < habits.MIN_LATER_ROUNDS:
            continue
        sides.append((early, later, ~mine & (start < start[match == cut][0])))
        known |= early
    for row, candidate, used, second, at in devices:
        # A round counts for a candidate of its own team. One pass serves every team.
        own = known[used] & (team[used] == team[row][candidate])
        totals = np.bincount(candidate[own], minlength=len(row))
        for early, later, others in sides:
            choices = np.flatnonzero(early[row])
            if not choices.size:
                continue
            best = choices[totals[choices].argmax()]
            place = slice(at[best], at[best + 1])
            hit = np.zeros(len(team), dtype=bool)
            hit[used[place]] = True
            usual = np.median(second[place][early[used[place]]])
            a, b, o = early, later, others
            if usual > habits.LATE_SECOND:
                up = live >= usual
                a, b, o = a & up, b & up, o & up
                if (
                    a.sum() < habits.MIN_EARLY_ROUNDS
                    or b.sum() < habits.MIN_LATER_ROUNDS
                    or np.unique(match[a]).size < habits.MIN_EARLY_MATCHES
                ):
                    continue
            n, k = a.sum(), (hit & a).sum()
            if o.any() and habits.strong(k, n, (hit & o).sum(), o.sum()):
                total += 1
    return total


def search(casts, rounds, side="defence", repeats=200, seed=SEED):
    """One label per round, then one per team in a match, keeping that team's rounds together."""
    clock = perf_counter()
    rng = np.random.default_rng(seed)
    t = habits.Table(casts, rounds, side)
    observed = 0
    counts = {name: np.zeros(repeats, dtype=int) for name in ("round", "match")}
    for board in sorted(set(t.map)):
        for agent in sorted(set(load.AGENT_OF.values())):
            rows = t.with_agent(board, agent)
            if rows.size < habits.MIN_EARLY_ROUNDS + habits.MIN_LATER_ROUNDS:
                continue
            devices = []
            for ability, who in load.AGENT_OF.items():
                if who == agent and ability in t.casts:
                    device = _spots(t, rows, ability)
                    if device is not None:
                        devices.append(device)
            if not devices:
                continue
            _, team = np.unique(t.team[rows], return_inverse=True)
            start = t.start[rows]
            _, match = np.unique(np.column_stack((start, t.match[rows])), axis=0, return_inverse=True)
            blocks, index = np.unique(np.column_stack((match, team)), axis=0, return_inverse=True)
            args = match, start, t.live[rows], devices
            observed += _count(team, *args)
            for i in range(repeats):
                counts["round"][i] += _count(rng.permutation(team), *args)
                counts["match"][i] += _count(rng.permutation(blocks[:, 1])[index], *args)
    print(
        f"{side}, {repeats} shuffles each by round and match in {perf_counter() - clock:.2f} seconds",
        file=sys.stderr,
    )
    return {"observed": observed, **{name: values.tolist() for name, values in counts.items()}}


if __name__ == "__main__":
    import json

    casts, rounds, _ = load.load()
    for side in ("defence", "attack"):
        print(json.dumps(search(casts, rounds, side)))
