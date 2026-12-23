"""The game's named functions stay helpers when the exporter reads a rule (``built_rules/named.py``), and the size
limit on what is read (``rule_repair.py``). Every rule here is made up.
"""
import itertools
import json
import logging
import os
import random
import subprocess
import sys
from collections import Counter
from pathlib import Path

import pytest

from BaseClasses import CollectionState, Item, ItemClassification, MultiWorld
from exporter import rule_repair
from exporter.rule_repair import MAX_GROWTH_BYTES, RuleSources, largest_allowed, reread_rules


# ---------------------------------------------------------------- a small game
class World:
    """A world: its options differ per player."""
    game = "Made Up"
    item_name_to_id = {"Muscle": 1, "Glove": 2, "Fins": 3, "Boat": 4, "Air": 5, "Red Bone": 6, "Blue Bone": 7,
                       "Coin": 8, **{f"Item {n}": 10 + n for n in range(20)}}
    item_name_groups = {"Bones": {"Red Bone", "Blue Bone"}}

    def __init__(self, player=1, need=2):
        self.multiworld = MultiWorld(1)
        self.multiworld.worlds = {1: self}
        self.random = random.Random(1)
        self.player, self.need = player, need
        self.logic = Logic(self)


class Logic:
    def __init__(self, world):
        self.world, self.player = world, world.player

    def strong(self, state):
        return state.has("Muscle", self.player, self.world.need)

    def lifts(self, state, weight, heavy=False):
        return self.strong(state) and state.has("Glove", self.player, weight + heavy)


class Boss:
    """One object of many; its methods can't go by their name."""

    def __init__(self, player, item):
        self.player, self.item = player, item

    def beaten(self, state):
        return state.has(self.item, self.player)


def can_swim(state, player):
    return state.has("Fins", player) or state.has("Boat", player)


def can_dive(state, player, depth):
    return can_swim(state, player) and state.has("Air", player, depth)


def coins(state, player, extra):
    return state.count("Coin", player) + 5 * state.count("Bag", player) + extra


def always(state, player):
    return True


def Has(state, player):  # noqa: N802 - a Rule Builder rule is called so too
    return can_swim(state, player) and state.has("Air", player)


def cannot_be_read(state, player):
    try:
        return can_swim(state, player)
    except KeyError:
        return False


def asks_itself(state, player):
    return can_swim(state, player) and asks_itself(state, player)


def takes_a_rule(state, rule):
    return rule(state)


def changes_its_list(state, player, names):
    names.append("Air")
    return state.has_all(names, player)


def uses_that(state, player):
    names = ["Fins"]
    return changes_its_list(state, player, names) and state.has("Boat", player, len(names))


def helper(name, *args):
    return {"type": "helper", "name": name, **({"args": list(args)} if args else {})}


def constant(value):
    return {"type": "constant", "value": value}


def check(item, count=1):
    return {"type": "item_check", "item": item, **({"count": count} if count != 1 else {})}


LOST = helper("nowhere")
UNREADABLE = {"type": "not", "condition": {"type": "error", "message": "no form for this"}}


def export(rules, old_rules=None, helpers=None, player=1, **other):
    """Export data with one place per rule function."""
    old_rules = old_rules or {}
    spots = [{"name": name, "access_rule": old_rules.get(name, check("Old"))} for name in rules]
    sources = RuleSources()
    for name, rule in rules.items():
        sources.add(player, "locations", "Cave", name, rule, False)
    data = {"regions": {str(player): {"Cave": {"locations": spots}}}, "world": {}, **other}
    if helpers is not None:
        data["helpers"] = {str(player): helpers}
    return data, sources


def read(rules, world=None, **given):
    """The new rules by name, and the helper table."""
    data, sources = export(rules, **given)
    player = str(given.get("player", 1))
    reread_rules(data, sources, int(player), world)
    return {s["name"]: s["access_rule"] for s in data["regions"][player]["Cave"]["locations"]}, \
        data.get("helpers", {}).get(player, {})


def answer(node, state, helpers, player=1):
    """What the page makes of a node."""
    kind = node["type"]
    if kind == "helper":
        body = helpers[node["name"]]
        return answer(body.get("body", body), state, helpers, player)
    if kind == "constant":
        return node["value"]
    if kind in ("and", "or"):
        return (all if kind == "and" else any)(answer(n, state, helpers, player) for n in node["conditions"])
    if kind == "item_check":
        return state.has(node["item"], player, node.get("count", 1))
    if kind == "state_method":
        first, *rest = [a["value"] for a in node["args"]]
        return getattr(state, node["method"])(first, player, *rest)
    left, right = answer(node["left"], state, helpers, player), answer(node["right"], state, helpers, player)
    return {"+": lambda: left + right, "*": lambda: left * right, ">=": lambda: left >= right}[node["op"]]()


