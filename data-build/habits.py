"""The counting rule. `find_habits(casts, rounds)` says where a team keeps setting up.

The rule is frozen in TEAM.PLAN.md, Task 5, and explained in docs/METHOD.md. If it changes, every case
is recounted before any number is shown.
"""

import unicodedata
from collections import Counter
from dataclasses import dataclass, field

import numpy as np
import polars as pl

import levels
import load
import stats

RADIUS = 3.0
# A use exactly on the edge counts. In binary, 1.8 and 2.4 metres can come out a hair over 3, so we allow
# one millionth of a square metre. The feed is exact to a centimetre, so nothing else can slip in.
EDGE = 1e-6
MIN_MATCHES, MIN_EARLY_ROUNDS, MIN_EARLY_MATCHES, MIN_LATER_ROUNDS = 3, 30, 2, 10
TIMES_OTHERS = 2
LATE_SECOND = 40


class NoOthers(ValueError):
    """No other team gives us a rate to compare with, so nothing may be shown."""


@dataclass(frozen=True)
class Count:
    hits: int
    rounds: int
    series: int
    start: object
    end: object

    def out(self) -> dict:
        return {"hits": self.hits, "rounds": self.rounds, "series": self.series,
                "from": str(self.start), "to": str(self.end)}  # fmt: skip


@dataclass(frozen=True)
class Case:
    """One team, map, side and ability that has enough rounds to test."""

    team_id: str
    team: str
    map: str
    side: str
    ability: str
    agent: str
    x: float
    y: float
    early: Count
    later: Count
    others: Count
    late_second: float | None
    rows: dict = field(repr=False, compare=False)  # private row numbers. Never exported.

    @property
    def key(self) -> tuple[str, str, str, str]:
        return self.team_id, self.map, self.side, self.ability

    @property
    def habit_id(self) -> str:
        return _slug(self.team, self.map, self.side, self.ability)

    @property
    def is_habit(self) -> bool:
        return _enough(self.early, self.later) and self._strong(self.early)

    @property
    def state(self) -> str:
        if self._strong(self.later):
            return "alive"
        return "dead" if 10 * self.later.hits <= self.later.rounds else "unclear"

    def _strong(self, c: Count) -> bool:
        """At least 40%, and at least twice the others. Whole numbers only, so 24 of 60 is exactly 40%."""
        return strong(c.hits, c.rounds, self.others.hits, self.others.rounds)


def strong(hits, rounds, other_hits, other_rounds):
    return 5 * hits >= 2 * rounds and hits * other_rounds >= TIMES_OTHERS * other_hits * rounds


def common(cases):
    """Enough evidence and frequent enough, but short of twice the other teams' rate."""
    return [
        {
            "team": c.team,
            "map": c.map,
            "side": c.side,
            "ability": c.ability,
            "at": {"x": round(c.x), "y": round(c.y)},
            "early": c.early.out(),
            "others": c.others.out(),
            "reason": "less than twice as often",
        }
        for c in cases
        if _enough(c.early, c.later) and 5 * c.early.hits >= 2 * c.early.rounds and not c.is_habit
    ]


def _enough(early: Count, later: Count) -> bool:
    return (
        early.rounds >= MIN_EARLY_ROUNDS
        and early.series >= MIN_EARLY_MATCHES
        and later.rounds >= MIN_LATER_ROUNDS
        and early.hits > 0
    )


