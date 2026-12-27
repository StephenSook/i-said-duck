"""Independent census over normalized season tables."""

import math
from collections import Counter, defaultdict
from functools import lru_cache
from statistics import median

from scipy.spatial import cKDTree
from scipy.special import bdtrc, betaincinv, stdtr

DEVICES = dict.fromkeys(("turret", "alarmbot", "nanoswarm"), "killjoy") | dict.fromkeys(
    ("spycam", "trapwire", "cyber-cage"), "cypher"
)
SMOKES = {"sky-smoke", "dark-cover", "nebula", "toxic-screen"}


def game(r):
    return r["series_id"], r["session"], r["game_id"]


def rid(r):
    return (*game(r), r["round_number"])


def point(r):
    return r["y"] / 100 + 40, 70 - r["x"] / 100


def state(h, n, b, m):
    if h * 10 <= n:
        return "dead"
    return "alive" if 5 * h >= 2 * n and h * m >= 2 * b * n else "unclear"


@lru_cache(maxsize=8192)
def interval(h, n, b, m):
    p = (b + 0.5) / (m + 1)
    return tuple(float(betaincinv(h + 10 * p, n - h + 10 * (1 - p), q)) for q in (0.05, 0.95))


def adjust(values):
    order = sorted(values, key=values.get, reverse=True)
    ceiling = 1.0
    result = {}
    for rank, key in enumerate(order):
        ceiling = min(ceiling, values[key] * len(order) / (len(order) - rank))
        result[key] = ceiling
    return result


def luck(early, others, hits):
    h = sum(i in hits for i, _ in early)
    p = sum(i in hits for i, _ in others) / len(others)
    yield float(bdtrc(h - 1, len(early), p)) if h else 1.0
    # Sandwich variance of the difference of proportions, grouped two ways.
    for paired in (False, True):
        scores = Counter()
        for rows, rate, sign in ((early, h / len(early), 1), (others, p, -1)):
            for i, t in rows:
                scores[i[:-1] if paired else (i[:-1], t)] += sign * ((i in hits) - rate) / len(rows)
        g = len(scores)
        variance = sum(x * x for x in scores.values()) * g / max(g - 1, 1)
        delta = h / len(early) - p
        yield float(stdtr(g - 1, -delta / math.sqrt(variance))) if variance else float(delta <= 0)


