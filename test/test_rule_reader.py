"""Rules the exporter reads from the game's own function (``exporter/analyzer/built_rules``), and how they get into
the export (``rule_completeness.py``, ``rule_repair.py``).

Every rule here is made up. Each one that can be read is compared with the real Python rule over many inventories.
"""
import dataclasses
import functools
import itertools
import json
import logging
import math
import operator
import random
import re
from collections import Counter
from pathlib import Path

import pytest

from BaseClasses import CollectionState, Item, ItemClassification, MultiWorld, Region
from exporter.analyzer.built_rules import BuiltRuleReader, Unreadable
from exporter.analyzer.rule_completeness import PAGE_HELPERS, PAGE_NAMES, PAGE_RULES, RuleCompleteness, UNREADABLE_KINDS, unread_params
from exporter.rule_repair import RuleSources, reread_rules

P = 1
FRONTEND = Path(__file__).resolve().parent.parent / "frontend" / "modules" / "shared"


class Inventory:
    """Only the items of a CollectionState, with its own methods."""

    def __init__(self, items):
        self.prog_items = {P: Counter(items), 2: Counter()}


for _name, _method in vars(CollectionState).items():
    if _name.startswith(("has", "count")):
        setattr(Inventory, _name, _method)

INVENTORIES = [dict(zip("ABCD", counts)) for counts in itertools.product(range(2), range(3), range(4), range(2))]


def page_rest(left, right):
    """JavaScript's %, which has the sign of the left side."""
    return left - right * math.trunc(left / right)


def answer(node, state):
    """What the page makes of a node."""
    kind = node["type"]
    if kind == "constant":
        return node["value"]
    if kind in ("and", "or"):
        return (all if kind == "and" else any)(answer(n, state) for n in node["conditions"])
    if kind == "not":
        return not answer(node["condition"], state)
    if kind == "item_check":
        return state.has(node["item"], P, node.get("count", 1))
    if kind == "state_method":
        args = [answer(a, state) for a in node["args"]]
        return getattr(state, node["method"])(args[0], P, *args[1:])
    if kind == "helper":
        return {"int": int, "min": min, "max": max, "sqrt": math.sqrt, "floor": math.floor, "ceil": math.ceil}[
            node["name"]](*[answer(a, state) for a in node["args"]])
    if kind == "count_true":
        return sum(answer(n, state) for n in node["conditions"]) >= node["count"]
    if kind == "conditional":
        return answer(node["if_true" if answer(node["test"], state) else "if_false"], state)
    left, right = answer(node["left"], state), answer(node["right"], state)
    return {"+": operator.add, "-": operator.sub, "*": operator.mul, "/": operator.truediv, "//": operator.floordiv,
            "%": page_rest, "**": operator.pow, "==": operator.eq, "!=": operator.ne, ">=": operator.ge,
            ">": operator.gt, "<=": operator.le, "<": operator.lt}[node["op"]](left, right)


# ---------------------------------------------------------------- rules that can be read
def has(item, count=1):
    return lambda state: state.has(item, P, count)


def gate(previous, names, need):
    """A boss behind other bosses."""
    def rule(state, _previous=previous, _names=names, _need=need):
        return (_previous is None or _previous(state)) and sum(state.has(n, P) for n in _names) >= _need
    return rule


def score(state, vowels, need, guesses=1, yellow=False):
    total = 0
    for letter, points in {"A": 10, "B": 7, "C": 3, "D": 1}.items():
        if state.has(letter, P):
            total += points
    return state.has_from_list_unique(["A", "B"], P, vowels) and total >= need \
        and (not yellow or state.has("D", P)) and state.has("C", P, guesses)


class Logic:
    """Rules that ask other rules of the same object."""
    sizes = [["A"], ["B", "C"], ["D"]]

    def __init__(self):
        self.player = P
        self.base = lambda state: has("A")(state) or (has("B")(state) and has("C")(state))

    def pattern(self, n, extra=None):
        if extra is None:
            extra = lambda state: True  # noqa: E731
        return lambda state: self.base(state) and state.has_any(self.names(n), self.player) and extra(state)

    def names(self, n):
        result = []
        for i in range(len(self.sizes) - n):
            result += self.sizes[-i - 1]
        return result

    def some(self, amount, state):
        got = 0
        for n in range(3):
            if self.pattern(n)(state):
                got += 1
                if got >= amount:
                    return True
        return False


def runs_off_the_end(state):
    if state.has("A", P):
        return True


