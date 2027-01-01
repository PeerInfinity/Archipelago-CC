"""Seedling Playthrough's ``shuffle_staircases`` (slice rules-er-apworld-shuffle; the maintainer 2026-12-22): Archipelago's
generic entrance randomizer re-joins the staircases, in pairs, while the option is on.

The pool's origin (the entrance-shuffle classifier) is held on the JS side, ``scripts/procgen/seedlingApworldShuffle.test.js``;
the rules over many seeds by ``scripts/procgen/sweep-seedling-apworld-shuffle.mjs``.

The layout as the room sends it and as an export carries it (slice rules-er-layout-to-client): ``lay_out`` is held to the
JS producer's own compile of a shuffled layout, the committed ``seedling_er``.
"""

import copy
import glob
import inspect
import json
import logging
import os
import tempfile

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
FIXED = {row["exit"]: row for row in ENTRANCE_SHUFFLE["fixed"]}
ROOT = os.path.dirname(os.path.dirname(__file__))


def generate(seed=2, others=(), **options):
    worlds = [SeedlingPlaythroughWorld, *(AutoWorldRegister.world_types[game] for game in others)]
    return setup_multiworld(worlds, STEPS, seed, [options, *({} for _ in others)])


def connections(multiworld, player=1):
    return {e.name: e.connected_region.name for e in multiworld.get_entrances(player)}


VANILLA = connections(generate())
with open(os.path.join(ROOT, "worlds", "seedling_playthrough", "_worldgen_rules.json"), encoding="utf-8") as f:
    DOCUMENT = json.load(f)["doc"]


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
    assert len(FIXED) == 2 and not FIXED.keys() & ROWS.keys()
    for seed in range(2, 12):
        now = connections(generate(seed, shuffle_staircases=True))
        assert {name: now[name] for name in FIXED} == {name: VANILLA[name] for name in FIXED}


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


# ---- no staircase back into its own level (the maintainer 2026-12-23, "Don't allow them") --------------------

SEEDS = range(2, 62)


def joined_to_itself(pairs):
    """Read off the rooms, not off the effect's ``place``: the level each side's room is."""
    level = {door["exitName"]: sidecar["playable_payload"]["level"] for sidecar in DOCUMENT["preset_sidecars"]["1"].values()
             for door in sidecar["playable_payload"]["exits"] if door.get("exitName")}
    return [(a, b) for a, b in pairs if level[a] == level[b]]


def layouts(seeds=SEEDS):
    return {seed: generate(seed, shuffle_staircases=True).worlds[1]._entrance_shuffle_pairs for seed in seeds}


def test_no_staircase_leads_back_into_the_level_it_leaves():
    drawn = layouts()
    assert {seed: joined_to_itself(pairs) for seed, pairs in drawn.items() if joined_to_itself(pairs)} == {}


def test_mutant_without_the_check_some_do_and_every_other_seed_keeps_its_layout(monkeypatch):
    # Few seeds draw one, and which ones moves with the rules: look on, 60 seeds at a time, until one does.
    for first in range(2, 602, 60):
        seeds = range(first, first + 60)
        drawn = layouts(seeds)
        with monkeypatch.context() as patch:
            patch.setattr(_entrance_shuffle, "leads_back", lambda shuffle, pairs: [])
            without = layouts(seeds)
        back = {seed for seed, pairs in without.items() if joined_to_itself(pairs)}
        assert {seed for seed in seeds if drawn[seed] != without[seed]} == back
        assert not [seed for seed, pairs in drawn.items() if joined_to_itself(pairs)]
        if back:
            return
    raise AssertionError("no seed draws a staircase back into its own level: the check has nothing to do")


def test_a_place_joined_to_itself_is_counted_by_its_reason():
    refused = {}
    for seed in range(2, 32):
        for why, n in generate(seed, shuffle_staircases=True).worlds[1]._entrance_shuffle_draws.items():
            refused[why] = refused.get(why, 0) + n
    assert refused["an entrance leads back into the place it leaves"] > 0


