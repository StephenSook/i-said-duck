"""Real rounds, frozen at a fixed second, and pairs of rounds that look alike.

A round is refused unless both teams meet the gear threshold, nobody has died and all ten were seen
in the last 2 seconds. Only our five attackers leave. An enemy leaves only if somebody marked them as
known in mark_known.py. The build never approves a pair by itself.

The freeze is at second 8, 10 or 12, the same in both rounds of a pair. Those three were fixed before any
pair was looked at. Players' answers never pick a round.

`python scenes.py` reads `examples.json` in the private folder and writes candidate pairs there, with
spare habits, the reasons rounds were refused, and one page for a person to mark and choose.
"""

import json
import secrets
import sys
from collections import Counter
from collections.abc import Iterable
from functools import cache, cached_property
from hashlib import blake2b

import numpy as np
import polars as pl
from scipy.optimize import linear_sum_assignment

import build_all
import fit
import habits
import levels
import load
import mark_known
import review

FREEZE = 10
FREEZES = (8, 10, 12)
FULL_MONEY = 17_500  # five players, about 3,500 each
SEEN_WITHIN = 2.0
ENTRY_REACH = 6.0  # metres from the middle of the spot
ENTRY_FIRST, ENTRY_LAST = 3, 30  # seconds after the freeze
PAIRS = 6
ALIKE = 15.0  # metres. Line-ups further apart than this are not shown as a pair.
CLOSE, CLOSE_WORST = 5.0, 10.0  # metres. "Close" is this on average, and this for the worst seat.
ROUTE_FROM = 2  # the route is compared from this second to the freeze
NEVER = 1e6

ROLE_OF = {
    agent: role
    for role, agents in {
        "duelist": ("iso", "jett", "neon", "phoenix", "raze", "reyna", "waylay", "yoru"),
        "initiator": ("breach", "fade", "gekko", "kay/o", "skye", "sova", "tejo"),
        "controller": ("astra", "brimstone", "clove", "harbor", "omen", "viper"),
        "sentinel": ("chamber", "cypher", "deadlock", "killjoy", "sage", "veto", "vyse"),
    }.items()
    for agent in agents
}  # an agent who is not here only matches itself

Key = tuple[str, int, str, int]


class Refused(ValueError):
    """This round may not be shown, and why."""


def gaps(a: list[tuple[float, float]], b: list[tuple[float, float]]) -> np.ndarray:
    """Metres from each player of one line-up to each player of the other."""
    p, q = np.array(a, float), np.array(b, float)
    return np.hypot(p[:, None, 0] - q[None, :, 0], p[:, None, 1] - q[None, :, 1])


def apart(a: list[tuple[float, float]], b: list[tuple[float, float]]) -> float:
    """Metres between two line-ups on average, after matching each player with the best partner."""
    far = gaps(a, b)
    return float(far[linear_sum_assignment(far)].mean())


def partners(a: list[dict], b: list[dict], by: str = "place") -> list[int] | None:
    """Who in `b` takes the seat of each player in `a`, so that the seats stand closest together.

    `by` can demand the same "role" or the same "agent" in each seat. None if that cannot be done.
    """
    far = gaps(_places(a), _places(b))
    if by != "place":
        name = {"role": lambda p: ROLE_OF.get(p["agent"], p["agent"]), "agent": lambda p: p["agent"]}[by]
        far = np.where([[name(p) == name(q) for q in b] for p in a], far, NEVER)
    rows, seats = linear_sum_assignment(far)
    return None if far[rows, seats].max() >= NEVER else seats.tolist()


def _places(players: list[dict]) -> list[tuple[float, float]]:
    return [(p["x"], p["y"]) for p in players]


def middle(habit: dict) -> tuple[float, float]:
    return tuple(float(np.mean([p[c] for p in habit["spot"]])) for c in "xy")


