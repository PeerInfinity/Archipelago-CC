"""Shuffle a set of this world's two-way entrances with Archipelago's generic entrance randomizer.

A static template: world_generator copies it verbatim into a package whose rules document declares an
``entrance_shuffle`` option effect (``world_generator/_template_option_effects.py``), beside the generated
``ENTRANCE_SHUFFLE`` constant it reads: the exits that move, in pairs, each with its group and the exit that
leads back. The package's ``connect_entrances`` calls ``connect_layout``.

COUPLED, ALWAYS. ``randomize_entrances`` is called with ``True`` below and nothing passes another value in: the
rules behind these entrances may leave an arrival free because the player can turn round and go back where they
came from, which holds only if the way back leads there. ``coupled_pairs`` reads the finished graph and refuses
a layout that isn't.

DRAW AGAIN. The randomizer promises that every region connects when every item is held; it says nothing about
how little the START reaches. ``refusal`` turns a layout down before the fill, and the next one is drawn from the
same per-world random stream, so a seed always gives the same layout. What it asks:

- the opening is no smaller than the original layout's: with only the starting items, this world's own open
  locations number at least as many as before the shuffle;
- with every item of this world, it reaches no fewer of its locations than the original layout does;
- no entrance leads back into the place it leaves (⚖ the maintainer 2026-12-23, "Don't allow them"). ``place`` on each
  exit says which place it stands in: two regions with one ``place`` are the same place.

The first two read this world alone, so they mean the same in a multiworld: an item another world holds can only add to
them. What they can't see is the fill itself: a layout can open wide enough and still leave the fill no room
later on, because of where items land, of other worlds, or of plando, local or excluded locations. Archipelago
then stops with its own FillError. Nor does it ask for an item the player needs among the first locations: which
item lies where is only decided later.

WHAT THE LAYOUT IS TOLD IN. ``layout`` writes it in the two shapes a rules document already has for an entrance
randomization (frontend/schema/rules.schema.json): ``er``, what each exit is (keyed by exit name here), and the slot's
``entrance_randomization`` block, whose ``placements`` are the pairs, both ways. slot_data carries it as
``entrance_layout``; ``lay_out`` writes it into a rules document. The frontend's copy of ``lay_out`` is
frontend/modules/procgenCore/entranceLayout.js, and a test on each side holds both to the JS producer's own compile.

THE TRACKER. Universal Tracker generates the world again from the player's yaml and hands the room's slot_data over as
``multiworld.re_gen_passthrough``. Then the layout is the room's, never a new draw.
"""

import copy
import json
import logging
from collections import Counter
from typing import Any, Dict, Iterable, List, Optional, Tuple

from BaseClasses import CollectionState, EntranceType
from Options import OptionError
from entrance_rando import EntranceRandomizationError, disconnect_entrance_for_randomization, randomize_entrances

#: The layouts one world may draw before generation stops. Seedling accepts about one in six; a draw takes milliseconds.
MAX_DRAWS = 200

#: The slot_data key of the layout, and its format. The client's copies are in frontend/modules/client/core/roomEntranceLayout.js.
LAYOUT_KEY = "entrance_layout"
LAYOUT_FORMAT = 1

#: What a room's door says of the place it leads to, and what an arrival says of the door that lands on it.
LANDING_FIELDS = ("targetRegion", "targetExitId", "target_level", "target_spawn")
ARRIVAL_FIELDS = ("targetExitId", "target_level", "target_spawn")


def check_options(world, shuffle: Dict[str, Any]) -> None:
    """The shuffle needs randomized items: with the original items in their places most layouts can't be finished."""
    option = shuffle["option"]
    if not getattr(world.options, option).value or world.options.randomize_items.value or tracked(world) is not None:
        return
    seed = world.multiworld.seed
    if seed == getattr(world, "CANONICAL_SEED", None):
        raise OptionError(f"{world.player_name}: seed {seed} always turns randomize_items off, and {option} needs it "
                          f"on: use another seed, or turn {option} off.")
    raise OptionError(f"{world.player_name}: {option} needs randomize_items: turn randomize_items on, "
                      f"or turn {option} off.")