def test_both_halves_of_the_pool_count():
    """Two regions of one level, and one region with itself."""
    region = {name: name.split(" -> ")[0] for name in ROWS}
    downs, ups = ([row for row in ROWS.values() if row["group"] == group] for group in ENTRANCE_SHUFFLE["target_groups"])
    pairs = [(a["exit"], b["exit"]) for a in downs for b in ups]
    back = _entrance_shuffle.leads_back(ENTRANCE_SHUFFLE, pairs)
    assert set(back) == set(joined_to_itself(pairs))
    assert {region[a] == region[b] for a, b in back} == {True, False}


def test_the_generator_needs_the_place_of_every_exit():
    placeless = effect()
    del placeless["exits"][3]["place"]
    with pytest.raises(ValueError, match="place"):
        entrance_shuffle_of([placeless])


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
    a, b = FIXED
    pooled = effect()
    pooled["exits"] += [{"exit": a, "reverse": b, "group": "stairsdown", "place": "p", "label": "x"},
                        {"exit": b, "reverse": a, "group": "stairsup", "place": "q", "label": "y"}]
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


def test_the_starting_items_count_for_the_opening():
    world = generate().worlds[1]
    before = _entrance_shuffle.open_locations(world)
    for item in list(world.multiworld.itempool):
        world.multiworld.push_precollected(item)
    assert _entrance_shuffle.open_locations(world) > before
    assert CollectionState(world.multiworld).prog_items[1]


# ---- the layout reaches the room --------------------------------------------------------------------------

def shuffled(seed=2, **options):
    return generate(seed, shuffle_staircases=True, **options).worlds[1]


def test_the_room_sends_the_layout_and_the_rules_with_it_written_in():
    world = shuffled()
    data = json.loads(json.dumps(world.fill_slot_data()))
    told, block = data["entrance_layout"], data["entrance_layout"]["entrance_randomization"]
    assert (told["format"], told["option"]) == (_entrance_shuffle.LAYOUT_FORMAT, "shuffle_staircases")
    assert {(p["exit"], p["target"]) for p in block["placements"]} \
        == {pair for a, b in world._entrance_shuffle_pairs for pair in ((a, b), (b, a))}
    assert "seed" not in block, "the generation seed is not the players' to see"
    assert told["er"].keys() == ROWS.keys() | FIXED.keys()
    assert {name for name, er in told["er"].items() if not er["shuffle"]} == FIXED.keys()
    doc, now = data["worldgen_rules"]["doc"], connections(world.multiworld)
    exits = {e["name"]: e for region in doc["regions"]["1"].values() for e in region["exits"]}
    assert {name: e["connected_region"] for name, e in exits.items()} == {name: now[name] for name in exits}
    assert {name: e["er"] for name, e in exits.items() if "er" in e} == told["er"]
    assert doc["entrance_randomization"] == {"1": block}
    assert doc["world"]["1"]["options"]["shuffle_staircases"]
    assert "worldgen_rules_omitted" not in data


@pytest.mark.parametrize("cap", [0, 1])
def test_without_the_rules_the_layout_is_still_sent_and_the_note_says_they_are_missing(cap):
    whole = shuffled().fill_slot_data()
    data = shuffled(rules_in_slot_data_max_kb=cap).fill_slot_data()
    assert "worldgen_rules" not in data
    assert (data["worldgen_rules_omitted"]["reason"], data["worldgen_rules_omitted"]["cap_kb"]) == ("over_cap", cap)
    assert data["entrance_layout"] == whole["entrance_layout"]


