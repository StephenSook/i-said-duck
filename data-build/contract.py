"""Does what we built fit the contract? It reads contracts/src/types.ts itself, so it can never fall behind.

`check(value, "HabitAnswer")` gives a list of faults, empty when it fits. It is strict: a missing field, a
field too many, or a word the contract does not list is a fault. `python contract.py` checks every file in
the private folder, and also that the numbers agree with each other. It prints totals only.
"""

import json
import re
import sys
from collections import Counter
from datetime import date
from functools import cache
from pathlib import Path

import load

TYPES = load.REPO / "contracts" / "src" / "types.ts"
TOKEN = re.compile(r"\s*(?:(\w+)|'([^']*)'|(.))", re.S)
PLAIN = {"number", "string", "boolean", "null"}


class Reader:
    """Just enough of TypeScript for our own contract file. Anything else stops it."""

    def __init__(self, text: str) -> None:
        text = re.sub(r"//.*", "", text)
        self.tokens = [("word", a) if a else ("sign", c) if c else ("text", b)
                       for a, b, c in TOKEN.findall(text) if a or b or c.strip()]  # fmt: skip
        self.at = 0

    def see(self, value: str, ahead: int = 0) -> bool:
        i = self.at + ahead
        return i < len(self.tokens) and self.tokens[i] in (("sign", value), ("word", value))

    def take(self, value: str) -> None:
        if not self.see(value):
            raise ValueError(f"Expected {value!r}, found {self.tokens[self.at : self.at + 3]}")
        self.at += 1

    def skip(self, value: str) -> bool:
        seen = self.see(value)
        self.at += seen
        return seen

    def word(self) -> str:
        kind, value = self.tokens[self.at]
        if kind == "sign":
            raise ValueError(f"Expected a word, found {value!r}")
        self.at += 1
        return value

    def many(self, sign: str, one, name: str):
        self.skip(sign)
        parts = [one()]
        while self.skip(sign):
            parts.append(one())
        return parts[0] if len(parts) == 1 else (name, parts)

    def type(self):
        return self.many("|", lambda: self.many("&", self.postfix, "all"), "any")

    def postfix(self):
        node = self.primary()
        while self.see("["):
            self.take("[")
            if self.skip("]"):
                node = ("list", node)
            else:
                node = ("field", node, self.word())
                self.take("]")
        return node

    def primary(self):
        if self.skip("("):
            node = self.type()
            self.take(")")
            return node
        if self.skip("["):
            parts = [self.type()]
            while self.skip(","):
                parts.append(self.type())
            self.take("]")
            return "tuple", parts
        if self.skip("{"):
            fields = {}
            while not self.skip("}"):
                name = self.word()
                optional = self.skip("?")
                self.take(":")
                fields[name] = (self.type(), optional)
                while self.skip(";") or self.skip(","):
                    pass
            return "object", fields
        kind = self.tokens[self.at][0]
        word = self.word()
        if kind == "text":
            return "is", word
        if word.isdigit():
            return "is", int(word)
        if word in ("true", "false"):
            return "is", word == "true"
        if word in PLAIN:
            return "plain", word
        given = []
        if self.skip("<"):
            given.append(self.type())
            while self.skip(","):
                given.append(self.type())
            self.take(">")
        return "name", word, given

    def file(self) -> dict:
        out = {}
        while self.at < len(self.tokens):
            self.take("export")
            self.take("type")
            name = self.word()
            self.take("=")
            out[name] = self.type()
            self.skip(";")
        return out


@cache
def types() -> dict:
    return Reader(TYPES.read_text()).file()


def _words(node) -> list:
    """The words in a choice such as 'later' | 'state'."""
    node = _open(node)
    return [w for part in node[1] for w in _words(part)] if node[0] == "any" else [node[1]]


def _has(node, wanted) -> bool:
    """True when an object type has every field of `wanted`, each with the same type."""
    fields = _open(node)[1]
    return all(k in fields and _open(fields[k][0]) == _open(t) for k, (t, _) in _open(wanted)[1].items())


def _open(node):
    """Follow names until something solid is left."""
    if node[0] == "name":
        _, name, given = node
        if name == "Omit":
            fields = dict(_open(given[0])[1])
            for gone in _words(given[1]):
                del fields[gone]  # a name that is not there is a fault in the contract
            return "object", fields
        if name == "Extract":
            kept = [part for part in _open(given[0])[1] if _has(part, given[1])]
            if not kept:
                raise ValueError("Extract keeps nothing, so the contract is wrong")
            return _open(kept[0]) if len(kept) == 1 else ("any", kept)
        if name == "Record":
            return "object", {str(w): (given[1], False) for w in _words(given[0])}
        return _open(types()[name])
    if node[0] == "field":
        return _open(_open(node[1])[1][node[2]][0])
    if node[0] == "all":
        return "object", {k: v for part in node[1] for k, v in _open(part)[1].items()}
    return node


def _plain(value, kind: str) -> bool:
    if kind == "number":
        return isinstance(value, int | float) and not isinstance(value, bool) and value == value
    return {"string": isinstance(value, str), "boolean": isinstance(value, bool), "null": value is None}[kind]