class Scenes:
    def __init__(
        self, casts: pl.DataFrame, rounds: pl.DataFrame, positions: pl.DataFrame, kills: pl.DataFrame,
        known: dict[str, list[str]], salt: bytes, ground: levels.Ground | None = None,
    ) -> None:  # fmt: skip
        self.casts, self.rounds, self.known, self.salt = casts, rounds, known, salt
        self.ground = ground
        self.sides = {(*r[:4], r[4]): r[5:] for r in rounds.select(
            *load.ROUND, "side", "map", "team_id", "loadout", "their_loadout", "live_seconds", "low_rate",
            "agents", "players").iter_rows()}  # fmt: skip
        self.first_death = {
            r[:4]: r[4] for r in kills.group_by(load.ROUND).agg(pl.col("round_seconds").min()).iter_rows()
        }
        until = max(FREEZES) + ENTRY_LAST + 1
        near = positions.filter(pl.col("round_seconds").is_between(0, until)).sort(
            *load.ROUND, "round_seconds"
        )
        self.track = [near[c].to_numpy() for c in ("round_seconds", "player_id", "x", "y")]
        spans = (
            near.with_row_index("row")
            .group_by(load.ROUND)
            .agg(pl.col("row").min().alias("first"), pl.col("row").max().alias("last"))
        )
        self.paths = {r[:4]: slice(r[4], r[5] + 1) for r in spans.iter_rows()}
        self._tens: dict = {}
        self._usual: dict = {}
        self.starts = {r[:2]: r[2] for r in rounds.select(*load.MATCH, "match_start").unique().rows()}

    def scene_id(self, key: Key, freeze: int = FREEZE) -> str:
        """The same every time on this Mac, and no use to anyone without the private salt."""
        text = json.dumps([*key, freeze]).encode()
        return "round-" + blake2b(text, key=self.salt, digest_size=5).hexdigest()

    def round_end(self, key: Key, freeze: int, entry: int) -> int:
        """When the drawing stops: 9 to 12 seconds after the entry.

        A phone gets the end of the round before the reveal, and never the entry. So the gap differs from
        round to round, and only the private salt can tell it.
        """
        text = json.dumps(["round end", *key, freeze]).encode()
        return entry + 9 + blake2b(text, key=self.salt, digest_size=8).digest()[0] % 4

    def _seen(self, key: Key, second: float) -> dict[str, tuple[float, float, float]]:
        """Where each player was last seen by this second."""
        at, who, x, y = (c[self.paths.get(key, slice(0))] for c in self.track)
        n = int(np.searchsorted(at, second, side="right"))
        return {
            p: (float(t), float(a), float(b))
            for t, p, a, b in zip(at[:n], who[:n], x[:n], y[:n], strict=True)
        }

    def faults(self, key: Key, freeze: int) -> list[str]:
        """Every reason not to show this round, in the order the filters run."""
        attack, defence = self.sides.get((*key, "attack")), self.sides.get((*key, "defence"))
        if not attack or not defence:
            return ["this round was dropped from the counts"]
        _, _, loadout, theirs, live_seconds, *_ = attack
        seen = self._seen(key, freeze)
        late = [freeze - seen.get(p, (-99.0,))[0] > SEEN_WITHIN for p in [*attack[-1], *defence[-1]]]
        found = {
            "one team had little money": min(loadout or 0, theirs or 0) < FULL_MONEY,
            "someone died before the freeze": self.first_death.get(key, 1e9) <= freeze,
            "the round was over before the freeze": live_seconds <= freeze,
            "someone was not seen in the last 2 seconds": any(late),
            "the line-up is not five against five": len(late) != 10,
        }
        return [why for why, true in found.items() if true]

    def ten(self, key: Key, freeze: int = FREEZE) -> list[dict]:
        """All ten players at the freeze, enemies too. Private: never write this anywhere public."""
        if freeze not in FREEZES:
            raise ValueError(f"The freeze is one of {FREEZES}, fixed in advance.")
        if (key, freeze) not in self._tens:
            self._tens[key, freeze] = self.faults(key, freeze) or self._ten(key, freeze)
        found = self._tens[key, freeze]
        if isinstance(found[0], str):
            raise Refused(found[0])
        return found

    def _ten(self, key: Key, freeze: int) -> list[dict]:
        attack, defence = self.sides[(*key, "attack")], self.sides[(*key, "defence")]
        seen, out = self._seen(key, freeze), []
        for ours, side in ((True, attack), (False, defence)):
            for agent, player in zip(side[-2], side[-1], strict=True):
                at, x, y = seen[player]
                level, sure = self.ground.at(attack[0], x, y) if self.ground else (0, True)
                out.append({"player_id": player, "agent": agent, "ours": ours, "x": x, "y": y, "level": level,
                            "sure": sure, "ageSeconds": round(freeze - at)})  # fmt: skip
        return out

    def build(self, key: Key, freeze: int = FREEZE, order: list[int] | None = None) -> dict:
        """The exact shape of `PublicScene`. `order` says which attacker takes seat 1, 2 and so on."""
        scene_id = self.scene_id(key, freeze)
        marked = set(self.known.get(scene_id, ()))
        ten = self.ten(key, freeze)
        five = [p for p in ten if p["ours"]]
        shown = [five[i] for i in order] if order else five
        shown += [p for p in ten if not p["ours"] and p["player_id"] in marked]
        players = [
            {"seat": i if p["ours"] else None, "agent": p["agent"], "ours": p["ours"], "x": round(p["x"]),
             "y": round(p["y"]), "level": p["level"], "ageSeconds": p["ageSeconds"]}
            for i, p in enumerate(shown, 1)
        ]  # fmt: skip
        map_name, low_rate = self.sides[(*key, "attack")][0], self.sides[(*key, "attack")][5]
        return {
            "schema": 1, "madeUp": False, "id": scene_id, "map": map_name, "side": "attack",
            "freezeSecond": freeze, "quality": "1hz" if low_rate else "5hz", "floor": "footsteps",
            "players": players,
        }  # fmt: skip

    def five(self, key: Key, freeze: int = FREEZE) -> list[dict]:
        return [p for p in self.ten(key, freeze) if p["ours"]]

    def usable(self, keys: Iterable[Key], freeze: int = FREEZE) -> dict[Key, list[dict]]:
        out = {}
        for key in keys:
            try:
                out[key] = self.five(key, freeze)
            except Refused:
                continue
        return out

    def similar(self, key: Key, among: Iterable[Key], freeze: int = FREEZE) -> list[tuple[float, Key]]:
        """Usable rounds of the same map in other matches, nearest first."""
        mine, map_name = _places(self.five(key, freeze)), self.sides[(*key, "attack")][0]
        others = [k for k in among if k[:2] != key[:2] and self.sides[(*k, "attack")][0] == map_name]
        return sorted((apart(mine, _places(five)), k) for k, five in self.usable(others, freeze).items())

    def _route(self, key: Key, freeze: int) -> dict[str, np.ndarray]:
        """Where each attacker was every second up to the freeze. Empty where nobody had seen them."""
        seen = [self._seen(key, s) for s in range(ROUTE_FROM, freeze + 1)]
        lost = (-99.0, np.nan, np.nan)
        out = {}
        for p in self.five(key, freeze):
            steps = [s.get(p["player_id"], lost) for s in seen]
            fresh = [
                xy if at >= s - SEEN_WITHIN else lost[1:] for s, (at, *xy) in enumerate(steps, ROUTE_FROM)
            ]
            out[p["player_id"]] = np.array(fresh, float)
        return out

    def compare(self, a: Key, b: Key, freeze: int) -> dict:
        """How alike two frozen rounds are, seat by seat, and the seats to use in the second."""
        p, q = self.five(a, freeze), self.five(b, freeze)
        far = gaps(_places(p), _places(q))
        order = partners(p, q)
        seats = far[range(len(p)), order]
        out = {"metresApart": round(float(seats.mean()), 2), "worstSeat": round(float(seats.max()), 2),
               "bySeatNumber": round(float(np.trace(far)) / len(p), 2), "order": order}  # fmt: skip
        for by in ("role", "agent"):
            other = partners(p, q, by)
            out[f"by{by.title()}"] = (
                None if other is None else round(float(far[range(len(p)), other].mean()), 2)
            )
        same = [(p[i]["agent"], q[j]["agent"]) for i, j in enumerate(order)]
        out["sameAgent"] = sum(m == n for m, n in same)
        out["sameRole"] = sum(ROLE_OF.get(m, m) == ROLE_OF.get(n, n) for m, n in same)
        out["sameLevel"] = all(p[i]["level"] == q[j]["level"] for i, j in enumerate(order))
        return out

    def route_apart(self, a: Key, b: Key, freeze: int, order: list[int]) -> float:
        """Metres between the two routes to the freeze, averaged over the seats and the seconds."""
        one, two = self._route(a, freeze), self._route(b, freeze)
        p, q = self.five(a, freeze), self.five(b, freeze)
        steps = [one[p[i]["player_id"]] - two[q[j]["player_id"]] for i, j in enumerate(order)]
        return round(float(np.nanmean(np.hypot(*np.concatenate(steps).T))), 2)

    def entry(self, key: Key, spot: tuple[float, float], freeze: int = FREEZE) -> int | None:
        """Whole seconds from the freeze until an attacker first came near the spot."""
        ours = set(self.sides[(*key, "attack")][-1])
        at, who, x, y = (c[self.paths[key]] for c in self.track)
        near = (at > freeze) & ((x - spot[0]) ** 2 + (y - spot[1]) ** 2 <= ENTRY_REACH**2)
        times = [float(at[i]) for i in np.flatnonzero(near) if who[i] in ours]
        return round(min(times) - freeze) if times else None

    def usual_entry(self, map_name: str, spot: tuple[float, float], freeze: int, before) -> int | None:
        """The middle arrival time in usable matches before both the target match and the later cut."""
        cache_key = map_name, spot, freeze, before
        if cache_key not in self._usual:
            rows = self.rounds.filter(
                pl.col("map") == map_name, pl.col("side") == "attack", pl.col("match_start") < before
            )
            keys = self.usable(rows.select(load.ROUND).rows(), freeze)
            times = [self.entry(key, spot, freeze) for key in keys]
            times = [t for t in times if t is not None and ENTRY_FIRST <= t <= ENTRY_LAST]
            self._usual[cache_key] = round(float(np.median(times))) if times else None
        return self._usual[cache_key]

    @cached_property
    def owner(self) -> dict[str, str]:
        return habits.owners(self.casts, self.rounds)

    def _theirs(self, habit: dict) -> tuple[list[Key], dict[Key, float]]:
        """The rounds this team defended with the agent, and when the device was set in the spot."""
        x, y = middle(habit)
        theirs = self.rounds.filter(
            (pl.col("team_id") == self.owner[habit["id"]]) & (pl.col("map") == habit["map"])
            & (pl.col("side") == "defence") & pl.col("agents").list.contains(habit["agent"])
        )  # fmt: skip
        used = self.casts.filter(
            (pl.col("ability") == habit["ability"]) & (pl.col("side") == "defence")
            & ((pl.col("x") - x) ** 2 + (pl.col("y") - y) ** 2 <= habits.RADIUS**2 + habits.EDGE)
        ).join(theirs, on=[*load.ROUND, "team_id"], how="semi")  # fmt: skip
        first = used.group_by(load.ROUND).agg(pl.col("round_seconds").min())
        return theirs.select(load.ROUND).rows(), {r[:4]: r[4] for r in first.iter_rows()}

    def pool(self, habit: dict, freeze: int) -> dict[str, dict]:
        """Rounds against this team that we may show: with the device set by the freeze, and without it."""
        spot = middle(habit)
        keys, first = self._theirs(habit)
        order = sorted({(self.starts[k[:2]], k[:2]) for k in keys})
        if not order:
            return {"set": {}, "without": {}}
        cut = habits.later_matches(order)[0][0]
        entries = {}
        for key in self.usable(keys, freeze):
            seen = self.entry(key, spot, freeze)
            if seen is not None and ENTRY_FIRST <= seen <= ENTRY_LAST:
                entries[key] = (seen, "seen")
            elif seen is None:
                usual = self.usual_entry(habit["map"], spot, freeze, min(cut, self.starts[key[:2]]))
                if usual is not None:
                    entries[key] = (usual, "usual")
        return {
            "set": {k: e for k, e in entries.items() if first.get(k, 1e9) <= freeze},
            "without": {k: e for k, e in entries.items() if k not in first},
        }

    def funnel(self, habit: dict, freeze: int) -> dict:
        """How many rounds each filter costs, one after the other, and each one alone."""
        keys, first = self._theirs(habit)
        every = [self.faults(key, freeze) for key in keys]
        pool = self.pool(habit, freeze)
        ok = [key for key, why in zip(keys, every, strict=True) if not why]
        return {
            "rounds": len(keys), "matches": len({k[:2] for k in keys}),
            **Counter(why[0] for why in every if why), "usable": len(ok),
            "usable with the device set": sum(first.get(k, 1e9) <= freeze for k in ok),
            "usable without it": sum(k not in first for k in ok),
            "left with an entry time": {part: len(p) for part, p in pool.items()},
            "alone": dict(Counter(one for why in every for one in why)),
        }  # fmt: skip

    def every_pair(self, habit: dict, flip: bool, freeze: int, same_match: bool = False) -> list[dict]:
        """Each two rounds of the pool with how alike they are, nearest first. With `flip`, the device was
        set in the first round and not in the second."""
        pool = self.pool(habit, freeze)
        first, second = pool["set"], pool["without" if flip else "set"]
        out = [
            {"freeze": freeze, "a": a, "b": b, **self.compare(a, b, freeze), "entries": (first[a], second[b])}
            for a in first for b in second
            if (a[:2] == b[:2]) == same_match and (flip or a < b)
        ]  # fmt: skip
        return sorted(out, key=_nearest)

    def candidates(self, habit: dict, flip: bool, freezes: Iterable[int] = FREEZES) -> list[dict]:
        """Pairs of rounds against this team for a person to look at. A round is used once in the list."""
        taken, out = set(), []
        for p in sorted((p for f in freezes for p in self.every_pair(habit, flip, f)), key=_nearest):
            if p["metresApart"] > ALIKE or len(out) == PAIRS:
                break
            if not {p["a"], p["b"]} & taken:
                taken |= {p["a"], p["b"]}
                out.append(self._pair(habit, p, flip))
        return out

    def _pair(self, habit: dict, p: dict, flip: bool) -> dict:
        what = (
            f"We recorded {habit['ability']} use near the spot only in the first round."
            if flip
            else f"We recorded {habit['ability']} use near the spot in both rounds."
        )
        freeze = p["freeze"]
        # Players read this before they draw, so it may not say what was set or when someone went in.
        shown = (
            f"Both rounds stop at second {freeze} in different matches. Attacker positions differ by "
            f"about {p['metresApart']:.1f} metres on average and {p['worstSeat']:.1f} at most. "
            f"Each team had at least {FULL_MONEY:,} in gear. All ten were alive and seen within 2 seconds."
        )
        said = {
            "seen": f"we first saw an attacker within {ENTRY_REACH:g} metres {{}} seconds after the freeze",
            "usual": (
                f"no attacker seen within {ENTRY_REACH:g} metres, "
                "so we estimated {} seconds from earlier matches"
            ),
        }
        first, second = (said[how].format(at) for at, how in p["entries"])
        why = f"{shown} {what} In the first round {first}. In the second round {second}."
        both = ((p["a"], p["b"], None), (p["b"], p["a"], p["order"]))
        rounds = []
        for i, (key, twin, order) in enumerate(both):
            entry, how = p["entries"][i]
            record = {
                "schema": 1, "scene": self.build(key, freeze, order), "habitId": habit["id"],
                "spot": habit["spot"], "spotLevel": habit["spotLevel"],
                "similarId": self.scene_id(twin, freeze), "entryAt": entry,
                "roundEndsAt": self.round_end(key, freeze, entry),
                "pickedBecause": shown + (" Entry time estimated." if how == "usual" else ""),
                "approvedBy": None, "approvedAt": None, "use": "room",
            }  # fmt: skip
            private = {"round": list(key), "entry": how, "deviceSet": not (flip and i),
                       **self.for_marking(habit, key, freeze, order)}  # fmt: skip
            rounds.append({"record": record, "private": private})
        return {
            "status": "NOT APPROVED", "kind": "flip" if flip else "similar", "freeze": freeze,
            "close": p["metresApart"] <= CLOSE and p["worstSeat"] <= CLOSE_WORST,
            **{k: v for k, v in p.items() if k not in ("a", "b", "freeze", "order", "entries")},
            "routeApart": self.route_apart(p["a"], p["b"], freeze, p["order"]), "why": why, "rounds": rounds,
        }  # fmt: skip

    def for_marking(self, habit: dict, key: Key, freeze: int, order: list[int] | None) -> dict:
        """What a person needs to judge which enemies were known. Private: it has all ten players."""
        ten, route = self.ten(key, freeze), self._route(key, freeze)
        ours, enemies = [p for p in ten if p["ours"]], [p for p in ten if not p["ours"]]
        ours = [ours[i] for i in order] if order else ours
        near = gaps(_places(enemies), _places(ours)).min(1)
        known = self.known.get(self.scene_id(key, freeze))
        r = self.rounds.filter(
            *(pl.col(c) == v for c, v in zip(load.ROUND, key, strict=True)), pl.col("side") == "defence"
        ).row(0, named=True)
        used = self.casts.filter(
            *(pl.col(c) == v for c, v in zip(load.ROUND, key, strict=True)),
            pl.col("player_id").is_in([p["player_id"] for p in enemies]), pl.col("round_seconds") <= freeze,
        )  # fmt: skip
        did = {p["player_id"]: [] for p in enemies}
        for who, ability, second in used.select("player_id", "ability", "round_seconds").iter_rows():
            did[who].append([ability, round(second)])
        day, number, opponent = r["match_start"].date(), r["round_number"], r["opponent"]
        part = [b["part"] for b in habit["boxes"]
                if (b["date"], b["roundNumber"], b["opponent"]) == (str(day), number, opponent)]  # fmt: skip
        return {
            "part": part[0] if part else None, "date": str(day), "number": number, "opponent": opponent,
            "patch": r["patch"], "levelsSure": all(p["sure"] for p in ten),
            "marked": known and [i for i, p in enumerate(enemies, 1) if p["player_id"] in known],
            "attackers": [
                {"agent": p["agent"], "x": round(p["x"], 1), "y": round(p["y"], 1), "level": p["level"],
                 "route": [[round(a, 1), round(b, 1)] for a, b in route[p["player_id"]].tolist() if a == a]}
                for p in ours
            ],
            "enemies": [
                {"player": p["player_id"], "agent": p["agent"], "x": round(p["x"], 1), "y": round(p["y"], 1),
                 "level": p["level"], "nearest": round(float(m)), "used": did[p["player_id"]]}
                for p, m in zip(enemies, near, strict=True)
            ],
        }  # fmt: skip

    def tried(self, habit: dict, flip: bool) -> list[dict]:
        """Every way of matching we tried, with how many pairs it gives and its best distances."""
        out = []
        for freeze in FREEZES:
            pairs = self.every_pair(habit, flip, freeze)
            for p in pairs:
                p["byRoute"] = self.route_apart(p["a"], p["b"], freeze, p["order"])
            inside = self.every_pair(habit, flip, freeze, same_match=True)
            ways = {
                "seat number as shown before": [p["bySeatNumber"] for p in pairs],
                "best partner by place": [p["metresApart"] for p in pairs],
                "worst seat": [p["worstSeat"] for p in pairs],
                "same role in each seat": [p["byRole"] for p in pairs if p["byRole"] is not None],
                "same agent in each seat": [p["byAgent"] for p in pairs if p["byAgent"] is not None],
                "same route to the freeze": [p["byRoute"] for p in pairs],
                "same match, never offered": [p["metresApart"] for p in inside],
            }
            for way, metres in ways.items():
                out.append({
                    "freeze": freeze, "way": way, "pairs": len(metres),
                    "within15": sum(m <= ALIKE for m in metres), "within5": sum(m <= CLOSE for m in metres),
                    "best": sorted(metres)[:3],
                    "middle": round(float(np.median(metres)), 1) if metres else None,
                })  # fmt: skip
        return out


