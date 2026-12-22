"""The exporter finds the counters a world's own ``collect()`` adds up (``exporter/games/base/collect_counters.py``).

Every world here is made up: an APQuest world whose class is swapped for a subclass with its own items and its own
``collect``/``remove``. A counter that simply adds up is exported as an ``additive`` ``progression_mapping`` entry;
any other is left out.
"""
import logging
import random
from collections import Counter

import pytest

from BaseClasses import CollectionState, Item, ItemClassification

PROGRESSION, FILLER = ItemClassification.progression, ItemClassification.filler
NAMES = ["1 Coin", "5 Coins", "Key", "Junk"]
COINS = {"1 Coin": 1, "5 Coins": 5}


def make_item(name, classification=None):
    if classification is None:
        classification = FILLER if name == "Junk" else PROGRESSION
    return Item(name, classification, NAMES.index(name) + 1 if name in NAMES else None, 1)


def build(on_change=None, pool=("1 Coin", "1 Coin", "5 Coins", "Key", "Junk"), starting=(), **members):
    """A world that calls ``on_change(held, item name, +1 or -1, state)`` after each collect or remove that counts."""
    from worlds import AutoWorldRegister
    from test.general import setup_multiworld

    base = AutoWorldRegister.world_types["APQuest"]
    multiworld = setup_multiworld([base], seed=1)
    for location in multiworld.get_locations(1):
        location.item = None
    world = multiworld.worlds[1]

    def collect(self, state, item):
        changed = base.collect(self, state, item)
        if changed:
            on_change(state.prog_items[self.player], item.name, 1, state)
        return changed

    def remove(self, state, item):
        changed = base.remove(self, state, item)
        if changed:
            on_change(state.prog_items[self.player], item.name, -1, state)
        return changed

    body = {"item_name_to_id": {name: i + 1 for i, name in enumerate(NAMES)},
            "create_item": lambda self, name: make_item(name)}
    if on_change:
        body.update(collect=collect, remove=remove)
    world.__class__ = type("MadeUpWorld", (base,), {**body, **members})
    multiworld.itempool[:] = [i if isinstance(i, Item) else make_item(i) for i in pool]
    multiworld.precollected_items[1][:] = [make_item(name) for name in starting]
    return world


def find(world, covered=()):
    from exporter.games.base.collect_counters import find_additive_counters
    return find_additive_counters(world, covered)


def export(world):
    from exporter.games.base.handler import BaseGameExportHandler
    return BaseGameExportHandler(world).get_progression_mapping(world)


def coins(held, name, sign, state=None):
    held["coins"] += sign * COINS.get(name, 0)


def test_an_adding_counter_is_exported_with_each_items_amount():
    assert export(build(coins)) == {"coins": {"type": "additive", "items": COINS, "base_item": "coins"}}


def test_several_counters_are_found_at_once():
    def both(held, name, sign, state):
        coins(held, name, sign)
        held["things"] += sign
    assert find(build(both)) == ({"coins": COINS, "things": {"1 Coin": 1, "5 Coins": 1, "Key": 1}}, {})


def set_once(held, name, sign, state):
    if name == "Key" and held["Key"] == (1 if sign > 0 else 0):
        held["total"] += sign


def maximum(held, name, sign, state):
    held["total"] = max((amount for coin, amount in COINS.items() if held[coin]), default=0)


def percentage(held, name, sign, state):
    held["total"] = (held["1 Coin"] + held["5 Coins"]) * 100 // 3


def never_removed(held, name, sign, state):
    if sign > 0 and name in COINS:
        held["total"] += 1


def true_or_false(held, name, sign, state):
    held["total"] = held["Key"] > 0


def fraction(held, name, sign, state):
    held["total"] += sign * 0.5


def goes_down(held, name, sign, state):
    held["total"] += sign * (-1 if name == "Key" else COINS.get(name, 0))


def needs_a_key_first(held, name, sign, state):
    """Alone a coin adds 1; while a key is held it adds 2."""
    if name == "1 Coin":
        held["total"] += sign * (2 if held["Key"] else 1)


@pytest.mark.parametrize("rule", [set_once, maximum, percentage, never_removed, true_or_false, fraction, goes_down,
                                  needs_a_key_first])
def test_a_counter_that_does_not_simply_add_up_is_left_out(rule):
    world = build(rule)
    found, left_out = find(world)
    assert found == {}
    assert set(left_out) == {"total"}
    assert export(world) == {}


