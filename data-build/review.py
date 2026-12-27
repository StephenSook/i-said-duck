"""One page where a person marks known enemies and chooses pairs. It opens from disk and needs no network.

The page is private. It shows all ten players of real rounds, so scenes.py writes it only to the private
folder. Player ids never go into it. It cannot approve anything: it only writes the commands to run.
"""

import json
import os
import shlex
from hashlib import sha256
from pathlib import Path

import load

TEMPLATE = Path(__file__).with_name("review.html")
FOLDERS = ("DUCK_RAW", "DUCK_DATA", "DUCK_OUT")


def floor_path(folder: Path, map_name: str) -> str:
    """The outline from floor.py, or nothing if that map was not drawn."""
    file = folder / f"{map_name}.svg"
    if not file.exists():
        return ""
    text = file.read_text()
    return text[text.index(' d="') + 4 : text.rindex('"/>')]


def _round(r: dict, name: str) -> dict:
    scene, private = r["record"]["scene"], r["private"]
    places = [scene["id"], private["attackers"], private["enemies"]]
    keep = ("date", "number", "opponent", "part", "deviceSet", "entry", "attackers", "levelsSure", "marked")
    return {
        "name": name, "id": scene["id"], "print": sha256(json.dumps(places).encode()).hexdigest()[:16],
        "freeze": scene["freezeSecond"], "quality": scene["quality"],
        "entryAt": r["record"]["entryAt"], **{k: private[k] for k in keep},
        "enemies": [{k: v for k, v in e.items() if k != "player"} for e in private["enemies"]],
    }  # fmt: skip


def _pair(p: dict) -> dict:
    keep = (
        "kind",
        "metresApart",
        "worstSeat",
        "sameRole",
        "sameAgent",
        "sameLevel",
        "close",
        "status",
        "print",
    )
    rounds = [_round(r, name) for r, name in zip(p["rounds"], ("First round", "Second round"), strict=True)]
    return {**{k: p[k] for k in keep}, "rounds": rounds}


def data(groups: list[dict], floors: Path) -> dict:
    """Everything the page shows. Groups come from scenes.py, in the order a person should look."""
    out = []
    for g in groups:
        h = g["habit"]
        habit = {k: h[k] for k in ("id", "team", "map", "ability", "early", "later", "thin", "spot")}
        out.append({"title": g["title"], "steady": g["steady"], "habit": habit,
                    "pairs": [_pair(p) for p in g["pairs"]]})  # fmt: skip
    maps = {g["habit"]["map"]: floor_path(floors, g["habit"]["map"]) for g in groups}
    setup = [f"cd {shlex.quote(str(load.REPO / 'data-build'))}"]
    setup += [f"export {name}={shlex.quote(os.environ[name])}" for name in FOLDERS if name in os.environ]
    return {"groups": out, "floors": maps, "setup": setup}


def page(groups: list[dict], floors: Path) -> str:
    text = json.dumps(data(groups, floors), separators=(",", ":")).replace("</", "<\\/")
    return TEMPLATE.read_text().replace("/*DATA*/null", text, 1)
