"""Independent census over normalized season tables."""

import math
from bisect import bisect_right
from collections import Counter, defaultdict
from statistics import median

from scipy.spatial import cKDTree

from . import holders, questions
from .probability import histogram, interval, luck

DEVICES = dict.fromkeys(("turret", "alarmbot", "nanoswarm"), "killjoy") | dict.fromkeys(
    ("spycam", "trapwire", "cyber-cage"), "cypher"
)
DEVICES.update(
    {
        "razorvine": "vyse",
        "shear": "vyse",
        "arc-rose": "vyse",
        "trademark": "chamber",
        "barrier-mesh": "deadlock",
        "sonic-sensor": "deadlock",
        "annihilation": "deadlock",
    }
)
STANDING = {
    "recon-bolt", "owl-drone", "haunt", "prowler", "trailblazer", "stealth-drone", "boom-bot", "wingman",
    "thrash", "zero-point", "poison-cloud", "toxic-screen", "cloudburst", "cove", "cascade", "high-tide",
    "dark-cover", "fast-lane", "contingency", "slow-orb", "barrier-orb", "incendiary", "snake-bite",
    "hot-hands", "blaze", "mosh-pit", "gravnet", "seize", "shock-bolt", "paint-shells", "frag-ment",
    "special-delivery", "aftershock", "fault-line", "undercut", "saturate", "blast-pack", "relay-bolt",
    "meddle", "chokehold", "showstopper", "hunter's-fury", "rolling-thunder", "nightfall",
    "kill-contract", "convergent-paths", "bassquake", "reckoning", "flashpoint", "curveball",
    "guiding-light", "blindside", "flash-drive", "leer", "dizzy", "paranoia", "storm-surge", "fakeout",
}  # fmt: skip
EPS = 1e-10
# What docs/METHOD.md leaves out, as a list of its own. Anything new in the feed shows up as a difference.
NOT_AIMED = {
    "sky-smoke",
    "ruse",
    "waveform",
    "nebula",
    "nebula-dissipate",
    "stars",
    "gravity-well",
    "nova-pulse",
    "orbital-strike",
    "armageddon",
    "guided-salvo",
    "tailwind",
    "updraft",
    "high-gear",
    "shrouded-step",
    "from-the-shadows",
    "rendezvous",
    "crosscut",
    "gatecrash",
    "light-speed",
    "refract",
    "healing-orb",
    "resurrection",
    "regrowth",
    "pick-me-up",
    "not-dead-yet",
    "devour",
    "double-tap",
    "stim-beacon",
    "harmonize",
    "m-pulse",
    "dimensional-drift",
    "neural-theft",
    "headhunter",
    "tour-de-force",
    "null-cmd",
    "lockdown",
    "viper's-pit",
    "steel-garden",
    "interceptor",
    "seekers",
}


def game(r):
    return r["series_id"], r["session"], r["game_id"]


def rid(r):
    return *game(r), r["round_number"]


def point(r, box=None):
    if box:
        return (r["y"] - box["min_y"]) / 100, (box["max_x"] - r["x"]) / 100
    return r["y"] / 100 + 40, 70 - r["x"] / 100


def state(h, n, b, m):
    if h * 10 <= n:
        return "dead"
    return "alive" if 5 * h >= 2 * n and h * m >= 2 * b * n else "unclear"


def adjust(values):
    order = sorted(values, key=values.get, reverse=True)
    ceiling = 1.0
    result = {}
    for rank, key in enumerate(order):
        ceiling = min(ceiling, values[key] * len(order) / (len(order) - rank))
        result[key] = ceiling
    return result


