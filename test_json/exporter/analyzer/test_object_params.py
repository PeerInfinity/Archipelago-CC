"""
Rule helpers that take the player's world or options object under any parameter name.

    this_world = my_world.options
    set_rule(loc, lambda state: can_enter(state, player, this_world, "Woods", my_world))

The object is recognised by identity, dropped from the exported call, and read as this
player's values in the exported body (exporter/analyzer/object_params.py).
"""

import sys
import types

import pytest

from Options import Choice, Toggle
from exporter.analyzer import analyze_rule, clear_caches, reset_analyze_rule_counter
from exporter.games.base import GenericGameExportHandler


class Warping(Choice):
    option_visit = 0
    option_always = 1


class MadeUpWorld:
    def __init__(self, player=1, warping=1, progressive=True, areas=("Woods", "Lake")):
        self.player = player
        self.options = types.SimpleNamespace(warping=Warping(warping), progressive=Toggle(progressive))
        self.all_areas = list(areas)


# --- made-up rule helpers (module level, so the exporter can find their bodies) ---

def opts_bare(state, player, o, name):
    return o.progressive and state.has(name, player)


def opts_key(state, player, o, name):
    return o.warping.current_key == "always" and state.has(name, player)


def opts_value(state, player, o):
    return state.has("Key", player, o.warping.value)


def world_list(state, player, w, name):
    return state.has(name, player, w.all_areas.index("Lake") + 1)


def world_option(state, player, w, name):
    return w.options.progressive and state.has(name, player)


def outer(state, player, o, name, w):
    return opts_key(state, player, o, name) or world_list(state, player, w, name)


def reassigns(state, player, o, name):
    o = state
    return o.has(name, player)


def count_or_options(state, player, x, name):
    return state.has(name, player, x)


def reads_thing(state, player, thing, name):
    return thing.progressive and state.has(name, player)


def passes_on(state, player, o, thing, name):
    return reads_thing(state, player, thing, name)


def named_world(state, world, name):
    return world.options.progressive and state.has(name, world.player)


@pytest.fixture(autouse=True)
def _fresh(monkeypatch):
    clear_caches()
    reset_analyze_rule_counter()
    monkeypatch.setattr(GenericGameExportHandler, 'should_resolve_options_to_constants', lambda self: True)


def export(world, *rules):
    """Analyze access rules the way the exporter does for one player, then read the helpers block."""
    handler = GenericGameExportHandler(world)
    results = [analyze_rule(rule, closure_vars={'world': world}, game_handler=handler, player_context=world.player)
               for rule in rules]
    return results, handler.get_helper_definitions(world)


def constant(value):
    return {'type': 'constant', 'value': value}


def names_in(node):
    if isinstance(node, dict):
        own = {node['name']} if node.get('type') == 'name' else set()
        return own.union(*map(names_in, node.values()))
    return set().union(*map(names_in, node)) if isinstance(node, list) else set()


HAS_NAME = {'type': 'item_check', 'item': {'type': 'name', 'name': 'name'}}


