"""Keep cell and holder counts local. Export only sums across groups."""

from collections import Counter, defaultdict
from math import dist


def count(players, maps, tracks):
    candidates = defaultdict(set)
    frequency = Counter()
    for (i, p), row in players.items():
        w = (row["weapon"] or "").lower()
        if w in {"operator", "odin"}:
            group = (row["team_id"], maps[i[:-1]], row["side"], w)
            candidates[group, i].add(p)
            frequency[group, p] += 1
    groups = defaultdict(Counter)
    for (group, i), choices in candidates.items():
        p = min(choices, key=lambda p: (-frequency[group, p], p))
        w = group[-1]
        previous = players.get(((*i[:-1], i[-1] - 1), p), {})
        # A side change and each overtime round reset the loadout.
        kept = (
            i[-1] != 13
            and i[-1] <= 24
            and previous.get("alive")
            and (previous.get("weapon") or "").lower() == w
        )
        track = tracks.get((i, p), {})
        seconds = sorted(track)
        first = next((s for s in seconds if s <= 2), None)
        middle = max((s for s in seconds if s <= 20), default=None)
        last = max((s for s in seconds if s > 20), default=None)
        early = first is not None and dist(track[first], track[middle]) > 5
        late = middle is not None and last is not None and dist(track[middle], track[last]) > 5
        g = groups[group]
        g["held"] += 1
        g["kept" if kept else "bought"] += 1
        g["early"] += early
        g["late"] += late
        g["moved"] += early or late
        g["incomplete"] += None in (first, middle, last)
        g.update({(round(x), round(y)) for x, y in track.values()})
    return dict(groups)
