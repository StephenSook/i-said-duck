"""Follow-up counts. A spot picked later never feeds the habit test."""

from collections import Counter

import numpy as np

import habits as rule
import load


def ranking(early, teams, hits, rounds):
    eligible = [t for t in teams if rounds[t] >= rule.MIN_LATER_ROUNDS]
    lower = sum(early["hits"] * rounds[t] > hits[t] * early["rounds"] for t in eligible)
    return {"lower": lower, "compared": len(eligible), "excluded": len(teams) - len(eligible)}


def alternate(casts, misses):
    centre = rule._busiest(casts, misses, rule.RADIUS)
    if centre is None:
        return None
    rows = casts["row"][rule._near(casts, *centre, rule.RADIUS)]
    return {"at": point(centre), "hits": len(np.unique(rows[misses[rows]]))}


def point(centre):
    return dict(zip("xy", map(round, centre), strict=True))


def follow(table, cases):
    teams = set(table.team)
    out = {}
    for case in cases:
        if not case.is_habit:
            continue
        base, hits = case.rows["base"], case.rows["hits"]
        out[case.habit_id] = ranking(
            case.early.out(),
            teams - {case.team_id},
            Counter(table.team[hits["others"]]),
            Counter(table.team[base["others"]]),
        )
        for part in ("early", "later"):
            misses = table.mark(base[part])
            misses[hits[part]] = False
            out[case.habit_id][part] = (
                alternate(table.casts[case.ability], misses)
                if part == "early" or case.state == "dead"
                else None
            )
    return out


def pondside(habit, plan):
    # In this hand-drawn sample each comparison team has 50 rounds and each box has at most one use.
    hits = plan["others"]
    row = ranking(habit["early"], range(len(hits)), hits, [50] * len(hits))
    for part in ("early", "later"):
        places = [b["stood"] for b in habit["boxes"] if b["part"] == part and not b["hit"] and b["stood"]]
        casts = {k: np.array([p[k] for p in places]) for k in "xy"}
        casts["row"] = np.arange(len(places))
        row[part] = (
            alternate(casts, np.ones(len(places), bool))
            if part == "early" or habit["state"] == "dead"
            else None
        )
    return row


def events(t, rows):
    """Private. season_page.py leaves out a row from an event nobody approved, then drops the names."""
    return sorted(set(t.rounds["event"].gather(rows).to_list()))


def new_spots(t):
    # Include teams with no early uses. They never had a centre for the original search.
    for name in sorted(set(t.map)):
        for ability, agent in load.AGENT_OF.items():
            c = t.casts.get(ability)
            if not c:
                continue
            rows = t.with_agent(name, agent)
            for team in sorted(set(t.team[rows])):
                mine = rows[t.team[rows] == team]
                games = sorted({(t.start[i], t.match[i]) for i in mine})
                if len(games) < rule.MIN_MATCHES:
                    continue
                last = rule.later_matches(games)
                late = np.isin(t.match[mine], [m for _, m in last])
                early, later = mine[~late], mine[late]
                if len(early) < rule.MIN_EARLY_ROUNDS or len(later) < rule.MIN_LATER_ROUNDS:
                    continue
                centre = rule._busiest(c, t.mark(later), rule.RADIUS)
                if not centre:
                    continue
                near = rule._near(c, *centre, rule.RADIUS)
                if len(rule._hit_rows(t, c, near, early)):
                    continue
                hits = rule._hit_rows(t, c, near, later)
                others = rows[(t.team[rows] != team) & (t.start[rows] < last[0][0])]
                if not len(others) or not rule.strong(
                    len(hits), len(later), len(rule._hit_rows(t, c, near, others)), len(others)
                ):
                    continue
                yield {
                    "team": t.rounds["team"][int(early[np.argmax(t.start[early])])],
                    "map": name,
                    "side": t.side,
                    "ability": ability,
                    "at": point(centre),
                    "early": rule._count(t, [], early).out(),
                    "later": rule._count(t, hits, later).out(),
                    "events": events(t, mine),
                }
