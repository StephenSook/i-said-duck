"""A made-up season. No real team, player, map or match is in it.

`Season` writes tables with the same columns as the real ones, so every test goes through the real
loader. `write_season` saves the planted habits under content/made-up/season/.
made_up_page.py turns that season into the files the habit page reads.
"""

import json
import math
import random
import sys
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path

import polars as pl

import load

BOX = load.Bounds(min_x=-2000.0, min_y=-4000.0, max_x=7000.0, max_y=8000.0)  # 120 m wide, 90 m tall
AGENTS = ["killjoy", "cypher", "sova", "omen", "jett"]
FIRST_DAY = datetime(2031, 3, 1, 18, tzinfo=UTC)

# (where x, where y, second of the live round), or None for a round without the device
Use = tuple[float, float, float] | None

SCHEMA = {
    "series": {
        "series_id": pl.String, "session": pl.Int32, "event": pl.String, "valid": pl.Boolean,
        "low_rate": pl.Boolean, "started_at": pl.Datetime("us", "UTC"),
    },
    "maps": {
        "series_id": pl.String, "session": pl.Int32, "game_id": pl.String, "map": pl.String,
        "patch": pl.String, "team1_id": pl.String,
        "team1_name": pl.String, "team2_id": pl.String, "team2_name": pl.String,
    },
    "rounds": {
        "series_id": pl.String, "session": pl.Int32, "game_id": pl.String, "round_number": pl.Int32,
        "live_at": pl.Datetime("us", "UTC"), "ended_at": pl.Datetime("us", "UTC"),
        "attacker_id": pl.String, "defender_id": pl.String, "winner_id": pl.String,
        "attacker_loadout": pl.Int32, "defender_loadout": pl.Int32, "side_schedule_ok": pl.Boolean,
    },
    "player_round": {
        "series_id": pl.String, "session": pl.Int32, "game_id": pl.String, "round_number": pl.Int32,
        "player_id": pl.String, "team_id": pl.String, "side": pl.String, "agent": pl.String,
        "weapon": pl.String, "alive": pl.Boolean,
    },
    "ability_casts": {
        "series_id": pl.String, "session": pl.Int32, "game_id": pl.String, "round_number": pl.Int32,
        "event_id": pl.String, "occurred_at": pl.Datetime("us", "UTC"), "round_seconds": pl.Float64,
        "player_id": pl.String, "team_id": pl.String, "agent": pl.String, "ability": pl.String,
        "side": pl.String, "in_grid": pl.Boolean, "quality": pl.String, "low_rate": pl.Boolean,
        "x": pl.Float64, "y": pl.Float64, "z": pl.Float64, "aim_x": pl.Float64, "aim_y": pl.Float64,
        "aim_z": pl.Float64,
    },
    "damage": {
        "series_id": pl.String, "attacker": pl.String, "source": pl.String, "kind": pl.String,
        "at": pl.String, "vx": pl.Float64, "vy": pl.Float64,
    },
}  # fmt: skip


def to_game(x: float, y: float) -> tuple[float, float]:
    """Map units back to game units. The opposite of load.to_map."""
    return BOX.max_x - y * 100, BOX.min_y + x * 100


