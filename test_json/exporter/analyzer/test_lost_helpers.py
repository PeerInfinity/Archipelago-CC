"""
Rule functions the exporter's search by name does not find: methods of a rules object, class
methods, plain functions of a world loaded from a zip. The call hands the function over, and
its body is exported (register_lost_helper, exporter/games/base/helper_discovery.py).

A part that cannot be exported has to leave the rule closed, never open.
"""

import functools
import importlib
import sys
import types
import zipfile

import pytest

from exporter.analyzer import analyze_rule, clear_caches, reset_analyze_rule_counter
from exporter.games.base import GenericGameExportHandler


def wrapped(func):
    @functools.wraps(func)
    def wrapper(*args):
        return not func(*args)
    return wrapper


def wrapped_without_a_trace(func):
    def wrapper(self, state):
        return not func(self, state)
    return wrapper


class MadeUpWorld:
    def __init__(self):
        self.player = 1
        self.options = types.SimpleNamespace()

    @classmethod
    def all_met(cls, state, player, rows):
        return all(cls.one_met(state, player, row) for row in rows)

    @staticmethod
    def one_met(state, player, row):
        return state.has(row, player)

    @classmethod
    @wrapped
    def decorated_class_method(cls, state, player):
        return state.has("Key", player)

    def world_method(self, state, name):
        return state.has(name, self.player) and self.second_method(state)

    def second_method(self, state):
        return state.has("Lamp", self.player)


class MadeUpRules:
    def __init__(self, player=1, price=3, values=None):
        self.player, self.price, self.values = player, price, values or {"Small Coin": 1}
        self.helper_object = object()
        self.can_replaced = lambda state: False

    def can_jump(self, state, height):
        return self.jumps(state) >= height

    def jumps(self, state):
        return state.count("Boots", self.player)

    def has_red_gem(self, state):
        return state.has("Ruby", self.player)

    def can_pay(self, state):
        return state.has("Coin", self.player, self.price)

    def uses_object(self, state):
        return state.has("Ruby", self.player) or self.helper_object

    @wrapped
    def has_decorated(self, state):
        return state.has("Ruby", self.player)

    @wrapped_without_a_trace
    def has_hidden_decorator(self, state):
        return state.has("Ruby", self.player)

    def has_default(self, state, name, amount=1):
        return state.has(name, self.player, amount)

    def other_player_name(self, state, p, amount):
        return state.has("Ruby", p, amount)

    def can_replaced(self, state):
        return True


class RedRules:
    player, item = 1, "Ruby"

    @classmethod
    def needs_item(cls, state, player):
        return state.has(cls.item, player)


class BlueRules(RedRules):
    item = "Sapphire"


class DecoratedRules:
    player = 1

    @wrapped
    def has_red_gem(self, state):
        return state.has("Ruby", self.player)


class OtherRules:
    def __init__(self):
        self.player = 1

    def has_red_gem(self, state):
        return state.has("Garnet", self.player)


LIMIT = 3


def score(letters, turns):
    return letters * turns


def copied(letters):
    return letters * 2


def limited(letters):
    return letters * LIMIT


@pytest.fixture(autouse=True)
def _fresh():
    clear_caches()
    reset_analyze_rule_counter()


def export(world, *rules, modules=()):
    handler = GenericGameExportHandler(world)
    handler.HELPER_MODULES = list(modules)
    results = [handler.expand_rule(analyze_rule(rule, closure_vars={'world': world, 'self': world},
                                                game_handler=handler, player_context=1)) for rule in rules]
    return results, handler.get_helper_definitions(world)


def lambdas(self, *makers):
    """Rules written the way a rules class writes them: ``self`` is a captured variable."""
    return [make(self) for make in makers]


def call(name, *args):
    node = {'type': 'helper', 'name': name}
    return {**node, 'args': [{'type': 'constant', 'value': a} for a in args]} if args else node


def name_of(rule):
    return 'can_' + rule['capability'] if rule.get('type') == 'capability' else rule['name']


def has(item, count=None):
    node = {'type': 'item_check', 'item': item}
    return node if count is None else {**node, 'count': {'type': 'constant', 'value': count}}


@pytest.fixture
def same_name_module(monkeypatch, tmp_path):
    """Another module of the same world, with different functions of two names used above."""
    (tmp_path / 'made_up_other_module.py').write_text(
        "LIMIT = 8\n\n\ndef has_red_gem(state, player):\n    return True\n\n\n"
        "def score(letters, turns):\n    return 999\n\n\ndef copied(letters):\n    return letters * 2\n\n\n"
        "def limited(letters):\n    return letters * LIMIT\n")
    monkeypatch.syspath_prepend(str(tmp_path))
    monkeypatch.setitem(sys.modules, 'made_up_other_module', None)
    del sys.modules['made_up_other_module']
    return importlib.import_module('made_up_other_module').__name__