def test_the_cap_measures_the_document_it_would_send():
    size = len(_entrance_shuffle.laid_out_rules_file(
        json.dumps({"doc": DOCUMENT, "player": "1"}).encode(), ENTRANCE_SHUFFLE, shuffled()._entrance_shuffle_pairs))
    assert "worldgen_rules" in shuffled(rules_in_slot_data_max_kb=size // 1024 + 2).fill_slot_data()
    assert "worldgen_rules" not in shuffled(rules_in_slot_data_max_kb=size // 1024 - 2).fill_slot_data()


def test_with_the_option_off_the_room_sends_what_it_sent():
    data = generate().worlds[1].fill_slot_data()
    assert not {"entrance_layout", "worldgen_rules_omitted"} & data.keys()
    assert data["worldgen_rules"]["doc"] == DOCUMENT


def rooms(doc):
    """Each door by where it stands: what it, or the arrival, says of the other side."""
    return {(region, door["exit_id"]): {field: door.get(field) for field in _entrance_shuffle.LANDING_FIELDS}
            for region, sidecar in doc["preset_sidecars"]["1"].items() for door in sidecar["playable_payload"]["exits"]}


def test_lay_out_is_the_producers_own_compile_of_the_layout():
    """``seedling_er`` is the same rooms compiled with a shuffled layout; its exits are named after where they lead."""
    [path] = glob.glob(os.path.join(ROOT, "frontend", "presets", "seedling_er", "AP_*", "AP_*_rules.json"))
    with open(path, encoding="utf-8") as f:
        er = json.load(f)

    def stands(doc):
        return {door["exitName"]: (region, door["exit_id"]) for region, sidecar in doc["preset_sidecars"]["1"].items()
                for door in sidecar["playable_payload"]["exits"] if door.get("exitName")}
    here = {at: name for name, at in stands(DOCUMENT).items()}
    mine = {name: here[at] for name, at in stands(er).items()}
    placed = {mine[p["exit"]]: mine[p["target"]] for p in er["entrance_randomization"]["1"]["placements"]}
    # seedling_er may join a pair the option does not draw, and the option's pool is the same one
    assert placed.keys() == ROWS.keys()
    pairs = [(row["exit"], placed[row["exit"]]) for row in ROWS.values()
             if row["group"] == next(iter(ENTRANCE_SHUFFLE["target_groups"]))]
    doc = copy.deepcopy(DOCUMENT)
    _entrance_shuffle.lay_out(doc, "1", _entrance_shuffle.layout(ENTRANCE_SHUFFLE, pairs))
    assert rooms(doc) == rooms(er) != rooms(DOCUMENT)
    er_exits = {mine[e["name"]]: e for region in er["regions"]["1"].values() for e in region["exits"] if e["name"] in mine}
    exits = {e["name"]: e for region in doc["regions"]["1"].values() for e in region["exits"]}
    for name, theirs in er_exits.items():
        assert exits[name]["connected_region"] == theirs["connected_region"]
        want = theirs.get("er") and {**theirs["er"], "reverse": mine[theirs["er"]["reverse"]]}
        assert exits[name].get("er") == want


def test_a_room_whose_doors_do_not_say_where_they_land_stops_by_name():
    doc = copy.deepcopy(DOCUMENT)
    name = next(iter(ROWS))
    [door] = [d for sidecar in doc["preset_sidecars"]["1"].values() for d in sidecar["playable_payload"]["exits"]
              if d.get("exitName") == name]
    del door["target_spawn"]
    with pytest.raises(ValueError, match="doesn't say where it lands"):
        _entrance_shuffle.lay_out(doc, "1", _entrance_shuffle.layout(ENTRANCE_SHUFFLE, shuffled()._entrance_shuffle_pairs))


def test_the_rules_export_carries_the_same_layout():
    from exporter.exporter import prepare_export_data
    for options in ({"shuffle_staircases": True}, {}):
        multiworld = generate(**options)
        world = multiworld.worlds[1]
        export = prepare_export_data(multiworld)
        exits = {e["name"]: e for region in export["regions"]["1"].values() for e in region["exits"]}
        if not options:
            assert "entrance_randomization" not in export and not [e for e in exits.values() if "er" in e]
            assert rooms(export) == rooms(DOCUMENT)
            continue
        sent = json.loads(json.dumps(world.fill_slot_data()))
        assert export["entrance_randomization"] == {"1": sent["entrance_layout"]["entrance_randomization"]}
        assert {name: e["er"] for name, e in exits.items() if "er" in e} == sent["entrance_layout"]["er"]
        assert rooms(export) == rooms(sent["worldgen_rules"]["doc"]) != rooms(DOCUMENT)
        now = connections(multiworld)
        assert {name: e["connected_region"] for name, e in exits.items()} == {name: now[name] for name in exits}


# ---- Universal Tracker --------------------------------------------------------------------------------------

def track(slot_data, **options):
    """The world as Universal Tracker generates it again (worlds/tracker, ``TMain``): from the player's options, with the
    room's slot_data in ``re_gen_passthrough`` when the world's ``interpret_slot_data`` gives it back."""
    from unittest import mock
    passed = SeedlingPlaythroughWorld.interpret_slot_data
    real = SeedlingPlaythroughWorld.generate_early

    def generate_early(self):
        self.multiworld.re_gen_passthrough = {self.game: passed(self, slot_data)}
        real(self)
    with mock.patch.object(SeedlingPlaythroughWorld, "generate_early", generate_early):
        return setup_multiworld(SeedlingPlaythroughWorld, STEPS[:-1], 77, options)


def test_the_tracker_takes_the_room_s_layout_and_draws_none(monkeypatch):
    world = shuffled()
    data = json.loads(json.dumps(world.fill_slot_data()))
    assert connections(generate(77, shuffle_staircases=True)) != connections(world.multiworld)
    monkeypatch.setattr(_entrance_shuffle, "randomize_entrances", lambda *a, **k: pytest.fail("the tracker drew a layout"))
    for options in ({"shuffle_staircases": True}, {}, {"shuffle_staircases": True, "randomize_items": False}):
        tracked = track(data, **options)
        assert connections(tracked) == connections(world.multiworld)
        assert sorted(tracked.worlds[1]._entrance_shuffle_pairs) == sorted(world._entrance_shuffle_pairs)
    assert connections(track(generate().worlds[1].fill_slot_data(), shuffle_staircases=True)) == VANILLA


def test_the_tracker_stops_at_a_room_that_does_not_say_where_its_staircases_lead():
    data = shuffled().fill_slot_data()
    older = {k: v for k, v in data.items() if k not in ("entrance_layout", "worldgen_rules")}
    with pytest.raises(OptionError, match="made with an older Seedling Playthrough world"):
        track(older, shuffle_staircases=True)
    with pytest.raises(OptionError, match="reads format"):
        track({**data, "entrance_layout": {**data["entrance_layout"], "format": 99}}, shuffle_staircases=True)


def test_the_real_tracker_core_regenerates_the_room_s_layout():
    """``TrackerCore`` itself: launched from the player's yaml, then connected to the room."""
    from unittest import mock
    import worlds  # noqa: F401
    from worlds.tracker import DeferredEntranceMode
    from worlds.tracker.TrackerCore import TrackerCore
    from worlds.tracker.TrackerCoreBase import TrackerLogLineGroup
    world = shuffled()
    data = json.loads(json.dumps(world.fill_slot_data()))
    game = world.game
    with tempfile.TemporaryDirectory() as players:
        with open(os.path.join(players, "p1.yaml"), "w") as f:
            f.write(f"name: Player1\ngame: {game}\n{game}:\n  shuffle_staircases: true\n")
        core = TrackerCore(logging.getLogger("UTTest"), False, False)
        core.use_tracking_mode_config = False
        core.set_slot_params(game, 1, "Player1", 0)
        priorities = {**{group.value: 0 for group in TrackerLogLineGroup}, "error": -1, "other": 1, "ut_status": 2}
        host = (players, "Both", False, False, DeferredEntranceMode.default, False, priorities, "location")
        with mock.patch.object(TrackerCore, "_set_host_settings", return_value=host), \
                mock.patch.object(TrackerCore, "_load_tracking_mode_config", return_value=None), \
                mock.patch.object(core, "_resolve_seed_number", return_value=None):
            core.run_generator(None, None, players)
            assert core.launch_multiworld is not None, core.gen_error
            assert connections(core.launch_multiworld) != connections(world.multiworld), "the launch knows no room yet"
            core.initalize_tracker_core(type(world), data)
    assert not core.tracker_disabled and core.multiworld is not None, core.gen_error
    assert {name: to for name, to in connections(core.multiworld).items() if name in VANILLA} == connections(world.multiworld)
