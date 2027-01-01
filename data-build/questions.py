"""Extra counts only. None of these checks selects a published habit."""

from collections import Counter
from math import fsum

import numpy as np
from scipy.spatial import cKDTree

import habits as rule
import load
import next_spots
import stats


def watch_time(live, base):
    totals = {}
    for part in ("early", "later"):
        seconds = [live[i] for i in base[part]]
        # Match the roundEndsAt limit in web/src/source/fields.ts.
        if not all(s is not None and 0 < s <= 300 for s in seconds):
            return None
        totals[part] = round(fsum(seconds))
    return totals if all(totals.values()) else None


def recounts(t, cases):
    from scenes import FULL_MONEY

    tried = Counter(c.team_id for c in cases)
    events = t.rounds["event"].to_numpy() if "event" in t.rounds else None
    full = None
    if {"loadout", "their_loadout"} <= set(t.rounds.columns):
        mine, theirs = (t.rounds[k].to_numpy() for k in ("loadout", "their_loadout"))
        if np.any(np.isfinite(mine) & np.isfinite(theirs)):
            full = (mine >= FULL_MONEY) & (theirs >= FULL_MONEY)
    # The round just before, in the same match and on the same side. A new half or a missing round has none.
    keys = [
        (*game, board, team, side, number)
        for *game, board, team, side, number in t.rounds.select(
            *load.GAME, "map", "team_id", "side", "round_number"
        ).iter_rows()
    ]
    previous = {key: i for i, key in enumerate(keys)}
    won = t.rounds["won"].to_list()
    after = np.full(len(keys), "", dtype=object)
    for i, key in enumerate(keys):
        before = previous.get((*key[:-1], key[-1] - 1))
        if before is not None and won[before] is not None:
            after[i] = "won" if won[before] else "lost"

    out = {}
    for c in cases:
        if not c.is_habit:
            continue
        base, hits = c.rows["base"], c.rows["hits"]
        peers = base["others"]
        names = {e for e in events[base["early"]] if e} if events is not None else set()
        if names:
            peers = peers[np.isin(events[peers], list(names))]
        casts = t.casts[c.ability]
        near = rule._near(casts, c.x, c.y, rule.RADIUS + 1)
        wider = rule._count(t, rule._hit_rows(t, casts, near, peers), peers)
        row = {
            "teamTries": tried[c.team_id],
            "tries": len(cases),
            "sameEvent": bool(names),
            "wider": wider.out() if wider.rounds else None,
        }
        if watch := watch_time(t.live, base):
            row["watch"] = watch
        if full is not None:
            row["full"] = {}
            for part, rows in base.items():
                kept = rows[full[rows]]
                count = rule._count(t, hits[part][full[hits[part]]], kept)
                row["full"][part] = count.out() if count.rounds else None
        # A small group says little, and with no single rounds on the page it could give one away.
        row["after"] = {}
        for result in ("won", "lost"):
            row["after"][result] = {}
            for part in ("early", "later"):
                kept = base[part][after[base[part]] == result]
                count = rule._count(t, hits[part][after[hits[part]] == result], kept)
                row["after"][result][part] = count.out() if count.rounds >= rule.MIN_LATER_ROUNDS else None
        out[c.habit_id] = row
    return out


def _popular(casts, pool):
    # A whole map can have too many uses for the square distance matrix in _busiest.
    keep = pool[casts["row"]]
    points = np.column_stack((casts["x"][keep], casts["y"][keep]))
    ids = casts["row"][keep]
    tree = cKDTree(points)
    radius = (rule.RADIUS**2 + rule.EDGE) ** 0.5
    best = max(range(len(ids)), key=lambda i: len(set(ids[tree.query_ball_point(points[i], radius)])))
    return tuple(map(float, points[best]))


