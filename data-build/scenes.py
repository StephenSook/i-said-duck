"""Real rounds, frozen at second 10, and pairs of rounds that look alike.

A round is refused unless both teams have full money, nobody has died yet, and all ten players were seen
in the last 2 seconds. Only our five attackers leave. An enemy leaves only if a person marked them as
known in mark_known.py. No code here can approve a pair: a person does that.

`python scenes.py` reads `examples.json` in the private folder and writes candidate pairs there.
"""

import json
import secrets
import sys
from collections.abc import Iterable
from functools import cache
from hashlib import blake2b

import numpy as np
import polars as pl
from scipy.optimize import linear_sum_assignment

import habits
import levels
import load
import mark_known

FREEZE = 10
FULL_MONEY = 17_500  # five players, about 3,500 each
SEEN_WITHIN = 2.0
ENTRY_REACH = 6.0  # metres from the middle of the spot
ENTRY_FIRST, ENTRY_LAST = 3, 30  # seconds after the freeze
PAIRS = 6
ALIKE = 15.0  # metres. Line-ups further apart than this are not shown as a pair.

Key = tuple[str, int, str, int]


class Refused(ValueError):
    """This round may not be shown, and why."""


def apart(a: list[tuple[float, float]], b: list[tuple[float, float]]) -> float:
    """Metres between two line-ups on average, after matching each player with the best partner."""
    p, q = np.array(a, float), np.array(b, float)
    far = np.hypot(p[:, None, 0] - q[None, :, 0], p[:, None, 1] - q[None, :, 1])
    return float(far[linear_sum_assignment(far)].mean())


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
        until = FREEZE + ENTRY_LAST + 1
        near = positions.filter(pl.col("round_seconds").is_between(0, until)).sort("round_seconds")
        self.paths = near.partition_by(load.ROUND, as_dict=True, maintain_order=True)

    def scene_id(self, key: Key) -> str:
        """The same every time on this Mac, and no use to anyone without the private salt."""
        return "round-" + blake2b(json.dumps(key).encode(), key=self.salt, digest_size=5).hexdigest()

    def ten(self, key: Key) -> list[dict]:
        """All ten players at the freeze, enemies too. Private: never write this anywhere public."""
        attack, defence = self.sides.get((*key, "attack")), self.sides.get((*key, "defence"))
        if not attack or not defence:
            raise Refused("this round was dropped from the counts")
        map_name, _, loadout, theirs, live_seconds, *_ = attack
        if min(loadout or 0, theirs or 0) < FULL_MONEY:
            raise Refused("one team had little money")
        if self.first_death.get(key, 1e9) <= FREEZE:
            raise Refused("someone died before the freeze")
        if live_seconds <= FREEZE:
            raise Refused("the round was over before the freeze")
        last = {}
        path = self.paths.get(key)
        if path is not None:
            rows = path.filter(pl.col("round_seconds") <= FREEZE)
            for player, at, x, y in rows.select("player_id", "round_seconds", "x", "y").iter_rows():
                last[player] = (at, x, y)
        out = []
        for ours, side in ((True, attack), (False, defence)):
            for agent, player in zip(side[-2], side[-1], strict=True):
                at, x, y = last.get(player, (-99.0, 0, 0))
                if FREEZE - at > SEEN_WITHIN:
                    raise Refused("someone was not seen in the last 2 seconds")
                level, sure = self.ground.at(map_name, x, y) if self.ground else (0, True)
                out.append({"player_id": player, "agent": agent, "ours": ours, "x": x, "y": y, "level": level,
                            "sure": sure, "ageSeconds": round(FREEZE - at)})  # fmt: skip
        if len(out) != 10:
            raise Refused("the line-up is not five against five")
        return out

    def build(self, key: Key) -> dict:
        """The exact shape of `PublicScene`."""
        scene_id = self.scene_id(key)
        marked = set(self.known.get(scene_id, ()))
        players = []
        for p in self.ten(key):
            if not p["ours"] and p["player_id"] not in marked:
                continue
            players.append({
                "seat": len(players) + 1 if p["ours"] else None, "agent": p["agent"], "ours": p["ours"],
                "x": round(p["x"]), "y": round(p["y"]), "level": p["level"], "ageSeconds": p["ageSeconds"],
            })  # fmt: skip
        map_name, low_rate = self.sides[(*key, "attack")][0], self.sides[(*key, "attack")][5]
        return {
            "schema": 1, "madeUp": False, "id": scene_id, "map": map_name, "side": "attack",
            "freezeSecond": FREEZE, "quality": "1hz" if low_rate else "5hz", "floor": "footsteps",
            "players": players,
        }  # fmt: skip

    def _five(self, key: Key) -> list[tuple[float, float]]:
        return [(p["x"], p["y"]) for p in self.ten(key) if p["ours"]]

    def usable(self, keys: Iterable[Key]) -> dict[Key, list[tuple[float, float]]]:
        out = {}
        for key in keys:
            try:
                out[key] = self._five(key)
            except Refused:
                continue
        return out

    def similar(self, key: Key, among: Iterable[Key]) -> list[tuple[float, Key]]:
        """Usable rounds of the same map in other matches, nearest first."""
        mine, map_name = self._five(key), self.sides[(*key, "attack")][0]
        others = [k for k in among if k[:2] != key[:2] and self.sides[(*k, "attack")][0] == map_name]
        return sorted((apart(mine, five), k) for k, five in self.usable(others).items())

    def entry(self, key: Key, spot: tuple[float, float]) -> int | None:
        """Whole seconds from the freeze until an attacker first came near the spot."""
        ours = self.sides[(*key, "attack")][-1]
        p = self.paths[key].filter(
            (pl.col("round_seconds") > FREEZE) & pl.col("player_id").is_in(ours)
            & ((pl.col("x") - spot[0]) ** 2 + (pl.col("y") - spot[1]) ** 2 <= ENTRY_REACH**2)
        )  # fmt: skip
        return None if p.is_empty() else round(p["round_seconds"].min() - FREEZE)

    def usual_entry(self, map_name: str, spot: tuple[float, float]) -> int | None:
        """The middle of all the times any team reached this spot on this map, in rounds we may show."""
        rows = self.rounds.filter((pl.col("map") == map_name) & (pl.col("side") == "attack"))
        times = [self.entry(key, spot) for key in self.usable(rows.select(load.ROUND).rows())]
        times = [t for t in times if t is not None and ENTRY_FIRST <= t <= ENTRY_LAST]
        return round(float(np.median(times))) if times else None

    def candidates(self, habit: dict, flip: bool) -> list[dict]:
        """Pairs of rounds against this team for a person to look at. With `flip`, the device was set in
        the first round of a pair and not in the second."""
        spot = tuple(float(np.mean([p[c] for p in habit["spot"]])) for c in "xy")
        theirs = self.rounds.filter(
            (pl.col("team") == habit["team"]) & (pl.col("map") == habit["map"])
            & (pl.col("side") == "defence") & pl.col("agents").list.contains(habit["agent"])
        )  # fmt: skip
        used = self.casts.filter(
            (pl.col("ability") == habit["ability"]) & (pl.col("side") == "defence")
            & ((pl.col("x") - spot[0]) ** 2 + (pl.col("y") - spot[1]) ** 2 <= habits.RADIUS**2)
        ).join(theirs, on=[*load.ROUND, "team_id"], how="semi")  # fmt: skip
        ever = set(used.select(load.ROUND).rows())
        in_time = set(used.filter(pl.col("round_seconds") <= FREEZE).select(load.ROUND).rows())
        usual = self.usual_entry(habit["map"], spot)
        fives, entries = self.usable(theirs.select(load.ROUND).rows()), {}
        for key in list(fives):
            seen = self.entry(key, spot)
            if seen is not None and ENTRY_FIRST <= seen <= ENTRY_LAST:
                entries[key] = (seen, "seen")
            elif seen is None and usual is not None:
                entries[key] = (usual, "usual")
            else:
                del fives[key]
        is_set = sorted(k for k in fives if k in in_time)
        other = sorted(k for k in fives if k not in ever) if flip else is_set
        ranked = sorted(
            (apart(fives[a], fives[b]), a, b)
            for a in is_set for b in other if a[:2] != b[:2] and (flip or a < b)
        )  # fmt: skip
        taken, out = set(), []
        for metres, a, b in ranked:
            if metres > ALIKE:
                break
            if a in taken or b in taken:
                continue
            taken |= {a, b}
            out.append(self._pair(habit, metres, a, b, flip, entries[a], entries[b]))
            if len(out) == PAIRS:
                break
        return out

    def _pair(self, habit, metres, a, b, flip, entry_a, entry_b) -> dict:
        what = (
            f"The {habit['ability']} was set at the spot in the first round and not in the second."
            if flip
            else f"The {habit['ability']} was set at the spot in both rounds."
        )
        # Players read this before they draw, so it may not say what was set or when someone went in.
        shown = (
            f"The five attackers stand {metres:.1f} metres apart on average between the two rounds. The "
            "rounds are from different matches. Both teams had full money, and all ten were alive and seen."
        )
        said = {
            "seen": "someone reached the spot {} seconds after the freeze",
            "usual": "nobody reached the spot, so {} seconds is the usual time over all teams",
        }
        first, second = (said[how].format(at) for at, how in (entry_a, entry_b))
        why = f"{shown} {what} In the first round {first}. In the second round {second}."
        rounds = []
        for key, twin, entry, is_set in ((a, b, entry_a, True), (b, a, entry_b, not flip)):
            record = {
                "schema": 1, "scene": self.build(key), "habitId": habit["id"], "spot": habit["spot"],
                "similarId": self.scene_id(twin), "entryAt": entry[0], "pickedBecause": shown,
                "approvedBy": None, "approvedAt": None, "use": "room",
            }  # fmt: skip
            sure = all(p["sure"] for p in self.ten(key))
            private = {"round": list(key), "deviceSet": is_set, "entry": entry[1], "levelsSure": sure}
            rounds.append({"record": record, "private": private})
        return {
            "status": "NOT APPROVED", "kind": "flip" if flip else "similar",
            "metresApart": round(metres, 2), "why": why, "rounds": rounds,
        }  # fmt: skip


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
    positions = (
        load.positions().filter(pl.col("round_seconds").is_between(0, FREEZE + ENTRY_LAST + 1)).collect()
    )
    ground = levels.Ground(casts, floors)
    known = mark_known.read(load.out_dir())
    return Scenes(casts, rounds, positions, kills, known, _salt(), ground), floors