class Inventory:
    def __init__(self, player, items):
        self.prog_items = {player: Counter(items)}


for _name, _method in vars(CollectionState).items():
    if _name.startswith(("has", "count")):
        setattr(Inventory, _name, _method)


# ---------------------------------------------------------------- names
def test_a_named_function_stays_a_call_with_its_body_written_once():
    rules, helpers = read({"a": lambda state: can_swim(state, 1),
                           "b": lambda state: can_swim(state, 1) and state.has("Key", 1),
                           "c": lambda state: can_dive(state, 1, 3)})
    assert rules == {"a": helper("can_swim"), "c": helper("can_dive", constant(3)),
                     "b": {"type": "and", "conditions": [helper("can_swim"), check("Key")]}}
    assert helpers == {
        "can_swim": {"type": "or", "conditions": [check("Fins"), check("Boat")]},
        "can_dive": {"params": ["depth"],
                     "body": {"type": "and", "conditions": [helper("can_swim"), check("Air", 3)]}}}


def test_another_argument_is_another_helper():
    rules, helpers = read({str(n): lambda state, n=n: can_dive(state, 1, n) for n in (1, 2, 1, 3)})
    assert [rules[n]["name"] for n in "123"] == ["can_dive", "can_dive__2", "can_dive__3"]
    assert [helpers[rules[n]["name"]]["body"]["conditions"][1] for n in "123"] == \
        [check("Air"), check("Air", 2), check("Air", 3)]


def test_a_number_stays_a_call_too():
    rule = lambda state: coins(state, 1, 2) >= 9  # noqa: E731
    rules, helpers = read({"shop": rule})
    assert rules["shop"]["left"] == helper("coins", constant(2))
    for n in range(4):
        state = Inventory(1, {"Coin": n, "Bag": 1})
        assert answer(rules["shop"], state, helpers) == rule(state)


def test_a_method_stays_a_call_only_where_the_name_says_whose_it_is():
    world = World()
    outside = Logic(world)  # knows its world; the world doesn't know it (Blasphemous)
    del world.logic
    held = World()
    rules, helpers = read({"a": lambda state: outside.lifts(state, 1, heavy=True)}, world)
    assert rules["a"] == helper("lifts", constant(1), constant(True)) and set(helpers) == {"lifts", "strong"}
    assert read({"a": lambda state: held.logic.strong(state)}, held)[0]["a"] == helper("strong")
    boss = Boss(1, "Sword")
    assert read({"a": boss.beaten}, world) == ({"a": check("Sword")}, {})


def test_functions_that_are_written_out():
    def inside(state, player):
        return state.has("Key", player)
    rules, helpers = read({"open": lambda state: always(state, 1), "inside": lambda state: inside(state, 1),
                           "rule": lambda state: takes_a_rule(state, lambda state: state.has("Key", 1)),
                           "list": lambda state: uses_that(state, 1)})
    assert rules["open"] == constant(True)
    assert rules["inside"] == check("Key")
    assert rules["rule"] == check("Key")
    assert helpers["uses_that"]["conditions"][-1] == check("Boat", 2)  # the change of the list was seen


@pytest.mark.parametrize("function", [cannot_be_read, asks_itself])
def test_a_function_that_cannot_be_read_leaves_the_rule_and_no_helper(function):
    rules, helpers = read({"a": lambda state: function(state, 1)}, helpers={"mine": check("A")})
    assert rules == {"a": check("Old")} and helpers == {"mine": check("A")}
    rules, helpers = read({"a": lambda state: can_dive(state, 1, 2) and function(state, 1),
                           "b": lambda state: state.has("Key", 1)})
    assert rules == {"a": check("Old"), "b": check("Key")} and helpers == {}


def test_a_name_that_is_taken_gets_a_number():
    # by a helper of today that a rule still calls, and by a rule kind the page answers first
    old = check("Snorkel")
    rules, helpers = read({"kept": lambda state: cannot_be_read(state, 1), "new": lambda state: can_swim(state, 1),
                           "kind": lambda state: Has(state, 1)},
                          old_rules={"kept": helper("can_swim")}, helpers={"can_swim": old})
    assert rules["kept"] == helper("can_swim") and helpers["can_swim"] == old
    assert rules["new"] == helper("can_swim__2") and rules["kind"] == helper("Has__2")


