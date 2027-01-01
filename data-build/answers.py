"""Nearby attacking ability uses in rounds with a defence setup.

The position is one example. A use may precede the setup and tells us nothing about intent.
"""

import numpy as np
import polars as pl

import habits as rule
import levels
import load

REACH, CLOSE, AIM_DEGREES = 25.0, 6.0, 30.0
MIN_ROUNDS, MIN_MATCHES = 3, 2

# The order they are shown in.
KINDS = {
    "device": tuple(load.AGENT_OF),
    "recon": (
        "recon-bolt", "owl-drone", "haunt", "prowler", "trailblazer", "stealth-drone", "boom-bot",
        "wingman", "thrash", "zero-point",
    ),
    "smoke": ("poison-cloud", "toxic-screen", "cloudburst", "cove", "cascade", "high-tide", "dark-cover",
              "fast-lane", "contingency"),
    "stall": (
        "slow-orb", "barrier-orb", "incendiary", "snake-bite", "hot-hands", "blaze", "mosh-pit", "gravnet",
        "seize", "shock-bolt", "paint-shells", "frag-ment", "special-delivery", "aftershock", "fault-line",
        "undercut", "saturate", "blast-pack", "relay-bolt", "meddle", "chokehold", "showstopper",
        "hunter's-fury", "rolling-thunder", "nightfall", "kill-contract", "convergent-paths", "bassquake",
        "reckoning",
    ),
    "flash": (
        "flashpoint", "curveball", "guiding-light", "blindside", "flash-drive", "leer", "dizzy", "paranoia",
        "storm-surge", "fakeout",
    ),
}  # fmt: skip
KIND_OF = {ability: kind for kind, abilities in KINDS.items() for ability in abilities}


def aimed_at(x, y, aim_x, aim_y, spot: tuple[float, float]) -> np.ndarray:
    """Within reach and pointing at the spot, or standing right by it."""
    dx, dy = spot[0] - x, spot[1] - y
    far = np.hypot(dx, dy)
    flat = np.hypot(aim_x, aim_y)
    with np.errstate(divide="ignore", invalid="ignore"):
        cosine = (dx * aim_x + dy * aim_y) / (far * flat)
    turned = np.nan_to_num(cosine, nan=-1.0) >= np.cos(np.radians(AIM_DEGREES))
    return (far <= CLOSE) | ((far <= REACH) & turned)


def _middle(habit: dict) -> tuple[float, float]:
    """The same middle the page draws, so the spot you see is the spot we look at."""
    return float(np.mean([p["x"] for p in habit["spot"]])), float(np.mean([p["y"] for p in habit["spot"]]))


def _standing_place(x: np.ndarray, y: np.ndarray) -> dict[str, int]:
    near = (x[:, None] - x[None]) ** 2 + (y[:, None] - y[None]) ** 2 <= rule.RADIUS**2 + rule.EDGE
    best = int(near.sum(1).argmax())
    return {"x": round(float(x[best])), "y": round(float(y[best]))}


def _order(a: dict) -> tuple:
    kind = list(KINDS).index(KIND_OF[a["ability"]])
    return kind, -a["count"]["hits"], a["ability"], a["agent"], a["window"]


def _comparison(base, hits):
    """The same attacking teams must have opportunities in both groups."""
    both = base.filter(pl.col("setup").n_unique().over("team_id") == 2)

    def count(setup):
        rows = both.filter(pl.col("setup") == setup)
        if not rows.height:
            return None
        return rule.Count(
            rows.join(hits, on=load.ROUND, how="semi").height,
            rows.height,
            rows.unique(load.MATCH).height,
            rows["day"].min(),
            rows["day"].max(),
        ).out()

    return {"with": count(True), "without": count(False)}


