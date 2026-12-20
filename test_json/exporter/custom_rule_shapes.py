"""
Made-up rule types, as a game would define them, with Python's own answers for many inventories.

``python -m test_json.exporter.custom_rule_shapes --write`` writes test_json/fixtures/custom_rule_bodies.json:
the exported rules and bodies, and Python's answers. test_custom_rules.py keeps that file fresh, and
frontend/modules/stateManager/customRuleBodies.test.js asks the page's rule engine the same questions.
"""

import collections
import dataclasses
import enum
import itertools
import json
import sys
import types
from pathlib import Path
from typing import Any, Callable, Dict, NamedTuple, Tuple

from exporter.exporter import _make_rule_dict_serializable
from exporter.games.base import GenericGameExportHandler
from rule_builder.rules import CustomRuleRegister, Has, NestedRule, Rule

GAME = "Custom Rule Shapes"
FIXTURE = Path(__file__).resolve().parents[1] / 'fixtures' / 'custom_rule_bodies.json'

ITEMS = 'ABC'
STATES = [dict(zip(ITEMS, counts)) for counts in itertools.product(range(4), range(3), range(2))]


class Level(enum.IntEnum):
    LOW = 1
    HIGH = 2


class Colour(enum.Enum):
    RED = 1


class Record(NamedTuple):
    code: int
    amount: Callable[[Any], int] = lambda world: 0


WEIGHTS = {'A': 2, 'B': 3}
LONG_TABLE = dict.fromkeys(map(str, range(1001)), 1)
LIMIT = 3
RECORDS = {'A': Record(10), 'B': Record(11)}
CHANGING = types.SimpleNamespace(open=True)


def is_open():
    return CHANGING.open


def total(state, player):
    return state.count('A', player) + state.count('B', player)