def _faults(value, node, where: str) -> list[str]:
    node = _open(node)
    kind = node[0]
    if kind == "plain":
        return [] if _plain(value, node[1]) else [f"{where} is not a {node[1]}"]
    if kind == "is":
        same = type(value) is type(node[1]) and value == node[1]
        return [] if same else [f"{where} is not {node[1]!r}"]
    if kind == "any":
        tries = [_faults(value, part, where) for part in node[1]]
        return [] if [] in tries else [f"{where} fits none of its {len(tries)} choices"]
    if kind in ("list", "tuple"):
        if not isinstance(value, list):
            return [f"{where} is not a list"]
        if kind == "tuple" and len(value) != len(node[1]):
            return [f"{where} has {len(value)} parts, not {len(node[1])}"]
        parts = [node[1]] * len(value) if kind == "list" else node[1]
        return [f for v, part in zip(value, parts, strict=True) for f in _faults(v, part, f"{where}[]")]
    if not isinstance(value, dict):
        return [f"{where} is not an object"]
    out = [f"{where}.{k} is not in the contract" for k in value.keys() - node[1].keys()]
    for name, (part, optional) in node[1].items():
        if name in value:
            out += _faults(value[name], part, f"{where}.{name}")
        elif not optional:
            out.append(f"{where}.{name} is missing")
    return out


def check(value, name: str) -> list[str]:
    return _faults(value, ("name", name, []), name)


def _count(c: dict, where: str) -> list[str]:
    ok = 0 <= c["hits"] <= c["rounds"] and 1 <= c["series"] <= c["rounds"]
    ok = ok and date.fromisoformat(c["from"]) <= date.fromisoformat(c["to"])
    return [] if ok else [f"{where} does not add up"]


def answer(a: dict, habit_ids: set[str]) -> list[str]:
    """What the types cannot say about an answer."""
    out = _count(a["count"], "answer.count")
    if a["habitId"] not in habit_ids:
        out.append("answer.habitId is no habit")
    if not 1 <= a["teams"] <= a["count"]["hits"]:
        out.append("answer.teams does not add up")
    if any(a["from"][k] != round(a["from"][k]) for k in "xy"):
        out.append("answer.from is not in whole metres")
    return out


def weapon(v: dict) -> list[str]:
    """What the types cannot say about a weapon view."""
    held, out = v["held"]["hits"], _count(v["held"], "view.held")
    if v["bought"] + v["kept"] != held or sum(a["rounds"] for a in v["agents"]) != held:
        out.append("view: bought, kept and agents do not add up to held")
    if not max(v["early"], v["late"], v["forward"] + v["back"]) <= v["moved"] <= v["early"] + v["late"]:
        out.append("view: moved does not add up")
    if any(c["count"] > held or c["x"] != round(c["x"]) or c["y"] != round(c["y"]) for c in v["cells"]):
        out.append("view.cells do not add up")
    return out


def habit(h: dict) -> list[str]:
    """Early and later must be the boxes, counted."""
    out = []
    for part in ("early", "later"):
        boxes = [b for b in h["boxes"] if b["part"] == part]
        if (sum(b["hit"] for b in boxes), len(boxes)) != (h[part]["hits"], h[part]["rounds"]):
            out.append(f"habit.{part} is not what its boxes say")
        out += _count(h[part], f"habit.{part}")
    return out


def candidate_faults(record: dict) -> list[str]:
    # Private candidates can be pending or agent-reviewed. The live room type stays unchanged.
    fields = _open(types()["SceneRecord"])[1].copy()
    if record.get("approvedBy") is None and record.get("approvedAt") is None:
        for key in ("approvedBy", "approvedAt"):
            fields[key] = (("plain", "null"), False)
    elif record.get("approvedBy") == "agent":
        fields["approvedBy"] = (("is", "agent"), False)
    return _faults(record, ("object", fields), "Candidate")


def folder_faults(folder: Path) -> tuple[dict[str, int], Counter]:
    """How many of each thing were checked, and every fault found."""
    read = lambda name: json.loads((folder / f"{name}.json").read_text())  # noqa: E731
    seen, faults = {}, Counter()

    def every(name: str, items: list, kind: str, more=lambda _: []) -> None:
        seen[name] = len(items)
        for item in items:
            wrong = check(item, kind)
            faults.update(f"{name}: {w}" for w in wrong or more(item))

    for side in ("defence", "attack"):
        every(f"habits-{side}", read(f"habits-{side}"), "Habit", habit)
        every(f"habits-{side}-early", read(f"habits-{side}-early"), "HabitEarly")
    ids = {h["id"] for h in read("habits-defence")}
    every("answers", read("answers"), "HabitAnswer", lambda a: answer(a, ids))
    views = read("weapons")
    every("weapons", views, "WeaponView", weapon)
    if len(read("weapons-main-player")) != len(views):
        faults["weapons-main-player: not one line for each view"] += 1
    records = [r["record"] for f in sorted((folder / "candidates").glob("*-*.json"))
               for pair in json.loads(f.read_text()) for r in pair["rounds"]]  # fmt: skip
    seen["rounds to choose from"] = len(records)
    for record in records:
        faults.update(candidate_faults(record))
    return seen, faults


def main() -> int:
    seen, faults = folder_faults(load.out_dir())
    for name, n in seen.items():
        print(f"{name}: {n} checked")
    for fault, n in faults.most_common():
        print(f"FAULT {n} times: {fault}")
    print(f"{sum(faults.values())} faults")
    return 1 if faults or not all(n for name, n in seen.items() if not name.startswith("rounds")) else 0


if __name__ == "__main__":
    sys.exit(main())
