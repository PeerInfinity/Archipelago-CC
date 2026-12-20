"""How the exporter writes ``any(...)``, ``all(...)`` and ``sum(...)`` over a list it knows, filters included
(``exporter/analyzer/ast_visitors/comprehension_visitors.py``).

Every rule here is made up, and its exported form is compared with the real Python rule over many inventories.
"""
import enum
import itertools
from collections import Counter, namedtuple

import pytest

from BaseClasses import CollectionState
from exporter.analyzer import analyze_rule
from exporter.analyzer.ast_visitors.comprehension_visitors import known_answer


class Inventory:
    """Only the items of a CollectionState, with its own methods."""

    def __init__(self, items):
        self.prog_items = {1: Counter(items)}


for _name, _method in vars(CollectionState).items():
    if _name.startswith(("has", "count")):
        setattr(Inventory, _name, _method)

INVENTORIES = [dict(zip("ABCZ", counts)) for counts in itertools.product(range(3), range(3), range(2), range(2))]
OPERATORS = {"==": lambda a, b: a == b, "!=": lambda a, b: a != b, ">": lambda a, b: a > b, ">=": lambda a, b: a >= b,
             "in": lambda a, b: a in b, "not in": lambda a, b: a not in b, "+": lambda a, b: a + b}


def answer(node, state, names):
    """What the page makes of a node; ``names`` holds the variables of the loops around it."""
    def ask(inner):
        return answer(inner, state, names) if isinstance(inner, dict) else inner
    kind = node["type"]
    if kind in ("and", "or"):
        return (all if kind == "and" else any)(ask(n) for n in node["conditions"])
    if kind in ("any_of", "all_of", "sum_of"):
        loop = node["iterator_info"]
        rounds = [{**names, loop["target"]["name"]: item} for item in ask(loop["iterator"])]
        return {"any_of": any, "all_of": all, "sum_of": sum}[kind](
            answer(node["element_rule"], state, scope) for scope in rounds
            if "condition" not in loop or answer(loop["condition"], state, scope))
    return {
        "constant": lambda: node["value"],
        "name": lambda: names[node["name"]],
        "list": lambda: [ask(n) for n in node["value"]],
        "not": lambda: not ask(node["condition"]),
        "item_check": lambda: state.has(ask(node["item"]), 1),
        "state_method": lambda: getattr(state, node["method"])(*map(ask, node["args"]), 1),
        "conditional": lambda: ask(node["if_true" if ask(node["test"]) else "if_false"]),
        "subscript": lambda: ask(node["value"])[ask(node["index"])],
        "compare": lambda: OPERATORS[node["op"]](ask(node["left"]), ask(node["right"])),
        "binary_op": lambda: OPERATORS[node["op"]](ask(node["left"]), ask(node["right"])),
    }[kind]()


def exported(rule):
    cells = [cell.cell_contents for cell in rule.__closure__ or ()]
    return analyze_rule(rule_func=rule, closure_vars=dict(zip(rule.__code__.co_freevars, cells)))


def check(rule):
    """The exported rule, after a comparison with the real one."""
    node = exported(rule)
    for items in INVENTORIES:
        state = Inventory(items)
        assert bool(answer(node, state, {})) == bool(rule(state)), (items, node)
    return node


def filtered(names, bad, hard, amounts, player):
    """Rules with an ``if``. What a rule needs comes in as arguments, so that the exporter knows its value."""
    return {
        "any": lambda state: any(state.has(x, player) for x in names if x not in bad),
        "all": lambda state: all(state.has(x, player) for x in names if x not in bad),
        "any, on the state": lambda state: any(state.has("Z", player) for x in names if state.has(x, player)),
        "all, on the state": lambda state: all(state.has("Z", player) for x in names if state.has(x, player)),
        "any of nothing": lambda state: any(state.has(x, player) for x in names if x == "Q"),
        "all of nothing": lambda state: all(state.has(x, player) for x in names if x == "Q"),
        "any, an option": lambda state: any(state.has(x, player) for x in names if hard),
        "all, an option": lambda state: all(state.has(x, player) for x in names if not hard),
        "two filters": lambda state: any(state.has(x, player) for x in names if x != "A" if x != "B"),
        "one fixed, one on the state": lambda state: all(
            state.has(x, player) for x in names if x != "A" if state.has("Z", player)),
        "fixed or on the state": lambda state: any(
            state.has(x, player) for x in names if x == "A" or state.has("Z", player)),
        "a number on the state": lambda state: all(state.has("Z", player) for x in names if state.count(x, player)),
        "not on the state": lambda state: any(
            state.has("Z", player) for x in names if not state.has(x, player)),
        "a comparison on the state": lambda state: any(
            state.has("Z", player) for x in names if state.count(x, player) >= 2),
        "a table": lambda state: all(state.has(x, player) for x in names if amounts[x] > 1),
        "a list in the rule": lambda state: any(state.has(x, player) for x in ["A", "B", "C"] if x not in bad),
        "sum": lambda state: sum(state.count(x, player) for x in names if x not in bad) >= 2,
        "sum, on the state": lambda state: sum(
            state.count(x, player) for x in names if state.has("Z", player)) >= 2,
    }