def counts_down(state):
    left = 3
    for letter in "ABC":
        if state.has(letter, P):
            left -= 1
    return left <= 1


def leaves_early(state):
    for letter in "ABCD":
        if not state.has(letter, P):
            if letter == "C":
                continue
            return letter == "D"
    return False


def skips(state):
    missing = 0
    for letter in "ABC":
        if state.has(letter, P):
            continue
        missing += 1
    return missing >= 2


def swaps(state):
    a, b = 1, 2
    if state.has("A", P):
        a, b = b, a
    if state.has("B", P):
        a = a + b
    return a * 3 > b + 2


def fresh_list(state):
    return ["A"]


def grows_its_list(state):
    names = fresh_list(state)
    names.append("B")
    return len(fresh_list(state)) == 1 and state.has_all(names, P)


class Purse:
    """An object made inside a rule."""
    worth = 2

    def __init__(self, state, items):
        self.state, self.items = state, items
        self.total = 0
        self.__secret = 1
        for item in items:
            if state.has(item, P):
                self.total += self.worth

    def __call__(self, need):
        return self.total >= need + self.__secret

    def __contains__(self, item):
        return self.state.has(item, P)

    def __getitem__(self, item):
        return self.state.count(item, P)

    def __len__(self):
        return self.state.count("C", P)


class BigPurse(Purse):
    worth = 3

    def __init__(self, state):
        super().__init__(state, "AB")
        self.total += state.count("C", P)


@dataclasses.dataclass
class Price:
    item: str
    amount: int = 2

    def paid(self, state):
        return state.count(self.item, P) >= self.amount


def list_of_what_you_have(state, need):
    have = []
    for item in "ABCD":
        if state.has(item, P):
            have.append(item)
    if state.has("C", P, 3):
        have += ["C2", "C3"]
    return len(have) >= need


def takes_one_out(state):
    left = ["A", "B", "C"]
    if state.has("A", P):
        left.remove("A")
    return all(state.has(k, P) for k in left)


def set_of_what_you_have(state):
    have = {"A"}
    if state.has("A", P):
        have.add("A")
    if state.has("B", P):
        have.add("B")
    if state.has("C", P):
        have.add("B")
    return len(have) >= 2


def key_on_both_sides(state):
    found = {}
    if state.has("A", P):
        found["n"] = 1
    else:
        found["n"] = state.count("C", P)
    found["n"] += 1
    return found["n"] >= 3


def tenths(state):
    total = 0.1
    for item in "ABCD":
        total += 0.1 * state.count(item, P)
    return total


def weights_until_enough(state, need):
    total = 0.0
    for item, weight in (("C", 0.35), ("B", 0.2), ("A", 0.15), ("D", 0.1)):
        for _ in range(state.count(item, P)):
            total += weight
            if total >= need:
                return True
    return False


def one_fraction_or_another(state):
    if state.has("A", P):
        share = 0.3 * state.count("C", P) + 0.1
    else:
        share = 0.1 * state.count("B", P) + 0.2 * state.count("C", P)
    return share


def either_side_adds(state, first):
    total = 0.1 * state.count("C", P) + 0.2 * state.count("B", P)
    if state.has("A", P):
        if first:
            total += 0.3 * state.count("D", P)
    elif not first:
        total += 0.3 * state.count("D", P)
    return total


def less_and_less(state):
    total = 1.7
    for item in "ABCD":
        total -= 0.3 * state.count(item, P)
    return total


def imports_inside(state):
    from math import ceil as up
    import itertools as it
    return state.count("C", P) >= up(1.2) and len(list(it.__name__)) == 9


def counts_down_a_list(state):
    names, found = ["A", "B", "C"], False
    while names:
        found = state.has(names[-1], P) or found
        names = names[:-1]
    return found


def not_both(state):
    if not state.has("A", P):
        return False
    if not state.has("B", P):
        return False
    return True


late = []
for level in (1, 2, 3):
    late.append(lambda state: state.has("C", P, level))
early = [lambda state, level=level: state.has("C", P, level) for level in (1, 2, 3)]
two_on_a_line = (lambda state: state.has("A", P)), (lambda state: state.has("B", P))
logic = Logic()
first_gate = gate(None, "AB", 1)
row = [1, 10, 2, True]