def open_locations(world, items: Iterable = ()) -> int:
    """How many of this world's locations its starting items and ``items`` reach (its events collected on the way)."""
    state = CollectionState(world.multiworld)
    for item in items:
        world.collect(state, item)
    state.sweep_for_advancements(world.get_locations())
    return sum(1 for location in world.get_locations() if location.address is not None and location.can_reach(state))


def reach(world) -> Tuple[int, int]:
    """What the present layout opens with the starting items, and with every item of this world."""
    own = [item for item in world.multiworld.itempool if item.player == world.player] + world.get_pre_fill_items()
    return open_locations(world), open_locations(world, own)


def refusal(world, original: Tuple[int, int]) -> Optional[str]:
    """Why this layout is drawn again, or None. ``original`` is ``reach`` before the shuffle."""
    start, everything = reach(world)
    if start < original[0]:
        return "the start reaches fewer locations than without the shuffle"
    if everything < original[1]:
        return "some locations can't be reached"
    return None


def leads_back(shuffle: Dict[str, Any], pairs: List[Tuple[str, str]]) -> List[Tuple[str, str]]:
    """The pairs that join a place to itself."""
    place = {row["exit"]: row["place"] for row in shuffle["exits"]}
    return [(a, b) for a, b in pairs if place[a] == place[b]]


def _disconnect(world, rows: List[Dict[str, str]], groups: Dict[str, int]) -> None:
    """Take the pool's exits apart, whatever an earlier draw left: each exit open, one target beside it."""
    names = {row["exit"] for row in rows}
    exits = [world.get_entrance(row["exit"]) for row in rows]
    for region in dict.fromkeys(exit_.parent_region for exit_ in exits):
        # a draw the randomizer gave up on leaves the targets it didn't use
        region.entrances[:] = [e for e in region.entrances if e.parent_region or e.name not in names]
    for exit_, row in zip(exits, rows):
        exit_.randomization_type = EntranceType.TWO_WAY
        exit_.randomization_group = groups[row["group"]]
        if exit_.connected_region is None:
            target = exit_.parent_region.create_er_target(exit_.name)
            target.randomization_type = exit_.randomization_type
            target.randomization_group = exit_.randomization_group
        else:
            disconnect_entrance_for_randomization(exit_)


def coupled_pairs(world, shuffle: Dict[str, Any], pairings: List[Tuple[str, str]]) -> List[Tuple[str, str]]:
    """The layout as pairs of exits, each joined to the other, read off the finished graph. Raises when an exit
    doesn't lead back where it came from, joins a group it may not, or was left out."""
    group = {row["exit"]: row["group"] for row in shuffle["exits"]}
    to = dict(pairings)
    if len(pairings) != len(group) or to.keys() != group.keys():
        raise RuntimeError(f"{world.player_name}: the shuffle placed {len(pairings)} of {len(group)} entrances")
    for a, b in to.items():
        if to.get(b) != a:
            raise RuntimeError(f"{world.player_name}: the shuffle is not coupled: {a} leads to {b}, "
                               f"which leads to {to.get(b)}")
        if group[b] not in shuffle["target_groups"][group[a]]:
            raise RuntimeError(f"{world.player_name}: {a} ({group[a]}) was joined to {b} ({group[b]})")
        if world.get_entrance(a).connected_region is not world.get_entrance(b).parent_region:
            raise RuntimeError(f"{world.player_name}: {a} doesn't lead to where {b} stands")
    return [(row["exit"], to[row["exit"]]) for row in shuffle["exits"]
            if row["group"] == next(iter(shuffle["target_groups"]))]