FILTERED = filtered(["A", "B", "C"], ["C"], False, {"A": 1, "B": 2, "C": 1}, 1)


@pytest.mark.parametrize("name", FILTERED)
def test_a_filter_is_kept(name):
    check(FILTERED[name])


class Kind(enum.Enum):
    TOOL = 1
    JUNK = 2


class Technology:
    def __init__(self, name, advanced, kind):
        self.name, self.advanced, self.kind = name, advanced, kind


TECHNOLOGIES = [Technology("A", True, Kind.TOOL), Technology("B", False, Kind.JUNK), Technology("C", True, Kind.JUNK)]


Team = namedtuple("Team", "first second third")
TEAM = Team("A", "B", "C")  # the exporter finds the items of a named tuple in another way than those of a list


def of_objects(technologies, team, player):
    return {
        "any": lambda state: any(state.has(t.name, player) for t in technologies if t.advanced),
        "all": lambda state: all(state.has(t.name, player) for t in technologies if not t.advanced),
        "named tuple, any": lambda state: any(state.has(x, player) for x in team if x != "C"),
        "named tuple, all": lambda state: all(state.has(x, player) for x in team if state.has("Z", player)),
        "named tuple, sum": lambda state: sum(state.count(x, player) for x in team if x != "C") >= 2,
        "named tuple, sum, on the state": lambda state: sum(state.count(x, player) for x in team if state.has("Z", player)) >= 2,
    }


OF_OBJECTS = of_objects(TECHNOLOGIES, TEAM, 1)


@pytest.mark.parametrize("name", OF_OBJECTS)
def test_a_filter_on_objects_or_a_named_tuple(name):
    check(OF_OBJECTS[name])


def comparing_objects(technologies, crew, tool, first, player):
    return {
        "an attribute": lambda state: all(state.has(t.name, player) for t in technologies if t.kind == tool),
        "the object": lambda state: all(state.has("A", player) for t in technologies if t not in first),
        "named tuple, sum": lambda state: sum(state.count(t.name, player) for t in crew if t.kind == tool) > 1,
    }


@pytest.mark.parametrize("name", ["an attribute", "the object", "named tuple, sum"])
def test_a_filter_that_compares_objects_is_not_guessed(name):
    """The exporter writes an object as its name, so the comparison could come out wrong."""
    node = exported(comparing_objects(TECHNOLOGIES, Team(*TECHNOLOGIES), Kind.TOOL, TECHNOLOGIES[:1], 1)[name])
    assert "condition" in node.get("left", node)["iterator_info"]


def test_a_filter_with_a_fixed_answer_leaves_only_its_items():
    item = {name: {"type": "item_check", "item": {"type": "constant", "value": name}} for name in "AB"}
    assert exported(FILTERED["any"]) == {"type": "or", "conditions": [item["A"], item["B"]]}
    assert exported(FILTERED["all"]) == {"type": "and", "conditions": [item["A"], item["B"]]}
    assert exported(FILTERED["any of nothing"]) == {"type": "constant", "value": False}
    assert exported(FILTERED["all of nothing"]) == {"type": "constant", "value": True}
    assert "conditional" not in str(exported(OF_OBJECTS["named tuple, sum"]))


def test_a_filter_on_a_list_the_exporter_does_not_write_out_stays_one_condition():
    """The form the page reads."""
    loop = exported(FILTERED["a list in the rule"])["iterator_info"]
    assert loop["condition"]["type"] == "compare" and "conditions" not in loop


def test_a_list_of_rules_with_a_filter_is_not_written_as_if_it_had_none():
    def rules(gates, table, player):
        return (lambda state: any(gate(state) for gate in gates if gate is not None),
                lambda state: all(gate(state) for gate in gates if state.has("Z", player)),
                lambda state: any(gate(state) for gate in table["gates"] if state.has("Z", player)),
                lambda state: all(gate(state) for gate in table["gates"] if state.has("Z", player)))
    gates = [lambda state: state.has("A", 1), lambda state: state.has("B", 1)]
    for rule in rules(gates, {"gates": gates}, 1):
        node = exported(rule)
        assert node["type"] in ("any_of", "all_of") and "condition" in node["iterator_info"]


def test_constants_that_python_can_not_compare_have_no_known_answer():
    sides = {"left": {"type": "constant", "value": "A"}, "right": {"type": "constant", "value": 1}}
    assert known_answer({"type": "compare", "op": ">", **sides}) is None
    assert known_answer({"type": "compare", "op": "!=", **sides}) is True
