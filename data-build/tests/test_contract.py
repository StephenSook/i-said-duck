"""What we build against contracts/src/types.ts. Every row is made up."""

import copy
import json

import pytest
from test_answers import NO_PLANTS
from test_answers import build as answered
from test_weapons import STILL, WHO
from test_weapons import build as held

import answers
import contract
import habits


@pytest.fixture(scope="module")
def built():
    found, casts, rounds = answered((45.0, 40.0))
    return {
        "Habit": found[0], "HabitEarly": habits.early_only(found[0]),
        "HabitAnswer": answers.find_answers(found, casts, rounds, NO_PLANTS)[0],
        "WeaponView": held(lambda n: [WHO] if n <= 4 else [], STILL)[0],
    }  # fmt: skip


def test_it_reads_the_whole_contract():
    assert {"HabitAnswer", "WeaponView", "Habit", "SceneRecord", "View"} <= set(contract.types())
    for node in contract.types().values():
        contract._open(node)


@pytest.mark.parametrize("kind", ["Habit", "HabitEarly", "HabitAnswer", "WeaponView"])
def test_what_we_build_fits(built, kind):
    value = json.loads(json.dumps(built[kind]))
    assert contract.check(value, kind) == []


BREAKS = [
    ("HabitAnswer", lambda v: v.pop("teams"), "teams is missing"),
    ("HabitAnswer", lambda v: v.update(player="x"), "player is not in the contract"),
    ("HabitAnswer", lambda v: v.update(teams="2"), "teams is not a number"),
    ("HabitAnswer", lambda v: v.update(teams=True), "teams is not a number"),
    ("HabitAnswer", lambda v: v["from"].update(x=None), "x is not a number"),
    ("HabitAnswer", lambda v: v.update(window="late"), "window fits none"),
    ("HabitAnswer", lambda v: v["count"].pop("series"), "series is missing"),
    ("WeaponView", lambda v: v.update(weapon="operator"), "weapon fits none"),
    ("WeaponView", lambda v: v["agents"].append("jett"), "agents[] is not an object"),
    ("WeaponView", lambda v: v.update(cells={}), "cells is not a list"),
    ("Habit", lambda v: v.update(range=[0.1]), "range has 1 parts, not 2"),
    ("HabitEarly", lambda v: v.update(later=v["early"]), "later is not in the contract"),
    ("HabitEarly", lambda v: v.update(state="dead"), "state is not in the contract"),
]


@pytest.mark.parametrize(("kind", "break_it", "want"), BREAKS)
def test_every_kind_of_fault_is_seen(built, kind, break_it, want):
    value = copy.deepcopy(built[kind])
    break_it(value)
    faults = contract.check(value, kind)
    assert len(faults) == 1
    assert want in faults[0]


def test_numbers_must_agree_with_each_other(built):
    a, v, h = (copy.deepcopy(built[k]) for k in ("HabitAnswer", "WeaponView", "Habit"))
    assert contract.answer(a, {a["habitId"]}) == contract.weapon(v) == contract.habit(h) == []
    assert contract.answer(a, set()) == ["answer.habitId is no habit"]
    a["teams"] = a["count"]["hits"] + 1
    assert contract.answer(a, {a["habitId"]}) == ["answer.teams does not add up"]
    v["kept"] += 1
    v["moved"] = 1
    assert len(contract.weapon(v)) == 2
    h["boxes"][0]["hit"] = not h["boxes"][0]["hit"]
    assert contract.habit(h) == ["habit.early is not what its boxes say"]


def test_a_contract_it_cannot_read_stops_it():
    with pytest.raises(ValueError, match="Expected"):
        contract.Reader("export interface A { b: number }").file()
    got = contract.Reader("export type A = { b?: 'x' | 2; c: B['d'][] } & { e: [number, null] } // f").file()
    assert set(got) == {"A"}


def test_extract_keeps_only_the_message_it_names():
    assert contract.check({"field": "x", "why": "y", "fix": "z"}, "Fault") == []
    assert contract.check({"field": "x", "why": "y"}, "Fault") == ["Fault.fix is missing"]
    assert contract.check({"type": "refused", "field": "x", "why": "y", "fix": "z"}, "Fault") == [
        "Fault.type is not in the contract"
    ]


def test_a_folder(tmp_path, monkeypatch, capsys, built):
    write = lambda name, value: (tmp_path / f"{name}.json").write_text(json.dumps(value))  # noqa: E731
    for side in ("defence", "attack"):
        write(f"habits-{side}", [built["Habit"]])
        write(f"habits-{side}-early", [built["HabitEarly"]])
    write("answers", [built["HabitAnswer"]])
    write("weapons", [built["WeaponView"]])
    write("weapons-main-player", [{}])
    monkeypatch.setenv("DUCK_OUT", str(tmp_path))
    assert contract.main() == 0
    write("weapons-main-player", [])
    assert contract.main() == 1
    assert "not one line for each view" in capsys.readouterr().out


def test_no_empty_table_passes(tmp_path, monkeypatch, built):
    for name in ("habits-defence", "habits-attack", "habits-defence-early", "habits-attack-early", "answers",
                 "weapons", "weapons-main-player"):  # fmt: skip
        (tmp_path / f"{name}.json").write_text("[]")
    monkeypatch.setenv("DUCK_OUT", str(tmp_path))
    assert contract.main() == 1
