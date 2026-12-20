"""
The analyzer remembers what it found for a function. An answer may only come back for that same function.

The caches are keyed by id(), which is unique only while the object lives, so an entry holds its function.
The same source line is not the same rule: it can read its instance, its defaults and its player's options.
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
from Options import Choice, Toggle
from test.general import setup_multiworld
from worlds.AutoWorld import AutoWorldRegister


@pytest.fixture(autouse=True)
def _fresh():
    clear_caches()
    exporter.clear_rule_cache()
    reset_analyze_rule_counter()
    yield
    clear_caches()
    exporter.clear_rule_cache()


class Goal(Choice):
    option_low = 1
    option_high = 3


class MadeUpWorld:
    """Two players of one made-up game: what the rules below read differs between them."""

    def __init__(self, player=1):
        self.player = player
        self.boss = {1: 'Sword', 2: 'Axe'}[player]
        self.need = {1: 1, 2: 3}[player]
        self.options = types.SimpleNamespace(goal=Goal(self.need), hard=Toggle(player == 2))

    def by_count(self, state):
        return state.has('Key', self.player, self.need)

    def by_item(self, state):
        return state.has(self.boss, self.player)

    def by_option(self, state):
        return state.has('Key', self.player, self.options.goal.value)

    def by_switch(self, state):
        return not self.options.hard or state.has('Key', self.player)


class Gate:
    """Holds what its rule method asks for."""

    def __init__(self, item):
        self.item = item

    def rule(self, state):
        return state.has(self.item, 1)


def default_world(my_world):
    return lambda state, world=my_world: state.has(world.boss, world.player, world.need)


def default_world_option(my_world):
    return lambda state, world=my_world: state.has('Key', world.player, world.options.goal.value)


def default_player(my_world):
    return lambda state, player=my_world.player: state.has('Key', player)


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
    gate = Gate('Sword')
    alive = weakref.ref(gate)
    analyze(gate.rule)
    assert closure_func_identity_cache
    del gate
    gc.collect()
    assert alive() is not None


@pytest.mark.parametrize('first, second, key', [
    (rule_for('Sword'), rule_for('Axe'), id),
    (Gate('Sword').rule, Gate('Axe').rule, lambda method: (id(method.__self__), id(method.__func__))),
], ids=['function', 'method'])
def test_an_entry_under_the_same_id_is_not_this_functions_answer(first, second, key):
    analyze(first)
    [entry] = closure_func_identity_cache.values()
    closure_func_identity_cache[key(second)] = entry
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


RULES = {
    'method reads a count': lambda world: world.by_count,
    'method reads an item name': lambda world: world.by_item,
    'method reads an option value': lambda world: world.by_option,
    'method reads an option switch': lambda world: world.by_switch,
    'default world': default_world,
    'default world, an option': default_world_option,
    'default player': default_player,
}


@pytest.mark.parametrize('constants', [False, True], ids=['options kept', 'options as constants'])
@pytest.mark.parametrize('order', [(1, 2), (2, 1)], ids=['1 then 2', '2 then 1'])
@pytest.mark.parametrize('name', RULES)
def test_each_player_gets_the_rule_they_would_get_alone(name, order, constants, monkeypatch):
    monkeypatch.setattr(GenericGameExportHandler, 'should_resolve_options_to_constants', lambda self: constants)
    worlds = [MadeUpWorld(player) for player in order]
    alone = []
    for world in worlds:
        clear_caches()
        alone.append(analyze(RULES[name](world), world))
    clear_caches()
    assert [analyze(RULES[name](world), world) for world in worlds] == alone


def test_the_rows_above_tell_the_two_players_apart(monkeypatch):
    """Else the test above would pass whatever the analyzer remembers."""
    monkeypatch.setattr(GenericGameExportHandler, 'should_resolve_options_to_constants', lambda self: True)
    same = []
    for name, make in RULES.items():
        one, two = [analyze(make(world), world) for world in (MadeUpWorld(1), MadeUpWorld(2))]
        if one == two:
            same.append(name)
    assert same == ['default world, an option', 'default player']  # exported as a reference to the option, or not at all


def test_two_objects_of_one_player_keep_their_own_rules():
    for pair in (('Sword', 'Axe'), ('Axe', 'Sword')):
        clear_caches()
        assert [analyze(Gate(item).rule)['item'] for item in pair] == list(pair)


def test_nothing_is_remembered_from_one_player_to_the_next(monkeypatch):
    """A function both players share can read each one's world, so its answer must not outlive the player."""
    world_type = AutoWorldRegister.world_types['APQuest']
    multiworld = setup_multiworld([world_type, world_type], ('generate_early', 'create_regions', 'create_items',
                                                             'set_rules'))
    shared, seen, original = rule_for('Sword'), [], exporter.process_regions

    def process_regions(multiworld, player, *args):
        seen.append((player, id(shared) in closure_func_identity_cache))
        analyze(shared)
        assert id(shared) in closure_func_identity_cache
        return original(multiworld, player, *args)

    monkeypatch.setattr(exporter, 'process_regions', process_regions)
    exporter.prepare_export_data(multiworld)
    assert seen == [(1, False), (2, False)]