READABLE = {
    "a returned rule": has("C", 2),
    "a gate": first_gate,
    "a gate behind a gate": gate(first_gate, "BCD", 2),
    "a gate that needs nothing": gate(first_gate, "AB", 0),
    "a gate that can't be met": gate(first_gate, "A", 2),
    "a starred argument": lambda state: score(state, *row),
    "a default argument": lambda state: score(state, 1, 10),
    "a pattern": logic.pattern(1),
    "a pattern with a rule in it": logic.pattern(2, first_gate),
    "some of the rules": lambda state: logic.some(2, state),
    "a late bound loop variable": late[0],
    "a loop variable in a default": early[1],
    "first of two on a line": two_on_a_line[0],
    "second of two on a line": two_on_a_line[1],
    "a lambda is true": lambda state: (lambda state, x: False),
    "no return": lambda state: not runs_off_the_end(state),
    "counting down": counts_down,
    "leaving a loop early": leaves_early,
    "skipping in a loop": skips,
    "variables that change": swaps,
    "in steps of two": lambda state: state.count("C", P) * 2 >= 3,
    "weights": lambda state: not (state.count("C", P) * 2 + state.count("A", P) < 3),
    "exactly two": lambda state: sum(state.has(k, P) for k in "ABC") == 2,
    "never an odd number": lambda state: state.count("C", P) * 2 == 3,
    "one number or another": lambda state: (2 if state.has("A", P) else state.count("C", P)) >= 2,
    "all rules of a list": (lambda rules: lambda state: all(r(state) for r in rules))([first_gate, early[1]]),
    "any rule of a list": (lambda rules: lambda state: any(r(state) for r in rules))([early[2], logic.pattern(0)]),
    "a chained comparison": lambda state: 1 <= state.count("C", P) < 3,
    "either but not both": lambda state: state.has("A", P) != state.has("B", P),
    "a filtered list": lambda state: any(state.has(k, P) for k in "ABCD" if k not in "AC"),
    "a fresh list each time": grows_its_list,
    "the state's own table": lambda state: state.prog_items[P]["C"] >= 2,
    "the state's own table, asked nicely": lambda state: not state.prog_items[P].get("C", 0),
    "a list that depends on the state": lambda state: len([k for k in "AB" if state.has(k, P)]) < 2,
    "whether such a list has anything": lambda state: not [k for k in "AB" if state.has(k, P)],
    "a list with one sure element": lambda state: bool([k for k in "AB" if k == "A" or state.has(k, P)]),
    "an element of what you have": lambda state: "B" in [k for k in "AB" if state.has(k, P)],
    "all of what you have": lambda state: all(state.has(k, P, 2) for k in [k for k in "BC" if state.has(k, P)]),
    "any of what you have": lambda state: any(state.has(k, P, 2) for k in [k for k in "BC" if state.has(k, P)]),
    "a sum over what you have": lambda state: sum(n for k, n in {"A": 2, "B": 3}.items() if state.has(k, P)) >= 3,
    **{f"{n} of a list built up": lambda state, n=n: list_of_what_you_have(state, n) for n in range(1, 7)},
    "an element taken out": takes_one_out,
    "a set has each element once": set_of_what_you_have,
    "a key set on both sides": key_on_both_sides,
    "an object made on the way": lambda state: Purse(state, "ABD")(3),
    "an object with a parent": lambda state: BigPurse(state).total >= 5,
    "an object that contains": lambda state: "A" in Purse(state, ""),
    "an object with elements": lambda state: Purse(state, "")["C"] > 1,
    "the truth of an object with a length": lambda state: not Purse(state, ""),
    "a data class": lambda state: Price("C").paid(state) or Price("B", 1).paid(state),
    "importing inside": imports_inside,
    "a while loop": counts_down_a_list,
    "none missing": not_both,
    "some missing": lambda state: not not_both(state),
    "a rest": lambda state: state.count("C", P) % 2 == 1,
    **{f"a rest of something below zero, {n}": lambda state, n=n: (state.count("C", P) - 5) % 3 == n for n in range(3)},
    "a rest of a difference": lambda state: (state.count("B", P) - state.count("C", P)) % 2 == 1,
    "a rest of a rest": lambda state: ((state.count("C", P) - 5) // 2) % 4 >= 2,
    "whole parts": lambda state: (state.count("C", P) + state.count("B", P)) // 2 >= 2,
    "a square": lambda state: state.count("C", P) ** 2 > 3,
    "a product": lambda state: state.count("C", P) * state.count("B", P) == 4,
    "at most": lambda state: min(state.count("C", P), 2) + state.count("B", P) >= 3,
    "at least": lambda state: max(state.count("C", P), state.count("B", P), 1) == 1,
    "a root": lambda state: math.sqrt(state.count("C", P)) > 1.5,
    "rounded": lambda state: int(state.count("C", P) / 2) == 1 and math.ceil(state.count("C", P) / 2) == 2,
    **{f"tenths, {n}": lambda state, n=n: tenths(state) >= n / 10 for n in range(1, 9)},
    **{f"tenths from the other side, {n}": lambda state, n=n: n / 10 - 0.1 <= tenths(state) - 0.1 for n in range(1, 9)},
    **{f"a choice of fractions, {n}": lambda state, n=n: one_fraction_or_another(state) * 10 >= n
       for n in range(1, 11)},
    **{f"fractions added on the {first} side, {n}": lambda state, n=n, first=first:
       either_side_adds(state, first) * 10 >= n for n in range(1, 9) for first in (True, False)},
    **{f"fractions taken away, {n}": lambda state, n=n: less_and_less(state) * 10 >= n for n in range(-9, 17, 3)},
    "a sum of fractions less another": lambda state: 1 - tenths(state) - (0.2 * state.count("C", P) + 0.1) > 0.3,
    "a fraction of a sum": lambda state: (state.count("C", P) + state.count("B", P)) * 0.7 >= 2.1,
    "doubled, then a fraction": lambda state: state.count("C", P) * 2 * 0.35 >= 2.1,
    "a number is not None": lambda state: state.count("C", P) is not None and state.has("A", P),
}


@pytest.mark.parametrize("name", READABLE)
def test_a_read_rule_answers_as_the_game_does(name):
    rule = READABLE[name]
    node = BuiltRuleReader(P).read(rule)
    for items in INVENTORIES:
        state = Inventory(items)
        assert bool(answer(node, state)) == bool(rule(state)), (items, node)


def test_one_reader_gives_the_same_rules_as_a_new_one_for_each():
    reader = BuiltRuleReader(P)
    for rule in [*READABLE.values(), *READABLE.values()]:
        assert reader.read(rule) == BuiltRuleReader(P).read(rule)


def walk_with_a_list(state, here, ways, visited):
    if here in visited:
        return False
    visited.append(here)
    for item, there in ways[here]:
        if there is None:
            if state.has(item, P):
                return True
        elif state.has(item, P) and walk_with_a_list(state, there, ways, visited):
            return True
    return False


def walk_with_a_set(state, here, ways, visited):
    if here not in visited:
        visited.add(here)
        for item, there in ways[here]:
            if there is None:
                if state.has(item, P):
                    return True
            elif walk_with_a_set(state, there, ways, visited) and state.has(item, P):
                return True
    return False


def walk_that_asks_again_later(state, here, ways, visited):
    """It remembers a place only with an item, and asks for it after that branch has ended."""
    if state.has(ways[here][0][0], P):
        visited.append(here)
    for item, there in ways[here]:
        if there is None:
            if state.has(item, P):
                return True
        elif there not in visited and len(visited) < 4 and state.has(item, P):
            visited.append(there)
            if walk_that_asks_again_later(state, there, ways, visited):
                return True
    return here in visited and state.has("D", P)


def walk(function, ways, state):
    return function(state, 0, ways, set() if function is walk_with_a_set else [])


@pytest.mark.parametrize("function", [walk_with_a_list, walk_with_a_set, walk_that_asks_again_later])
def test_a_walk_that_remembers_where_it_was(function):
    """Overcooked! 2 goes over its map so. The maps are drawn at random, with ways that lead back."""
    draw, refused = random.Random(7), []
    for _ in range(60):
        places = range(draw.randint(2, 5))
        ways = [[(draw.choice("ABCD"), None if draw.random() < 0.3 else draw.choice(places))
                 for _ in range(draw.randint(1, 3))] for _ in places]
        try:
            node = BuiltRuleReader(P).read(functools.partial(walk, function, ways))
        except Unreadable as e:
            refused.append(str(e))
            continue
        for items in INVENTORIES:
            assert bool(answer(node, Inventory(items))) == walk(function, ways, Inventory(items)), (ways, items, node)
    # a walk may grow too large, but it always ends
    assert "nested too deep" not in refused
    assert len(refused) <= (6 if function is walk_that_asks_again_later else 0), refused


def test_turning_a_condition_twice_gives_it_back():
    from exporter.analyzer.built_rules.values import both, either, has, negate
    a, b, c = has("A"), has("B"), has("C")
    mixed = either(negate(a), negate(b), both(negate(c), a))
    assert negate(negate(mixed)) is mixed
    # one negation is less than two
    assert negate(both(a, b)).node == {"type": "not", "condition": both(a, b).node}


def test_no_negation_is_left_where_none_is_needed():
    """The world generator loses some of them."""
    assert BuiltRuleReader(P).read(not_both) == {"type": "and", "conditions": [check("A"), check("B")]}


def test_a_long_sum_is_no_deep_one():
    def depth(node):
        return 1 + max(map(depth, node.values())) if isinstance(node, dict) else 0
    node = BuiltRuleReader(P).read(lambda state: sum(n * state.count(f"Item {n}", P) for n in range(1, 300)) >= 9)
    assert depth(node) < 30


class Everything:
    """A world with two C and one of the other letters."""
    def __init__(self):
        self.multiworld = MultiWorld(1)
        self.multiworld.itempool = [Item(k, ItemClassification.progression, 1, P) for k in "ABCCD"]
        self.item_name_to_id = dict.fromkeys("ABCD", 1)


@pytest.mark.parametrize("need", [n / 20 for n in range(1, 40)])
def test_a_loop_as_long_as_a_count(need):
    """As in Overcooked! 2, where the weights are fractions."""
    node = BuiltRuleReader(P, None, Everything()).read(lambda state: weights_until_enough(state, need))
    for items in (i for i in INVENTORIES if i["B"] < 2 and i["C"] < 3):
        assert answer(node, Inventory(items)) == weights_until_enough(Inventory(items), need), items


def test_a_rest_of_a_number_of_items_stays_short():
    """It is never below zero, so % means the same in Python and on the page."""
    node = BuiltRuleReader(P).read(lambda state: (state.count("C", P) + state.count("B", P)) % 2 == 1)
    assert json.dumps(node).count("%") == 1


def test_reaching_a_place():
    region = Region("Cave", P, MultiWorld(1))
    assert BuiltRuleReader(P).read(lambda state: region.can_reach(state)) == {"type": "can_reach", "region": "Cave"}
    assert BuiltRuleReader(P).read(lambda state: state.can_reach("Top", "Location", P)) == {
        "type": "location_check", "location": "Top"}


# ---------------------------------------------------------------- rules that must be refused
class Trap:
    """Any use of it would run the game's code."""
    @property
    def names(self):
        raise SystemExit("the game's code ran")

    def __len__(self):
        raise SystemExit("the game's code ran")

    __bool__ = __eq__ = __len__
    __hash__ = None


trap, hits = Trap(), []


def loops_while(state):
    while state.has("A", P):
        pass
    return True


def tries(state):
    try:
        return state.has("A", P)
    except KeyError:
        return True


def asserts(state):
    assert state.has("A", P)
    return True


def sets_a_key_sometimes(state):
    found = {}
    if state.has("A", P):
        found["A"] = 1
    return len(found) == 1


class Watching:
    def __setattr__(self, name, value):
        super().__setattr__(name, not value)

    def __init__(self, state):
        self.seen = state.has("A", P)


class Doubling:
    def __init__(self, half):
        self.half = half

    @property
    def half(self):
        return self._half

    @half.setter
    def half(self, value):
        self._half = 2 * value


def asks_itself(state):
    return state.has("A", P) and asks_itself(state)


REFUSED = {
    "a rest of a fraction below zero": lambda state: (state.count("C", P) * 0.5 - 1) % 2 > 1,
    "while": loops_while,
    "try": tries,
    "endless": asks_itself,
    "a property with code": lambda state: not trap.names,
    "the truth of an object": lambda state: not trap,
    "the length of an object": lambda state: len(trap) == 0,
    "a comparison of an object": lambda state: trap == 1,
    "a change of the game's data": lambda state: hits.append(1) or True,
    "another player": lambda state: not state.has("A", 2),
    "None compared": lambda state: runs_off_the_end(state) != False,  # noqa: E712
    "a wrapped function": functools.lru_cache(lambda state: True),
    "an element of a list that depends on the state": lambda state: [k for k in "AB" if state.has(k, P)][0] == "A",
    "numbering such a list": lambda state: any(n > 0 for n, k in enumerate([k for k in "AB" if state.has(k, P)])),
    "the pairs of such a list": lambda state: any(b for a, b in zip([k for k in "AB" if state.has(k, P)], [0, 1])),
    "a division by a count": lambda state: 6 // state.count("C", P) > 2,
    "a division by a negative number": lambda state: state.count("C", P) // -2 > -2,
    "an unknown attribute of the state": lambda state: state.stale[P],
    "an assert that can fail": asserts,
    "a key set on one side only": sets_a_key_sometimes,
    "an object that watches its attributes": lambda state: Watching(state).seen,
    "an object with a property it sets": lambda state: Doubling(2).half == 2,
    "a name that depends on the state": lambda state: not state.has("A" if state.has("B", P) else "C", P),
}


@pytest.mark.parametrize("name", REFUSED)
def test_what_has_no_certain_equivalent_is_refused(name):
    reader = BuiltRuleReader(P)
    for _ in range(2):
        with pytest.raises(Unreadable):
            reader.read(REFUSED[name])
    assert hits == []
    assert reader.read(first_gate) == BuiltRuleReader(P).read(first_gate)


# ---------------------------------------------------------------- is a rule incomplete?
def name(n):
    return {"type": "name", "name": n}


def constant(value):
    return {"type": "constant", "value": value}


def helper(n, *args, **kwargs):
    return {"type": "helper", "name": n, "args": list(args), "kwargs": kwargs}


def check(item):
    return {"type": "item_check", "item": item}


def sum_of(element):
    return {"type": "sum_of", "element_rule": element, "iterator_info": {
        "type": "comprehension_details", "target": name("n"), "iterator": constant(["A", "B"])}}


HELPERS = {
    "good": {"params": ["item", "n"], "defaults": {"n": 1},
             "body": {"type": "item_check", "item": name("item"), "count": name("n")}},
    "deaf": {"params": ["n"], "defaults": {"n": 1}, "body": check("A")},
    "lost_inside": {"params": [], "body": {"type": "and", "conditions": [helper("nowhere")]}},
    "calls_itself": {"params": [], "body": {"type": "or", "conditions": [helper("calls_itself"), check("A")]}},
    "bare": check("A"),
    "needs_option": {"params": ["goal"], "body": {"type": "compare", "left": name("goal"), "op": "==",
                                                  "right": constant(1)}},
    "count_table": {"params": ["level"], "body": {"type": "state_method", "method": "has_all_counts",
                                                  "args": [constant({"A": name("level")})]}},
}
COMPLETE = [
    check("A"), helper("good", constant("A")), helper("good", item=constant("A")), helper("deaf"),
    helper("deaf", constant(1)), helper("calls_itself"), helper("bare"), helper("len", constant([1])), name("world"),
    name("goal"), helper("needs_option"), sum_of({"type": "state_method", "method": "count", "args": [name("n")]}),
    constant({"type": "name", "name": "not a rule"}), helper("count_table", constant(3)),
    {"type": "block", "statements": [{"type": "for_iter", "var": "x", "iterable": constant(["A"]), "body": [
        {"type": "tuple_assign", "targets": ["a", "b"], "value": constant([1, 2])}, name("x"), name("a"), name("b")]}]},
    {"type": "all_of", "element_rule": {"type": "compare", "left": name("item"), "op": ">", "right": name("n")},
     "iterator_info": {"type": "comprehension_details", "iterator": constant([["A", 1]]),
                       "target": {"type": "tuple", "elements": [name("item"), name("n")]}}},
]
INCOMPLETE = {
    "has no body": helper("nowhere"),
    "has no body (in helper 'lost_inside')": helper("lost_inside"),
    "nothing sets 'rating'": {"type": "not", "condition": name("rating")},
    "gets no 'item'": helper("good"),
    "ignores its 'n'": helper("deaf", constant(2)),
    "yes/no": sum_of(check("A")),
    "'clause' has no body": {"type": "for_iter", "var": "clause", "iterable": constant(["<function>"]),
                             "body": [helper("clause")]},
}


@pytest.mark.parametrize("rule", COMPLETE, ids=str)
def test_a_complete_rule(rule):
    assert RuleCompleteness(HELPERS, {"options": {"goal": 1}}).missing(rule) is None


@pytest.mark.parametrize("sign", INCOMPLETE)
def test_an_incomplete_rule(sign):
    completeness = RuleCompleteness(HELPERS)
    for _ in range(2):  # the second answer comes from what it remembers
        assert sign in completeness.missing(INCOMPLETE[sign])


def test_the_kinds_without_a_readable_form():
    registry = json.loads((FRONTEND.parent.parent / "schema" / "rule-kinds.json").read_text())
    assert UNREADABLE_KINDS == set(registry["known_gaps"]["js.ast"])
    error = {"type": "error", "message": "?"}
    completeness = RuleCompleteness({**HELPERS, "bad": {"params": [], "body": {"type": "not", "condition": error}},
                                     "calls_bad": helper("bad")})
    for rule in (error, {"type": "and", "conditions": [check("A"), error]}, helper("calls_bad")):
        assert completeness.unreadable(rule)
    assert not any(completeness.unreadable(rule) for rule in COMPLETE)


def test_the_page_answers_the_kinds_listed_for_it():
    from rule_builder.rules import DEFAULT_RULES

    evaluator = (FRONTEND / "ruleEngine" / "ruleBuilderEvaluator.js").read_text()
    assert PAGE_RULES == set(re.findall(r"^      case '(\w+)'", evaluator, re.M)) - set(DEFAULT_RULES)


def test_the_page_knows_the_names_listed_for_it():
    """The tables follow the page's code."""
    helpers = (FRONTEND / "ruleEngine" / "astHelpers.js").read_text()
    generic = (FRONTEND / "gameLogic" / "generic" / "genericLogic.js").read_text()
    generic = generic[generic.index("helperFunctions = {"):]
    assert PAGE_HELPERS == set(re.findall(r"rule\.name === '(\w+)'", helpers)) \
        | set(re.findall(r"^  (\w+)\(snapshot", generic, re.M))
    interface = (FRONTEND / "snapshotInterface.js").read_text()
    known = interface[interface.index("switch (name) {"):interface.index("default:", interface.index("switch (name) {"))]
    only_general_helpers = {"logic", "StateLogic", "Bosses", "sm", "smbm"}
    assert PAGE_NAMES - {"location", "hat_type_to_item"} == \
        set(re.findall(r"^ +case '(\w+)':", known, re.M)) - only_general_helpers
    assert "'hat_type_to_item': {" in interface and "contextVariables.location" in interface


# ---------------------------------------------------------------- the last step of an export
def export(*spots, kind="locations", helpers=None):
    """Export data and sources for ``(name, rule today, the functions, whether the analysis failed)``."""
    sources, data = RuleSources(), []
    for spot, rule, functions, failed in spots:
        data.append({"name": spot, "access_rule": rule})
        for function in functions:
            sources.add(P, kind, "Cave", spot, function, failed)
    return {"regions": {"1": {"Cave": {kind: data}}}, "helpers": {"1": helpers or {}}, "world": {}}, sources


def rules(data, kind="locations"):
    return [spot["access_rule"] for spot in data["regions"]["1"]["Cave"][kind]]


LOST = helper("nowhere")
RULE_BUILDER = {"rule": "And", "children": [LOST]}


@pytest.mark.parametrize("kind", ["locations", "exits"])
def test_every_rule_with_a_function_is_replaced(kind):
    data, sources = export(("a", check("B"), [has("A")], False), ("b", LOST, [has("A")], False),
                           ("c", RULE_BUILDER, [has("A")], False), kind=kind)
    done = reread_rules(data, sources, P)
    assert rules(data, kind) == [check("A"), check("A"), RULE_BUILDER]
    assert (done["incomplete"], done["read"], done["refused"]) == (1, 2, 0)


def test_no_rule_is_replaced_by_a_condition_only():
    """An open place is closed where the game's function asks for something, and stays as it is otherwise."""
    data, sources = export(("failed", None, [has("A")], True), ("on purpose", None, [has("A")], False),
                           ("open", None, [lambda state: True], False))
    assert reread_rules(data, sources, P)["incomplete"] == 1
    assert rules(data) == [check("A"), check("A"), None]


def test_a_refused_rule_stays():
    data, sources = export(("a", LOST, [tries], False))
    assert reread_rules(data, sources, P)["refused"] == 1
    assert rules(data) == [LOST]


def test_a_place_with_two_functions_or_none_stays():
    data, sources = export(("two", LOST, [has("A"), has("B")], False), ("none", LOST, [], False))
    sources.add(P, "locations", "Cave", "two", has("C"), False)
    sources.add(2, "locations", "Cave", "none", has("C"), False)
    done = reread_rules(data, sources, P)
    assert rules(data) == [LOST, LOST]
    assert (done["two functions"], done["no function"], done["incomplete without a function"]) == (1, 1, 2)


def test_a_reader_that_throws_is_a_refusal_with_one_line_in_the_log(monkeypatch, caplog):
    def read(self, rule):
        raise ZeroDivisionError("oops")
    monkeypatch.setattr(BuiltRuleReader, "read", read)
    data, sources = export(("Old Chest", LOST, [has("A")], False))
    with caplog.at_level(logging.WARNING):
        assert reread_rules(data, sources, P)["refused"] == 1
    assert rules(data) == [LOST]
    assert len(caplog.records) == 1 and "Old Chest" in caplog.text and "oops" in caplog.text


def test_a_check_that_throws_breaks_no_export(caplog):
    def broken(name):
        raise RuntimeError("the game's module crashes")
    data, sources = export(("Old Chest", helper("deaf", constant(2)), [tries], False))
    data["helpers"] = {str(P): HELPERS}
    sources.find_helper[P] = broken
    with caplog.at_level(logging.WARNING):
        reread_rules(data, sources, P)
    assert rules(data) == [helper("deaf", constant(2))]
    assert len(caplog.records) == 1 and "Old Chest" in caplog.text


def export_of_one_rule(rule):
    """A whole export of a small game, with ``rule`` on one location: what is written there, and the helpers."""
    from exporter.exporter import prepare_export_data
    from test.general import setup_multiworld
    from worlds import AutoWorldRegister

    multiworld = setup_multiworld([AutoWorldRegister.world_types["APQuest"]], seed=1)
    location = next(iter(multiworld.get_locations(1)))
    location.access_rule = rule
    data = prepare_export_data(multiworld)
    found, = [spot["access_rule"] for region in data["regions"]["1"].values() for spot in region["locations"]
              if spot["name"] == location.name]
    return found, data


def test_a_whole_export_reads_an_incomplete_rule():
    rule = gate(gate(None, ["Key"], 1), ["Key", "Sword"], 2)
    found, data = export_of_one_rule(rule)
    assert RuleCompleteness(data["helpers"].get("1"), data["world"]["1"]).missing(found) is None
    for items in ([], ["Key"], ["Sword"], ["Key", "Sword"]):
        state = Inventory(items)
        assert answer(found, state) == rule(state)


def counting_helper(state, player, coins):
    return (state.has("Key", player) or state.has("Sword", player)) and coins > 1


def deaf_helper(state, player, coins):
    return state.has("Key", player) or state.has("Sword", player)


@pytest.mark.parametrize("own_file", [False, True])
def test_an_argument_the_python_function_ignores_too_is_not_lost(monkeypatch, own_file):
    """Super Mario Land 2 has such a function."""
    from exporter.games.base import GenericGameExportHandler

    if own_file:
        body = {"params": ["coins"], "body": {"type": "item_check", "item": "Key"}}
        monkeypatch.setattr(GenericGameExportHandler, "get_helper_definitions",
                            lambda self, world: {"deaf_helper": body, "counting_helper": body})
    found = []
    monkeypatch.setattr(BuiltRuleReader, "read", refuse)  # so that the check sees the rule of today
    monkeypatch.setattr("exporter.exporter.reread_rules", lambda *args: found.append(reread_rules(*args)))
    export_of_one_rule(lambda state: deaf_helper(state, 1, state.count("Key", 1)))
    export_of_one_rule(lambda state: counting_helper(state, 1, state.count("Key", 1)))
    assert found[0]["incomplete"] == 0
    # This function reads what the body written by the game's file ignores
    assert found[1]["incomplete"] == own_file


def test_which_parameters_a_function_never_reads():
    def function(state, used, unused, inner, *, named, other=1):
        return used and named and (lambda: inner)
    assert unread_params(function) == {"state", "unused", "other"}
    assert unread_params(len) == frozenset()


def refuse(self, rule):
    raise Unreadable("not today")


def test_a_game_file_may_write_no_rule_where_the_function_cannot_be_read(monkeypatch):
    from exporter.games.base import GenericGameExportHandler

    assert export_of_one_rule(has("Key"))[0] == check("Key")
    monkeypatch.setattr(GenericGameExportHandler, "override_rule_analysis",
                        lambda self, rule, name=None: {"__terraria_handled__": True, "__value__": None}, raising=False)
    assert export_of_one_rule(has("Key"))[0] == check("Key")
    monkeypatch.setattr(BuiltRuleReader, "read", refuse)
    assert export_of_one_rule(has("Key"))[0] is None
