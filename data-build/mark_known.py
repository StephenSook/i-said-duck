"""Which enemies a team could really know about in a frozen round. A person decides, one round at a time.

`python scenes.py` draws each candidate round in the private folder with the enemies numbered 1 to 5.
Then `python mark_known.py round-id 2 5` says that enemies 2 and 5 are known. With no numbers after the
id, nobody is. The marks stay in the private folder. An enemy without a mark never leaves this Mac.
"""

import json
import sys
from pathlib import Path

FILE = "known.json"


def read(folder: Path) -> dict[str, list[str]]:
    path = folder / FILE
    return json.loads(path.read_text()) if path.exists() else {}


def save(folder: Path, scene_id: str, ten: list[dict], numbers: list[int]) -> None:
    enemies = [p["player_id"] for p in ten if not p["ours"]]
    if any(not 1 <= n <= len(enemies) for n in numbers):
        raise ValueError("Enemy numbers go from 1 to 5.")
    marks = read(folder) | {scene_id: [enemies[n - 1] for n in sorted(set(numbers))]}
    (folder / FILE).write_text(json.dumps(marks, indent=1))


def draw(scenes, key, spot: list[dict], folder: Path) -> Path:
    """A private picture with all ten players, so a person can judge who was known."""
    ten = scenes.ten(key)
    map_name = scenes.sides[(*key, "attack")][0]
    floor = folder.parent / "floors" / f"{map_name}.svg"
    parts = []
    size = 'viewBox="0 0 150 150"'
    if floor.exists():
        text = floor.read_text()
        size = text[text.index("viewBox") : text.index(">")]
        parts.append(text[text.index("<path") : text.rindex("</svg>")].replace("currentColor", "#d8d8d8"))
    ring = " ".join(f"{p['x']},{p['y']}" for p in spot)
    parts.append(f'<polygon points="{ring}" fill="none" stroke="#0a1a33" stroke-width="0.6"/>')
    count = {True: 0, False: 0}
    for p in ten:
        count[p["ours"]] += 1
        fill = "#0067b8" if p["ours"] else "#c2321a"
        at = f'x="{p["x"]:.1f}" y="{p["y"] + 0.9:.1f}"'
        parts.append(f'<circle cx="{p["x"]:.1f}" cy="{p["y"]:.1f}" r="1.6" fill="{fill}"/>')
        parts.append(f'<text {at} font-size="2.4" text-anchor="middle" fill="#fff">{count[p["ours"]]}</text>')
        parts.append(f'<text x="{p["x"] + 2:.1f}" y="{p["y"]:.1f}" font-size="1.8">{p["agent"]}</text>')
    path = folder / f"{scenes.scene_id(key)}.svg"
    path.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" {size}>{"".join(parts)}</svg>')
    return path


def main(words: list[str]) -> int:
    import load
    import scenes

    if not words:
        print(__doc__)
        return 1
    scene_id, numbers = words[0], [int(w) for w in words[1:]]
    folder = load.out_dir()
    for path in sorted((folder / "candidates").glob("example-*.json")):
        for pair in json.loads(path.read_text()):
            for r in pair["rounds"]:
                if r["record"]["scene"]["id"] == scene_id:
                    ten = scenes.everything()[0].ten(tuple(r["private"]["round"]))
                    save(folder, scene_id, ten, numbers)
                    print(f"{len(set(numbers))} enemies marked as known. Run scenes.py again to rebuild.")
                    return 0
    print("No candidate has that id.")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