def _nearest(p: dict) -> tuple:
    return p["metresApart"], abs(p["freeze"] - FREEZE), p["a"], p["b"]


def _first_look(group: dict) -> tuple:
    """A close pair, on a habit that holds every way we count it and does not rest on one match, comes first.
    Among those, the ones where we know every floor, then the closest."""
    if not group["title"].startswith("Start here"):
        return (True,)
    sure = all(r["private"]["levelsSure"] for p in group["pairs"] for r in p["rounds"])
    return False, not sure, min(p["metresApart"] for p in group["pairs"])


def _salt() -> bytes:
    path = load.out_dir() / "scene_salt.bin"
    if not path.exists():
        path.write_bytes(secrets.token_bytes(32))
    return path.read_bytes()


@cache
def everything() -> tuple[Scenes, levels.Floors]:
    casts, rounds, _ = load.load()
    floors = levels.read(load.out_dir())
    kills = pl.read_parquet(load.data_dir() / "kills.parquet")
    until = max(FREEZES) + ENTRY_LAST + 1
    positions = load.positions().filter(pl.col("round_seconds").is_between(0, until)).collect()
    ground = levels.Ground(casts, floors)
    known = mark_known.read(load.out_dir())
    return Scenes(casts, rounds, positions, kills, known, _salt(), ground), floors