def find_answers(
    found: list[dict], casts: pl.DataFrame, rounds: pl.DataFrame, plants: pl.DataFrame,
    floors: levels.Floors | None = None,
    *, comparisons: list[dict] | None = None, cases: dict[str, rule.Case] | None = None,
    responders: dict[str, set] | None = None, groups: list[dict] | None = None,
    throws: dict | None = None,
) -> list[dict]:  # fmt: skip
    """Every answer, in the shape of `HabitAnswer`. Needs 3 rounds in 2 matches."""
    floors = floors or levels.Floors({})
    # Time and ability define possible answers only. The left join keeps uses even without a plant.
    planted = plants.group_by(load.ROUND).agg(pl.col("round_seconds").min().alias("planted_at"))
    tried = (
        casts.filter((pl.col("side") == "attack") & pl.col("ability").is_in(list(KIND_OF)))
        .filter(pl.col("round_seconds") >= 0)
        .join(planted, on=load.ROUND, how="left")
        .filter((pl.col("round_seconds") < pl.col("planted_at")).fill_null(True))
    )
    attack = rounds.filter(pl.col("side") == "attack").select(
        *load.ROUND, "team_id", "team", "agents", pl.col("match_start").dt.date().alias("day")
    )
    defence = rounds.filter(pl.col("side") == "defence")
    if comparisons is not None and cases is None:
        cases = {c.habit_id: c for c in rule.count_cases(casts, rounds) if c.is_habit}
    out = []
    for habit in found:
        if habit["side"] != "defence":
            continue
        x, y = _middle(habit)
        # Map, spot and floor select this setup. The semi join counts each attack once even with two devices.
        device = casts.filter(
            (pl.col("map") == habit["map"]) & (pl.col("side") == "defence")
            & (pl.col("ability") == habit["ability"])
            & ((pl.col("x") - x) ** 2 + (pl.col("y") - y) ** 2 <= rule.RADIUS**2 + rule.EDGE)
        )  # fmt: skip
        level = [floors.level(habit["map"], z) == habit["spotLevel"] for z in device["z"]]
        held = attack.join(device.filter(pl.Series(level, dtype=pl.Boolean)), on=load.ROUND, how="semi")
        eligible = attack
        if comparisons is not None:
            base_rows = cases[habit["id"]].rows["base"]
            indices = np.concatenate([base_rows["early"], base_rows["later"]]).tolist()
            eligible = (
                attack.join(defence[indices], on=load.ROUND, how="semi")
                .join(held.select(*load.ROUND).with_columns(setup=pl.lit(True)), on=load.ROUND, how="left")
                .with_columns(pl.col("setup").fill_null(False))
            )
        near = tried.filter(pl.col("map") == habit["map"])
        near = near.filter(aimed_at(*(near[c].to_numpy() for c in ("x", "y", "aim_x", "aim_y")), (x, y)))
        near = near.with_columns(
            window=pl.col("round_seconds").map_elements(rule.window, return_dtype=pl.String)
        )
        mine = []
        for (ability, agent, window), all_uses in near.group_by("ability", "agent", "window"):
            g = all_uses.join(
                held.select(*load.ROUND, "team_id", "day"), on=[*load.ROUND, "team_id"], how="inner"
            )
            # Count a round once per answer and compare it only with rounds that fielded this agent.
            hit = g.unique(load.ROUND)
            if hit.height < MIN_ROUNDS or hit.unique(load.MATCH).height < MIN_MATCHES:
                continue
            base = held.filter(pl.col("agents").list.contains(agent))
            count = {
                "hits": hit.height, "rounds": base.height, "series": base.unique(load.MATCH).height,
                "from": str(base["day"].min()), "to": str(base["day"].max()),
            }  # fmt: skip
            if comparisons is not None:
                comparison = _comparison(eligible.filter(pl.col("agents").list.contains(agent)), all_uses)
                comparisons.append(
                    {
                        "habitId": habit["id"],
                        "ability": ability,
                        "agent": agent,
                        "window": window,
                        **comparison,
                    }
                )
            g = g.sort("occurred_at", "event_id")
            if throws is not None:
                throws[habit["id"], ability, agent, window] = g["cast"].to_list()
            if responders is not None:
                responders.setdefault(habit["id"], set()).update(g["team_id"].unique())
            if groups is not None:
                groups.append({
                    "habitId": habit["id"], "ability": ability, "agent": agent, "window": window,
                    "count": count, "teams": sorted(set(base["team"])), "last": str(hit["day"].max()),
                })  # fmt: skip
            mine.append({
                "habitId": habit["id"], "ability": ability, "agent": agent,
                "from": _standing_place(g["x"].to_numpy(), g["y"].to_numpy()), "window": window,
                "teams": g["team_id"].n_unique(), "count": count,
            })  # fmt: skip
        out += sorted(mine, key=_order)
    return out
