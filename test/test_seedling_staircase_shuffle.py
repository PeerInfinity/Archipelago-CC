"""Seedling Playthrough's ``shuffle_staircases`` (slice rules-er-apworld-shuffle; the maintainer 2026-12-22): Archipelago's
generic entrance randomizer re-joins the staircases, in pairs, while the option is on.

The pool's origin (the entrance-shuffle classifier) is held on the JS side, ``scripts/procgen/seedlingApworldShuffle.test.js``;
the rules over many seeds by ``scripts/procgen/check-seedling-apworld-shuffle.mjs``.
"""

import copy
import inspect

import pytest

from BaseClasses import CollectionState
from Fill import distribute_items_restrictive
from Options import OptionError
from test.general import setup_multiworld
from worlds.AutoWorld import AutoWorldRegister
from worlds.seedling_playthrough import ENTRANCE_SHUFFLE, SeedlingPlaythroughWorld, _entrance_shuffle
from world_generator._template_option_effects import check_entrance_shuffle, entrance_shuffle_of

STEPS = ("generate_early", "create_regions", "create_items", "set_rules", "connect_entrances", "generate_basic", "pre_fill")
ROWS = {row["exit"]: row for row in ENTRANCE_SHUFFLE["exits"]}


def generate(seed=2, others=(), **options):
    worlds = [SeedlingPlaythroughWorld, *(AutoWorldRegister.world_types[game] for game in others)]
    return setup_multiworld(worlds, STEPS, seed, [options, *({} for _ in others)])


def connections(multiworld, player=1):
    return {e.name: e.connected_region.name for e in multiworld.get_entrances(player)}


VANILLA = connections(generate())


# ---- the layout -------------------------------------------------------------------------------------------

def test_off_by_default_and_the_world_is_as_it_was():
    multiworld = generate()
    assert not multiworld.worlds[1].options.shuffle_staircases.value
    assert multiworld.worlds[1]._entrance_shuffle_pairs == []
    assert not multiworld.spoiler.entrances


@pytest.mark.parametrize("seed", range(2, 12))
def test_every_staircase_is_joined_to_its_opposite_and_back(seed):
    multiworld = generate(seed, shuffle_staircases=True)
    world, now = multiworld.worlds[1], connections(multiworld)
    partner = {x: y for a, b in world._entrance_shuffle_pairs for x, y in ((a, b), (b, a))}
    assert partner.keys() == ROWS.keys()
    for a, b in partner.items():
        assert ROWS[b]["group"] in ENTRANCE_SHUFFLE["target_groups"][ROWS[a]["group"]]
        assert now[a] == world.get_entrance(b).parent_region.name
    assert {name: to for name, to in now.items() if name not in ROWS} \
        == {name: to for name, to in VANILLA.items() if name not in ROWS}
    # nothing the randomizer made is left behind
    assert not [e for region in multiworld.get_regions(1) for e in region.entrances if e.parent_region is None]


def test_the_pinned_pair_stays():
    assert len(ENTRANCE_SHUFFLE["fixed"]) == 2 and not set(ENTRANCE_SHUFFLE["fixed"]) & ROWS.keys()
    for seed in range(2, 12):
        now = connections(generate(seed, shuffle_staircases=True))
        assert {name: now[name] for name in ENTRANCE_SHUFFLE["fixed"]} \
            == {name: VANILLA[name] for name in ENTRANCE_SHUFFLE["fixed"]}


def test_a_seed_gives_one_layout_and_seeds_differ():
    layouts = {seed: tuple(generate(seed, shuffle_staircases=True).worlds[1]._entrance_shuffle_pairs) for seed in range(2, 8)}
    assert layouts[2] == tuple(generate(2, shuffle_staircases=True).worlds[1]._entrance_shuffle_pairs)
    assert len(set(layouts.values())) == len(layouts)


def test_the_spoiler_lists_each_pair_both_ways():
    multiworld = generate(shuffle_staircases=True)
    listed = multiworld.spoiler.entrances.values()
    assert {(e["entrance"], e["exit"]) for e in listed} \
        == {(ROWS[a]["label"], ROWS[b]["label"]) for a, b in multiworld.worlds[1]._entrance_shuffle_pairs}
    assert {e["direction"] for e in listed} == {"both"}
    assert len({row["label"] for row in ROWS.values()}) == len(ROWS)


# ---- coupled, always --------------------------------------------------------------------------------------

