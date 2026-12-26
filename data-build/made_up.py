"""A made-up season. No real team, player, map or match is in it.

`Season` writes tables with the same columns as the real ones, so every test goes through the real
loader. `write_season` saves a season with five planted habits under content/made-up/season/.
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
    },
}  # fmt: skip


def to_game(x: float, y: float) -> tuple[float, float]:
    """Map units back to game units. The opposite of load.to_map."""
    return BOX.max_x - y * 100, BOX.min_y + x * 100


class Season:
    def __init__(self) -> None:
        self.rows: dict[str, list[dict]] = {name: [] for name in SCHEMA}
        self.players: dict[str, list[str]] = {}

    def five(self, team: str) -> list[str]:
        return self.players.setdefault(team, [f"{team} {i}" for i in range(1, 6)])

    def match(
        self, home: str, away: str, day: int, map_name: str = "yard",
        uses: dict[tuple[str, str], Callable[[int], Use]] | None = None,
        defence_rounds: int = 12, live_seconds: Callable[[int], float] = lambda n: 90.0,
        valid: bool = True, broken: tuple[int, ...] = (), low_rate: bool = False,
        agents: dict[str, list[str]] | None = None, names: dict[str, str] | None = None,
        attack_uses: dict[tuple[str, str], Callable[[int], Use]] | None = None,
        series: str | None = None,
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
            {**gkey, "map": map_name, "patch": "0.1", "team1_id": home,
             "team1_name": names.get(home, home), "team2_id": away, "team2_name": names.get(away, away)}
        )  # fmt: skip
        for number in range(1, 2 * defence_rounds + 1):
            defender, attacker = (home, away) if number <= defence_rounds else (away, home)
            n = (number - 1) % defence_rounds
            live = start + timedelta(minutes=2 * number)
            rkey = {**gkey, "round_number": number}
            self.rows["rounds"].append(
                {**rkey, "live_at": live, "ended_at": live + timedelta(seconds=live_seconds(n)),
                 "attacker_id": attacker, "defender_id": defender, "winner_id": defender,
                 "attacker_loadout": 20000, "defender_loadout": 20000,
                 "side_schedule_ok": number not in broken}
            )  # fmt: skip
            for team, side in ((attacker, "attacker"), (defender, "defender")):
                for player, agent in zip(self.five(team), agents.get(team, AGENTS), strict=True):
                    self.rows["player_round"].append(
                        {**rkey, "player_id": player, "team_id": team, "side": side, "agent": agent,
                         "weapon": "vandal", "alive": True}
                    )  # fmt: skip
            for plan, team, side in ((uses, defender, "defender"), (attack_uses, attacker, "attacker")):
                for (who, ability), where in (plan or {}).items():
                    spot = where(n) if who == team else None
                    if spot is not None:
                        lineup = agents.get(team, AGENTS)
                        self.cast(rkey, live, team, side, ability, lineup, low_rate, *spot)
        return sid

    def cast(self, rkey, live, team, side, ability, lineup, low_rate, x, y, second, **more) -> None:
        agent = load.AGENT_OF.get(ability, "sova")
        gx, gy = to_game(x, y)
        row = {
            **rkey, "event_id": f"made-up-use-{len(self.rows['ability_casts']) + 1}",
            "occurred_at": live + timedelta(seconds=second), "round_seconds": float(second),
            "player_id": self.five(team)[lineup.index(agent)], "team_id": team, "agent": agent,
            "ability": ability, "side": side, "in_grid": True, "quality": "ok", "low_rate": low_rate,
            "x": gx, "y": gy, "z": 0.0, "aim_x": 1.0, "aim_y": 0.0,
        }  # fmt: skip
        self.rows["ability_casts"].append({**row, **more})

    def tables(self) -> dict[str, pl.DataFrame]:
        return {
            n: pl.DataFrame(self.rows[n], schema=schema, orient="row").unique(maintain_order=True)
            for n, schema in SCHEMA.items()
        }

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
# rounds ends early, at second 48.
FOLDER = Path(__file__).resolve().parents[1] / "content" / "made-up" / "season"
TEAMS = ["Teapots", "Lanterns", "Kettles", "Mugs", "Anchors", "Acorns"]
MAPS = ["courtyard", "rooftops"]
DEFENCE = 12

# team, map, ability, where, second, hits in each of the five matches, state
PLANTED = [
    ("Teapots", "courtyard", "turret", (30, 25), -8, (8, 7, 8, 7, 8), "alive"),
    ("Lanterns", "courtyard", "trapwire", (88, 30), -12, (7, 8, 7, 7, 0), "dead"),
    ("Kettles", "rooftops", "alarmbot", (45, 70), -5, (7, 7, 6, 8, 3), "unclear"),
    ("Mugs", "rooftops", "spycam", (100, 20), 55, (6, 7, 6, 6, 6), "alive"),
    ("Anchors", "courtyard", "nanoswarm", (62, 66), -3, (6, 6, 7, 7, 1), "dead"),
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


def _schedule() -> list[tuple[int, str, str]]:
    """Five days on which each team plays once, so each pair meets once."""
    ring, out = list(TEAMS), []
    for day in range(len(TEAMS) - 1):
        out += [(day, ring[i], ring[-1 - i]) for i in range(len(TEAMS) // 2)]
        ring = [ring[0], ring[-1], *ring[1:-1]]
    return out


def plan_season(seed: int = 5) -> dict:
    """Every match with each use as [round, team, ability, x, y, second], in map units."""
    rng = random.Random(seed)
    kept = {(p[0], p[1], p[2]): p for p in [*PLANTED, *TRAPS]}
    busy = {m: [p[3] for p in kept.values() if p[1] == m] for m in MAPS}

    def anywhere(map_name: str) -> tuple[float, float]:
        while True:
            x, y = rng.uniform(4, 116), rng.uniform(4, 86)
            if all(math.dist((x, y), spot) > 8 for spot in busy[map_name]):
                return x, y

    matches = []
    for m, map_name in enumerate(MAPS):
        for i, (day, home, away) in enumerate(_schedule()):
            uses = []
            for number in range(1, 2 * DEFENCE + 1):
                defender, attacker = (home, away) if number <= DEFENCE else (away, home)
                n = (number - 1) % DEFENCE
                for ability in DEVICES:
                    p = kept.get((defender, map_name, ability))
                    spot, second = None, rng.randint(-20, 30)
                    if p and n < p[5][day]:
                        spot, second = p[3], p[4]
                    elif not p and (map_name, ability) == CROWDED[:2] and rng.random() < 0.5:
                        spot = CROWDED[2]
                    elif not p and rng.random() < 0.05:
                        spot = next((q[3] for q in PLANTED if q[1:3] == (map_name, ability)), None)
                        second = -4
                    if spot:
                        x, y = (c + rng.uniform(-0.5, 0.5) for c in spot)
                    else:
                        x, y = anywhere(map_name)
                    uses.append([number, defender, ability, round(x, 1), round(y, 1), second])
                    x, y = anywhere(map_name)
                    uses.append([number, attacker, ability, round(x, 1), round(y, 1), rng.randint(5, 40)])
            matches.append({"id": f"made-up-{len(matches) + 1:02}", "day": 10 * m + day + i % 3 / 10,
                            "map": map_name, "home": home, "away": away, "uses": uses})  # fmt: skip
    return {"madeUp": True, "note": "No real team, player, map or match is in this file.",
            "size": {"w": 120, "h": 90}, "defenceRounds": DEFENCE, "agents": AGENTS,
            "useIs": ["round", "team", "ability", "x", "y", "second"],
            "liveSeconds": {"usual": 90, "lastDefenceRound": 48}, "matches": matches}  # fmt: skip


def from_plan(plan: dict) -> Season:
    s = Season()
    short = plan["defenceRounds"] - 1
    long, brief = plan["liveSeconds"]["usual"], plan["liveSeconds"]["lastDefenceRound"]
    for m in plan["matches"]:
        s.match(m["home"], m["away"], m["day"], m["map"], defence_rounds=plan["defenceRounds"],
                live_seconds=lambda n: float(brief if n == short else long), series=m["id"])  # fmt: skip
        rounds = {r["round_number"]: r for r in s.rows["rounds"][-2 * plan["defenceRounds"] :]}
        for number, team, ability, x, y, second in m["uses"]:
            r = rounds[number]
            side = "defender" if r["defender_id"] == team else "attacker"
            key = {k: r[k] for k in load.ROUND}
            s.cast(key, r["live_at"], team, side, ability, plan["agents"], False, x, y, second)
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
    for team, map_name, ability, spot, second, hits, state in PLANTED:
        each = DEFENCE - (second > late)  # a late setup does not count the round that ended early
        answers["habits"].append({
            "team": team, "map": map_name, "ability": ability, "side": "defence", "spot": list(spot),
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
