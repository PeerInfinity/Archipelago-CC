"""The goal of a game, read from its own function at the end of an export (``reread_goal`` in ``rule_repair.py``).
Every game here is made up.
"""
import itertools
import json
import logging
from types import SimpleNamespace

import pytest

from BaseClasses import MultiWorld
from exporter import rule_repair
from exporter.analyzer.built_rules.held_items import for_held_items
from exporter.rule_repair import reread_goal

P = 1
ITEMS = {"Key": [], "Sword": [], "Red Bone": ["Bones"], "Blue Bone": ["Bones"], "Coin": []}
OLD = {"type": "helper", "name": "nowhere"}


class Held:
    """A state with some items."""

    def __init__(self, items):
        self.items = list(items)

    def count(self, item, player):
        return self.items.count(item)

    def has(self, item, player, count=1):
        return self.count(item, player) >= count

    def has_all(self, items, player):
        return all(self.has(i, player) for i in items)

    def has_any(self, items, player):
        return any(self.has(i, player) for i in items)

    def has_all_counts(self, counts, player):
        return all(self.has(i, player, n) for i, n in counts.items())

    def has_from_list(self, items, player, count):
        return sum(self.count(i, player) for i in items) >= count

    def has_from_list_unique(self, items, player, count):
        return sum(self.has(i, player) for i in items) >= count

    def has_group(self, group, player, count=1):
        return self.has_from_list([i for i, groups in ITEMS.items() if group in groups], player, count)


def check(item, count=None):
    return {"type": "item_check", "item": item, **({"count": count} if count else {})}


def goal_page(node, held):
    """What the page's goal check makes of a node: it knows only the held items. None for "can't say"."""
    kind = node.get("type") or node["rule"]
    if kind == "constant":
        return node["value"]
    if kind == "item_check":
        return held.count(node["item"], P) >= node.get("count", 1)
    if kind in ("and", "or"):
        found = [goal_page(c, held) for c in node["conditions"]]
        decides = kind == "or"
        return decides if decides in found else None if None in found else not decides
    if kind == "not":
        inner = goal_page(node["condition"], held)
        return None if inner is None else not inner
    if kind == "compare":
        left, right = goal_page(node["left"], held), goal_page(node["right"], held)
        return {">": left > right, ">=": left >= right, "<": left < right, "<=": left <= right}[node["op"]]
    if kind == "binary_op" and node["op"] == "+":
        return goal_page(node["left"], held) + goal_page(node["right"], held)
    if kind in ("CountItem", "HasFromList", "HasFromListUnique"):
        args = node["args"]
        if kind == "CountItem":
            return held.count(args["item_name"], P)
        return getattr(held, {"HasFromList": "has_from_list", "HasFromListUnique": "has_from_list_unique"}[kind])(
            args["item_names"], P, args["count"])
    return None


@pytest.fixture
def start(monkeypatch):
    """The items a player starts with."""
    items = []
    monkeypatch.setattr(rule_repair, "CollectionState", lambda multiworld: Held(items))
    return items


def export(goal, today=OLD):
    """(whether the goal was read, the goal written, the whole export)"""
    info = {} if today is None else {"completion_condition": today}
    data = {"game_info": {"1": info}, "items": {"1": {i: {"groups": g} for i, g in ITEMS.items()}},
            "helpers": {"1": {"kept": check("Key")}}, "regions": {"1": {}}}
    world = SimpleNamespace(multiworld=MultiWorld(1), player=P, item_name_to_id=dict.fromkeys(ITEMS, 1),
                            item_name_groups={})
    done = reread_goal(data, P, world, goal)
    return done, info.get("completion_condition"), data


def strong(state):
    return state.has_all(["Key", "Sword"], P)


GOALS = {
    "has": lambda state: state.has("Key", P),
    "has all": lambda state: state.has_all(["Key", "Sword"], P),
    "has any": lambda state: state.has_any(["Key", "Sword"], P),
    "counts": lambda state: state.has_all_counts({"Coin": 2, "Key": 1}, P),
    "list": lambda state: state.has_from_list(["Coin", "Key"], P, 2),
    "different ones": lambda state: state.has_from_list_unique(["Coin", "Key", "Sword"], P, 2),
    "group": lambda state: state.has_group("Bones", P, 2),
    "sum": lambda state: state.count("Coin", P) + state.count("Key", P) > 2,
    "helper": lambda state: strong(state) and state.has("Coin", P, 2),
    "either": lambda state: strong(state) or state.has("Coin", P, 2),
}


