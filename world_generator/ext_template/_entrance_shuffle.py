"""Shuffle a set of this world's two-way entrances with Archipelago's generic entrance randomizer.

A static template: world_generator copies it verbatim into a package whose rules document declares an
``entrance_shuffle`` option effect (``world_generator/_template_option_effects.py``), beside the generated
``ENTRANCE_SHUFFLE`` constant it reads: the exits that move, in pairs, each with its group and the exit that
leads back. The package's ``connect_entrances`` calls ``shuffle_entrances`` while the option is on.

COUPLED, ALWAYS. ``randomize_entrances`` is called with ``True`` below and nothing passes another value in: the
rules behind these entrances may leave an arrival free because the player can turn round and go back where they
came from, which holds only if the way back leads there. ``coupled_pairs`` reads the finished graph and refuses
a layout that isn't.

DRAW AGAIN. The randomizer promises that every region connects when every item is held; it says nothing about
how little the START reaches. ``refusal`` turns a layout down before the fill, and the next one is drawn from the
same per-world random stream, so a seed always gives the same layout. What it asks:

- the opening is no smaller than the original layout's: with only the starting items, this world's own open
  locations number at least as many as before the shuffle;
- with every item of this world, it reaches no fewer of its locations than the original layout does.

Both read this world alone, so they mean the same in a multiworld: an item another world holds can only add to
them. What they can't see is the fill itself: a layout can open wide enough and still leave the fill no room
later on, because of where items land, of other worlds, or of plando, local or excluded locations. Archipelago
then stops with its own FillError. Nor does it ask for an item the player needs among the first locations: which
item lies where is only decided later.
"""

import logging
from collections import Counter
from typing import Any, Dict, Iterable, List, Optional, Tuple

from BaseClasses import CollectionState, EntranceType
from Options import OptionError
from entrance_rando import EntranceRandomizationError, disconnect_entrance_for_randomization, randomize_entrances

#: The layouts one world may draw before generation stops. Seedling accepts about one in six; a draw takes milliseconds.
MAX_DRAWS = 200


def check_options(world, shuffle: Dict[str, Any]) -> None:
    """The shuffle needs randomized items: with the original items in their places most layouts can't be finished."""
    option = shuffle["option"]
    if not getattr(world.options, option).value or world.options.randomize_items.value:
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
        why = refusal(world, original)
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
