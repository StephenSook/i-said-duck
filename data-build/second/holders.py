"""Keep cell and holder counts local. Export only sums across groups."""

from collections import Counter, defaultdict
from math import dist


def change(rows, matches, starts):
    def leaders(values):
        freq = Counter(values)
        return {p for p, n in freq.items() if n == max(freq.values())}

    games = sorted(matches, key=lambda m: (starts[m], m))
    later = set(games[-max(1, len(games) // 3) :])
    first = leaders(p for m, p in rows if m not in later)
    last = [p for m, p in rows if m in later]
    if len(first) != 1 or not last:
        return None
    days = [str(starts[m].date()) for m, _ in rows if m in later]
    now = leaders(last)
    return {
        "changed": now != first if len(now) == 1 else None,
        "hits": sum(p not in first for p in last),
        "rounds": len(last),
        "from": min(days),
        "to": max(days),
    }


def count(players, maps, tracks, played, starts):
    operators = defaultdict(list)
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
        if w == "operator":
            operators[group].append((i[:2], p))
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
    return dict(groups), {k: change(v, played[k[:3]], starts) for k, v in operators.items()}
