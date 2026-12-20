"""
The analyzer remembers what it found for a function. An answer may only come back for that same function.

The caches are keyed by id(), which is unique only while the object lives, so an entry holds its function.
"""

import gc
import types
import weakref

import pytest

from BaseClasses import Location, MultiWorld, Region
from exporter import exporter
from exporter.analyzer import analyze_rule, clear_caches, reset_analyze_rule_counter
from exporter.analyzer.cache import closure_func_identity_cache
from exporter.games.base import GenericGameExportHandler


@pytest.fixture(autouse=True)
def _fresh():
    clear_caches()
    exporter.clear_rule_cache()
    reset_analyze_rule_counter()
    yield
    clear_caches()
    exporter.clear_rule_cache()


class MadeUpWorld:
    def __init__(self, player=1):
        self.player = player
        self.options = types.SimpleNamespace()


class Gate:
    """Holds what its rule method asks for."""

    def __init__(self, item):
        self.item = item


def rule_for(item):
    return lambda state: state.has(item, 1)


def analyze(rule, world=None):
    world = world or MadeUpWorld()
    handler = GenericGameExportHandler(world)
    return handler.expand_rule(
        analyze_rule(rule, closure_vars={'world': world}, game_handler=handler, player_context=world.player))


def test_a_remembered_function_stays_alive():
    """A freed function's id goes to a later function, which then gets the first one's answer."""
    rule = rule_for('Sword')
    alive = weakref.ref(rule)
    assert analyze(rule)['item'] == 'Sword'
    assert closure_func_identity_cache
    del rule
    gc.collect()
    assert alive() is not None
    clear_caches()
    gc.collect()
    assert alive() is None


def test_a_remembered_method_keeps_its_instance():
    def make(extra):
        class Captured(Gate):
            def rule(self, state):
                return state.has(self.item, 1) and state.has(extra, 1)
        return Captured('Sword')
    gate = make('Key')
    alive = weakref.ref(gate)
    analyze(gate.rule)
    assert closure_func_identity_cache
    del gate
    gc.collect()
    assert alive() is not None


def test_an_entry_under_the_same_id_is_not_this_functions_answer():
    first, second = rule_for('Sword'), rule_for('Axe')
    analyze(first)
    [entry] = closure_func_identity_cache.values()
    closure_func_identity_cache[id(second)] = entry
    assert analyze(second)['item'] == 'Axe'


def test_the_same_function_is_answered_from_memory():
    rule = rule_for('Sword')
    assert analyze(rule) == analyze(rule)
    assert len(closure_func_identity_cache) == 1
    [(func, result)] = closure_func_identity_cache.values()
    assert func is rule
    closure_func_identity_cache[id(rule)] = (rule, {'type': 'item_check', 'item': 'Remembered'})
    assert analyze(rule)['item'] == 'Remembered'


def test_the_exporters_own_memory_holds_the_rule_too():
    multiworld = MultiWorld(1)
    multiworld.game[1] = 'Made Up'
    region = Region('Menu', 1, multiworld)
    multiworld.regions.append(region)
    place = Location(1, 'Chest', 100, region)
    place.access_rule = rule_for('Sword')
    region.locations.append(place)
    world = MadeUpWorld()
    multiworld.worlds = {1: world}
    regions, _ = exporter.process_regions(multiworld, 1, GenericGameExportHandler(world), {100: 'Chest'})
    [location] = regions['Menu']['locations']
    assert location['access_rule']['item'] == 'Sword'
    answers = [answer for rule, answer in exporter._rule_analysis_cache.values() if rule is place.access_rule]
    assert [answer['item'] for answer in answers] == ['Sword']