def build_scene(round_id: str, freeze: int = FREEZE) -> dict:
    """`round_id` is series/session/game/round. It is private, and it is not in the answer."""
    series, session, game, number = round_id.split("/")
    return everything()[0].build((series, int(session), game, int(number)), freeze)


def spares(found: list[dict], checks: list[dict]) -> tuple[list[dict], list[dict]]:
    """Habits to fall back on, strongest first: (still alive, gone).

    Only devices put down close to the player, only the same team early and later, never an unclear one.
    A team with a live and a gone habit on one map comes first in the second list, with both.
    """
    same = {c["habitId"] for c in checks if c["roster"]["oneTeam"]}
    mine = [h for h in found if h["ability"] in load.CLOSE_PLACED and h["id"] in same]
    mine.sort(key=lambda h: -h["range"][0])
    alive, dead = ([h for h in mine if h["state"] == s] for s in ("alive", "dead"))
    here = {(h["team"], h["map"]) for h in dead}
    both = [h for h in alive if (h["team"], h["map"]) in here]
    teams = {(h["team"], h["map"]) for h in both}
    first = sorted(
        both + [h for h in dead if (h["team"], h["map"]) in teams], key=lambda h: (h["team"], h["map"])
    )
    return [h for h in alive if h not in both], first + [h for h in dead if h not in first]