class Season:
    def __init__(self, tables):
        self.omitted = Counter()
        starts = {(s["series_id"], s["session"]): s["started_at"] for s in tables["series"] if s["valid"]}
        maps = {}
        self.dates = {}
        for row in tables["maps"]:
            k = game(row)
            if k[:2] in starts:
                maps[k] = row["map"]
                self.dates[k] = starts[k[:2]]
            else:
                self.omitted["invalid"] += 1
        self.rounds = {}
        self.duration = {}
        for r in tables["rounds"]:
            if game(r) not in maps:
                continue
            if not r["side_schedule_ok"]:
                self.omitted["schedule"] += 1
                continue
            i = rid(r)
            self.rounds[i] = r
            self.duration[i] = (r["ended_at"] - r["live_at"]).total_seconds()
        if not self.rounds:
            raise ValueError
        self.roster = defaultdict(dict)
        self.people = defaultdict(Counter)
        self.players = {}
        self.games = defaultdict(set)
        for r in tables["player_round"]:
            i, t = rid(r), r["team_id"]
            if i not in self.rounds:
                continue
            self.games[t, maps[game(r)]].add(game(r))
            self.players[i, r["player_id"]] = r
            self.people[i, t][r["player_id"]] += 1
            self.roster[maps[game(r)], r["side"], r["agent"]][i] = t
        self.uses = defaultdict(lambda: defaultdict(list))
        self.attack = defaultdict(list)
        for r in tables["ability_casts"]:
            i = rid(r)
            if i not in self.rounds:
                self.omitted["outside"] += 1
                continue
            if r.get("reverted"):
                self.omitted["reverted"] += 1
                continue
            if r["quality"] != "ok" or None in (r["x"], r["y"]):
                self.omitted["position"] += 1
                continue
            s = r["round_seconds"]
            if s > self.duration[i]:
                self.omitted["outside"] += 1
                continue
            if (
                r["side"] == "attacker"
                and 0 < s < (self.rounds[i].get("plant_seconds") or math.inf)
                and r["ability"] not in SMOKES
            ):
                self.attack[i].append(r)
            self.uses[maps[game(r)], r["side"], r["ability"]][i].append((s, point(r)))
        self.weapons = self.weapon_counts(tables.get("positions", []))

    def weapon_counts(self, positions):
        tracks = defaultdict(dict)
        for r in positions:
            if r.get("alive", True) and 0 <= r["round_seconds"] <= 40:
                tracks[rid(r), r["player_id"]][r["round_seconds"]] = point(r)
            elif not r.get("alive", True):
                self.omitted["dead"] += 1
        counts = Counter()
        for (i, p), r in self.players.items():
            w = (r["weapon"] or "").lower()
            if w not in ("operator", "odin"):
                continue
            prev = self.players.get(((*i[:-1], i[-1] - 1), p), {})
            kept = prev.get("alive") and (prev.get("weapon") or "").lower() == w
            track = tracks[i, p]
            gaps = [math.dist(track[a], track[a + 20]) for a in (0, 20) if a in track and a + 20 in track]
            moved = "moved" if any(d > 5 for d in gaps) else "still" if len(gaps) == 2 else "unknown"
            counts[w, "kept" if kept else "bought", moved] += 1
            for square in {(math.floor(x), math.floor(y)) for x, y in track.values()}:
                counts[w, square] += 1
        return counts

    def answers(self, key, center):
        _, board, _, device = key
        found = defaultdict(set)
        teams = defaultdict(set)
        pool = {
            i
            for i, events in self.uses[board, "defender", device].items()
            if any(math.dist(x, center) <= 3 for _, x in events)
        }
        for i in pool:
            for r in self.attack[i]:
                x, y = point(r)
                dx, dy = center[0] - x, center[1] - y
                d = math.hypot(dx, dy)
                a, b = r["aim_y"] or 0, -(r["aim_x"] or 0)
                if d <= 6 or (
                    d <= 25
                    and math.hypot(a, b) > 0
                    and dx * a + dy * b >= math.cos(math.pi / 6) * d * math.hypot(a, b)
                ):
                    k = r["agent"], r["ability"]
                    found[k].add(i)
                    teams[k].add(r["team_id"])
        return {
            k: (len(ids), len(pool.intersection(self.roster[board, "attacker", k[0]])), len(teams[k]))
            for k, ids in found.items()
            if len(ids) >= 3 and len({i[:-1] for i in ids}) >= 2
        }

    def evaluate(self, key, radius=3, shift=0, exclude=None):
        team, board, side, device = key
        games = sorted(self.games[team, board], key=lambda g: (self.dates[g], g))
        split = len(games) - max(1, len(games) // 3) - shift
        if split < 2:
            return None
        before = set(games[:split]) - {exclude}
        cut = self.dates[games[split]]
        eligible = self.roster[board, side, DEVICES[device]]
        early = []
        later = []
        others = []
        for i, t in eligible.items():
            if t != team:
                if self.dates[i[:-1]] < cut:
                    others.append((i, t))
            elif i[:-1] in before:
                early.append((i, t))
            elif i[:-1] != exclude:
                later.append((i, t))

        def enough():
            return len(early) >= 30 and len(later) >= 10 and len({i[:-1] for i, _ in early}) >= 2

        if not enough():
            return None
        if not others:
            raise ValueError
        events = self.uses[board, side, device]
        samples = sorted((self.dates[i[:-1]], i, s, x) for i, _ in early for s, x in events.get(i, ()))
        if not samples:
            return None
        tree = cKDTree([x for *_, x in samples])
        groups = tree.query_ball_tree(tree, radius)
        winner = max(range(len(groups)), key=lambda j: len({samples[u][1] for u in groups[j]}))
        center = samples[winner][-1]
        hits = {}
        for i, casts in events.items():
            for s, x in casts:
                if math.dist(x, center) <= radius:
                    hits[i] = min(s, hits.get(i, s))
        middle = median(hits[i] for i, _ in early if i in hits)
        if middle > 40:
            early, later, others = (
                [pair for pair in rows if self.duration[pair[0]] >= middle] for rows in (early, later, others)
            )
            if not others:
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
        result["range"] = interval(h, n, b, m)
        result["p"] = tuple(luck(early, others, hits)) if early else (1.0,) * 3
        if habit:
            most = Counter(i[:-1] for i, _ in early if i in hits).most_common(1)[0][0]

            def holds(**kwargs):
                check = self.evaluate(key, **kwargs)
                return bool(check and check["habit"])

            result["steady"] = (holds(exclude=most), holds(radius=2), holds(radius=4), holds(shift=1))
            result["thin"] = not result["steady"][0]

            def five(rows):
                people = Counter()
                for pair in rows:
                    people.update(self.people[pair])
                return {p for p, _ in people.most_common(5)}

            result["changed"] = five(early) != five(later)
            result["answers"] = self.answers(key, center) if side == "defender" else {}
        return result

    def cases(self):
        results = {}
        for team, board in self.games:
            for side in ("attacker", "defender"):
                for device in DEVICES:
                    key = team, board, side, device
                    if case := self.evaluate(key):
                        results[key] = case
        corrections = [adjust({k: v["p"][j] for k, v in results.items()}) for j in range(3)]
        for k, v in results.items():
            v["q"] = tuple(c[k] for c in corrections)
        return results