def test_no_caller_can_turn_coupling_off():
    """The freed arrivals of L5 and L16 are sound only while the way back leads back."""
    assert list(inspect.signature(_entrance_shuffle.shuffle_entrances).parameters) == ["world", "shuffle"]
    assert not [name for name in SeedlingPlaythroughWorld.options_dataclass.type_hints if "coupl" in name]
    assert "coupled" not in ENTRANCE_SHUFFLE
    calls = []
    real = _entrance_shuffle.randomize_entrances
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(_entrance_shuffle, "randomize_entrances",
                      lambda world, coupled, *rest, **more: calls.append(coupled) or real(world, coupled, *rest, **more))
        patch.setitem(ENTRANCE_SHUFFLE, "coupled", False)
        generate(shuffle_staircases=True)
    assert calls and all(coupled is True for coupled in calls)


def test_mutant_an_uncoupled_shuffle_stops(monkeypatch):
    real = _entrance_shuffle.randomize_entrances
    monkeypatch.setattr(_entrance_shuffle, "randomize_entrances",
                        lambda world, coupled, *rest, **more: real(world, False, *rest, **more))
    with pytest.raises(RuntimeError, match="the shuffle is not coupled"):
        generate(shuffle_staircases=True)


def effect():
    return {"kind": "entrance_shuffle", "why": "", **copy.deepcopy(ENTRANCE_SHUFFLE)}


def test_the_generator_takes_the_world_s_own_effect_and_refuses_a_coupling_field():
    assert entrance_shuffle_of([effect()])["option"] == "shuffle_staircases"
    with pytest.raises(ValueError, match="no field 'coupled'.*always coupled"):
        entrance_shuffle_of([{**effect(), "coupled": False}])


def test_mutant_a_pool_with_the_pinned_pair_is_refused():
    a, b = ENTRANCE_SHUFFLE["fixed"]
    pooled = effect()
    pooled["exits"] += [{"exit": a, "reverse": b, "group": "stairsdown", "label": "x"},
                        {"exit": b, "reverse": a, "group": "stairsup", "label": "y"}]
    with pytest.raises(ValueError, match="is both shuffled and fixed"):
        entrance_shuffle_of([pooled])


def test_the_generator_refuses_broken_pairs_by_name():
    lone = effect()
    gone = lone["exits"].pop()
    with pytest.raises(ValueError, match="are not a listed pair"):
        entrance_shuffle_of([lone])
    with pytest.raises(ValueError, match="one entrance_shuffle"):
        entrance_shuffle_of([effect(), effect()])

    class Exit:
        def __init__(self, source_region, target_region):
            self.source_region, self.target_region = source_region, target_region
    exits = {name: Exit(name.split(" -> ")[0], VANILLA[name]) for name in VANILLA}
    check_entrance_shuffle([effect()], exits)
    with pytest.raises(ValueError, match="doesn't lead to where"):
        check_entrance_shuffle([effect()], {**exits, gone["exit"]: Exit(gone["exit"], "elsewhere")})
    with pytest.raises(ValueError, match="no exit "):
        check_entrance_shuffle([effect()], {name: e for name, e in exits.items() if name != gone["exit"]})


# ---- randomized items -------------------------------------------------------------------------------------

def test_without_randomized_items_generation_stops_at_once_and_names_both_options():
    with pytest.raises(OptionError) as stopped:
        setup_multiworld(SeedlingPlaythroughWorld, ("generate_early",), 2,
                         {"shuffle_staircases": True, "randomize_items": False})
    assert str(stopped.value) == ("Tester1: shuffle_staircases needs randomize_items: turn randomize_items on, "
                                  "or turn shuffle_staircases off.")


def test_the_canonical_seed_never_shuffles():
    """Seed 1 is the original world: its own options win, and with that turned off it can't randomize the items."""
    assert connections(generate(1, shuffle_staircases=True)) == VANILLA
    with pytest.raises(OptionError, match="seed 1 always turns randomize_items off.*use another seed"):
        generate(1, shuffle_staircases=True, use_canonical_options=False)


# ---- drawing again ----------------------------------------------------------------------------------------

def test_a_layout_with_a_smaller_opening_is_drawn_again():
    opening = _entrance_shuffle.open_locations(generate().worlds[1])
    redrawn = 0
    for seed in range(2, 12):
        world = generate(seed, shuffle_staircases=True).worlds[1]
        redrawn += sum(world._entrance_shuffle_draws.values())
        assert _entrance_shuffle.open_locations(world) >= opening
    assert redrawn