class TestDroppedFromTheCallAndReadInTheBody:
    def test_bare_option_stays_an_option_value(self):
        world = MadeUpWorld()
        my_opts, player = world.options, 1
        [call], helpers = export(world, lambda state: opts_bare(state, player, my_opts, "Sword"))
        assert call == {'type': 'helper', 'name': 'opts_bare', 'args': [constant("Sword")]}
        assert helpers['opts_bare'] == {'params': ['name'], 'body': {
            'type': 'and', 'conditions': [{'type': 'option_value', 'option': 'progressive'}, HAS_NAME]}}

    def test_key_and_value_are_this_players(self):
        world = MadeUpWorld(warping=1)
        my_opts, player = world.options, 1
        _, helpers = export(world, lambda state: opts_key(state, player, my_opts, "Sword"),
                            lambda state: opts_value(state, player, my_opts))
        assert 'warping' not in repr(helpers) and 'current_key' not in repr(helpers)
        assert names_in(helpers['opts_key']) == {'name'}
        assert helpers['opts_value']['count'] == constant(1)
        assert 'params' not in helpers['opts_value']

    def test_references_when_options_are_not_resolved(self, monkeypatch):
        monkeypatch.setattr(GenericGameExportHandler, 'should_resolve_options_to_constants', lambda self: False)
        world = MadeUpWorld()
        my_opts, player = world.options, 1
        _, helpers = export(world, lambda state: opts_key(state, player, my_opts, "Sword"),
                            lambda state: opts_value(state, player, my_opts))
        assert {'type': 'option_value', 'option': 'warping', 'use_current_key': True} \
            in [c.get('left') for c in helpers['opts_key']['body']['conditions']]
        assert helpers['opts_value']['count'] == {'type': 'option_value', 'option': 'warping'}

    def test_world_list_position(self):
        world = MadeUpWorld(areas=("Cave", "Woods", "Lake"))
        my_world, player = world, 1
        [call], helpers = export(world, lambda state: world_list(state, player, my_world, "Progressive Area"))
        assert call['args'] == [constant("Progressive Area")]
        assert helpers['world_list'] == {'params': ['name'], 'body': {**HAS_NAME, 'count': constant(3)}}

    def test_option_through_the_world(self):
        world = MadeUpWorld()
        my_world, player = world, 1
        _, helpers = export(world, lambda state: world_option(state, player, my_world, "Sword"))
        assert {'type': 'option_value', 'option': 'progressive'} in helpers['world_option']['body']['conditions']

    def test_passed_on_by_a_helper(self):
        world = MadeUpWorld()
        my_opts, my_world, player = world.options, world, 1
        _, helpers = export(world, lambda state: outer(state, player, my_opts, "Sword", my_world))
        assert set(helpers) == {'outer', 'opts_key', 'world_list'}
        assert all(h['params'] == ['name'] and names_in(h) == {'name'} for h in helpers.values())

    def test_keyword_argument(self):
        world = MadeUpWorld()
        my_opts, player = world.options, 1
        [call], helpers = export(world, lambda state: opts_bare(state, player, name="Sword", o=my_opts))
        assert call == {'type': 'helper', 'name': 'opts_bare', 'kwargs': {'name': constant("Sword")}}
        assert helpers['opts_bare']['params'] == ['name']

    def test_lambda_default(self):
        world = MadeUpWorld()
        player = 1
        [call], helpers = export(world, lambda state, w=world: world_list(state, player, w, "Sword"))
        assert call['args'] == [constant("Sword")]
        assert helpers['world_list']['params'] == ['name']

    def test_called_through_its_module(self):
        world = MadeUpWorld()
        my_world, player, helpers_module = world, 1, sys.modules[__name__]
        [call], helpers = export(world, lambda state: helpers_module.world_list(state, player, my_world, "Sword"))
        assert call == {'type': 'helper', 'name': 'world_list', 'args': [constant("Sword")]}
        assert helpers['world_list']['params'] == ['name']

    def test_nested_def_body_is_exported(self):
        world = MadeUpWorld()

        def build(o, player):
            def nested(state, p, settings):
                return state.has("Key", p, settings.warping.value)
            return lambda state: nested(state, player, o)
        [call], helpers = export(world, build(world.options, 1))
        assert call == {'type': 'helper', 'name': 'nested'}
        assert helpers['nested'] == {'type': 'item_check', 'item': 'Key', 'count': constant(1)}