class Season:
    def __init__(self) -> None:
        self.rows: dict[str, list[dict]] = {name: [] for name in SCHEMA}
        self.players: dict[str, list[str]] = {}
        self.walks: list[tuple] = []  # where somebody stood, one row for each second we keep

    def five(self, team: str) -> list[str]:
        return self.players.setdefault(team, [f"{team} {i}" for i in range(1, 6)])

    def match(
        self, home: str, away: str, day: int, map_name: str = "yard",
        uses: dict[tuple[str, str], Callable[[int], Use]] | None = None,
        defence_rounds: int = 12, live_seconds: Callable[[int], float] = lambda n: 90.0,
        valid: bool = True, broken: tuple[int, ...] = (), low_rate: bool = False,
        agents: dict[str, list[str]] | None = None, names: dict[str, str] | None = None,
        attack_uses: dict[tuple[str, str], Callable[[int], Use]] | None = None,
        series: str | None = None, patch: str = "0.1", weapon: Callable[[int], str] = lambda n: "vandal",
        attackers_win: tuple[int, ...] = (),
    ) -> str:  # fmt: skip
        """One match of one map. `home` defends first. `uses[team, ability](n)` says where the device
        went in that team's n-th defence round, counted from 0."""
        sid = series or f"made-up-{len(self.rows['maps']) + 1:03}"
        key = {"series_id": sid, "session": 1}
        gkey = {**key, "game_id": f"{sid}-g{len(self.rows['maps']) + 1}"}
        start = FIRST_DAY + timedelta(days=day)
        names, agents = names or {}, agents or {}
        self.rows["series"].append({**key, "event": "Made-up Cup", "valid": valid, "low_rate": low_rate,
                                    "started_at": start})  # fmt: skip
        self.rows["maps"].append(
            {**gkey, "map": map_name, "patch": patch, "team1_id": home,
             "team1_name": names.get(home, home), "team2_id": away, "team2_name": names.get(away, away)}
        )  # fmt: skip
        for number in range(1, 2 * defence_rounds + 1):
            defender, attacker = (home, away) if number <= defence_rounds else (away, home)
            n = (number - 1) % defence_rounds
            live = start + timedelta(minutes=2 * number)
            rkey = {**gkey, "round_number": number}
            self.rows["rounds"].append(
                {**rkey, "live_at": live, "ended_at": live + timedelta(seconds=live_seconds(n)),
                 "attacker_id": attacker, "defender_id": defender,
                 "winner_id": attacker if number in attackers_win else defender,
                 "attacker_loadout": 20000, "defender_loadout": 20000,
                 "side_schedule_ok": number not in broken}
            )  # fmt: skip
            for team, side in ((attacker, "attacker"), (defender, "defender")):
                for player, agent in zip(self.five(team), agents.get(team, AGENTS), strict=True):
                    self.rows["player_round"].append(
                        {**rkey, "player_id": player, "team_id": team, "side": side, "agent": agent,
                         "weapon": weapon(n), "alive": True}
                    )  # fmt: skip
            for plan, team, side in ((uses, defender, "defender"), (attack_uses, attacker, "attacker")):
                for (who, ability), where in (plan or {}).items():
                    spot = where(n) if who == team else None
                    if spot is not None:
                        lineup = agents.get(team, AGENTS)
                        self.cast(rkey, live, team, side, ability, lineup, low_rate, *spot)
        return sid

    def cast(
        self, rkey, live, team, side, ability, lineup, low_rate, x, y, second, agent=None, **more
    ) -> None:  # fmt: skip
        agent = agent or load.AGENT_OF.get(ability, "sova")
        gx, gy = to_game(x, y)
        row = {
            **rkey, "event_id": f"made-up-use-{len(self.rows['ability_casts']) + 1}",
            "occurred_at": live + timedelta(seconds=second), "round_seconds": float(second),
            "player_id": self.five(team)[lineup.index(agent)], "team_id": team, "agent": agent,
            "ability": ability, "side": side, "in_grid": True, "quality": "ok", "low_rate": low_rate,
            "x": gx, "y": gy, "z": 0.0, "aim_x": 1.0, "aim_y": 0.0, "aim_z": 0.0,
        }  # fmt: skip
        self.rows["ability_casts"].append({**row, **more})

    def tables(self) -> dict[str, pl.DataFrame]:
        return {
            n: pl.DataFrame(self.rows[n], schema=schema, orient="row").unique(maintain_order=True)
            for n, schema in SCHEMA.items()
        }

    def hold(self, rkey, team: str, map_name: str, weapon: str, agent: str, lived: bool,
             walk: list) -> None:  # fmt: skip
        """One player has the big weapon this round. `walk` is where they stood at 0, 10, 20, 30 and 40."""
        for p in reversed(self.rows["player_round"]):
            if p["team_id"] == team and p["agent"] == agent and all(p[k] == rkey[k] for k in load.ROUND):
                p.update(weapon=weapon, alive=lived)
                self.walks += [(*(rkey[k] for k in load.ROUND), p["player_id"], 10 * i, map_name, x, y)
                               for i, (x, y) in enumerate(walk)]  # fmt: skip
                return
        raise ValueError(f"{team} have no {agent} in that round")

    def positions(self) -> pl.DataFrame:
        names = [*load.ROUND, "player_id", "second", "map", "x", "y"]
        whole = [pl.col(c).cast(pl.Int32) for c in ("session", "round_number", "second")]
        return pl.DataFrame(self.walks, schema=names, orient="row").with_columns(whole)

    def example_walks(self, casts: pl.DataFrame, starts: dict[tuple, set[tuple[int, str]]]) -> pl.DataFrame:
        """Script the made-up line-ups in the same position table as the big weapon walks."""
        maps = read_maps()
        walks = Season()
        walks.walks = self.walks.copy()
        recorded = {r[:6] for r in self.walks}
        uses = {}
        fields = [*load.ROUND, "player_id", "round_seconds", "x", "y", "ability"]
        for row in casts.select(fields).iter_rows():
            uses.setdefault(row[:5], []).append(row[5:])
        for r in self.walks:
            uses.setdefault(r[:5], []).append((r[5], r[7], r[8], "walk"))
        # Five paths on each side. Centre a walk on the agent's nearest use in these ten seconds.
        lanes = {
            "attacker": [(18, 76), (37, 66), (55, 72), (76, 83), (104, 76)],
            "defender": [(21, 17), (39, 27), (58, 23), (86, 22), (99, 13)],
        }
        for p in self.rows["player_round"]:
            key = tuple(p[k] for k in load.ROUND)
            if key not in starts:
                continue
            who = (*key, p["player_id"])
            i = self.players[p["team_id"]].index(p["player_id"])
            board = next(m["map"] for m in self.rows["maps"] if m["game_id"] == p["game_id"])
            for start, ability in sorted(starts[key]):
                near = [a for a in uses.get(who, []) if start <= a[0] <= start + 10]
                at, (x, y) = start, lanes[p["side"]][i]
                dx, dy = [(1, 0), (0, -1), (-1, 0), (0, 1), (1, -1)][i]
                path = [a for a in near if a[3] == "walk"]
                if path:
                    at, x, y, _ = path[0]
                    if len(path) == 2:
                        dx, dy = (path[1][1] - x) / 10, (path[1][2] - y) / 10
                elif near:
                    at, x, y, _ = min(near, key=lambda a: (a[3] != ability, abs(a[0] - start - 2)))
                for second in range(start, start + 11):
                    if (*who, second) in recorded:
                        continue
                    a, b = round(x), round(y)
                    direction = 1 if second > at else -1
                    for step in range(1, int(abs(second - at)) + 1):
                        u, v = round(x + dx * direction * step), round(y + dy * direction * step)
                        if not (2 <= u <= 118 and 2 <= v <= 88) or in_wall(u, v, maps[board]["walls"]):
                            break
                        a, b = u, v
                    walks.walks.append((*who, second, board, a, b))
                    recorded.add((*who, second))
        return walks.positions().with_columns(round_seconds=pl.col("second").cast(pl.Float64))

    def loaded(self) -> tuple[pl.DataFrame, pl.DataFrame]:
        """casts and rounds, through the real loader."""
        t = self.tables()
        rounds, _ = load.team_rounds(t)
        maps = {m["map"] for m in self.rows["maps"]}
        casts, _ = load.good_casts(t, rounds, dict.fromkeys(maps, BOX))
        return casts, rounds