class Table:
    """casts and rounds as plain arrays, one number for each team in each round."""

    def __init__(self, casts: pl.DataFrame, rounds: pl.DataFrame, side: str, agent_of=load.AGENT_OF) -> None:
        self.agent_of = agent_of
        # The build runs both sides. good_casts gets each use's side from this same team round.
        self.rounds = rounds.filter(pl.col("side") == side).with_row_index("row")
        self.side = side
        r = self.rounds
        self.team = r["team_id"].to_numpy()
        self.map = r["map"].to_numpy()
        keys = r.select(load.MATCH).rows()
        number = {k: i for i, k in enumerate(sorted(set(keys)))}
        self.match = np.array([number[k] for k in keys], np.int64)
        self.start = r["match_start"].to_physical().to_numpy()
        self.live = r["live_seconds"].to_numpy()
        self.day = r["match_start"].dt.date().to_list()
        self.agents = r["agents"].to_list()
        keyed = casts.filter(pl.col("side") == side).join(
            r.select(*load.ROUND, "team_id", "row"), on=[*load.ROUND, "team_id"], how="inner",
            maintain_order="left",
        )  # fmt: skip
        self.casts = {
            ability: {
                "row": c["row"].to_numpy(), "x": c["x"].to_numpy(), "y": c["y"].to_numpy(),
                "z": c["z"].to_numpy(), "second": c["round_seconds"].to_numpy(),
                "player": c["player_id"].to_numpy(),
            }
            for (ability,), c in keyed.group_by(["ability"], maintain_order=True)
        }  # fmt: skip

    def mark(self, rows: np.ndarray) -> np.ndarray:
        out = np.zeros(len(self.team), bool)
        out[rows] = True
        return out

    def with_agent(self, map_name: str, agent: str) -> np.ndarray:
        return np.flatnonzero(
            (self.map == map_name) & np.array([agent in five for five in self.agents], bool)
        )


def _near(c: dict, x: float, y: float, radius: float) -> np.ndarray:
    return (c["x"] - x) ** 2 + (c["y"] - y) ** 2 <= radius**2 + EDGE


def _hit_rows(t: Table, c: dict, near: np.ndarray, rows: np.ndarray) -> np.ndarray:
    """Which of these rounds have a use in the spot. Each round counts once."""
    return np.unique(c["row"][near & t.mark(rows)[c["row"]]])


def _busiest(c: dict, mine: np.ndarray, radius: float) -> tuple[float, float] | None:
    """The use with the most different rounds around it. Uses come in time order, so ties go to the first."""
    pick = mine[c["row"]]
    x, y = c["x"][pick], c["y"][pick]
    if not len(x):
        return None
    _, local = np.unique(c["row"][pick], return_inverse=True)
    near = (x[:, None] - x[None]) ** 2 + (y[:, None] - y[None]) ** 2 <= radius**2 + EDGE
    rounds = np.zeros((len(x), local.max() + 1), bool)
    for j, r in enumerate(local):
        rounds[:, r] |= near[:, j]
    best = int(rounds.sum(1).argmax())
    return float(x[best]), float(y[best])


def _count(t: Table, hit: np.ndarray, base: np.ndarray) -> Count:
    days = [t.day[i] for i in base]
    matches = len(np.unique(t.match[base]))
    return Count(len(hit), len(base), matches, min(days, default=None), max(days, default=None))