def test_the_same_body_as_today_is_not_written_twice():
    body = {"type": "or", "conditions": [check("Fins"), check("Boat")]}
    rules, helpers = read({"kept": lambda state: cannot_be_read(state, 1), "new": lambda state: can_swim(state, 1)},
                          old_rules={"kept": helper("can_swim")}, helpers={"can_swim": body})
    assert rules["new"] == helper("can_swim") and helpers == {"can_swim": body}


def test_a_helper_of_today_goes_only_when_nothing_names_it():
    old = {"unused": check("A"), "in_a_helper": check("A"), "called": helper("in_a_helper"),
           "in_the_file": check("A"), "for_an_item": check("A")}
    rules = {"kept": lambda state: cannot_be_read(state, 1), "new": lambda state: state.has("Key", 1)}
    given = dict(old_rules={"kept": helper("called")}, helpers=old, game_info={"1": {"rule": "in_the_file"}})
    data, sources = export(rules, **given)
    data["regions"]["1"]["Cave"]["locations"][0]["item_rule"] = helper("for_an_item")
    reread_rules(data, sources, 1)
    assert list(data["helpers"]["1"]) == ["in_a_helper", "called", "in_the_file", "for_an_item"]
    del rules["new"]  # nothing is read: nothing is dropped
    assert read(rules, **given)[1] == old


def test_two_players_with_different_options():
    worlds = {1: World(1, need=2), 2: World(2, need=4)}
    data, sources = {"regions": {}, "helpers": {}, "world": {}}, RuleSources()
    for player, world in worlds.items():
        one, _ = export({"a": None}, player=player)
        data["regions"].update(one["regions"])
        sources.add(player, "locations", "Cave", "a", lambda state, w=world: w.logic.lifts(state, 1), False)
    for player, world in worlds.items():
        reread_rules(data, sources, player, world)
    for player, world in worlds.items():
        rule = data["regions"][str(player)]["Cave"]["locations"][0]["access_rule"]
        assert rule == helper("lifts", constant(1))
        assert data["helpers"][str(player)]["strong"] == check("Muscle", world.need)
        # the same as when the player is alone
        assert read({"a": lambda state, w=world: w.logic.lifts(state, 1)}, world, player=player)[1] == \
            data["helpers"][str(player)]


# ---------------------------------------------------------------- what the world keeps on the state
class Collector(World):
    """Counts different bones, all coins, and the most coins ever had."""

    def __init__(self):
        super().__init__()
        self.multiworld.itempool = [Item(name, ItemClassification.progression, n, 1) for n, name in enumerate(
            ["Red Bone", "Red Bone", "Blue Bone", "Coin", "Coin", "Coin"])]

    def count(self, state, item, change):
        held = state.prog_items[1]
        before = held[item.name]
        held[item.name] += change
        if item.name.endswith("Bone") and (not before or not held[item.name]):
            held["bones"] += change
            held["weight"] += change * (3 if item.name == "Red Bone" else 5)
        if item.name == "Coin":
            held["purse"] = held["Coin"] * held["Coin"]
        return True

    def collect(self, state, item):
        return self.count(state, item, 1)

    def remove(self, state, item):
        return self.count(state, item, -1)


def test_a_counter_of_different_items_is_a_sum_over_them():
    rules, _ = read({"has": lambda state: state.has("bones", 1, 2), "one": lambda state: state.has("bones", 1),
                     "count": lambda state: state.count("bones", 1) >= 2,
                     "table": lambda state: state.prog_items[1]["bones"] >= 2}, Collector())
    both = {"type": "and", "conditions": [check("Blue Bone"), check("Red Bone")]}
    assert rules == {"has": both, "count": both, "table": both,
                     "one": {"type": "state_method", "method": "has_from_list_unique",
                             "args": [constant(["Blue Bone", "Red Bone"]), constant(1)]}} or \
        rules["one"] == {"type": "or", "conditions": both["conditions"]}


def test_first_copies_can_count_differently():
    from test.test_rule_reader import answer as full_answer
    for need in (3, 4, 6):
        rule = read({"a": lambda state: state.prog_items[1]["weight"] >= need}, Collector())[0]["a"]
        for red, blue in ((0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1)):
            state = CollectionState(Collector().multiworld)
            state.prog_items[1].update({"Red Bone": red, "Blue Bone": blue})
            assert bool(full_answer(rule, state)) == (3 * bool(red) + 5 * bool(blue) >= need), (need, red, blue)