def always(x: float, y: float, second: float = -5.0) -> Callable[[int], Use]:
    return lambda n: (x, y, second)


def first(count: int, x: float, y: float, second: float = -5.0) -> Callable[[int], Use]:
    """The device goes to this spot in the first `count` defence rounds of the match."""
    return lambda n: (x, y, second) if n < count else None


# The saved season. Six invented teams meet once on each of two invented maps, so every team has five
# matches on a map: four early ones and one later one, with 12 defence rounds in each. The last of those
# rounds ends early, at second 48. The floors in maps.json are drawn by hand.
CONTENT = Path(__file__).resolve().parents[1] / "content" / "made-up"
FOLDER = CONTENT / "season"
TEAMS = ["Teapots", "Lanterns", "Kettles", "Mugs", "Anchors", "Acorns"]
MAPS = ["courtyard", "rooftops"]
# Only the lineup is available for this later match. It adds no rounds to the saved counts.
LATER_LINEUP = {
    "team_id": "Lanterns",
    "map": "courtyard",
    "match_start": FIRST_DAY + timedelta(days=5),
    "event": "Made-up Cup",
    "agents": ["killjoy", "sage", "sova", "omen", "jett"],
}
DEFENCE = 12
ATTACKERS_WIN = [
    n for half in (0, DEFENCE) for n in (half + 2, half + 4, half + 5, half + 8, half + 10, half + 11)
]