def test_mutant_without_the_check_some_openings_are_smaller(monkeypatch):
    opening = _entrance_shuffle.open_locations(generate().worlds[1])
    monkeypatch.setattr(_entrance_shuffle, "refusal", lambda world, original: None)
    assert min(_entrance_shuffle.open_locations(generate(seed, shuffle_staircases=True).worlds[1])
               for seed in range(2, 12)) < opening


def test_a_layout_that_leaves_a_location_out_is_refused():
    world = generate(shuffle_staircases=True).worlds[1]
    everything = sum(1 for location in world.get_locations() if location.address is not None)
    assert _entrance_shuffle.reach(generate().worlds[1])[1] == everything
    assert _entrance_shuffle.refusal(world, (0, everything)) is None
    next(l for l in world.get_locations() if l.address is not None).access_rule = lambda state: False
    assert _entrance_shuffle.refusal(world, (0, everything)) == "some locations can't be reached"


def test_the_limit_stops_with_a_clear_message(monkeypatch):
    monkeypatch.setattr(_entrance_shuffle, "MAX_DRAWS", 3)
    monkeypatch.setattr(_entrance_shuffle, "refusal", lambda world, original: "never good enough")
    with pytest.raises(OptionError, match=r"^Tester1: shuffle_staircases found no usable layout in 3 tries "
                                          r"\(never good enough: 3\): use another seed, or turn shuffle_staircases off\."):
        generate(shuffle_staircases=True)


def test_a_draw_the_randomizer_gave_up_on_is_drawn_again(monkeypatch):
    real, calls = _entrance_shuffle.randomize_entrances, []

    def gives_up_once(world, *rest, **more):
        calls.append(1)
        if len(calls) == 1:
            row = next(iter(ROWS.values()))
            exit_ = world.get_entrance(row["exit"])
            target = next(e for e in world.get_entrance(row["reverse"]).parent_region.entrances if e.name == row["reverse"])
            exit_.connect(target.parent_region or world.get_entrance(row["reverse"]).parent_region)
            target.connected_region.entrances.remove(target)
            raise _entrance_shuffle.EntranceRandomizationError("gave up halfway")
        return real(world, *rest, **more)
    monkeypatch.setattr(_entrance_shuffle, "randomize_entrances", gives_up_once)
    world = generate(shuffle_staircases=True).worlds[1]
    assert world._entrance_shuffle_draws["the randomizer ran out of entrances"] == 1
    assert len(world._entrance_shuffle_pairs) == len(ROWS) // 2


# ---- the whole seed ---------------------------------------------------------------------------------------

@pytest.mark.parametrize("others, accessibility", [
    ((), "full"), ((), "minimal"), (("Seedling Playthrough",), "full"), (("APQuest", "Baking Adventure"), "full")])
def test_the_fill_finishes_alone_and_with_other_worlds(others, accessibility):
    """Not here: a minimal player beside a full one. That fill fails as often without the shuffle, because every item
    of this world is a progression item."""
    for seed in range(2, 6):
        multiworld = generate(seed, others, shuffle_staircases=True, accessibility=accessibility)
        distribute_items_restrictive(multiworld)
        assert multiworld.can_beat_game()
        assert accessibility == "minimal" or multiworld.fulfills_accessibility()


def test_each_player_gets_a_layout_of_their_own():
    multiworld = setup_multiworld([SeedlingPlaythroughWorld] * 3, STEPS, 2,
                                  [{"shuffle_staircases": True}, {"shuffle_staircases": True}, {}])
    one, two, three = (multiworld.worlds[p]._entrance_shuffle_pairs for p in (1, 2, 3))
    assert one != two and three == [] and connections(multiworld, 3) == VANILLA
    assert {e["player"] for e in multiworld.spoiler.entrances.values()} == {1, 2}


def test_the_shuffled_world_does_not_send_its_unshuffled_rules_file():
    data = generate(shuffle_staircases=True).worlds[1].fill_slot_data()
    assert "shuffle_staircases is on" in data["worldgen_rules_omitted"]["reason"]
    assert "worldgen_rules" not in data
    assert "worldgen_rules_omitted" not in generate().worlds[1].fill_slot_data()


def test_the_starting_items_count_for_the_opening():
    world = generate().worlds[1]
    before = _entrance_shuffle.open_locations(world)
    for item in list(world.multiworld.itempool):
        world.multiworld.push_precollected(item)
    assert _entrance_shuffle.open_locations(world) > before
    assert CollectionState(world.multiworld).prog_items[1]