def _choose(t, team, before, eligible, ranges):
    """Use only early rows, even to decide which devices have enough rounds."""
    choices = []
    enough = short = False
    for device, agent in load.AGENT_OF.items():
        pool = before & eligible[agent]
        early = np.flatnonzero(pool & (t.team == team))
        if len(early) < rule.MIN_EARLY_ROUNDS or len(set(t.match[early])) < rule.MIN_EARLY_MATCHES:
            continue
        enough = True
        casts = t.casts.get(device)
        if not casts or not (spot := rule._busiest(casts, t.mark(early), rule.RADIUS)):
            continue
        near = rule._near(casts, *spot, rule.RADIUS)
        first = {}
        for i in np.flatnonzero(near & t.mark(early)[casts["row"]]):
            r = casts["row"][i]
            first[r] = min(first.get(r, np.inf), casts["second"][i])
        usual = float(np.median(list(first.values())))
        limit = usual if usual > rule.LATE_SECOND else 0
        pool &= t.live >= limit
        early = early[pool[early]]
        if len(early) < rule.MIN_EARLY_ROUNDS or len(set(t.match[early])) < rule.MIN_EARLY_MATCHES:
            short = True
            continue
        others = np.flatnonzero(pool & (t.team != team))
        played = Counter(t.team[others])
        seen = Counter(t.team[rule._hit_rows(t, casts, near, others)])
        hits = rule._hit_rows(t, casts, near, early)
        h = len(hits)
        peers = tuple(sorted((seen[k], n) for k, n in played.items()))
        key = h, len(early), peers
        if key not in ranges:
            ranges[key] = stats.shrink_range(h, len(early), [a for a, _ in peers], [b for _, b in peers])[0]
        strong = bool(others.size and rule.strong(h, len(early), seen.total(), len(others)))
        choices.append((not strong, -ranges[key], -len(early), device, spot, limit, pool, early, hits))
    if not choices:
        return ({"empty": True} if enough and not short else {}), None
    _, negative_low, _, device, spot, limit, pool, early, hits = min(choices)
    return {
        "pick": (device, spot, _popular(t.casts[device], pool)),
        "limit": limit,
        "low": -negative_low,
        "early": rule._count(t, hits, early).out(),
    }, early


def picks(t, *, include_events=False):
    """One shared cut per team, map and side. Never replace a pick after opening later matches."""
    out, ranges = {}, {}
    for board in set(t.map):
        cuts = {}
        for team in set(t.team[t.map == board]):
            rows = np.flatnonzero((t.map == board) & (t.team == team))
            games = sorted({(t.start[i], t.match[i]) for i in rows})
            cuts[team] = rule.later_matches(games)[0][0]
        early = np.array(
            [m == board and start < cuts[k] for k, m, start in zip(t.team, t.map, t.start, strict=True)]
        )
        eligible = {a: t.mark(t.with_agent(board, a)) for a in set(load.AGENT_OF.values())}
        for team, cut in cuts.items():
            row, mine = _choose(t, team, early & (t.start < cut), eligible, ranges)
            out[team, board] = row
            if "pick" not in row:
                continue
            device, spot, plain = row["pick"]
            later = np.flatnonzero(
                (t.team == team)
                & (t.start >= cut)
                & eligible[load.AGENT_OF[device]]
                & (t.live >= row["limit"])
            )
            if len(later) < rule.MIN_LATER_ROUNDS:
                continue
            casts = t.casts[device]
            ours = rule._hit_rows(t, casts, rule._near(casts, *spot, rule.RADIUS), later)
            count = rule._count(t, ours, later).out()
            row["plain"] = len(rule._hit_rows(t, casts, rule._near(casts, *plain, rule.RADIUS), later))
            row["ours"] = len(ours)
            row.update({k: count[k] for k in ("rounds", "from", "to")})
            row["call"] = {
                "team": t.rounds["team_then"][int(mine[t.start[mine].argmax()])],
                "map": board,
                "side": t.side,
                "ability": device,
                "at": next_spots.point(spot),
                "low": row["low"],
                "early": row["early"],
                "later": count,
                "plain": row["plain"],
            }
            if include_events:
                row["call"]["events"] = next_spots.events(t, np.concatenate((mine, later)))
    return out


def score(calls):
    return {
        "calls": calls,
        "ours": sum(5 * c["later"]["hits"] >= 2 * c["later"]["rounds"] for c in calls),
        "plain": sum(5 * c["plain"] >= 2 * c["later"]["rounds"] for c in calls),
        "tried": len(calls),
        "from": min((c["later"]["from"] for c in calls), default=""),
        "to": max((c["later"]["to"] for c in calls), default=""),
    }


def summary(rows):
    rows = list(rows)
    calls = [r["call"] for r in rows if "call" in r]
    calls.sort(key=lambda c: (-c["low"], c["team"], c["map"], c["side"]))
    empty = sum("empty" in r for r in rows)
    return score(calls) | {"short": len(rows) - len(calls) - empty, "empty": empty}