class FallsOff(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            if state.count('A', self.player) > 2:
                return True


class FallsOffAfterAssignment(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            n = state.count('A', self.player)
            if n > 2:
                return True
            n = n + 1


class LocalNamedLikeField(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        count: int = 3

        def _evaluate(self, state):
            count = 0
            for item in ('A', 'B'):
                count += state.count(item, self.player)
            return count >= self.count


class LongBranch(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            if state.has('A', self.player):
                n: int = state.count('B', self.player)
                return n >= 2
            return False


class EnumAndConstant(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        level: int

        def _evaluate(self, state):
            if self.level == Level.HIGH:
                return state.count('A', self.player) >= LIMIT
            raise Exception('unknown level')


class TableSum(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return sum(state.count(k, self.player) * v for k, v in WEIGHTS.items()) >= 5


class TableLoop(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        needed: int

        def _evaluate(self, state):
            remaining = self.needed
            for name, weight in WEIGHTS.items():
                held = state.count(name, self.player)
                if held == 0:
                    continue
                remaining -= held * weight
                if remaining <= 0:
                    return True
            return False


class OwnMethod(Rule, game=GAME):
    """The method names its state and player differently, and has a default."""

    class Resolved(Rule.Resolved):
        item: str

        def _evaluate(self, state):
            return self.enough(state, self.player)

        def enough(self, s, p, need=2):
            return s.count(self.item, p) >= need


class RaisingMethod(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return not self.never(state)

        def never(self, state):
            raise Exception('never')


class ModuleFunction(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return total(state, self.player) >= 4


class ExactlyOne(NestedRule, game=GAME):
    class Resolved(NestedRule.Resolved):
        def _evaluate(self, state):
            return sum(1 for c in self.children if c(state)) == 1


class RulesInField(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        children: tuple

        def _evaluate(self, state):
            for part in self.children:
                if not part(state):
                    return False
            return True


class NoneOf(NestedRule, game=GAME):
    class Resolved(NestedRule.Resolved):
        def _evaluate(self, state):
            return not any(c(state) for c in self.children)


class CountDown(NestedRule, game=GAME):
    class Resolved(NestedRule.Resolved):
        need: int

        def _evaluate(self, state):
            left = self.need
            for c in self.children:
                if c(state):
                    left -= 1
            return left <= 0 and len(self.children) == 3


class FloorAssign(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            n = state.count('A', self.player)
            n //= 2
            return n >= 1


class FieldRange(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        rounds: int

        def _evaluate(self, state):
            n = 0
            for _ in range(self.rounds):
                n += state.count('A', self.player)
            return n >= 4


class HasAny(Rule, game=GAME):
    """Named like one of the page's own rules, with another meaning."""

    class Resolved(Rule.Resolved):
        item_names: Tuple[str, ...]

        def _evaluate(self, state):
            return sum(state.count(i, self.player) for i in self.item_names) >= 4


# -- Types that can't be read: each would open a place too early if a part were guessed -----------

class WhileLoop(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            n = 0
            while n < 3:
                n += 1
            return not state.has('A', self.player)


class TryStatement(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            try:
                return not state.has('A', self.player)
            except KeyError:
                return True


class PlainEnum(Rule, game=GAME):
    """In Python a plain enum member never equals its value."""

    class Resolved(Rule.Resolved):
        colour: Any

        def _evaluate(self, state):
            return state.count('A', self.player) > 2 or self.colour == 1


class ChildAsValue(NestedRule, game=GAME):
    class Resolved(NestedRule.Resolved):
        def _evaluate(self, state):
            return not (self.children[0] and state.has('Z', self.player))


class SuperCall(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return not super()._evaluate(state)


class UnknownFunction(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return str(state.count('A', self.player)) != '0'


class ComputedRange(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            for i in range(LIMIT * 1000):
                if i == 2500 and not state.has('A', self.player):
                    return False
            return True


class LongFieldRange(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        rounds: int

        def _evaluate(self, state):
            for i in range(self.rounds):
                if i == 2500 and not state.has('A', self.player):
                    return False
            return True


class LongTable(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            for name in LONG_TABLE:
                if name == '1000' and not state.has('A', self.player):
                    return False
            return True


class Recursive(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return not self.down(state, 3)

        def down(self, state, n):
            return state.has('A', self.player) if n == 0 else self.down(state, n - 1)


class UsesWorld(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return not CHANGING.open or state.count('A', self.player) > 2


# -- Types that never look at the state: the fields decide, though the table can't be exported ----

class FixedByFields(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        item: str
        start: int

        def _evaluate(self, state):
            for item in RECORDS:
                if RECORDS[item].code == self.start and item == self.item:
                    return True
            return False


# The same, plus something that forbids a fixed answer (NOT_FIXED)

class Swallows(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            try:
                return state.has('A', self.player)
            except BaseException:
                return True


class TruthTest(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return RECORDS['A'].code == 10 and not not state


class Comparison(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return RECORDS['A'].code == 10 and state != 1


class Iteration(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            try:
                for _ in state:
                    return False
            except BaseException:
                pass
            return RECORDS['A'].code == 10


class PassedOn(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return RECORDS['A'].code == 10 and str(state) != ''


class ItemAccess(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            try:
                return state['A'] == RECORDS['A'].code
            except BaseException:
                return True


class NotABool(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return RECORDS['A'].code


class Raises(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            if RECORDS['A'].code == 10:
                raise ValueError
            return True


FLIPS = {'n': 0, 'record': RECORDS['A']}


class AnswersDiffer(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            FLIPS['n'] += 1
            return FLIPS['n'] % 2 == 1


class ReadsChangingObject(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return RECORDS['A'].code == 10 and CHANGING.open


class CallsOwnFunction(Rule, game=GAME):
    class Resolved(Rule.Resolved):
        def _evaluate(self, state):
            return RECORDS['A'].code == 10 and is_open()


READABLE = {
    'FallsOff': {}, 'FallsOffAfterAssignment': {}, 'LocalNamedLikeField': {}, 'LongBranch': {},
    'EnumAndConstant': {'level': Level.HIGH}, 'TableSum': {}, 'TableLoop': {'needed': 6},
    'OwnMethod': {'item': 'A'}, 'RaisingMethod': {}, 'ModuleFunction': {}, 'ExactlyOne': {'children': 3},
    'RulesInField': {'children': 2},
    'NoneOf': {'children': 3}, 'CountDown': {'children': 3, 'need': 2}, 'FloorAssign': {},
    'FieldRange': {'rounds': 2}, 'HasAny': {'item_names': ('A', 'B')},
}
UNREADABLE = {
    'WhileLoop': {}, 'TryStatement': {}, 'PlainEnum': {'colour': Colour.RED}, 'ChildAsValue': {'children': 3},
    'SuperCall': {}, 'UnknownFunction': {}, 'ComputedRange': {}, 'LongFieldRange': {'rounds': 3000},
    'LongTable': {}, 'Recursive': {}, 'UsesWorld': {},
}
NOT_FIXED = ['Swallows', 'TruthTest', 'Comparison', 'Iteration', 'PassedOn', 'ItemAccess', 'NotABool', 'Raises',
             'AnswersDiffer', 'ReadsChangingObject', 'CallsOwnFunction']


class FakeState:
    def __init__(self, counts: Dict[str, int]):
        self.counts = counts
        self.prog_items = {1: collections.Counter(counts)}

    def count(self, item, player):
        return self.counts.get(item, 0)

    def has(self, item, player, count=1):
        return self.counts.get(item, 0) >= count


def make(name: str, values: Dict[str, Any]) -> Any:
    values = dict(values)
    if 'children' in values:
        values['children'] = tuple(Has.Resolved(i, count=1, player=1) for i in ITEMS[:values['children']])
    return CustomRuleRegister.custom_rules[GAME][name].Resolved(**values, player=1)


def handler() -> GenericGameExportHandler:
    result = GenericGameExportHandler()
    result.world = types.SimpleNamespace(game=GAME, player=1, options=types.SimpleNamespace())
    result.clear_discovered_helpers()
    return result


def export(rule: Any, with_handler: GenericGameExportHandler) -> Dict[str, Any]:
    return _make_rule_dict_serializable(rule, with_handler.rule_to_dict)


def answer(rule: Any, counts: Dict[str, int]) -> bool:
    """Python's answer. Generation would stop on an exception, so the page must stay closed there."""
    try:
        return bool(rule._evaluate(FakeState(counts)))
    except Exception:
        return False


def build() -> Dict[str, Any]:
    h = handler()
    cases = []
    for readable, group in ((True, READABLE), (False, UNREADABLE)):
        for name, values in group.items():
            rule = make(name, values)
            cases.append({'name': name, 'readable': readable, 'rule': export(rule, h),
                          'open': [i for i, s in enumerate(STATES) if answer(rule, s)]})
    h.world.multiworld = None
    return {'_about': 'Written by test_json/exporter/custom_rule_shapes.py --write',
            'inventories': STATES, 'cases': cases, 'helpers': h.get_helper_definitions(h.world)}


def text() -> str:
    return json.dumps(build(), indent=1) + '\n'


if __name__ == '__main__':
    if '--write' in sys.argv:
        FIXTURE.write_text(text(), encoding='utf-8')
    else:
        print(text())