# team, map, ability, where, second, hits in each of the five matches, state
PLANTED = [
    ("Teapots", "courtyard", "turret", (30, 25), -8, (8, 7, 8, 7, 8), "alive"),
    ("Lanterns", "courtyard", "trapwire", (88, 30), -12, (7, 8, 7, 7, 0), "dead"),
    ("Kettles", "rooftops", "alarmbot", (45, 70), -5, (7, 7, 6, 8, 3), "unclear"),
    ("Mugs", "rooftops", "spycam", (100, 20), 55, (6, 7, 6, 6, 6), "alive"),
    ("Anchors", "courtyard", "nanoswarm", (62, 66), 6, (6, 6, 7, 7, 1), "dead"),
]
ATTACK = [
    ("Teapots", "courtyard", "cyber-cage", (84, 30), 22, (5, 6, 5, 6, 5), "alive"),
    ("Teapots", "courtyard", "nanoswarm", (92, 30), 40, (6, 5, 6, 6, 6), "alive"),
    ("Teapots", "courtyard", "trapwire", (15, 78), 8, (6, 7, 6, 2, 0), "dead"),
    ("Teapots", "rooftops", "trapwire", (49, 70), 26, (7, 5, 7, 5, 7), "alive"),
    ("Kettles", "courtyard", "nanoswarm", (34, 25), 28, (5, 4, 6, 5, 5), "alive"),
    ("Kettles", "rooftops", "cyber-cage", (20, 40), 31, (4, 6, 4, 7, 6), "alive"),
]
# Cases that look like habits and are not. The first team keeps to its spot, but so does everyone else.
# The second stays under 40%. The third only starts in its last match.
CROWDED = ("rooftops", "turret", (20, 40))
TRAPS = [
    ("Acorns", "rooftops", "turret", (20, 40), -6, (7, 7, 7, 7, 7), "everyone does it"),
    ("Acorns", "courtyard", "spycam", (105, 75), -6, (4, 5, 4, 5, 4), "too rare"),
    ("Mugs", "courtyard", "alarmbot", (15, 78), -6, (0, 0, 0, 0, 11), "only in the last match"),
]
DEVICES = ("turret", "alarmbot", "nanoswarm", "trapwire", "spycam", "cyber-cage")

# Who plays something other than AGENTS, on which map and from which of the five days on. The first line
# that fits counts.
LINEUPS = [
    ("Teapots", "courtyard", 3, ["killjoy", "cypher", "fade", "omen", "jett"]),
    ("Lanterns", "rooftops", 0, ["killjoy", "cypher", "sova", "omen", "chamber"]),
    ("Kettles", "courtyard", 4, ["killjoy", "cypher", "sova", "omen", "vyse"]),
    ("Kettles", "courtyard", 0, ["killjoy", "cypher", "sova", "deadlock", "jett"]),
    ("Kettles", "rooftops", 2, ["killjoy", "cypher", "sova", "viper", "jett"]),
    ("Mugs", "courtyard", 0, ["killjoy", "cypher", "sova", "deadlock", "jett"]),
    ("Mugs", "rooftops", 3, ["killjoy", "cypher", "raze", "omen", "jett"]),
    ("Anchors", "courtyard", 2, ["killjoy", "cypher", "fade", "viper", "raze"]),
    ("Acorns", "courtyard", 0, ["killjoy", "cypher", "sova", "omen", "chamber"]),
    ("Acorns", "rooftops", 0, ["killjoy", "cypher", "sova", "omen", "chamber"]),
]
# Devices only those line-ups have. The Acorns never use theirs, and nobody ever uses the rest of the
# deadlock and vyse devices, so the season holds every kind of empty answer.
RARE = {("Lanterns", "chamber"): "trademark", ("Mugs", "deadlock"): "barrier-mesh",
        ("Kettles", "vyse"): "razorvine"}  # fmt: skip

