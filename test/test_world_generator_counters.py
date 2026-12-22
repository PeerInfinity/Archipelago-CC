"""A counter that a world's own ``collect()`` adds up, such as DLCQuest's coins, works in the generated world too. The
exporter writes it as an ``additive`` entry of ``progression_mapping``."""
import ast
import json
from collections import Counter
from types import SimpleNamespace

import pytest

from world_generator import WorldGenerator
from world_generator.extractors import extract_counter_items

PURSE = {"type": "additive", "items": {"Penny": 1, "Gold Bar": 60}, "base_item": "purse"}


def document(**mapping):
    items = {name: {"name": name, "id": number, "groups": [], "advancement": True, "max_count": 9}
             for number, name in enumerate(("Penny", "Gold Bar", "Key", "4 coins", "46 coins"), 1)}
    items[" coins"] = {"name": " coins", "id": None, "groups": []}
    place = {"name": "Shop", "id": 100, "item": {"name": "Key", "player": 1},
             "access_rule": {"rule": "Has", "args": {"item_name": "purse", "count": 61}}}
    return {
        "game_name": "Counting", "player_names": {"1": "Player1"}, "schema_version": 3,
        "game_info": {"1": {"completion_condition": {"rule": "Has", "args": {"item_name": "Key"}}}},
        "items": {"1": items}, "itempool_counts": {"1": {"Penny": 1, "Gold Bar": 1}},
        "start_regions": {"1": {"default": ["Menu"]}},
        "regions": {"1": {"Menu": {"name": "Menu", "exits": [], "locations": [place]}}},
        "progression_mapping": {"1": mapping},
    }


def generate(tmp_path, doc):
    """The generated rules, and a world with the generated collect() and remove()."""
    out = tmp_path / "counting"
    (tmp_path / "rules.json").write_text(json.dumps(doc), encoding="utf-8")
    WorldGenerator(str(tmp_path / "rules.json"), str(out)).generate()
    module = ast.parse((out / "__init__.py").read_text(encoding="utf-8"))
    members = [node for cls in module.body if isinstance(cls, ast.ClassDef) for node in cls.body
               if (isinstance(node, ast.FunctionDef) and node.name in ("collect", "remove"))
               or (isinstance(node, ast.AnnAssign) and node.target.id in ("counter_items", "accumulator_rules"))]
    for node in members:
        if isinstance(node, ast.AnnAssign):
            node.annotation = ast.Constant(None)

    class Base:
        def collect(self, state, item):
            return item.advancement

        remove = collect

    cls = ast.ClassDef("World", [ast.Name("Base", ast.Load())], [], members or [ast.Pass()], [], type_params=[])
    space = {"Base": Base}
    exec(compile(ast.fix_missing_locations(ast.Module([cls], [])), "generated", "exec"), space)
    return "\n".join(p.read_text(encoding="utf-8") for p in out.glob("*.py")), space["World"]()


def held_after(world, *steps):
    state = SimpleNamespace(prog_items={1: Counter()})
    for step, name in steps:
        getattr(world, step)(state, SimpleNamespace(name=name, player=1, advancement=name != "Junk"))
    return {name: count for name, count in state.prog_items[1].items() if count}


def test_the_generated_world_counts(tmp_path):
    text, world = generate(tmp_path, document(purse=PURSE))
    assert "Has('purse', 61)" in text.replace('"', "'").replace("count=", "")
    bought = [("collect", "Penny"), ("collect", "Gold Bar"), ("collect", "Key"), ("collect", "Gold Bar")]
    assert held_after(world, *bought) == {"purse": 121}
    assert held_after(world, *bought, ("remove", "Gold Bar"), ("remove", "Penny")) == {"purse": 60}


def test_one_item_can_raise_two_counters_beside_an_accumulator_rule(tmp_path):
    things = {"type": "additive", "items": {"Penny": 2, "4 coins": 1}, "base_item": "things"}
    _, world = generate(tmp_path, document(purse=PURSE, things=things))
    steps = [("collect", "Penny"), ("collect", "4 coins")]
    assert held_after(world, *steps) == {"purse": 1, "things": 3, " coins": 4}
    assert held_after(world, *steps, *(("remove", name) for _, name in steps)) == {}


def test_a_counter_that_an_accumulator_rule_follows_is_not_counted_twice(tmp_path):
    coins = {"type": "additive", "items": {"4 coins": 4, "46 coins": 46}, "base_item": " coins"}
    _, world = generate(tmp_path, document(**{" coins": coins}))
    assert held_after(world, ("collect", "46 coins")) == {" coins": 46}


@pytest.mark.parametrize("mapping", [{}, {"Key": {"base_item": "Key", "items": [{"name": "Penny", "level": 1}]}}])
def test_without_a_counter_nothing_is_generated(tmp_path, mapping):
    assert extract_counter_items(document(**mapping), "1", []) == {}
    text, _ = generate(tmp_path, document(**mapping))
    assert "counter_items" not in text
