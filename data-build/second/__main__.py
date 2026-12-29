"""Only fixed labels and totals cross the command boundary."""

import json
import sys
import warnings
from collections import Counter
from pathlib import Path

from .count import Season


def sample_tables(sample):
    tracks = (dict(r, map_units=True) for r in sample.positions().iter_rows(named=True))
    return sample.rows | {"positions": tracks}


def read(folder):
    if (folder / "season.json").is_file():
        import made_up

        return sample_tables(made_up.read_season(folder))
    import pyarrow.dataset as ds
    import pyarrow.parquet as pq

    def path(name):
        file = folder / (name + ".parquet")
        return file if file.exists() else folder / name

    tables = {
        name: pq.read_table(path(name)).to_pylist()
        for name in ("series", "maps", "rounds", "player_round", "ability_casts", "plants", "life")
        if path(name).exists()
    }
    if (folder / "bounds.json").exists():
        tables["bounds"] = json.loads((folder / "bounds.json").read_text())

    def tracks(name):
        for batch in ds.dataset(path(name), format="parquet").to_batches(batch_size=8192):
            for row in batch.to_pylist():
                if name == "positions_map":
                    row["map_units"] = True
                yield row

    for name in ("positions_map", "alive", "positions", "positions_alive"):
        if path(name).exists():
            tables["positions"] = tracks(name)
            break
    return tables


def totals(season):
    cases = season.cases()
    out = Counter(rounds=len(season.rounds), cases=len(cases))
    stands = season.stands()
    out.update(stand_cases=len(stands), stands=sum(row["habit"] for row in stands.values()))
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
            made_up = (Path(folder) / "season.json").is_file()
            data = read(Path(folder))
            result = totals(Season(data))
    except Exception:
        print({"completed": 0})
        return 1
    if made_up:
        print("madeUp: true")
    print(result)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