def later_matches(order: list, earlier_cut: int = 0) -> list:
    """The last third of the team's matches with the agent, before dropping short rounds."""
    return order[-(max(1, len(order) // 3) + earlier_cut) :]


def _case(
    t: Table, ability: str, mine: np.ndarray, theirs: np.ndarray, radius: float = RADIUS,
    earlier_cut: int = 0, leave_out: int | None = None,
) -> Case | None:  # fmt: skip
    """`mine` and `theirs` are the rounds on this map where that team fielded the agent."""
    order = sorted({(t.start[i], t.match[i]) for i in mine})
    if len(order) < MIN_MATCHES:
        return None
    later = later_matches(order, earlier_cut)
    if len(later) >= len(order):
        return None
    cut = later[0][0]
    late = np.isin(t.match[mine], [m for _, m in later])
    base = {"early": mine[~late], "later": mine[late], "others": theirs[t.start[theirs] < cut]}
    if leave_out is not None:
        base["early"] = base["early"][t.match[base["early"]] != leave_out]

    c = t.casts.get(ability)
    middle = _busiest(c, t.mark(base["early"]), radius) if c and len(base["early"]) else None
    if middle is None:
        return None
    near = _near(c, *middle, radius)
    # Whether a case has enough rounds to test is decided on every round, before the late rule below.
    if not _enough(*(_count(t, _hit_rows(t, c, near, base[k]), base[k]) for k in ("early", "later"))):
        return None

    # When a habit is set late, only rounds still being played by then could have shown it.
    in_early = near & t.mark(base["early"])[c["row"]]
    first: dict[int, float] = {}
    for row, second in zip(c["row"][in_early].tolist(), c["second"][in_early].tolist(), strict=True):
        first[row] = min(second, first.get(row, float("inf")))
    usual = float(np.median(list(first.values())))
    late_second = usual if usual > LATE_SECOND else None
    if late_second is not None:
        base = {k: rows[t.live[rows] >= late_second] for k, rows in base.items()}

    hits = {k: _hit_rows(t, c, near, rows) for k, rows in base.items()}
    counts = {k: _count(t, hits[k], base[k]) for k in base}
    if not counts["others"].rounds:
        raise NoOthers(f"No other team fielded {t.agent_of[ability]} on this map before the cut")
    last_early = int(base["early"][np.argmax(t.start[base["early"]])])
    return Case(
        t.team[mine[0]], t.rounds["team"][last_early], t.map[mine[0]], t.side, ability,
        t.agent_of[ability], *middle,
        **counts, late_second=late_second, rows={"base": base, "hits": hits, "all": mine, "theirs": theirs},
    )  # fmt: skip


def _cases(
    t: Table, radius: float = RADIUS, earlier_cut: int = 0, no_others: list | None = None
) -> list[Case]:
    """Every testable case. With nobody to compare with it stops, unless `no_others` collects those keys."""
    found = []
    for map_name in sorted(set(t.map)):
        for agent in sorted(set(t.agent_of.values())):
            rows = t.with_agent(map_name, agent)
            for team in sorted(set(t.team[rows])):
                mine, theirs = rows[t.team[rows] == team], rows[t.team[rows] != team]
                for ability in (a for a, who in t.agent_of.items() if who == agent):
                    try:
                        case = _case(t, ability, mine, theirs, radius, earlier_cut)
                    except NoOthers:
                        if no_others is None:
                            raise
                        no_others.append((team, map_name, ability))
                        continue
                    if case:
                        found.append(case)
    return found


def count_cases(casts: pl.DataFrame, rounds: pl.DataFrame, side: str = "defence", **more) -> list[Case]:
    """Every case with enough rounds to test, habit or not."""
    return _cases(Table(casts, rounds, side), **more)


def _thin(t: Table, case: Case) -> bool:
    """Does it stop being a habit without its biggest match? If two tie, either one failing is enough."""
    per = Counter(t.match[case.rows["hits"]["early"]].tolist())
    for match in (m for m, n in per.items() if n == max(per.values())):
        again = _case(t, case.ability, case.rows["all"], case.rows["theirs"], leave_out=match)
        if again is None or not again.is_habit:
            return True
    return False


def _main_five(t: Table, rows: np.ndarray) -> set[str]:
    lists = t.rounds["players"]
    seen = Counter(p for i in rows.tolist() for p in lists[i])
    return {p for p, _ in sorted(seen.items(), key=lambda kv: (-kv[1], kv[0]))[:5]}


def _setter(t: Table, case: Case) -> str:
    """The player who put it there most often."""
    c = t.casts[case.ability]
    hits = np.concatenate([case.rows["hits"][k] for k in ("early", "later")])
    there = _near(c, case.x, case.y, RADIUS) & t.mark(hits)[c["row"]]
    seen = Counter(c["player"][there].tolist())
    return min(seen, key=lambda p: (-seen[p], p))


def roster(t: Table, case: Case) -> dict:
    """Is this still the same team, up to its newest match on any map? Counts only, no names."""
    early, later = (case.rows["base"][k] for k in ("early", "later"))
    team = np.flatnonzero(t.team == case.team_id)
    newest = team[t.start[team] == t.start[team].max()]
    a, b, now = (_main_five(t, rows) for rows in (early, later, newest))
    renamed = len({t.rounds["team_then"][i] for i in np.concatenate([early, later, newest]).tolist()}) > 1
    kept, still = len(a & b), len(b & now)
    stays = _setter(t, case) in now
    known = len(a) == len(b) == len(now) == 5
    same = kept == still == 5 and not renamed
    return {
        "roster": "unknown" if not known else "same-five" if same else "changed",
        "kept": kept, "now": still, "setterStays": stays, "renamed": renamed,
        "oneTeam": known and min(kept, still, len(a & now)) >= 3 and stays and not renamed,
    }  # fmt: skip


def window(second: float) -> str:
    return "buy" if second < 0 else "s0to20" if second < 20 else "s20to40" if second < 40 else "after"


def _patches(values) -> str:
    seen = sorted(set(values), key=lambda p: [int(n) for n in p.split(".")])
    return seen[0] if len(seen) == 1 else f"{seen[0]} to {seen[-1]}"


def _slug(*words: str) -> str:
    """Plain letters only. An id goes in links, and the site takes no accents there."""
    text = unicodedata.normalize("NFKD", " ".join(words)).lower()
    kept = (c if c.isascii() and c.isalnum() else "" if unicodedata.combining(c) else " " for c in text)
    return "-".join("".join(kept).split())


def box_rows(t: Table, case: Case):
    """Pair each public box with its private round and use time before dropping the keys."""
    c, r = t.casts[case.ability], t.rounds
    near = _near(c, case.x, case.y, RADIUS)
    base, hits = case.rows["base"], case.rows["hits"]
    # The use we show for a round: the first one in the spot, or else the first one at all.
    shown: dict[int, int] = {}
    for some in (np.flatnonzero(near), np.arange(len(near))):
        for j in some.tolist():
            shown.setdefault(int(c["row"][j]), j)
    every = np.concatenate([base["early"], base["later"]])
    number = r["round_number"].to_numpy()
    every = every[np.lexsort((number[every], t.match[every], t.start[every]))].tolist()
    label = {m: f"M{i}" for i, m in enumerate(dict.fromkeys(int(t.match[i]) for i in every), 1)}
    early = set(base["early"].tolist())
    hit = set(hits["early"].tolist()) | set(hits["later"].tolist())
    for row in every:
        q, j = r.row(row, named=True), shown.get(row)
        box = {
            "hit": row in hit, "part": "early" if row in early else "later",
            "match": label[int(t.match[row])], "date": str(t.day[row]), "roundNumber": q["round_number"],
            "stood": None if j is None else {"x": round(c["x"][j]), "y": round(c["y"][j])},
            "event": q["event"], "patch": q["patch"], "opponent": q["opponent"], "agent": case.agent,
            "weapon": q["weapons"][q["agents"].index(case.agent)], "comp": q["agents"],
            "window": None if j is None else window(c["second"][j]),
        }  # fmt: skip
        yield box, q, None if j is None else float(c["second"][j])


def _to_habit(t: Table, case: Case, floors: levels.Floors) -> dict:
    c = t.casts[case.ability]
    base, hits = case.rows["base"], case.rows["hits"]
    near = _near(c, case.x, case.y, RADIUS)
    boxes = [box for box, _, _ in box_rows(t, case)]

    places, storeys = set(), Counter()
    in_early = t.mark(base["early"])[c["row"]]
    for j in np.flatnonzero(in_early).tolist():
        level = floors.level(case.map, c["z"][j])
        places.add((int(c["row"][j]), round(c["x"][j]), round(c["y"][j]), level))
        storeys[level] += int(near[j])
    cells = Counter(p[1:] for p in places)
    times = Counter(b["window"] for b in boxes if b["hit"] and b["part"] == "early")
    teams = t.team[base["others"]]
    their_hits = [int((t.team[hits["others"]] == team).sum()) for team in sorted(set(teams))]
    their_rounds = [int((teams == team).sum()) for team in sorted(set(teams))]
    early = t.rounds[base["early"].tolist()]
    return {
        "id": case.habit_id,
        "team": case.team, "map": case.map, "side": case.side, "agent": case.agent, "ability": case.ability,
        "patch": _patches(early["patch"]),
        "early": case.early.out(), "later": case.later.out(),
        "spot": load.circle(case.x, case.y, RADIUS), "spotLevel": storeys.most_common(1)[0][0],
        "cells": [{"x": x, "y": y, "level": v, "count": n} for (x, y, v), n in sorted(cells.items())],
        "others": case.others.out(),
        "range": list(stats.shrink_range(case.early.hits, case.early.rounds, their_hits, their_rounds)),
        "boxes": boxes,
        "timing": {w: times[w] for w in ("buy", "s0to20", "s20to40", "after")},
        "state": case.state, "thin": _thin(t, case), "quality": "1hz" if early["low_rate"].any() else "5hz",
        "roster": roster(t, case)["roster"], "byEye": {"confirmed": 0, "watched": 0},
    }  # fmt: skip


def find_habits(
    casts: pl.DataFrame, rounds: pl.DataFrame, side: str = "defence", floors: levels.Floors | None = None
) -> list[dict]:
    """Every habit, in the exact shape of `Habit` in contracts/src/types.ts."""
    t = Table(casts, rounds, side)
    out = [_to_habit(t, c, floors or levels.Floors({})) for c in _cases(t) if c.is_habit]
    if len({h["id"] for h in out}) != len(out):
        raise ValueError("Two habits share an id")
    return out


def owners(casts: pl.DataFrame, rounds: pl.DataFrame, side: str = "defence") -> dict[str, str]:
    """The team id behind each habit. A name can change or be shared, so nothing is looked up by name."""
    return {c.habit_id: c.team_id for c in count_cases(casts, rounds, side) if c.is_habit}


def early_only(habit: dict) -> dict:
    """`HabitEarly`: what a coach may see before the reveal. Nothing from the later matches.

    `roster` compares early with later matches, so it is held back as "unknown".
    """
    kept = {k: v for k, v in habit.items() if k not in ("later", "state", "boxes")}
    return {**kept, "roster": "unknown", "boxes": [b for b in habit["boxes"] if b["part"] == "early"]}


def steadiness(casts: pl.DataFrame, rounds: pl.DataFrame, side: str = "defence") -> dict[tuple, dict]:
    """Each habit counted again with a smaller and larger spot, and with the cut one match earlier."""
    return recount(Table(casts, rounds, side))


def recount(t: Table) -> dict[tuple, dict]:
    tries = {"2 m": (2.0, 0), "3 m": (3.0, 0), "4 m": (4.0, 0), "cut one match earlier": (3.0, 1)}
    alone: dict[str, list] = {name: [] for name in tries}
    found = {name: {c.key: c for c in _cases(t, *how, alone[name])} for name, how in tries.items()}

    def line(name: str, key: tuple) -> dict:
        c = found[name].get(key)
        if c is None:
            team, map_name, _, ability = key
            nobody = (team, map_name, ability) in alone[name]
            return {"state": "no other team to compare" if nobody else "too few rounds"}
        pairs = {k: [getattr(c, k).hits, getattr(c, k).rounds] for k in ("early", "later", "others")}
        state = c.state if c.is_habit else "not a habit"
        # A new radius can change the usual setup time and which later rounds lasted long enough.
        row = {"state": state, **pairs}
        if name in ("2 m", "4 m") and state != found["3 m"][key].state and c.later.rounds:
            row["laterCount"] = c.later.out()
        return row

    keys = [k for k, c in found["3 m"].items() if c.is_habit]
    return {k: {name: line(name, k) for name in tries} for k in keys}


def luck_units(casts: pl.DataFrame, rounds: pl.DataFrame, side: str = "defence") -> list[dict]:
    """For each tested case: hits and tries by round, by team in each match, and by match."""
    t = Table(casts, rounds, side)
    return units_for(t, _cases(t))


def units_for(t: Table, cases: list[Case]) -> list[dict]:
    out = []
    for c in cases:
        sets = {}
        for kind, rows in (("tried", c.rows["base"]), ("hit", c.rows["hits"])):
            for part in ("early", "others"):
                sets[kind, part] = set(zip(t.match[rows[part]], t.team[rows[part]], strict=True))
        mine = (len(sets["hit", "early"]), len(sets["tried", "early"]))
        out.append({
            "habit": c.is_habit,
            "round": (c.early.hits, c.early.rounds, c.others.hits, c.others.rounds),
            "team in each match": (*mine, len(sets["hit", "others"]), len(sets["tried", "others"])),
            "match": (*mine, *(len({m for m, _ in sets[k, "others"]}) for k in ("hit", "tried"))),
        })  # fmt: skip
    return out


def passes(units, unit):
    p = stats.luck(*np.array([u[unit] for u in units]).T) if units else []
    return stats.beats_luck(p)


def luck_check(units: list[dict], *, by_unit=None) -> dict[str, int]:
    """How many habits beat luck, after correcting for every case we tested."""
    habit = np.array([u["habit"] for u in units], bool)
    out = {}
    for unit in ("round", "team in each match", "match"):
        passed = passes(units, unit) & habit
        if by_unit is not None:
            by_unit[unit] = passed.tolist()
        out[unit] = int(passed.sum())
    return out
