"""Independent checks on raw round keys. Only aggregates go to the page."""

from math import dist, fsum
from statistics import median

from scipy.spatial import cKDTree

from .probability import histogram, interval


def recount(s, early, later, others, hits, events, center):
    def count(rows, yes):
        if not rows:
            return None
        days = [str(s.starts[i[:2]].date()) for i, _ in rows]
        return {
            "hits": sum(yes(i) for i, _ in rows),
            "rounds": len(rows),
            "series": len({i[:2] for i, _ in rows}),
            "from": min(days),
            "to": max(days),
        }

    names = {s.events[i[:2]] for i, _ in early if s.events[i[:2]]}
    peers = [(i, t) for i, t in others if not names or s.events[i[:2]] in names]
    result = {
        "sameEvent": bool(names),
        "wider": count(peers, lambda i: any(dist(x, center) <= 4.0000000001 for _, x in events.get(i, ()))),
    }
    lengths = {key: [s.duration[i] for i, _ in group] for key, group in (("early", early), ("later", later))}
    if all(value is not None and 0 < value <= 300 for group in lengths.values() for value in group):
        watch = {key: round(fsum(values)) for key, values in lengths.items()}
        if all(watch.values()):
            result["watch"] = watch
    if s.gear:
        result["full"] = {
            key: count([pair for pair in group if s.gear.get(pair[0], 0) >= 17500], hits.__contains__)
            for key, group in (("early", early), ("later", later), ("others", others))
        }
    after = {outcome: {"early": [], "later": []} for outcome in ("won", "lost")}
    for part, group in (("early", early), ("later", later)):
        for i, team in group:
            key = (*i[:-1], i[-1] - 1)
            before = s.rounds.get(key)
            side = "attacker_id" if s.rounds[i]["attacker_id"] == team else "defender_id"
            if before is None or before[side] != team or not s.people.get((key, team)):
                continue
            winner = before["winner_id"]
            if winner in (before["attacker_id"], before["defender_id"]):
                after["won" if winner == team else "lost"][part].append((i, team))
    result["after"] = {
        outcome: {
            part: count(rows, hits.__contains__) if len(rows) >= 10 else None for part, rows in parts.items()
        }
        for outcome, parts in after.items()
    }
    return result


def busiest(events, rows):
    samples = [(i, x) for i, _, x in events if i in rows]
    if not samples:
        return None
    tree = cKDTree([x for _, x in samples])
    best, spot = 0, None
    for _, x in samples:
        size = len({samples[j][0] for j in tree.query_ball_point(x, 3.0000000001)})
        if size > best:
            best, spot = size, x
    return spot


def _period(s, rows, hits):
    matches = {i[:2] for i in rows}
    days = [str(s.starts[m].date()) for m in matches]
    return {"hits": hits, "rounds": len(rows), "series": len(matches), "from": min(days), "to": max(days)}


def picks(s, side, devices):
    cuts = {}
    for key, rows in s.played.items():
        if key[2] == side:
            matches = sorted(s.starts[m] for m in rows)
            cuts[key[:2]] = matches[-max(1, len(matches) // 3)]
    out = {}
    for (team, board), cut in cuts.items():
        choices = []
        result = out[team, board] = {}
        short = False
        for device, agent in devices.items():
            eligible = s.roster[board, side, agent]
            pool = {i: t for i, t in eligible.items() if s.starts[i[:2]] < min(cut, cuts[t, board])}
            mine = {i for i, t in pool.items() if t == team}
            if len(mine) < 30 or len({i[:2] for i in mine}) < 2:
                continue
            result["empty"] = True
            events = s.ordered[board, side, device]
            spot = busiest(events, mine)
            if spot is None:
                continue
            first = {}
            for i, second, x in events:
                if i in pool and dist(spot, x) <= 3.0000000001:
                    first[i] = min(first.get(i, second), second)
            usual = median(first[i] for i in mine if i in first)
            limit = usual if usual > 40 else 0
            kept = {i for i in pool if (s.duration[i] or -1) >= limit}
            mine &= kept
            if len(mine) < 30 or len({i[:2] for i in mine}) < 2:
                short = True
                continue
            peers = [(i, pool[i]) for i in kept - mine]
            hits = len(mine.intersection(first))
            low = interval(hits, len(mine), histogram(peers, first))[0]
            shared = sum(i in first for i, _ in peers)
            strong = bool(peers and 5 * hits >= 2 * len(mine) and hits * len(peers) >= 2 * shared * len(mine))
            choices.append((not strong, -low, -len(mine), device, spot, limit, kept, mine, hits))
        if not choices:
            if short:
                result.clear()
            continue
        _, neg_low, _, device, spot, limit, kept, mine, hits = min(choices)
        events = s.ordered[board, side, device]
        common = busiest(events, kept)
        result.clear()
        result.update(pick=(device, spot, common), limit=limit, low=-neg_low, early=_period(s, mine, hits))
        late = {
            i
            for i, t in s.roster[board, side, devices[device]].items()
            if t == team and s.starts[i[:2]] >= cut and (s.duration[i] or -1) >= limit
        }
        if len(late) >= 10:
            dates = [str(s.starts[i[:2]].date()) for i in late]
            result.update({"rounds": len(late), "from": min(dates), "to": max(dates)})
            for label, center in (("ours", spot), ("plain", common)):
                result[label] = len(
                    {i for i, _, x in events if i in late and dist(x, center) <= 3.0000000001}
                )
            latest = max(
                (g for t, m in s.games if t == team for g in s.games[t, m]), key=lambda g: (s.dates[g], g)
            )
            result["call"] = {
                "team": s.names[latest, team].strip(),
                "map": board,
                "side": "attack" if side == "attacker" else "defence",
                "ability": device,
                "at": {"x": round(spot[0]), "y": round(spot[1])},
                "low": -neg_low,
                "early": result["early"],
                "later": _period(s, late, result["ours"]),
                "plain": result["plain"],
            }
    return out


def summary(rows):
    result = {"ours": 0, "plain": 0, "short": 0, "tried": 0, "empty": 0}
    days = []
    calls = []
    for row in rows:
        if "rounds" not in row:
            result["empty" if row.get("empty") else "short"] += 1
            continue
        result["tried"] += 1
        calls.append(row["call"])
        days.extend([row["from"], row["to"]])
        for label in ("ours", "plain"):
            result[label] += row[label] / row["rounds"] >= 0.4
    result["calls"] = sorted(calls, key=lambda c: (-c["low"], c["team"], c["map"], c["side"]))
    return result | {"from": min(days, default=""), "to": max(days, default="")}