@pytest.mark.parametrize("pool", [("Key", "1 Coin"), ("1 Coin", "Key")])
def test_a_combination_is_seen_whatever_the_pool_order(pool):
    assert find(build(needs_a_key_first, pool=pool))[0] == {}


@pytest.mark.parametrize("pool", [("1 Coin", "Key"), ("Key", "1 Coin")])
def test_a_combination_that_shows_in_one_order_only(pool):
    """The bonus needs the coin after the key, and the key is kept until every coin is gone."""
    def latch(held, name, sign, state):
        if name == "Key":
            held["1 Coin"] or setattr(state, "armed", sign > 0)
        elif name == "1 Coin":
            held["total"] += sign * (2 if getattr(state, "armed", False) else 1)
    assert find(build(latch, pool=pool))[0] == {}


def test_a_bad_counter_does_not_take_a_good_one_with_it():
    def mixed(held, name, sign, state):
        coins(held, name, sign)
        set_once(held, name, sign, state)
    found, left_out = find(build(mixed))
    assert found == {"coins": COINS} and set(left_out) == {"total"}


@pytest.mark.parametrize("classes", [(PROGRESSION, FILLER), (FILLER, PROGRESSION)])
def test_copies_of_an_item_that_differ_leave_the_counter_out(classes):
    pool = [*(make_item("1 Coin", c) for c in classes), make_item("5 Coins")]
    assert find(build(coins, pool=pool))[0] == {}


def first_copy_only(held, name, sign, state):
    if name != "5 Coins" or held[name] == (1 if sign > 0 else 0):
        coins(held, name, sign)


def last_removal_takes_all(held, name, sign, state):
    coins(held, name, sign)
    if name == "5 Coins" and sign < 0 and held[name] == 1:
        held["coins"] -= 5


def second_copy_is_lost(held, name, sign, state):
    if not (name == "5 Coins" and sign > 0 and held[name] == 2):
        coins(held, name, sign)


@pytest.mark.parametrize("rule", [first_copy_only, last_removal_takes_all, second_copy_is_lost])
def test_two_copies_of_an_item_outside_the_seed_are_measured(rule):
    assert find(build(rule, pool=("1 Coin", "Key")))[0] == {}


def test_a_counter_named_like_a_real_item_is_no_counter():
    """The app ignores a directly collected item that is also an additive counter, so this would lose the Key. It is
    exported as an item that is handed out, beside which the app still counts the Keys that are found."""
    def feeds_the_key(held, name, sign, state):
        if name == "5 Coins":
            held["Key"] += sign
    assert find(build(feeds_the_key))[0] == {}
    assert export(build(feeds_the_key)) == {"5 Coins": {"base_item": "5 Coins", "items": [{"name": "Key", "level": 1}]}}


def test_a_counter_named_like_an_event_is_left_out():
    def feeds_an_event(held, name, sign, state):
        if name == "5 Coins":
            held["Victory"] += sign
    assert export(build(feeds_an_event, pool=("5 Coins", "Victory"))) == {}


def test_a_counter_resolved_by_an_accumulator_rule_is_left_out():
    rules = [{"pattern": r"^(\d+) Coins?$", "extract_value": True, "target": "coins", "discriminator": None}]
    assert export(build(coins, accumulator_rules=rules)) == {}
    assert export(build(coins, prog_items_init={"coins": 0})) == {}


def test_a_name_a_progressive_item_resolves_to_is_left_out():
    def grants_sword(held, name, sign, state):
        if name == "Key":
            held["Sword"] += sign
    assert "Sword" in export(build(grants_sword))
    mapping = export(build(grants_sword, progression_mapping={"5 Coins": ["Sword"]}))
    assert list(mapping) == ["5 Coins"]


def test_starting_items_may_hold_part_of_the_total():
    assert find(build(coins, starting=("5 Coins", "1 Coin")))[0] == {"coins": COINS}


def test_a_total_that_does_not_start_at_its_starting_items_is_left_out(monkeypatch):
    """A mixin that starts the total at 10 (here: an init function, which runs before the starting items)."""
    world = build(coins, starting=("1 Coin",))
    monkeypatch.setattr(CollectionState, "additional_init_functions", [
        *CollectionState.additional_init_functions, lambda state, _: state.prog_items[1].update({"coins": 10})])
    found, left_out = find(world)
    assert found == {} and "start" in left_out["coins"]