class TestWhatIsNotRecognised:
    def test_each_player_reads_their_own(self):
        bodies = []
        for world in (MadeUpWorld(1, areas=("Lake",)), MadeUpWorld(2, areas=("Woods", "Cave", "Lake"))):
            def rule(my_world, player):
                return lambda state: world_list(state, player, my_world, "Sword")
            _, helpers = export(world, rule(world, world.player))
            bodies.append(helpers['world_list']['body']['count'])
        assert bodies == [constant(1), constant(3)]

    @pytest.mark.parametrize('other', [MadeUpWorld(2), MadeUpWorld(2).options,
                                       types.SimpleNamespace(worlds={}, progressive=True)])
    def test_another_players_objects_and_lookalikes_stay_in_the_call(self, other):
        world, player = MadeUpWorld(1), 1
        [call], helpers = export(world, lambda state: opts_bare(state, player, other, "Sword"))
        assert call['args'][0] == {'type': 'name', 'name': 'other'}
        assert helpers['opts_bare']['params'] == ['o', 'name']

    def test_parameter_the_helper_assigns_itself(self):
        world = MadeUpWorld()
        my_opts, player = world.options, 1
        [call], helpers = export(world, lambda state: reassigns(state, player, my_opts, "Sword"))
        assert len(call['args']) == 2
        assert helpers['reassigns']['params'] == ['o', 'name']

    def test_callers_variable_of_the_same_name_is_not_the_parameter(self):
        """`thing` holds the options in the lambda, but passes_on gets an unresolved value as `thing`."""
        world, player = MadeUpWorld(1), 1
        thing, others = world.options, [MadeUpWorld(2).options]

        def rule(state):
            return thing.progressive and passes_on(state, player, thing, others[0], "Sword")
        _, helpers = export(world, rule)
        assert helpers['passes_on']['params'] == ['thing', 'name']
        assert helpers['reads_thing']['params'] == ['thing', 'name']

    def test_world_by_name_is_exported_as_before(self):
        world = MadeUpWorld()
        [call], helpers = export(world, lambda state: named_world(state, world, "Sword"))
        assert call == {'type': 'helper', 'name': 'named_world', 'args': [constant("Sword")]}
        assert helpers['named_world']['params'] == ['name']


class TestCallsThatDisagree:
    """One exported body cannot serve both, so the call that differs carries its own."""

    def test_object_then_number_then_another_number(self):
        world = MadeUpWorld()
        my_opts, player = world.options, 1
        (first, second, third), helpers = export(
            world, lambda state: count_or_options(state, player, my_opts, "Sword"),
            lambda state: count_or_options(state, player, 2, "Sword"),
            lambda state: count_or_options(state, player, 3, "Shield"))
        assert first == {'type': 'helper', 'name': 'count_or_options', 'args': [constant("Sword")]}
        assert helpers['count_or_options']['params'] == ['name']
        assert (second["item"], second["count"]) == ("Sword", constant(2))
        assert (third["item"], third["count"]) == ("Shield", constant(3))

    def test_number_then_object(self):
        world = MadeUpWorld()
        my_world, player = world, 1

        def either(state, who, w, name):
            return w.options.progressive and state.has(name, who)
        (first, second), _ = export(world, lambda state: either(state, player, None, "Sword"),
                                    lambda state: either(state, player, my_world, "Shield"))
        assert first['type'] == 'helper' and len(first['args']) == 2
        assert second == {'type': 'and', 'conditions': [
            {'type': 'option_value', 'option': 'progressive'}, {'type': 'item_check', 'item': "Shield"}]}

    def test_the_copy_is_not_reused_for_a_later_call_that_agrees(self):
        world, player = MadeUpWorld(1, warping=1), 1
        mine, other = world.options, MadeUpWorld(2, warping=0).options

        def nested(state, p, settings):
            return state.has("Key", p, settings.warping.value)
        (first, copy, again), helpers = export(
            world, lambda state: nested(state, player, mine),
            lambda state: nested(state, player, other),
            lambda state: nested(state, player, mine) or state.has("Sword", player))
        assert first == {'type': 'helper', 'name': 'nested'}
        assert copy['count'] == constant(0)
        assert first in again['conditions']
        assert helpers['nested']['count'] == constant(1)

    def test_argument_without_a_value_is_unknown_not_open(self):
        world = MadeUpWorld()
        my_opts, player = world.options, 1
        (_, second), helpers = export(
            world, lambda state: count_or_options(state, player, my_opts, "Sword"),
            lambda state: count_or_options(state, player, state.count("Coin", player) + 1, "Sword"))
        assert second['type'] == 'helper' and second['name'] not in helpers