def test_a_counter_the_page_does_not_follow_is_not_read():
    rule = {"a": lambda state: state.prog_items[1]["purse"] >= 4}
    assert read(rule, Collector())[0]["a"] == check("Old")
    # one that the file explains is
    followed = {"progression_mapping": {"1": {"purse": {"type": "additive", "items": {"Coin": 1}}}}}
    assert read(rule, Collector(), **followed)[0]["a"]["type"] in ("item_check", "compare")


def test_an_item_group_is_counted_by_its_items():
    rules, _ = read({"a": lambda state: state.count_group("Bones", 1) >= 2,
                     "b": lambda state: state.count_group("Nothing", 1) >= 2}, World())
    assert "count_group" not in str(rules["a"]) and "Blue Bone" in str(rules["a"]) and rules["b"] == check("Old")


def cached(state, player):
    if player not in state.answers:
        state.answers[player] = state.has("Fins", player)
    return state.answers[player]


def test_a_cache_on_the_state_starts_empty(monkeypatch):
    monkeypatch.setattr(CollectionState, "init_mixin", lambda self, multiworld: setattr(self, "answers", {}),
                        raising=False)
    monkeypatch.setattr(CollectionState, "additional_init_functions", [CollectionState.init_mixin])
    rules, helpers = read({"a": lambda state: cached(state, 1), "b": lambda state: cached(state, 1)}, Collector())
    assert rules == {"a": helper("cached"), "b": helper("cached")} and helpers == {"cached": check("Fins")}

    # but what items change is no cache
    def collect(self, state, item):
        state.answers[item.name] = True
        return True
    monkeypatch.setattr(Collector, "collect", collect)
    assert read({"a": lambda state: cached(state, 1)}, Collector())[0]["a"] == check("Old")


def test_what_one_branch_puts_on_the_state_is_not_certain_for_other_rules(monkeypatch):
    """The answer of `was_here` is worked out in the branch that adds the place, and used again outside of it."""
    monkeypatch.setattr(CollectionState, "init_mixin", lambda self, multiworld: setattr(self, "visited", []),
                        raising=False)
    monkeypatch.setattr(CollectionState, "additional_init_functions", [CollectionState.init_mixin])

    def was_here(state):
        return "Cave" in state.visited

    def rule(state):
        if state.has("Fins", 1):
            state.visited.append("Cave")
            if was_here(state) and state.has("Boat", 1):
                return True
        return was_here(state) and state.has("Air", 1)
    rules, helpers = read({"a": rule}, Collector())
    for items in itertools.product((0, 1), repeat=3):
        state = CollectionState(Collector().multiworld)
        state.prog_items[1].update(dict(zip(("Fins", "Boat", "Air"), items)))
        assert bool(answer(rules["a"], state, helpers)) == bool(items[0] and (items[1] or items[2])), (items, rules)


# ---------------------------------------------------------------- the size limit
def sized(rules, sizes, old_rules=None, helpers=None):
    """An export whose file size is looked up: by the rule of the first place, 'nothing' where all are of today."""
    data, sources = export(rules, old_rules, helpers)
    before = json.dumps(data)
    asked = []

    def file_size():
        spots = data["regions"]["1"]["Cave"]["locations"]
        changed = "".join(s["name"] for s in spots if s["access_rule"] != (old_rules or {}).get(s["name"], check("Old")))
        asked.append(changed)
        return sizes[changed]
    done = reread_rules(data, sources, 1, None, file_size)
    changed = [s["name"] for s in data["regions"]["1"]["Cave"]["locations"] if s["access_rule"] != check("Old")
               and s["access_rule"] not in (LOST, UNREADABLE)]
    return changed, done, asked, json.dumps(data) == before


LONG = {"a": lambda state: state.has_all(["A", "B", "C"], 1), "b": lambda state: can_swim(state, 1)}
MB = 1_000_000