@pytest.mark.parametrize("today", [OLD, None], ids=["unreadable today", "none today"])
@pytest.mark.parametrize("name", GOALS)
def test_the_page_answers_as_the_game_does(start, name, today):
    """Never early and never late, whatever is held."""
    done, goal, _ = export(GOALS[name], today)
    assert done
    answers = set()
    for counts in itertools.product(range(3), repeat=len(ITEMS)):
        held = Held(i for i, n in zip(ITEMS, counts) for _ in range(n))
        answers.add(GOALS[name](held))
        assert goal_page(goal, held) is GOALS[name](held), held.items
    assert answers == {True, False}


def test_the_shapes(start):
    assert export(GOALS["has"])[1] == check("Key")
    assert export(GOALS["has all"])[1] == {"type": "and", "conditions": [check("Key"), check("Sword")]}
    assert export(GOALS["has any"])[1] == {"type": "or", "conditions": [check("Key"), check("Sword")]}
    # An "and" in an "and" is one, and no helper is left
    assert export(GOALS["helper"])[1] == {"type": "and", "conditions": [check("Key"), check("Sword"), check("Coin", 2)]}


def test_a_plain_goal_keeps_its_shape(start):
    assert export(GOALS["has"], check("Key"))[1] == check("Key")


def test_only_the_goal_changes(start):
    _, _, data = export(GOALS["has all"])
    _, _, before = export(lambda state: nowhere(state))
    for part in ("helpers", "items", "regions"):
        assert data[part] == before[part]


def nowhere(state):
    try:
        return state.has("Key", P)
    except KeyError:
        return False


@pytest.mark.parametrize("today", [OLD, check("Key"), None])
def test_a_refused_goal_stays(start, today):
    done, goal, _ = export(nowhere, today)
    assert not done and goal == today


def test_a_reader_that_throws_keeps_the_goal_with_one_line_in_the_log(start, monkeypatch, caplog):
    def read(self, rule):
        raise ZeroDivisionError("oops")
    monkeypatch.setattr(rule_repair.BuiltRuleReader, "read", read)
    with caplog.at_level(logging.WARNING):
        assert export(GOALS["has"])[:2] == (False, OLD)
    assert len(caplog.records) == 1 and "oops" in caplog.text


def test_a_rule_builder_goal_stays(start):
    today = {"rule": "Has", "args": {"item_name": "Key"}}
    assert export(GOALS["has all"], today)[:2] == (False, today)


@pytest.mark.parametrize("ask", [lambda state: state.can_reach_region("Summit", P) and state.has("Key", P),
                                 lambda state: state.can_reach_location("Summit", P) and state.has("Key", P)],
                         ids=["region", "location"])
def test_a_goal_about_a_place_stays_unreadable(start, ask):
    """The page must not take the item part for the whole goal."""
    done, goal, _ = export(ask)
    assert done and goal_page(goal, Held(ITEMS)) is None
    assert goal_page(goal, Held([])) is not True


def test_a_goal_reached_from_the_start_is_not_written(start):
    start.append("Key")
    assert export(GOALS["has"], None)[:2] == (False, None)
    assert export(GOALS["has all"], None)[0]


@pytest.mark.parametrize("value", [True, False])
def test_a_constant_goal_stays(start, value):
    assert export(lambda state: value, None)[:2] == (False, None)
    assert export(lambda state: value)[:2] == (False, OLD)


def test_a_question_with_an_unknown_part_is_left_alone():
    node = {"type": "state_method", "method": "has_all", "args": [{"type": "name", "name": "items"}]}
    assert for_held_items(node, None) == node


def test_a_whole_export_has_the_goal():
    """The goal of the game goes through the last step of an export, and nothing else changes with it."""
    from exporter.exporter import prepare_export_data
    from test.general import setup_multiworld
    from worlds import AutoWorldRegister

    def exported(goal):
        multiworld = setup_multiworld([AutoWorldRegister.world_types["APQuest"]], seed=1)
        multiworld.completion_condition[1] = goal
        data = prepare_export_data(multiworld)
        return data["game_info"]["1"].pop("completion_condition"), json.dumps(data, default=str, sort_keys=True)

    names = ["Key", "Sword"]
    goal, rest = exported(lambda state: state.has_all(names, 1))
    assert goal == {"type": "and", "conditions": [check("Key"), check("Sword")]}
    assert rest == exported(lambda state: state.has("Key", 1))[1]