class TestBodiesThatWereLeftOut:
    def test_methods_of_a_rules_object(self):
        [rule], helpers = export(MadeUpWorld(), *lambdas(
            MadeUpRules(), lambda self: lambda state: self.can_jump(state, 2)))
        assert rule == call('can_jump__2', 2)
        assert helpers['can_jump__2']['params'] == ['height']
        assert helpers['can_jump__2']['body']['left'] == call('jumps__2')
        assert helpers['jumps__2'] == {'type': 'state_method', 'method': 'count',
                                    'args': [{'type': 'constant', 'value': 'Boots'}]}

    def test_the_objects_own_values(self):
        [rule], helpers = export(MadeUpWorld(), *lambdas(
            MadeUpRules(price=7), lambda self: lambda state: self.can_pay(state)))
        assert helpers[name_of(rule)] == has("Coin", 7)

    def test_class_method_and_static_method(self):
        rows = ["Key", "Map"]
        [rule], helpers = export(MadeUpWorld(), *lambdas(
            MadeUpWorld(), lambda self: lambda state, rows=rows: self.all_met(state, self.player, rows)))
        assert rule == call('all_met', rows)
        assert helpers['all_met']['params'] == ['rows']
        assert helpers['all_met']['body']['element_rule']['name'] == 'one_met'
        assert helpers['one_met'] == {'params': ['row'], 'body': has({'type': 'name', 'name': 'row'})}

    def test_class_method_the_search_finds(self):
        """Its first parameter is bound, not left for the first argument to fill."""
        world = MadeUpWorld()
        _, helpers = export(world, *lambdas(
            world, lambda self: lambda state: self.all_met(state, self.player, ["Key"])), modules=[__name__])
        assert helpers['all_met']['params'] == ['rows']

    def test_world_methods_call_each_other(self):
        world = MadeUpWorld()
        _, helpers = export(world, *lambdas(world, lambda self: lambda state: self.world_method(state, "Key")))
        assert helpers['world_method']['params'] == ['name']
        assert helpers['second_method'] == has("Lamp")

    def test_plain_function_without_state(self):
        player = 1
        [rule], helpers = export(
            MadeUpWorld(), lambda state: score(state.count("A", player), state.count("Turn", player)) >= 5)
        assert rule['left']['name'] == 'score__2' and len(rule['left']['args']) == 2
        assert helpers['score__2']['params'] == ['letters', 'turns']

    def test_world_loaded_from_a_zip(self, tmp_path, monkeypatch):
        import worlds
        package = tmp_path / 'made_up.apworld'
        with zipfile.ZipFile(package, 'w') as z:
            z.writestr('zz_made_up/__init__.py', 'class ZipWorld:\n    player = 1\n    options = None\n')
            z.writestr('zz_made_up/Rules.py', (
                'def score(letters, turns):\n    return letters * turns\n\n'
                'class Rules:\n    player = 1\n'
                '    def has_red_gem(self, state):\n        return state.has("Ruby", self.player)\n'
                '    def rules(self):\n        return [\n'
                '            lambda state: self.has_red_gem(state),\n'
                '            lambda state: score(state.count("A", 1), 2) >= 5,\n        ]\n'))
        monkeypatch.setattr(worlds, '__path__', [*worlds.__path__, str(package)])
        importlib.invalidate_caches()
        try:
            world = importlib.import_module('worlds.zz_made_up').ZipWorld()
            rules = importlib.import_module('worlds.zz_made_up.Rules').Rules().rules()
            [first, _], helpers = export(world, *rules)
        finally:
            for name in [n for n in sys.modules if n.startswith('worlds.zz_made_up')]:
                del sys.modules[name]
        assert first == call('has_red_gem__2')
        assert helpers['has_red_gem__2'] == has("Ruby")
        assert helpers['score__2']['params'] == ['letters', 'turns']