def main() -> int:
    out = load.out_dir()
    path = out / "examples.json"
    if not path.exists():
        print('No examples.json. It is a list like [{"id": "a habit id", "flip": false}].')
        return 1
    sc, floors = everything()
    found = habits.find_habits(sc.casts, sc.rounds, floors=floors)
    found, _ = fit.with_model_ranges(found, sc.casts, sc.rounds, out)
    checks = build_all.checks(sc.casts, sc.rounds, "defence", found)
    by_id = {h["id"]: h for h in found}
    folder = out / "candidates"
    folder.mkdir(exist_ok=True)
    groups, why = [], {}

    def look(habit: dict, title: str, flips: tuple, only_close: bool, most: int) -> int:
        kinds = [[p for p in sc.candidates(habit, f) if p["close"] or not only_close][:most] for f in flips]
        pairs = mark_known.with_approvals([p for some in kinds for p in some], out)
        why[habit["id"]] = {
            "funnel": {f: sc.funnel(habit, f) for f in FREEZES},
            "similar": sc.tried(habit, False), "flip": sc.tried(habit, True),
        }  # fmt: skip
        if pairs:
            steady = next(c["sameAnswerEachWay"] for c in checks if c["habitId"] == habit["id"])
            file = f"{title.split()[0].strip(',').lower()}-{len(groups) + 1}.json"
            best = steady and not habit["thin"] and any(p["close"] for p in pairs)
            title = f"Start here. {title}" if best else title
            groups.append({"title": title, "habit": habit, "steady": steady, "pairs": pairs, "file": file})
        return len(pairs)

    both = (False, True)
    for i, example in enumerate(json.loads(path.read_text()), 1):
        n = look(
            by_id[example["id"]], f"Example {i}", both if example.get("flip") else (False,), False, PAIRS
        )
        print(f"example {i}: {n} pairs")
    alive, dead = spares(found, checks)
    mains = {g["habit"]["id"] for g in groups}
    n = [look(h, "Spare, still set", both, True, 2) for h in alive if h["id"] not in mains]
    print(f"spares still alive: {sum(map(bool, n))} of {len(n)} habits have a close pair, {sum(n)} pairs")
    n = [look(h, "Spare, gone", both, False, 2) for h in dead if h["id"] not in mains]
    print(f"spares gone, and their partners: {len(n)} habits, {sum(n)} pairs")

    for g in groups:
        (folder / g["file"]).write_text(json.dumps(g["pairs"], indent=1))
    for old in {f.name for f in folder.glob("*-*.json")} - {g["file"] for g in groups}:
        (folder / old).unlink()  # a list from an earlier run
    groups.sort(key=_first_look)
    (folder / "why.json").write_text(json.dumps(why, indent=1))
    (folder / "review.html").write_text(review.page(groups, out / "floors"))
    status = [p["status"] for g in groups for p in g["pairs"]]
    person, agent = (status.count(mark_known.WHO[by]) for by in ("us", "agent"))
    print(f"{len(status)} pairs in review.html, {person} approved by a person, {agent} by an AI agent")
    return 0


if __name__ == "__main__":
    sys.exit(main())