def build_scene(round_id: str) -> dict:
    """`round_id` is series/session/game/round. It is private, and it is not in the answer."""
    series, session, game, number = round_id.split("/")
    return everything()[0].build((series, int(session), game, int(number)))


def main() -> int:
    out = load.out_dir()
    path = out / "examples.json"
    if not path.exists():
        print('No examples.json. It is a list like [{"id": "a habit id", "flip": false}].')
        return 1
    sc, floors = everything()
    found = {h["id"]: h for h in habits.find_habits(sc.casts, sc.rounds, floors=floors)}
    folder = out / "candidates"
    folder.mkdir(exist_ok=True)
    for i, example in enumerate(json.loads(path.read_text()), 1):
        kinds = [False, True] if example.get("flip") else [False]
        pairs = [p for flip in kinds for p in sc.candidates(found[example["id"]], flip)]
        (folder / f"example-{i}.json").write_text(json.dumps(pairs, indent=1))
        for p in pairs:
            for r in p["rounds"]:
                mark_known.draw(sc, tuple(r["private"]["round"]), r["record"]["spot"], folder)
        kinds = [sum(p["kind"] == k for p in pairs) for k in ("similar", "flip")]
        print(f"example {i}: {kinds[0]} similar pairs, {kinds[1]} flip pairs, none approved")
    return 0


if __name__ == "__main__":
    sys.exit(main())
