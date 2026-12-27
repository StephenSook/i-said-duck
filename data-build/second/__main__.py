"""Only fixed labels and totals cross the command boundary."""

import sys
import warnings
from collections import Counter
from pathlib import Path

from .count import Season


def read(folder):
    if (folder / "season.json").is_file():
        import made_up

        return made_up.read_season(folder).rows
    import pyarrow.parquet as pq

    tables = {}
    for name in (
        "series",
        "maps",
        "rounds",
        "player_round",
        "ability_casts",
        "positions",
        "plants",
        "positions_map",
        "alive",
    ):
        path = folder / (name + ".parquet")
        if not path.exists():
            path = folder / name
        if path.exists():
            tables[name] = pq.read_table(path).to_pylist()
    if "positions_map" in tables:
        tables["positions"] = tables.pop("positions_map")
        for row in tables["positions"]:
            row["map_units"] = True
    elif "alive" in tables:
        tables["positions"] = tables.pop("alive")
    return tables


def totals(season):
    cases = season.cases()
    out = Counter(rounds=len(season.rounds), cases=len(cases))
    out.update(season.omitted)
    for c in cases.values():
        for field in ("early", "later", "others"):
            hits, n = c[field]
            out[field + "_hits"] += hits
            out[field + "_rounds"] += n
        for label, q in zip(("round", "team_match", "match"), c["q"], strict=True):
            out[label] += int(c["habit"] and q <= 0.05)
        if c["habit"]:
            out["habits"] += 1
            out[c["state"]] += 1
            out["thin"] += c["thin"]
            out["changed"] += c["changed"]
            out["answers"] += len(c["answers"])
            for label, check in c["steady"].items():
                out[label] += check[0] == c["state"]
            out["same_all_four"] += all(check[0] == c["state"] for check in c["steady"].values())
    for w in ("operator", "odin"):
        for name in ("held", "bought", "kept", "moved", "early", "late", "incomplete", "square_visits"):
            out[w + "_" + name] = 0
    for group, counts in season.weapons.items():
        for key, n in counts.items():
            out[group[-1] + "_" + ("square_visits" if isinstance(key, tuple) else key)] += n
    return dict(out)


def main(args):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            (folder,) = args
            data = read(Path(folder))
            result = totals(Season(data))
    except Exception:
        print({"completed": 0})
        return 1
    if (Path(folder) / "season.json").is_file():
        print("madeUp: true")
    print(result)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