def test_an_item_this_seed_does_not_hold_gets_its_amount():
    assert find(build(coins, pool=("1 Coin", "Key")))[0] == {"coins": COINS}


def test_an_item_outside_the_seed_that_cannot_be_created_is_skipped():
    def create_item(self, name):
        if name == "5 Coins":
            raise KeyError(name)
        return make_item(name)
    assert find(build(coins, pool=("1 Coin", "Key"), create_item=create_item))[0] == {"coins": {"1 Coin": 1}}


def test_no_item_is_created_for_a_world_without_a_counter():
    created = []

    def create_item(self, name):
        created.append(name)
        return make_item(name)
    assert find(build(lambda *_: None, pool=("Key",), create_item=create_item)) == ({}, {})
    assert created == []


def test_an_exception_in_collect_exports_no_counter_and_keeps_the_rest(caplog):
    def breaks(held, name, sign, state):
        coins(held, name, sign)
        if name == "Key":
            raise RuntimeError("boom")
    world = build(breaks, progression_mapping={"Junk": ["Thing"]})
    with caplog.at_level(logging.WARNING):
        assert list(export(world)) == ["Junk"]
    assert "boom" in caplog.text


def test_the_random_generators_are_put_back():
    def draws(held, name, sign, state):
        random.random(), world.random.random(), world.multiworld.random.random()
        coins(held, name, sign)
    world = build(draws)
    generators = (random, world.random, world.multiworld.random)
    before = [generator.getstate() for generator in generators]
    assert find(world)[0] == {"coins": COINS}
    assert [generator.getstate() for generator in generators] == before


def test_it_works_while_the_multiworlds_random_is_locked():
    """As during output, when the rules are exported."""
    world = build(coins)
    world.multiworld.random.passthrough = False
    assert find(world)[0] == {"coins": COINS}


def test_the_multiworld_is_left_alone():
    world = build(coins, starting=("1 Coin",))
    multiworld = world.multiworld
    before = (list(multiworld.itempool), list(multiworld.precollected_items[1]),
              Counter(multiworld.state.prog_items[1]))
    find(world)
    assert (list(multiworld.itempool), list(multiworld.precollected_items[1]),
            Counter(multiworld.state.prog_items[1])) == before


def test_a_world_without_its_own_collect_is_not_probed(monkeypatch):
    import exporter.games.base.collect_counters as module
    monkeypatch.setattr(module, "_Probe", None)
    assert find(build()) == ({}, {})


# ---------------------------------------------------------------- items that hand out other items
CHAIN = ["Key", "5 Coins"]


def chain(held, name, sign, state=None):
    """Copy N of 1 Coin hands out item N of the chain."""
    if name == "1 Coin":
        copy = held[name] - (1 if sign > 0 else 0)
        if copy < len(CHAIN):
            held[CHAIN[copy]] += sign


def handed_out(world, known=()):
    from exporter.games.base.collect_counters import find_handed_out_items
    return find_handed_out_items(world, known)


def test_an_item_that_hands_out_others_is_exported_with_them():
    expected = {"1 Coin": {"base_item": "1 Coin", "items": [{"name": "Key", "level": 1}, {"name": "5 Coins", "level": 2}]}}
    assert handed_out(build(chain)) == expected
    assert export(build(chain)) == expected
    assert handed_out(build(chain), known=["1 Coin"]) == {}


def test_another_name_for_an_item():
    def alias(held, name, sign, state):
        if name == "5 Coins":
            held["Key"] += sign
    assert handed_out(build(alias)) == {"5 Coins": {"base_item": "5 Coins", "items": [{"name": "Key", "level": 1}]}}


def two_at_once(held, name, sign, state):
    if name == "1 Coin":
        held["Key"] += sign
        held["5 Coins"] += sign


def two_of_one(held, name, sign, state):
    if name == "1 Coin":
        held["Key"] += 2 * sign


@pytest.mark.parametrize("on_change", [two_at_once, two_of_one, coins, None])
def test_what_is_no_single_item_is_not_handed_out(on_change):
    assert handed_out(build(on_change)) == {}


def test_the_items_made_to_look_leave_the_world_as_it_was():
    def create_item(self, name):
        self.made += 1
        self.random.random()
        return make_item(name)
    world = build(chain, create_item=create_item)
    world.made = 0
    before = world.random.getstate()
    assert handed_out(world)
    assert world.made == 0 and world.random.getstate() == before