def shuffle_entrances(world, shuffle: Dict[str, Any]) -> List[Tuple[str, str]]:
    """Shuffle, drawing again until a layout is accepted; list its pairs in the spoiler and return them.
    ``world._entrance_shuffle_draws`` counts the layouts turned down, by reason."""
    rows = shuffle["exits"]
    groups = {name: number for number, name in enumerate(shuffle["target_groups"], 1)}
    lookup = {groups[name]: [groups[other] for other in others] for name, others in shuffle["target_groups"].items()}
    original = reach(world)
    refused: Counter = Counter()
    world._entrance_shuffle_draws = refused
    for draw in range(1, MAX_DRAWS + 1):
        _disconnect(world, rows, groups)
        try:
            state = randomize_entrances(world, True, lookup)
        except EntranceRandomizationError:
            refused["the randomizer ran out of entrances"] += 1
            continue
        pairs = coupled_pairs(world, shuffle, state.pairings)
        why = ("an entrance leads back into the place it leaves" if leads_back(shuffle, pairs)
               else refusal(world, original))
        if why is None:
            label = {row["exit"]: row["label"] for row in rows}
            for a, b in pairs:
                world.multiworld.spoiler.set_entrance(label[a], label[b], "both", world.player)
            logging.info(f"{world.player_name}: {shuffle['option']} took layout {draw} ({draw - 1} drawn again).")
            return pairs
        refused[why] += 1
    raise OptionError(f"{world.player_name}: {shuffle['option']} found no usable layout in {MAX_DRAWS} tries ("
                      + ", ".join(f"{why}: {n}" for why, n in refused.most_common())
                      + f"): use another seed, or turn {shuffle['option']} off.")


# ---- the layout, as data ----------------------------------------------------------------------------------

def layout(shuffle: Dict[str, Any], pairs: List[Tuple[str, str]]) -> Dict[str, Any]:
    """What slot_data's ``entrance_layout`` holds (see the header)."""
    er = {row["exit"]: {"group": row["group"], "type": "two_way", "reverse": row["reverse"], "shuffle": moves}
          for rows, moves in ((shuffle["exits"], True), (shuffle["fixed"], False)) for row in rows}
    return {"format": LAYOUT_FORMAT, "option": shuffle["option"], "er": er, "entrance_randomization": {
        "algorithm": "ger", "coupled": True, "target_group_lookup": copy.deepcopy(shuffle["target_groups"]),
        "source": {**shuffle["source"], "option": shuffle["option"]},
        "placements": [{"exit": x, "target": y} for a, b in pairs for x, y in ((a, b), (b, a))]}}


def lay_out_rooms(sidecars: Dict[str, Any], er: Dict[str, Any], placements: List[Dict[str, str]]) -> None:
    """Write the layout into the ORIGINAL layout's rooms, in place. An exit placed at ``target`` lands where the exit
    that leads back from ``target`` landed, and the arrival there names it. A room whose doors don't say where they
    land can't take a layout: that raises, so no room is left with the original doors."""
    moved = {row["exit"] for row in placements}
    doors: Dict[str, Dict[str, Any]] = {}
    arrivals: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for region, sidecar in sidecars.items():
        for door in (sidecar.get("playable_payload") or {}).get("exits") or []:
            name = door.get("exitName")
            if name is None:
                arrivals[region, door.get("exit_id")] = door
            elif name in moved:
                if name in doors:
                    raise ValueError(f"the exit {name!r} is a door of two rooms")
                if any(door.get(field) is None for field in LANDING_FIELDS):
                    raise ValueError(f"the door {name!r} doesn't say where it lands, so it can't be moved")
                doors[name] = door
    if moved - doors.keys():
        raise ValueError(f"no room has a door for the exit(s) {', '.join(sorted(moved - doors.keys()))}")
    landing = {name: {field: copy.deepcopy(door[field]) for field in LANDING_FIELDS} for name, door in doors.items()}
    # the arrival beside each exit, and what the arrival its own way back lands on says of it
    beside = {name: arrivals[landing[er[name]["reverse"]]["targetRegion"], landing[er[name]["reverse"]]["targetExitId"]]
              for name in moved}
    says = {name: {field: copy.deepcopy(beside[er[name]["reverse"]][field]) for field in ARRIVAL_FIELDS} for name in moved}
    for row in placements:
        doors[row["exit"]].update(copy.deepcopy(landing[er[row["target"]]["reverse"]]))
        beside[row["target"]].update(says[row["exit"]])


def lay_out(doc: Dict[str, Any], player: str, told: Dict[str, Any]) -> None:
    """Write a layout (``layout``) into a rules document of the ORIGINAL layout, in place: each exit's
    ``connected_region`` and ``er``, the slot's ``entrance_randomization`` block, and the rooms."""
    er, block = told["er"], told["entrance_randomization"]
    exits = {exit_["name"]: exit_ for region in doc["regions"][player].values() for exit_ in region.get("exits") or []}
    was = {name: exits[name]["connected_region"] for name in er}
    for name, row in er.items():
        exits[name]["er"] = dict(row)
    for row in block["placements"]:
        exits[row["exit"]]["connected_region"] = was[er[row["target"]]["reverse"]]
    doc.setdefault("entrance_randomization", {})[player] = copy.deepcopy(block)
    sidecars = (doc.get("preset_sidecars") or {}).get(player)
    if sidecars:
        lay_out_rooms(sidecars, er, block["placements"])


