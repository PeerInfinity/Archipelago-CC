"""The small keys in A Link to the Past's exported rules. The game asks for them through a method it adds to the state,
and that method looks at the options of the player who is asked. The exporter reads it as it is; the game's exporter
file says nothing about it."""
from functools import lru_cache
from unittest.mock import patch

import pytest

from exporter.exporter import prepare_export_data
from test.general import setup_multiworld
from worlds import AutoWorldRegister
from worlds.alttp import ALTTPWorld

UNIVERSAL = "Small Key (Universal)"


@lru_cache(maxsize=None)
def exported(*options):
    """The whole export of players with these options."""
    with patch.dict(AutoWorldRegister.world_types, {ALTTPWorld.game: ALTTPWorld}):  # conftest.py takes it out
        multiworld = setup_multiworld([ALTTPWorld] * len(options), seed=1, options=[dict(o) for o in options])
        return prepare_export_data(multiworld)


def asked(value, helpers):
    """Every text in what a rule asks for. A helper is asked by its body: the arguments of the call are worked in there,
    and are only shown for the reader of the file."""
    if isinstance(value, dict):
        name = value.get("name") or value.get("rule")
        if name in helpers:
            return asked(helpers[name], helpers)
        return set().union(*(asked(v, helpers) for v in value.values()))
    if isinstance(value, list):
        return set().union(*(asked(v, helpers) for v in value))
    return {value} if isinstance(value, str) else set()


def everything_asked(data, player):
    """{place: every text in what its rule asks for}."""
    return {spot["name"]: asked(spot["access_rule"], data["helpers"][player])
            for region in data["regions"][player].values() for spot in region["locations"] + region["exits"]}


def small_keys(data, player):
    """The rules of a player that ask for a small key: {place: the keys}."""
    found = {place: {text for text in texts if text.startswith("Small Key")}
             for place, texts in everything_asked(data, player).items()}
    return {place: keys for place, keys in found.items() if keys}


NORMAL, NO_LOGIC = (), (("glitches_required", "no_logic"),)


@pytest.mark.parametrize("options", [(NORMAL, NO_LOGIC), (NO_LOGIC, NORMAL)])
def test_a_no_logic_player_needs_no_small_keys_beside_a_player_who_does(options):
    """Before the exporter read the game's own rules, this player's places behind small keys were out of reach."""
    data = exported(*options)
    for player, chosen in enumerate(options, 1):
        assert bool(small_keys(data, str(player))) == (chosen == NORMAL)


def test_with_universal_keys_a_locked_door_asks_for_a_shop_that_sells_them():
    data = exported((("small_key_shuffle", "universal"),))
    assert not small_keys(data, "1")
    sellers = {shop["region"] for shop in data["world"]["1"]["shops"] if UNIVERSAL in shop["unlimited_items"]}
    now = everything_asked(data, "1")
    doors = small_keys(exported(NORMAL), "1")
    assert sellers and len(doors) > 20
    for door in doors:
        assert door not in now or sellers <= now[door], door


def test_each_dungeon_has_its_own_keys_otherwise():
    keys = set().union(*small_keys(exported(NORMAL), "1").values())
    assert UNIVERSAL not in keys and len(keys) > 5