# What attackers do about a planted device in the rounds where it is set: map, device, then ability,
# agent, from where, second, how often. Nothing is planned against the nanoswarm.
ANSWERED = {
    ("courtyard", "turret"): [
        ("recon-bolt", "sova", (47, 32), 9, 0.5),
        ("paranoia", "omen", (43, 26), 24, 0.35),
        ("paint-shells", "raze", (11, 33), 14, 0.9),
    ],
    ("courtyard", "trapwire"): [
        ("recon-bolt", "sova", (74, 34), 7, 0.45),
        ("shock-bolt", "sova", (106, 34), 26, 0.3),
    ],
    ("rooftops", "alarmbot"): [
        ("paranoia", "omen", (54, 57), 17, 0.4),
        ("recon-bolt", "sova", (54, 75), 11, 0.4),
    ],
    ("rooftops", "spycam"): [
        ("snake-bite", "viper", (112, 28), 62, 0.7),
        ("paranoia", "omen", (92, 29), 58, 0.35),
    ],
}

# Who holds the big weapons: team, map, side, weapon, main agent, the other agent, how often, then the
# walks they pick from, one place for each of the seconds 0, 10, 20, 30 and 40.
STAY, PUSH, FALL = "stay", "push", "fall back"
HOLDERS = [
    ("Mugs", "rooftops", "defence", "operator", "jett", "omen", 0.62, {
        STAY: [(56, 30)] * 5,
        PUSH: [(56, 30), (66, 31), (76, 34), (76, 34), (76, 34)],
        FALL: [(56, 30), (56, 30), (56, 30), (42, 28), (26, 30)]}),
    ("Teapots", "courtyard", "defence", "operator", "jett", "omen", 0.5, {
        STAY: [(61, 26)] * 5,
        PUSH: [(61, 26), (70, 32), (72, 44), (72, 44), (72, 44)]}),
    ("Anchors", "courtyard", "defence", "odin", "killjoy", "cypher", 0.4, {
        STAY: [(92, 34)] * 5,
        FALL: [(92, 34), (92, 34), (92, 34), (92, 24), (88, 8)]}),
    ("Kettles", "rooftops", "defence", "odin", "killjoy", "cypher", 0.45, {
        STAY: [(48, 56)] * 5,
        PUSH: [(48, 56), (48, 56), (48, 56), (52, 66), (52, 76)]}),
    ("Lanterns", "courtyard", "attack", "operator", "jett", "omen", 0.4, {
        STAY: [(66, 70)] * 5,
        PUSH: [(66, 70), (70, 60), (70, 50), (70, 50), (70, 50)]}),
]  # fmt: skip
# What everybody else carries in each of a side's 12 rounds.
USUAL = ["classic", "stinger", "vandal", "phantom", "vandal", "vandal", "phantom", "vandal", "bulldog",
         "vandal", "phantom", "vandal"]  # fmt: skip


