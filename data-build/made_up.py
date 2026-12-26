"""A made-up season. No real team, player, map or match is in it.

`Season` writes tables with the same columns as the real ones, so every test goes through the real
loader. `write_season` saves a season with five planted habits under content/made-up/season/.
"""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta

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