class TestOneNameForTwoBodies:
    def test_second_object_gets_its_own_name(self):
        cheap, dear, pay = MadeUpRules(price=1), MadeUpRules(price=9), lambda self: lambda state: self.can_pay(state)
        rules, helpers = export(MadeUpWorld(), pay(cheap), pay(dear), pay(cheap))
        assert rules[0] == rules[2] != rules[1]
        bodies = [helpers[name_of(r)] for r in rules]
        assert bodies == [has("Coin", 1), has("Coin", 9), has("Coin", 1)]

    @pytest.mark.parametrize('followed_first', [True, False])
    def test_call_that_is_not_followed_never_gets_the_body(self, followed_first):
        """A decorator hides the second object's function, which really answers the opposite."""
        followed, unknown = ([lambda self: lambda state: self.has_red_gem(state)][0](rules)
                             for rules in (MadeUpRules(), DecoratedRules()))
        rules, helpers = export(MadeUpWorld(), *([followed, unknown] if followed_first else [unknown, followed]))
        names = [name_of(r) for r in rules]
        assert [n in helpers for n in names] == [followed_first, not followed_first]

    def test_another_players_world(self):
        """The plain name means this player's own world."""
        world, other = MadeUpWorld(), MadeUpWorld()
        other.player = 2
        rules, _ = export(world, *([lambda self: lambda state: self.second_method(state)][0](w) for w in (other, world)))
        assert [name_of(r) for r in rules] == ['second_method__2', 'second_method']

    def test_class_method_of_two_classes(self):
        """The body holds the class's own values, so each class needs its own."""
        rules, helpers = export(MadeUpWorld(), *(
            [lambda self: lambda state: self.needs_item(state, self.player)][0](c()) for c in (RedRules, BlueRules)),
            modules=[__name__])
        assert [helpers[name_of(r)] for r in rules] == [has("Ruby"), has("Sapphire")]

    def test_second_class_gets_its_own_name(self):
        gem = [lambda self: lambda state: self.has_red_gem(state)][0]
        rules, helpers = export(MadeUpWorld(), gem(MadeUpRules()), gem(OtherRules()))
        assert [helpers[r['name']] for r in rules] == [has("Ruby"), has("Garnet")]

    def test_different_function_in_another_module(self, same_name_module):
        """The search would export the other module's body, which is always true."""
        rules, helpers = export(MadeUpWorld(), *lambdas(
            MadeUpRules(), lambda self: lambda state: self.has_red_gem(state)), modules=[same_name_module])
        assert helpers[rules[0]['name']] == has("Ruby")

    def test_different_plain_function_in_another_module(self, same_name_module):
        player = 1
        [rule], helpers = export(MadeUpWorld(), lambda state: score(state.count("A", player), 2) >= 5,
                                 modules=[same_name_module])
        assert helpers[rule['left']['name']]['params'] == ['letters', 'turns']
        assert '999' not in repr(helpers[rule['left']['name']])

    def test_the_other_function_keeps_the_plain_name(self, same_name_module):
        """Called first, it is the one the search exports as `score`."""
        def rule(score):
            return lambda state: score(1, 2) >= 5
        (other, mine), helpers = export(MadeUpWorld(), rule(sys.modules[same_name_module].score), rule(score),
                                        modules=[same_name_module])
        assert other['left']['name'] == 'score' != mine['left']['name']
        assert helpers[mine['left']['name']]['body'] != helpers['score']['body']

    def test_a_copy_in_another_module_keeps_the_name_unless_its_globals_differ(self, same_name_module):
        player = 1
        (copy, differs), helpers = export(
            MadeUpWorld(), lambda state: copied(state.count("A", player)) >= 5,
            lambda state: limited(state.count("A", player)) >= 5, modules=[same_name_module])
        assert copy['left']['name'] == 'copied'
        assert helpers[differs['left']['name']]['body']['right'] == {'type': 'constant', 'value': 3}

    def test_a_module_that_crashes_on_import(self, tmp_path, monkeypatch):
        (tmp_path / 'made_up_crashing_module.py').write_text("raise FileNotFoundError('data')\n")
        monkeypatch.syspath_prepend(str(tmp_path))
        handler = GenericGameExportHandler(MadeUpWorld())
        handler.HELPER_MODULES = ['made_up_crashing_module']
        rule = [lambda self: lambda state: self.has_red_gem(state)][0](MadeUpRules())
        assert analyze_rule(rule, game_handler=handler, player_context=1) == call('has_red_gem')

    def test_what_the_search_finds_is_exported_as_before(self):
        """Found by name: no object is bound, so the price stays the reference it always was."""
        [rule], helpers = export(MadeUpWorld(), *lambdas(
            MadeUpRules(price=7), lambda self: lambda state: self.can_pay(state)), modules=[__name__])
        assert rule['capability'] == 'pay'
        assert helpers['can_pay']['count']['type'] != 'constant'

    def test_handler_that_exports_no_discovered_helpers_is_left_alone(self, monkeypatch):
        monkeypatch.setattr(GenericGameExportHandler, 'AUTO_EXPORT_DISCOVERED_HELPERS', False)
        gem = [lambda self: lambda state: self.has_red_gem(state)][0]
        rules, helpers = export(MadeUpWorld(), gem(MadeUpRules()), gem(OtherRules()))
        assert [r['name'] for r in rules] == ['has_red_gem'] * 2 and helpers == {}

    def test_blacklisted_name_is_left_alone(self, monkeypatch):
        monkeypatch.setattr(GenericGameExportHandler, 'HELPERS_TO_EXPORT_BLACKLIST', {'has_red_gem'})
        gem = [lambda self: lambda state: self.has_red_gem(state)][0]
        rules, helpers = export(MadeUpWorld(), gem(MadeUpRules()), gem(OtherRules()))
        assert [r['name'] for r in rules] == ['has_red_gem'] * 2 and helpers == {}