def laid_out_rules_file(raw: bytes, shuffle: Dict[str, Any], pairs: List[Tuple[str, str]]) -> bytes:
    """The package's ``_worldgen_rules.json`` with the layout written in: what the slot_data cap measures and sends."""
    envelope = json.loads(raw)
    lay_out(envelope["doc"], envelope["player"], layout(shuffle, pairs))
    options = envelope["doc"]["world"][envelope["player"]].get("options") or {}
    if shuffle["option"] in options:
        options[shuffle["option"]] = True
    return json.dumps(envelope, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def export_layout(world, shuffle: Dict[str, Any], export_data: Dict[str, Any], player: str) -> Dict[str, Any]:
    """The rules export of a shuffled seed: the block and the rooms, written into ``export_data`` (its exits already lead
    where the seed's do). Returns ``er`` by exit name, which the exporter puts on each exit."""
    pairs = world._entrance_shuffle_pairs
    if not pairs:
        return {}
    told = layout(shuffle, pairs)
    export_data.setdefault("entrance_randomization", {})[player] = told["entrance_randomization"]
    sidecars = (export_data.get("preset_sidecars") or {}).get(player)
    if sidecars:
        lay_out_rooms(sidecars, told["er"], told["entrance_randomization"]["placements"])
    return told["er"]


# ---- a world generated again ------------------------------------------------------------------------------

def tracked(world) -> Optional[Dict[str, Any]]:
    """The room's slot_data while Universal Tracker generates the world again, else None."""
    return (getattr(world.multiworld, "re_gen_passthrough", None) or {}).get(world.game)


def follow_layout(world, shuffle: Dict[str, Any], sent: Dict[str, Any]) -> List[Tuple[str, str]]:
    """Join the entrances as the room's slot_data says, drawing nothing. No layout: the room isn't shuffled when it sent
    its rules; otherwise it can't be told, and a layout of our own would be a wrong one, so that stops."""
    told = sent.get(LAYOUT_KEY)
    if told is None:
        if "worldgen_rules" in sent or not getattr(world.options, shuffle["option"]).value:
            return []
        raise OptionError(f"{world.player_name}: {shuffle['option']} is on, but this room doesn't say where its entrances "
                          f"lead: it was made with an older {world.game} world. It can't be tracked.")
    if told.get("format") != LAYOUT_FORMAT:
        raise OptionError(f"{world.player_name}: this room's entrance layout has format {told.get('format')}, and this "
                          f"{world.game} world reads format {LAYOUT_FORMAT}: use the world the room was made with.")
    _disconnect(world, shuffle["exits"], {name: number for number, name in enumerate(shuffle["target_groups"], 1)})
    to = [(row["exit"], row["target"]) for row in told["entrance_randomization"]["placements"]]
    names = {row["exit"] for row in shuffle["exits"]}
    if {name for pair in to for name in pair} != names:
        raise OptionError(f"{world.player_name}: this room's entrance layout is for another version of the {world.game} "
                          f"world: use the world the room was made with.")
    for region in {world.get_entrance(name).parent_region for name in names}:
        region.entrances[:] = [e for e in region.entrances if e.parent_region or e.name not in names]
    for a, b in to:
        world.get_entrance(a).connect(world.get_entrance(b).parent_region)
    return coupled_pairs(world, shuffle, to)


def connect_layout(world, shuffle: Dict[str, Any]) -> List[Tuple[str, str]]:
    """This world's layout, as pairs of exits: the room's while it is tracked, a new draw while the option is on, else
    none (the original layout)."""
    sent = tracked(world)
    if sent is not None:
        return follow_layout(world, shuffle, sent)
    if not getattr(world.options, shuffle["option"]).value:
        return []
    # The randomizer asks whether the goal can be reached, and generate_basic, which says what the goal is, comes
    # after connect_entrances. It may run twice.
    world.generate_basic()
    return shuffle_entrances(world, shuffle)