class Season:
    def __init__(self, tables):
        self.omitted = Counter()
        starts = {(s["series_id"], s["session"]): s["started_at"] for s in tables["series"] if s["valid"]}
        self.events = {(r["series_id"], r["session"]): r.get("event") for r in tables["series"]}
        self.names = {}
        self.bounds = tables.get("bounds", {})
        self.starts = starts
        maps = {}
        self.dates = {}
        for row in tables["maps"]:
            k = game(row)
            if k[:2] in starts:
                maps[k] = row["map"]
                for tag in ("team1", "team2"):
                    self.names[k, row[tag + "_id"]] = row[tag + "_name"]
                self.dates[k] = starts[k[:2]]
        self.rounds = {}
        self.duration = {}
        for r in tables["rounds"]:
            if game(r)[:2] not in starts:
                self.omitted["invalid"] += 1
                continue
            if not r["side_schedule_ok"]:
                self.omitted["schedule"] += 1
                continue
            if game(r) not in maps:
                self.omitted["no map"] += 1
                continue
            teams = {r["attacker_id"], r["defender_id"]}
            if len(teams) != 2 or None in teams or any((game(r), t) not in self.names for t in teams):
                self.omitted["unknown team"] += 1
                continue
            i = rid(r)
            self.rounds[i] = r
            timed = r["ended_at"] is not None and r["live_at"] is not None
            self.duration[i] = (r["ended_at"] - r["live_at"]).total_seconds() if timed else None
        if not self.rounds:
            raise ValueError
        self.gear = {
            i: min(r["attacker_loadout"], r["defender_loadout"])
            for i, r in self.rounds.items()
            if r.get("attacker_loadout") is not None and r.get("defender_loadout") is not None
        }
        self.played = defaultdict(set)
        self.ordered = defaultdict(list)
        self.roster = defaultdict(dict)
        self.people = defaultdict(Counter)
        self.players = {}
        self.games = defaultdict(set)
        for r in tables["player_round"]:
            i, t = rid(r), r["team_id"]
            if i not in self.rounds or (game(r), t) not in self.names:
                self.omitted["player outside"] += 1
                continue
            self.games[t, maps[game(r)]].add(game(r))
            self.played[t, maps[game(r)], r["side"]].add(i[:2])
            self.players[i, r["player_id"]] = r
            self.people[i, t][r["player_id"]] += 1
            self.roster[maps[game(r)], r["side"], r["agent"]][i] = t
        self.opening = defaultdict(dict)
        self.weapons = self.weapon_counts(tables.get("positions", []), maps, tables.get("life", ()))
        self.standing = defaultdict(list)
        self.uses = defaultdict(lambda: defaultdict(list))
        plants = defaultdict(lambda: math.inf)
        for r in tables.get("plants", ()):
            plants[rid(r)] = min(plants[rid(r)], r["round_seconds"])
        self.attack = defaultdict(list)

        def order(r):
            return r["occurred_at"], r["event_id"], r["player_id"], r["x"] or 0, r["y"] or 0

        for r in sorted(tables["ability_casts"], key=order):
            i = rid(r)
            if (i, r["team_id"]) not in self.people:
                self.omitted["outside"] += 1
                continue
            if r.get("reverted"):
                self.omitted["reverted"] += 1
                continue
            if r["quality"] != "ok" or None in (r["x"], r["y"]):
                self.omitted["position"] += 1
                continue
            s = r["round_seconds"]
            if self.duration[i] is not None and s > self.duration[i]:
                self.omitted["outside"] += 1
                continue
            if (
                r["side"] == "attacker"
                and 0 <= s < min(plants[i], self.rounds[i].get("plant_seconds", math.inf))
                and r["ability"] not in NOT_AIMED
            ):
                self.attack[i].append(r)
            k = maps[game(r)], r["side"], r["ability"]
            x = point(r, self.bounds.get(k[0]))
            self.uses[k][i].append((s, x))
            if k[2] in DEVICES:
                self.ordered[k].append((i, s, x))
            elif k[2] in STANDING:
                player = self.players.get((i, r["player_id"]))
                if not player or player["team_id"] != r["team_id"] or player["agent"] != r["agent"]:
                    continue
                start = self.opening[i, r["team_id"]]
                if sum(math.dist(x, p) <= 3 + EPS for _, p in start.values()) < 3:
                    self.standing[k, r["agent"]].append((i, s, x))

    def weapon_counts(self, positions, maps, changes):
        timeline = defaultdict(list)
        for change in changes:
            timeline[game(change), change["player_id"]].append((change["at"], change["lives"]))
        for events in timeline.values():
            events.sort()
        tracks = defaultdict(dict)
        for r in positions:
            i, p = rid(r), r["player_id"]
            if (i, p) not in self.players:
                self.omitted["position outside"] += 1
                continue
            events = timeline.get((game(r), p))
            alive = r.get("alive", True)
            if events:
                when = r.get("occurred_at") or r["at"]
                j = bisect_right(events, (when, True))
                if j and events[j - 1][0] >= self.rounds[i]["live_at"]:
                    alive = events[j - 1][1]
            if not alive:
                self.omitted["dead"] += 1
                continue
            second = r.get("second", r.get("round_seconds"))
            if 0 <= second <= 2:
                start = self.opening[i, self.players[i, p]["team_id"]]
                if p not in start or second < start[p][0]:
                    at = (r["x"], r["y"]) if r.get("map_units") else point(r, self.bounds.get(maps[game(r)]))
                    start[p] = second, at
            if 0 <= second <= 40 and (self.players.get((i, p), {}).get("weapon") or "").lower() in (
                "operator",
                "odin",
            ):
                tracks[i, p][second] = (
                    (r["x"], r["y"]) if r.get("map_units") else point(r, self.bounds.get(maps[game(r)]))
                )
        counts, self.changes = holders.count(self.players, maps, tracks, self.played, self.starts)
        return counts

    def picks(self, side):
        return questions.picks(self, side, DEVICES)

    def answers(self, key, center):
        _, board, _, device = key
        center = tuple(map(round, center))
        found = defaultdict(set)
        teams = defaultdict(set)
        pool = {
            i
            for i, events in self.uses[board, "defender", device].items()
            if any(math.dist(x, center) <= 3 + EPS for _, x in events)
        }
        for i in pool:
            for r in self.attack[i]:
                x, y = point(r, self.bounds.get(board))
                dx, dy = center[0] - x, center[1] - y
                d = math.hypot(dx, dy)
                a, b = r["aim_y"] or 0, -(r["aim_x"] or 0)
                if d <= 6 + EPS or (
                    d <= 25 + EPS
                    and math.hypot(a, b) > 0
                    and dx * a + dy * b >= math.cos(math.pi / 6) * d * math.hypot(a, b)
                ):
                    s = r["round_seconds"]
                    k = r["agent"], r["ability"], "s0to20" if s < 20 else "s20to40" if s < 40 else "after"
                    found[k].add(i)
                    teams[k].add(r["team_id"])
        return {
            k: (len(ids), len(pool.intersection(self.roster[board, "attacker", k[0]])), len(teams[k]))
            for k, ids in found.items()
            if len(ids) >= 3 and len({i[:2] for i in ids}) >= 2
        }

    def evaluate(self, key, radius=3, shift=0, exclude=None, agent=None):
        team, board, side, device = key
        eligible = self.roster[board, side, agent or DEVICES[device]]
        games = sorted({i[:2] for i, t in eligible.items() if t == team}, key=lambda m: (self.starts[m], m))
        split = len(games) - max(1, len(games) // 3) - shift
        if split < 2:
            return None
        before = set(games[:split]) - {exclude}
        cut = self.starts[games[split]]
        early = []
        later = []
        others = []
        for i, t in eligible.items():
            if t != team:
                if self.dates[i[:-1]] < cut:
                    others.append((i, t))
            elif i[:2] in before:
                early.append((i, t))
            elif i[:2] != exclude:
                later.append((i, t))

        def enough():
            return len(early) >= 30 and len(later) >= 10 and len({i[:2] for i, _ in early}) >= 2

        if not enough():
            return None
        if agent:
            events = defaultdict(list)
            samples = []
            for i, s, x in self.standing[(board, side, device), agent]:
                events[i].append((s, x))
                if i[:2] in before and eligible.get(i) == team:
                    samples.append((None, i, s, x))
        else:
            events = self.uses[board, side, device]
            samples = sorted((self.dates[i[:-1]], i, s, x) for i, _ in early for s, x in events.get(i, ()))
        if not samples:
            return None
        tree = cKDTree([x for *_, x in samples])
        groups = tree.query_ball_tree(tree, radius + EPS)
        winner = max(range(len(groups)), key=lambda j: len({samples[u][1] for u in groups[j]}))
        center = samples[winner][-1]
        hits = {}
        for i, casts in events.items():
            for s, x in casts:
                if math.dist(x, center) <= radius + EPS:
                    hits[i] = min(s, hits.get(i, s))
        middle = median(hits[i] for i, _ in early if i in hits)
        if middle > 40:
            early, later, others = (
                [pair for pair in rows if (self.duration[pair[0]] or -1) >= middle]
                for rows in (early, later, others)
            )
        if not others:
            if agent:
                return {"state": "no other team to compare"}
            raise ValueError

        def tally(rows):
            return sum(i in hits for i, _ in rows), len(rows)

        h, n = tally(early)
        a, later_n = tally(later)
        b, m = tally(others)
        habit = enough() and state(h, n, b, m) == "alive"
        result = {
            "center": center,
            "early": (h, n),
            "later": (a, later_n),
            "others": (b, m),
            "habit": habit,
            "state": state(a, later_n, b, m) if habit else None,
        }
        if exclude or shift or radius != 3:
            return result

        result["p"] = tuple(luck(early, others, hits)) if early else (1.0,) * 3
        if agent:

            def dated(rows):
                days = [str(self.starts[i[:2]].date()) for i, _ in rows]
                return {
                    "hits": tally(rows)[0],
                    "rounds": len(rows),
                    "series": len({i[:2] for i, _ in rows}),
                    "from": min(days, default="None"),
                    "to": max(days, default="None"),
                }

            latest = max(
                (g for t, m in self.games if t == team for g in self.games[t, m]),
                key=lambda g: (self.dates[g], g),
            )
            row = {
                "agent": agent,
                "team": self.names[latest, team].strip(),
                "map": board,
                "side": "attack" if side == "attacker" else "defence",
                "ability": device,
                "at": dict(zip("xy", map(round, center), strict=True)),
                "habit": habit,
                "p": result["p"][2],
                "early": dated(early),
                "later": dated(later),
                "others": dated(others),
            }
            if habit:
                row["events"] = sorted({self.events[i[:2]] for i, _ in early + later})
                row["state"] = result["state"]
                for field, size, move in (("small", 2, 0), ("large", 4, 0), ("earlier", 3, 1)):
                    again = self.evaluate(key, size, move, agent=agent)
                    row[field] = (again["state"] or "not a habit") if again else "too few rounds"
            return row
        if habit:
            result["questions"] = questions.recount(self, early, later, others, hits, events, center)
            result["range"] = interval(h, n, histogram(others, hits))
            top = Counter(i[:2] for i, _ in early if i in hits)

            def holds(**kwargs):
                check = self.evaluate(key, **kwargs)
                return bool(check and check["habit"])

            result["thin"] = any(not holds(exclude=m) for m in top if top[m] == max(top.values()))
            result["steady"] = {}
            for name, r, offset in (
                ("2 m", 2, 0),
                ("3 m", 3, 0),
                ("4 m", 4, 0),
                ("cut one match earlier", 3, 1),
            ):
                check = result if r == 3 and not offset else self.evaluate(key, r, offset)
                result["steady"][name] = (
                    (check["state"] or "not a habit", check["early"], check["later"], check["others"])
                    if check
                    else ("too few rounds",)
                )

            def five(rows):
                people = Counter()
                for pair in rows:
                    people.update(self.people[pair])
                return set(sorted(people, key=lambda p: (-people[p], p))[:5])

            result["changed"] = (
                five(early) != five(later) or len({self.names[i[:-1], team] for i, _ in early + later}) > 1
            )
            result["answers"] = self.answers(key, center) if side == "defender" else {}
        return result

    def stands(self):
        results = {}
        for (board, side, ability), agent in self.standing:
            for team in set(self.roster[board, side, agent].values()):
                row = self.evaluate((team, board, side, ability), agent=agent)
                if row and "p" in row:
                    results[team, board, row["side"], ability] = row
        for side in ("attack", "defence"):
            q = adjust({k: row.pop("p") for k, row in results.items() if k[2] == side})
            for key, value in q.items():
                results[key]["moreThanChance"] = value <= 0.05
        return results

    def cases(self):
        results = {}
        for team, board in self.games:
            for side in ("attacker", "defender"):
                for device in DEVICES:
                    key = team, board, side, device
                    if case := self.evaluate(key):
                        results[key] = case
        for side in ("attacker", "defender"):
            family = {k: v for k, v in results.items() if k[2] == side}
            corrections = [adjust({k: v["p"][j] for k, v in family.items()}) for j in range(3)]
            tried = Counter(k[0] for k in family)
            for k, v in family.items():
                if v["habit"]:
                    v["questions"].update(teamTries=tried[k[0]], tries=len(family))
                v["q"] = tuple(c[k] for c in corrections)
        return results