def test_numbered_bodies_that_nothing_calls_are_dropped():
    handler = GenericGameExportHandler(MadeUpWorld())
    handler._lost_helpers = {'first__2': None, 'can_second__2': None, 'third__2': None}
    definitions = {'first__2': {'type': 'capability', 'capability': 'second__2'}, 'can_second__2': has("Key"),
                   'third__2': call('third__2'), 'plain': has("Map"), 'other__2': has("Map")}
    kept = handler.drop_uncalled_lost_helpers(definitions, [None, {'access_rule': call('first__2')}])
    assert list(kept) == ['first__2', 'can_second__2', 'plain', 'other__2']


class TestWhatCannotBeExportedStaysClosed:
    """A call without a body is undetermined on the page."""

    @pytest.mark.parametrize('rule, name', [
        (lambda self: lambda state: self.uses_object(state), 'uses_object__2'),
        (lambda self: lambda state: self.has_decorated(state), 'has_decorated'),
        (lambda self: lambda state: self.has_hidden_decorator(state), 'has_hidden_decorator'),
    ])
    def test_body_left_out(self, rule, name):
        [result], helpers = export(MadeUpWorld(), *lambdas(MadeUpRules(), rule))
        assert result == call(name) and helpers == {}

    def test_class_method_under_a_second_decorator(self):
        world = MadeUpWorld()
        _, helpers = export(world, *lambdas(world, lambda self: lambda state: self.decorated_class_method(state, 1)),
                            modules=[__name__])
        assert helpers == {}

    def test_method_replaced_on_the_object(self):
        _, helpers = export(MadeUpWorld(), *lambdas(
            MadeUpRules(), lambda self: lambda state: self.can_replaced(state)))
        assert helpers == {}

    @pytest.mark.parametrize('rule', [
        lambda self: lambda state: self.other_player_name(state, self.player, 3),
        lambda self: lambda state, rest=(1, 3): self.other_player_name(state, *rest),
    ])
    def test_arguments_that_would_shift(self, rule):
        """`p` is not dropped from the body, but the call drops the player: 3 would become `p`."""
        [result], helpers = export(MadeUpWorld(), *lambdas(MadeUpRules(), rule))
        assert result['name'] not in helpers


    def test_unpacked_keywords_after_a_good_call(self):
        """The count in **more is lost, so the second call must not use the body's default of 1."""
        (good, bad), helpers = export(MadeUpWorld(), *lambdas(
            MadeUpRules(), lambda self: lambda state: self.has_default(state, "Ruby", 2),
            lambda self: lambda state, more={'amount': 3}: self.has_default(state, "Ruby", **more)))
        assert good['name'] in helpers and bad['name'] not in helpers


class TestNamesAreNotGuessed:
    @pytest.mark.parametrize('name', ['has_red_gem', 'defeat_boss', 'slay_dragon'])
    def test_stays_a_call(self, name):
        handler = GenericGameExportHandler(MadeUpWorld())
        assert handler.expand_rule(call(name)) == call(name)
        assert handler.expand_rule({'type': 'not', 'condition': call(name)}) == \
            {'type': 'not', 'condition': call(name)}

    def test_can_is_the_same_call_by_another_label(self):
        handler = GenericGameExportHandler(MadeUpWorld())
        assert handler.expand_rule(call('can_swim'))['capability'] == 'swim'

    @pytest.mark.parametrize('method, args', [('_game_has_item', ["Key"]), ('_game_has_region', ["Cave"]),
                                              ('_game_has_item_and_region', ["Key", "Cave"])])
    def test_pattern_call_with_an_extra_argument(self, method, args):
        handler = GenericGameExportHandler(MadeUpWorld())
        rule = {'type': 'state_method', 'method': method}
        assert handler.expand_rule({**rule, 'args': list(args)})['type'] != 'state_method'
        assert handler.expand_rule({**rule, 'args': [*args, 3]}) == {**rule, 'args': [*args, 3]}