def _schedule() -> list[tuple[int, str, str]]:
    """Five days on which each team plays once, so each pair meets once."""
    ring, out = list(TEAMS), []
    for day in range(len(TEAMS) - 1):
        out += [(day, ring[i], ring[-1 - i]) for i in range(len(TEAMS) // 2)]
        ring = [ring[0], ring[-1], *ring[1:-1]]
    return out


def _copycat(team: str) -> str:
    """Teams differ, so for each planted habit one other team does a little of the same."""
    return TEAMS[(TEAMS.index(team) + 2) % len(TEAMS)]


def read_maps() -> dict[str, dict]:
    return {m["name"]: m for m in json.loads((CONTENT / "maps.json").read_text())["maps"]}


def in_wall(x: float, y: float, walls: list[list[dict]]) -> bool:
    for wall in walls:
        inside = False
        for a, b in zip(wall, [*wall[1:], wall[0]], strict=True):
            crosses = (a["y"] > y) != (b["y"] > y)
            if crosses and x < (b["x"] - a["x"]) * (y - a["y"]) / (b["y"] - a["y"]) + a["x"]:
                inside = not inside
        if inside:
            return True
    return False


def lineup(team: str, map_name: str, day: int) -> list[str]:
    for who, where, since, five in LINEUPS:
        if (who, where) == (team, map_name) and day >= since:
            return five
    return AGENTS


def _holds(rng: random.Random, map_name: str, day: int, home: str, away: str) -> list[list]:
    """[round, team, weapon, agent, lived, walk] for every round with a big weapon."""
    out = []
    for team, where, side, weapon, main, other, often, walks in HOLDERS:
        if where != map_name or team not in (home, away):
            continue
        first_half = (team == home) == (side == "defence")
        kept = None
        for n in range(2, DEFENCE):  # nobody can pay for one in the first two rounds
            if kept is None and rng.random() > often:
                continue
            agent = kept or (main if rng.random() < 0.8 else other)
            five = lineup(team, map_name, day)
            agent = agent if agent in five else next(a for a in (main, other) if a in five)
            walk = rng.choice([w for name, w in walks.items() for _ in range(3 if name == STAY else 2)])
            lived = rng.random() < 0.45
            dx, dy = rng.uniform(-1.4, 1.4), rng.uniform(-1.4, 1.4)
            path = [[round(x + dx, 1), round(y + dy, 1)] for x, y in walk]
            out.append([n + 1 + (0 if first_half else DEFENCE), team, weapon, agent, lived, path])
            kept = agent if lived else None
    return out


def plan_season(seed: int = 5) -> dict:
    """Every match with each use as [round, team, ability, x, y, second], in map units."""
    rng = random.Random(seed)
    recon = random.Random(seed)  # Adding bolts must not move any devices or walks.
    kept = {(p[0], p[1], p[2]): p for p in [*PLANTED, *TRAPS]}
    busy = {m: [p[3] for p in kept.values() if p[1] == m] for m in MAPS}
    like = {(p[1], p[2]): (p[0], p[3]) for p in PLANTED}
    floors = read_maps()

    used: dict[tuple[str, str], list[tuple[float, float]]] = {}

    def anywhere(map_name: str, ability: str) -> tuple[float, float]:
        """Open floor away from every planted spot. Never exactly 3 m from another use of the same thing:
        the count in metres and the count in game units may round that one distance to different sides."""
        others = used.setdefault((map_name, ability), [])
        while True:
            x, y = round(rng.uniform(4, 116), 1), round(rng.uniform(4, 86), 1)
            around = ((x + dx, y + dy) for dx in (-2, 0, 2) for dy in (-2, 0, 2))
            if (
                not any(in_wall(*place, floors[map_name]["walls"]) for place in around)
                and all(math.dist((x, y), spot) > 8 for spot in busy[map_name])
                and not any(round(10 * (x - a)) ** 2 + round(10 * (y - b)) ** 2 == 900 for a, b in others)
            ):
                others.append((x, y))
                return x, y

    matches = []
    for m, map_name in enumerate(MAPS):
        for i, (day, home, away) in enumerate(_schedule()):
            uses, tried = [], []
            fives = {team: lineup(team, map_name, day) for team in (home, away)}
            for number in range(1, 2 * DEFENCE + 1):
                defender, attacker = (home, away) if number <= DEFENCE else (away, home)
                n = (number - 1) % DEFENCE
                for ability in DEVICES:
                    p = kept.get((defender, map_name, ability))
                    spot, second = None, rng.randint(-20, 30)
                    if p and n < p[5][day]:
                        # An early setup comes a little later in one round of three.
                        spot, second = p[3], 12 if n % 3 == 0 and p[4] < 0 else p[4]
                    elif not p and (map_name, ability) == CROWDED[:2] and rng.random() < 0.5:
                        spot = CROWDED[2]
                    elif not p and (map_name, ability) in like:
                        team, place = like[map_name, ability]
                        if rng.random() < (0.25 if defender == _copycat(team) else 0.01):
                            spot, second = place, -4
                    if spot:
                        x, y = (c + rng.uniform(-0.5, 0.5) for c in spot)
                        for tool, agent, place, when, often in ANSWERED.get((map_name, ability), []):
                            if p and p in PLANTED and agent in fives[attacker] and rng.random() < often:
                                fx, fy = (c + rng.uniform(-1, 1) for c in place)
                                far = math.dist((fx, fy), spot)
                                aim = (round((spot[0] - fx) / far, 2), round((spot[1] - fy) / far, 2))
                                tried.append(
                                    [number, attacker, tool, agent, round(fx, 1), round(fy, 1), when, *aim]
                                )
                    else:
                        x, y = anywhere(map_name, ability)
                    uses.append([number, defender, ability, round(x, 1), round(y, 1), second])
                    x, y = anywhere(map_name, ability)
                    uses.append([number, attacker, ability, round(x, 1), round(y, 1), rng.randint(5, 40)])
                for (team, agent), ability in RARE.items():
                    if team == defender and agent in fives[team]:
                        x, y = anywhere(map_name, ability)
                        uses.append([number, team, ability, round(x, 1), round(y, 1), rng.randint(-20, 30)])
            # A second charge. Append it without drawing from the seed used for the original season.
            for team, board, ability, spot, second, hits, _ in ATTACK:
                if board == map_name and team in fives:
                    last = DEFENCE if team == away else 2 * DEFENCE
                    for number in range(last - hits[day] + 1, last + 1):
                        uses.append([number, team, ability, *spot, second])
            if map_name == "courtyard":
                other_spots = [(18, 23), (47, 25), (61, 24), (72, 30), (97, 18), (47, 53)]
                for team, five in fives.items():
                    if "sova" not in five:
                        continue
                    start = 1 if team == home else DEFENCE + 1
                    count = (5, 6, 6, 5, 5)[day] if team == "Lanterns" else recon.randint(4, 7)
                    for number in sorted(recon.sample(range(start, start + DEFENCE), count)):
                        at = (62, 56) if team == "Lanterns" else recon.choice(other_spots)
                        uses.append([number, team, "recon-bolt", *at, recon.randint(10, 20)])
            matches.append({"id": f"made-up-{len(matches) + 1:02}", "day": 10 * m + day + i % 3 / 10,
                            "map": map_name, "home": home, "away": away, "patch": "0.1" if day < 2 else "0.2",
                            "oncePerSecond": map_name == "rooftops" and day == 1,
                            "lineups": {t: five for t, five in fives.items() if five != AGENTS},
                            "answers": tried, "holds": _holds(rng, map_name, day, home, away),
                            "uses": uses})  # fmt: skip
    return {"madeUp": True, "note": "No real team, player, map or match is in this file.",
            "size": {"w": 120, "h": 90}, "defenceRounds": DEFENCE, "agents": AGENTS,
            "attackersWin": ATTACKERS_WIN,
            "useIs": ["round", "team", "ability", "x", "y", "second"],
            "answerIs": ["round", "team", "ability", "agent", "x", "y", "second", "aim right", "aim down"],
            "holdIs": ["round", "team", "weapon", "agent", "lived", "place at second 0, 10, 20, 30, 40"],
            "weaponInRound": USUAL,
            "liveSeconds": {"usual": 90, "lastDefenceRound": 48}, "matches": matches}  # fmt: skip


def plant_damage(s: Season) -> None:
    """Two throws go 10 and 22 metres. The hurt player stands off to one side."""
    rng = random.Random(72)
    boards = {m["game_id"]: m["map"] for m in s.rows["maps"]}
    for c in s.rows["ability_casts"]:
        if c["ability"] != "nanoswarm":
            continue
        x, y = load.to_map(c["x"], c["y"], BOX)
        angle = rng.uniform(-math.pi, math.pi)
        high = rng.choice([True, False])
        if math.dist((x, y), (62, 66)) < 1:
            angle, high = 0, True
        elif c["side"] == "attacker" and boards[c["game_id"]] == "courtyard":
            angle = math.atan2(30 - y, 88 - x)
            high = math.dist((x, y), (88, 30)) > 16
        dx, dy = math.cos(angle), math.sin(angle)
        c.update(aim_x=-dy, aim_y=dx, aim_z=0.5 if high else -0.5)
        along = 22 if high else 10
        off = rng.uniform(-7, 7)
        vx, vy = to_game(x + along * dx - off * dy, y + along * dy + off * dx)
        if BOX.min_x <= vx <= BOX.max_x and BOX.min_y <= vy <= BOX.max_y:
            s.rows["damage"].append({
                "series_id": c["series_id"], "attacker": c["player_id"], "source": c["ability"],
                "kind": "damaged", "at": (c["occurred_at"] + timedelta(seconds=2)).isoformat(),
                "vx": vx, "vy": vy,
            })  # fmt: skip


def from_plan(plan: dict) -> Season:
    s = Season()
    short = plan["defenceRounds"] - 1
    long, brief = plan["liveSeconds"]["usual"], plan["liveSeconds"]["lastDefenceRound"]
    starts = {name: m["starts"] for name, m in read_maps().items()}
    for m in plan["matches"]:
        s.match(m["home"], m["away"], m["day"], m["map"], defence_rounds=plan["defenceRounds"],
                attackers_win=tuple(plan.get("attackersWin", ())),
                live_seconds=lambda n: float(brief if n == short else long), series=m["id"],
                patch=m["patch"], low_rate=m["oncePerSecond"], agents=m["lineups"],
                weapon=lambda n: plan["weaponInRound"][n])  # fmt: skip
        rounds = {r["round_number"]: r for r in s.rows["rounds"][-2 * plan["defenceRounds"] :]}

        def where(number: int, team: str, rounds=rounds, m=m) -> tuple:
            r = rounds[number]
            side = "defender" if r["defender_id"] == team else "attacker"
            five = m["lineups"].get(team, plan["agents"])
            return {k: r[k] for k in load.ROUND}, r["live_at"], team, side, five

        slow = m["oncePerSecond"]
        for number, team, ability, x, y, second in m["uses"]:
            *who, five = where(number, team)
            s.cast(*who, ability, five, slow, x, y, second)
        for number, team, ability, agent, x, y, second, right, down in m["answers"]:
            *who, five = where(number, team)
            # Right on the map is game y, and down is minus game x.
            s.cast(*who, ability, five, slow, x, y, second, agent=agent, aim_x=-down, aim_y=right)
        for number, team, weapon, agent, lived, walk in m["holds"]:
            key, _, _, side, _ = where(number, team)
            s.hold(key, team, m["map"], weapon, agent, lived, walk)
            them = m["away"] if team == m["home"] else m["home"]
            start = starts[m["map"]]["attack" if side == "defender" else "defence"]
            s.walks += [(*(key[k] for k in load.ROUND), p, 0, m["map"], float(start["x"]), float(start["y"]))
                        for p in s.five(them)]  # fmt: skip
    plant_damage(s)
    return s


def read_season(folder: Path = FOLDER) -> Season:
    return from_plan(json.loads((folder / "season.json").read_text()))


def season_files() -> dict[str, str]:
    plan = plan_season()
    matches = ",\n".join(json.dumps(m, separators=(",", ":")) for m in plan["matches"])
    top = json.dumps(plan | {"matches": []}, indent=1)
    late = 40
    answers = {"madeUp": True, "note": "What was planted in season.json. Hits, then rounds counted.",
               "habits": [], "traps": []}  # fmt: skip
    for side, plans in (("defence", PLANTED), ("attack", ATTACK)):
        for team, map_name, ability, spot, second, hits, state in plans:
            each = DEFENCE - (second > late)  # a late setup does not count the round that ended early
            answers["habits"].append({
                "team": team, "map": map_name, "ability": ability, "side": side, "spot": list(spot),
                "early": [sum(hits[:4]), 4 * each], "later": [hits[4], each], "state": state,
            })  # fmt: skip
    for team, map_name, ability, *_, why in TRAPS:
        answers["traps"].append({"team": team, "map": map_name, "ability": ability, "why": why})
    return {
        "season.json": top.replace('"matches": []', f'"matches": [\n{matches}\n]') + "\n",
        "planted.json": json.dumps(answers, indent=1) + "\n",
    }


def write_season(folder: Path = FOLDER) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for name, text in season_files().items():
        (folder / name).write_text(text)


if __name__ == "__main__":
    write_season()
    sys.exit(0)
