"""The floor shows only where three or more different players walked. Every step is made up."""

import re

import numpy as np
import polars as pl

import floor


def steps(*visits):
    """(player, x, y)"""
    return pl.DataFrame(visits, schema=["player_id", "x", "y"], orient="row", infer_schema_length=None)


def block(players, x0, x1, y0, y1):
    return [(p, x + 0.5, y + 0.5) for p in players for x in range(x0, x1) for y in range(y0, y1)]


def test_two_players_are_not_enough():
    grid = floor.walked(steps(*block("ab", 2, 6, 2, 6), *block("abc", 10, 14, 2, 6)), 20, 10)
    assert grid.sum() == 16
    assert grid[2:6, 10:14].all()


def test_one_player_walking_three_times_is_still_one_player():
    assert floor.walked(steps(*block("aaa", 2, 6, 2, 6)), 20, 10).sum() == 0


def test_a_step_outside_the_map_is_ignored():
    assert floor.walked(steps(*block("abc", -3, 0, 2, 6), *block("abc", 25, 27, 2, 6)), 20, 10).sum() == 0


def test_the_outline_is_simple_and_keeps_its_area():
    grid = floor.walked(steps(*block("abc", 2, 12, 2, 8)), 20, 10)
    loops = floor.outlines(grid)
    assert len(loops) == 1
    assert len(loops[0]) == 4
    assert abs(floor.area(loops[0])) == 60


def test_a_hole_stays_a_hole():
    grid = np.zeros((20, 20), bool)
    grid[2:18, 2:18] = True
    grid[8:12, 8:12] = False
    loops = floor.outlines(grid)
    assert sorted(abs(floor.area(x)) for x in loops) == [16, 256]
    assert floor.area(loops[0]) * floor.area(loops[1]) < 0


def test_two_blocks_that_touch_at_a_corner_stay_two():
    grid = np.zeros((20, 20), bool)
    grid[2:8, 2:8] = True
    grid[8:14, 8:14] = True
    assert sorted(abs(floor.area(x)) for x in floor.outlines(grid)) == [36, 36]


def test_the_picture_never_strays_a_metre_from_a_walked_square():
    rng = np.random.default_rng(1)
    grid = np.zeros((60, 60), bool)
    x = y = 30
    for _ in range(3000):
        x, y = np.clip([x + rng.integers(-1, 2), y + rng.integers(-1, 2)], 1, 58)
        grid[y, x] = True
    ys, xs = np.nonzero(grid)
    for loop in floor.outlines(grid):
        for px, py in loop:
            away = np.maximum(np.maximum(xs - px, px - xs - 1), np.maximum(ys - py, py - ys - 1))
            assert away.min() <= 1


def test_the_svg_has_one_path_and_nothing_else_in_it():
    svg = floor.to_svg(floor.walked(steps(*block("abc", 2, 12, 2, 8)), 20, 10))
    assert svg.startswith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"')
    assert len(re.findall("<path", svg)) == 1
    assert 'fill-rule="evenodd"' in svg
