"""Recount the made-up examples directly from rounds and uses, without the spot finder."""

import json
from collections import Counter
from math import dist

import made_up
import made_up_page


def test_next_counts():
    files = {k: json.loads(v) for k, v in made_up_page.page_files().items()}
    assert all(f["madeUp"] for f in files.values())
    depth = files["tried.json"]["depth"]
    found = files["habits.json"]["habits"] + files["season/habits.json"]["habits"]
    assert set(depth["next"]) == {h["id"] for h in found}
    plan = made_up.plan_season()
    assert plan["madeUp"]
    for h in found:
        row = depth["next"][h["id"]]
        pond = h["map"] == "Pondside"
        rounds = [b for b in h["boxes"] if not b["hit"] and b["stood"]]
        if pond:
            sample = next(p for p in made_up_page.PONDSIDE if p["id"] == h["id"])
            ratios = [hits / 50 for hits in sample["others"]]
            points = [(b["part"], (b["stood"]["x"], b["stood"]["y"])) for b in rounds]
            omitted = 0
        else:
            matches = [m for m in plan["matches"] if m["map"] == h["map"]]
            mine = sorted(m["day"] for m in matches if h["team"] in (m["home"], m["away"]))
            cut = mine[-1]
            defence = h["side"] == "defence"
            plans = made_up.PLANTED if defence else made_up.ATTACK
            planted = next(p for p in plans if p[:3] == (h["team"], h["map"], h["ability"]))
            points, totals, hits = [], Counter(), Counter()
            for m in sorted(matches, key=lambda r: r["day"]):
                uses = {}
                for n, team, ability, x, y, _ in m["uses"]:
                    defender = m["home"] if n <= 12 else m["away"]
                    if ability != h["ability"] or (team == defender) != defence:
                        continue
                    if planted[4] > 40 and n % 12 == 0:
                        continue
                    uses.setdefault((n, team), []).append((x, y))
                for (_, team), spots in uses.items():
                    hit = any(dist(at, planted[3]) <= 3 for at in spots)
                    if team == h["team"]:
                        if not hit:
                            points.extend(("early" if m["day"] < cut else "later", at) for at in spots)
                    elif m["day"] < cut:
                        totals[team] += 1
                        hits[team] += hit
            assert sum(totals.values()) == h["others"]["rounds"]
            assert sum(hits.values()) == h["others"]["hits"]
            ratios = [hits[t] / n for t, n in totals.items() if n >= 10]
            omitted = len(made_up.TEAMS) - 1 - len(ratios)
        assert row["compared"] == len(ratios)
        assert row["excluded"] == omitted
        assert row["lower"] == sum(r < h["early"]["hits"] / h["early"]["rounds"] for r in ratios)
        for part in ("early", "later"):
            if part == "later" and h["state"] != "dead":
                assert row[part] is None
                continue
            group = [p for when, p in points if when == part]
            counts = {p: sum(dist(p, q) <= 3.0000001 for q in group) for p in group}
            best = max(counts, key=counts.get)
            assert row[part] == {"at": {"x": round(best[0]), "y": round(best[1])}, "hits": counts[best]}


def test_new_spot_counted_from_the_plan():
    plan = made_up.plan_season()
    assert plan["madeUp"]
    games = sorted(
        (g for g in plan["matches"] if g["map"] == "courtyard" and "Mugs" in (g["home"], g["away"])),
        key=lambda g: g["day"],
    )
    hits = [
        sum(
            team == "Mugs"
            and ability == "alarmbot"
            and (n <= 12) == (g["home"] == team)
            and dist((x, y), (15, 78)) <= 3
            for n, team, ability, x, y, _ in g["uses"]
        )
        for g in games
    ]
    assert sum(hits[:-1]) == 0
    assert hits[-1] >= 5
    doc = json.loads(made_up_page.page_files()["tried.json"])
    assert doc["madeUp"]
    fresh = doc["depth"]["newSpots"]
    assert len(fresh) == 1
    row = fresh[0]
    key = row["team"], row["map"], row["side"], row["ability"]
    assert key == ("Mugs", "courtyard", "defence", "alarmbot")
    assert (row["early"]["hits"], row["early"]["rounds"]) == (0, 12 * (len(games) - 1))
    assert (row["later"]["hits"], row["later"]["rounds"]) == (hits[-1], 12)


def test_ties_and_too_few_rounds():
    import next_spots

    rounds = [9, 10, 20, 10, 0]
    hits = [0, 4, 6, 7, 0]
    got = next_spots.ranking({"hits": 12, "rounds": 30}, range(len(rounds)), hits, rounds)
    assert got == {"lower": 1, "compared": 3, "excluded": 2}