@pytest.mark.parametrize("today, new, fits", [
    (2 * MB, 4 * MB, True), (2 * MB, 4 * MB + 1, False),  # twice as large
    (MB // 10, MB // 10 + MB, True), (MB // 10, MB // 10 + MB + 1, False)])  # 1 MB larger
def test_just_under_and_just_over_the_limit(today, new, fits):
    changed, _, _, same = sized(LONG, {"": today, "ab": new}, helpers={"mine": check("A")})
    assert changed == (["a", "b"] if fits else []) and same is not fits


def test_the_limit_is_that_of_the_file_with_the_incomplete_rules_read():
    # the file without any reading is small; that doesn't count
    lost = {"a": LOST}
    assert sized(LONG, {"": MB, "a": 4 * MB, "ab": 8 * MB}, lost)[0] == ["a", "b"]
    changed, done, _, _ = sized(LONG, {"": MB, "a": 4 * MB, "ab": 8 * MB + 1}, lost)
    assert changed == ["a"] and done["too large with every rule"] == 1


def test_a_large_file_is_better_than_one_with_a_rule_that_cannot_be_read(caplog):
    sizes = {"": MB, "ab": 9 * MB, "b": 9 * MB}
    with caplog.at_level(logging.INFO):
        changed, done, _, _ = sized(LONG, sizes, {"a": UNREADABLE})
    assert changed == ["a", "b"] and done["large, but needed"] == 1 and "'a' in 'Cave'" in caplog.text
    # a rule that can't be read either way doesn't count
    both_ways = {"a": lambda state: cannot_be_read(state, 1), "b": LONG["b"]}
    changed, done, _, same = sized(both_ways, sizes, {"a": UNREADABLE})
    assert changed == [] and same and done["too large with every rule"] == 1


def test_rules_of_today_with_tuples_as_keys():
    """As in Yacht Dice: the rules are cleaned only when the file is written."""
    old = {"type": "constant", "value": {("Dice", 2): 1}}
    data, sources = export(LONG, {"a": old})
    done = reread_rules(data, sources, 1, None, lambda: MB)
    assert done["read"] == 2 and not done["failed"]


def test_a_fault_while_reading_costs_only_the_new_rules(caplog):
    data, sources = export(LONG, {"a": UNREADABLE})
    before, asked = json.dumps(data), []

    def file_size():
        asked.append(json.dumps(data))
        if len(asked) == 2:
            raise ValueError("no size")
        return MB
    done = reread_rules(data, sources, 1, None, file_size)
    assert done["failed"] == 1 and json.dumps(data) == before and "failed, all are kept" in caplog.text


def test_a_fault_while_the_new_rules_are_in_place(monkeypatch):
    def broken(*_):
        raise KeyError("no table")
    monkeypatch.setattr(rule_repair, "helper_table", broken)
    data, sources = export(LONG, {"a": UNREADABLE})
    before = json.dumps(data)
    assert reread_rules(data, sources, 1, None, lambda: MB)["failed"] == 1 and json.dumps(data) == before


def ItemCheck(state, player):
    return state.has("Fins", player)


def test_a_helper_never_has_the_name_of_a_rule_of_the_page():
    assert "ItemCheck" in rule_repair.PAGE_RULES
    assert read({"a": lambda state: ItemCheck(state, 1)})[0]["a"] == helper("ItemCheck__2")


def test_such_a_file_has_an_end_too(monkeypatch, caplog):
    monkeypatch.setattr(rule_repair, "MAX_GROWTH_BYTES", 10)
    assert sized(LONG, {"": 5, "ab": 900}, {"a": UNREADABLE})[0] == ["a", "b"]
    monkeypatch.setattr(rule_repair, "RUNAWAY_BYTES", 20)
    with caplog.at_level(logging.WARNING):
        assert sized(LONG, {"": 5}, {"a": UNREADABLE})[3]
    assert "can't be read by the page" in caplog.text


def test_no_size_is_asked_for_where_the_rules_got_shorter():
    long = {"type": "and", "conditions": [check("A very long name of an item indeed")] * 20}
    assert sized(LONG, {}, {"a": long, "b": long})[::2] == (["a", "b"], [])


def test_reading_stops_when_the_rules_are_too_long(monkeypatch):
    monkeypatch.setattr(rule_repair, "MAX_GROWTH_BYTES", 60)
    rules = {name: lambda state, n=n: state.has(f"Item {n}", 1) for n, name in enumerate("abcdefgh")}
    read_so_far = []
    reader = rule_repair.BuiltRuleReader.read
    monkeypatch.setattr(rule_repair.BuiltRuleReader, "read",
                        lambda self, rule: read_so_far.append(rule) or reader(self, rule))
    changed, _, _, same = sized(rules, {"": 50})
    assert same and 1 < len(read_so_far) < 8
    # the file with the incomplete rules is larger, so there is more room: read again, and to the end this time
    changed, _, _, _ = sized(rules, {"": 50, "a": 900, "abcdefgh": 1000}, {"a": LOST})
    assert changed == list(rules)


def test_only_a_runaway_leaves_incomplete_rules_unread(monkeypatch, caplog):
    monkeypatch.setattr(rule_repair, "MAX_GROWTH_BYTES", 10)
    monkeypatch.setattr(rule_repair, "RUNAWAY_BYTES", 20)
    with caplog.at_level(logging.WARNING):
        assert sized(LONG, {"": 5}, {"a": LOST})[3]
    assert "even the incomplete" in caplog.text


def test_the_limit_itself():
    assert largest_allowed(10) == 10 + MAX_GROWTH_BYTES and largest_allowed(5 * MB) == 10 * MB


def test_the_parts_of_a_rule_have_the_order_of_the_export():
    """An export sorts them, so a rule that was read again differs only where it says something else."""
    from exporter.exporter import sort_rule_for_consistency
    data, sources = export({"a": lambda state: state.has("D", 1) and (state.has("C", 1) or state.has("B", 1))}, {})
    reread_rules(data, sources, 1)
    rule = data["regions"]["1"]["Cave"]["locations"][0]["access_rule"]
    assert rule == sort_rule_for_consistency(rule)
    assert [json.dumps(part).count('"or"') for part in rule["conditions"]] == [1, 0]
    assert [part["item"] for part in rule["conditions"][0]["conditions"]] == ["B", "C"]


@pytest.fixture
def rules_are_saved(monkeypatch):
    """The exporter writes no file where the settings don't say so, as in CI."""
    from worlds.json_tools_installer.json_tools_settings import get_json_tools_settings
    monkeypatch.setattr(get_json_tools_settings(), "save_rules_json", True)
    monkeypatch.setattr(get_json_tools_settings(), "use_tracking_mode_config", False)


def test_the_file_size_is_that_of_the_written_file(tmp_path, rules_are_saved):
    from exporter.exporter import _player_file_size, export_game_rules, prepare_export_data
    from test.general import setup_multiworld
    from worlds import AutoWorldRegister

    game = AutoWorldRegister.world_types["APQuest"]
    multiworld = setup_multiworld([game, game], seed=1)
    sizes = [_player_file_size(prepare_export_data(multiworld), multiworld, player) for player in (1, 2)]
    export_game_rules(multiworld, str(tmp_path), "AP_1")
    assert sizes == [(tmp_path / f"AP_1_P{player}_rules.json").stat().st_size for player in (1, 2)]


def rules_with_sets():
    world = World()
    names = {f"Item {n}" for n in range(20)}
    return read({"a": lambda state: world.logic.lifts(state, 1) and state.has_any(names, 1),
                 "b": lambda state: can_dive(state, 1, 2) or can_dive(state, 1, 3)}, world,
                helpers={"unused": check("A")})


def test_the_same_file_whatever_the_hash_seed():
    code = "import json, test.test_rule_reader_helpers as t; print('RULES', json.dumps(t.rules_with_sets()))"
    outputs = {subprocess.run([sys.executable, "-c", code], text=True, check=True, capture_output=True,
                              cwd=Path(__file__).parent.parent, env={**os.environ, "PYTHONHASHSEED": str(seed)}
                              ).stdout.partition("RULES")[2] for seed in range(3)}
    assert len(outputs) == 1 and "can_dive__2" in outputs.pop()


def test_a_whole_export_keeps_a_helper_and_the_page_format_too(tmp_path, rules_are_saved):
    from exporter.exporter import export_game_rules
    from test.general import setup_multiworld
    from worlds import AutoWorldRegister

    multiworld = setup_multiworld([AutoWorldRegister.world_types["APQuest"]], seed=1)
    location = next(iter(multiworld.get_locations(1)))
    location.access_rule = lambda state: can_dive(state, 1, 3)
    export_game_rules(multiworld, str(tmp_path), "AP_1")
    written = json.loads((tmp_path / "AP_1_rules.json").read_text())
    rule, = [spot["access_rule"] for region in written["regions"]["1"].values() for spot in region["locations"]
             if spot["name"] == location.name]
    assert rule["rule"] == "can_dive" and rule["_original_ast_type"] == "helper" and len(rule["args"]) == 1
    assert written["helpers"]["1"]["can_dive"]["params"] == ["depth"] and "can_swim" in written["helpers"]["1"]
