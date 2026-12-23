"""Find the counters a world adds up itself as items are collected.

A world may override ``collect()`` to keep a running total beside the items, e.g.
``state.prog_items[player]["stickers"] += 1``. Rules then ask for the total, which is not an item, so without
help the frontend never sees it rise. This module collects items into a throwaway state, records which names
rise, and returns those that simply add up as ``additive`` entries of ``progression_mapping``.

A counter is exported only if, for every item:
  - collecting it twice adds the same amount twice, and removing it takes that amount off again;
  - the amount is the same at every step when the whole item pool is collected, and removed, in two orders;
  - the amount is a whole number and never negative, and every copy of the item in this multiworld gives it;
and the total a new game starts with is what its starting items add up to. Anything else (a maximum, a set-once
flag, a percentage, a bonus for a combination) is left out, as are names the frontend already resolves another
way: real items, resolved progressive items and accumulator targets.

``find_handed_out_items`` does the same for real items: those that ``collect()`` hands out beside the one collected.
"""
import random
from contextlib import contextmanager
from typing import Any, Dict, Iterable, Iterator, List, Set, Tuple


def find_additive_counters(world: Any, covered: Iterable[str] = ()) -> Tuple[Dict[str, Dict[str, int]], Dict[str, str]]:
    """Return ``({counter: {item name: amount}}, {counter left out: reason})``.

    ``covered`` names the counters that are already resolved another way. The world's random generators are put
    back as they were. An exception in the world's code reaches the caller.
    """
    from worlds.AutoWorld import World

    if type(world).collect is World.collect:
        return {}, {}
    with _undisturbed(world):
        return _Probe(world).run(set(covered))


def find_first_copy_counters(world: Any) -> Dict[str, Dict[str, int]]:
    """
    Return ``{counter: {item name: amount}}`` for the counters that only the first copy of an item raises, such as the
    number of different relics. A rule can ask for them as a sum over the items.

    Checked are one copy after the other of each item, and the whole item pool in two orders.
    """
    from worlds.AutoWorld import World

    if type(world).collect is World.collect:
        return {}
    with _undisturbed(world):
        return _Probe(world).first_copies()


def find_handed_out_items(world: Any, known: Iterable[str] = ()) -> Dict[str, Dict[str, Any]]:
    """
    Return the items for which the world's own ``collect()`` also hands out another item, as entries of
    ``progression_mapping``: level N is the item that copy N hands out.

    ``known`` names the items that are already resolved another way. A copy that hands out more than one item, more
    than one of it, or one that an earlier copy handed out ends the levels.
    """
    from worlds.AutoWorld import World

    if type(world).collect is World.collect:
        return {}
    with _undisturbed(world):
        return _Probe(world).handed_out(set(known))


def new_and_full_state(world: Any) -> Tuple[Any, Any]:
    """A new state of the multiworld, and one that has every item of this player."""
    from BaseClasses import CollectionState

    with _undisturbed(world):
        new, probe = CollectionState(world.multiworld), _Probe(world)
        for item in probe.pool:
            world.collect(probe.state, item)
    return new, probe.state


@contextmanager
def _undisturbed(world: Any) -> Iterator[None]:
    """The world's random generators are put back as they were, and its plain values: some count what they create."""
    values = {name: value for name, value in vars(world).items() if type(value) in (int, float, bool, str)}
    saved = []
    for generator in (random, world.multiworld.random, world.random):
        try:
            saved.append((generator, generator.getstate()))
        except (RuntimeError, NotImplementedError):
            pass  # locked during output (nothing can draw from it), or a race seed's system source (no state)
    try:
        yield
    finally:
        for generator, state in saved:
            generator.setstate(state)
        vars(world).update(values)


class _Probe:
    def __init__(self, world: Any) -> None:
        from BaseClasses import CollectionState

        multiworld = world.multiworld
        self.world = world
        self.player = world.player
        self.starting = list(multiworld.precollected_items.get(self.player, []))
        items = {id(item): item for item in self.starting}
        for item in multiworld.itempool:
            items[id(item)] = item
        for location in multiworld.get_locations():
            if location.item:
                items[id(location.item)] = location.item
        self.pool = [item for item in items.values() if item.player == self.player]
        self.item_names: Set[str] = set(world.item_name_to_id) | {item.name for item in self.pool}
        self.state = CollectionState(multiworld)
        self.effects: Dict[str, Dict[str, int]] = {}
        self.left_out: Dict[str, str] = {}

    def run(self, covered: Set[str]) -> Tuple[Dict[str, Dict[str, int]], Dict[str, str]]:
        start = dict(self._held())
        for item in self.pool:  # one copy of each item; the replay below compares the other copies with it
            if item.name not in self.effects:
                self.effects[item.name] = self._measure(item)
        counters = {counter for effect in self.effects.values() for counter in effect}

        for counter in counters:
            if counter in covered:
                self._leave_out(counter, "already resolved another way")
            elif start.get(counter, 0) != sum(self._amount(item, counter) for item in self.starting):
                self._leave_out(counter, "does not start at what the starting items add up to")

        if counters - self.left_out.keys():
            self._replay(counters, self.pool + self._measure_items_outside_the_pool())

        found: Dict[str, Dict[str, int]] = {}
        names = [*self.world.item_name_to_id, *(n for n in self.effects if n not in self.world.item_name_to_id)]
        for counter in sorted(counters - self.left_out.keys()):
            found[counter] = {name: self.effects[name][counter] for name in names
                              if counter in self.effects.get(name, {})}
        return found, self.left_out

    def first_copies(self) -> Dict[str, Dict[str, int]]:
        effects: Dict[str, Dict[str, int]] = {}
        for item in self.pool:
            if item.name not in effects:
                collect, remove = self.world.collect, self.world.remove
                changes = [self._change(step, item) for step in (collect, collect, remove, remove)]
                effects[item.name] = effect = {}
                for counter in set().union(*changes):
                    first, second, third, fourth = (change.get(counter, 0) for change in changes)
                    if first > 0 and second == third == 0 and fourth == -first:
                        effect[counter] = first
                    else:
                        self._leave_out(counter, f"'{item.name}' does not count once")
        found: Dict[str, Dict[str, int]] = {}
        for name, effect in effects.items():
            for counter, amount in effect.items():
                if counter not in self.left_out:
                    found.setdefault(counter, {})[name] = amount
        for order in (self.pool, self.pool[::-1]) if found else ():
            for step in (self.world.collect, self.world.remove):
                for item in order:
                    step(self.state, item)
                    held = self._held()
                    for counter in list(found):
                        if held.get(counter, 0) != sum(n for name, n in found[counter].items() if held.get(name, 0)):
                            del found[counter]
        return {counter: dict(sorted(found[counter].items())) for counter in sorted(found)}

    def handed_out(self, known: Set[str]) -> Dict[str, Dict[str, Any]]:
        found = {}
        for name in self.world.item_name_to_id:
            if name in known:
                continue
            try:
                item = self.world.create_item(name)
            except Exception:  # not every world can create every item it names
                continue
            before = dict(self._held())
            levels: List[str] = []
            copies = 0
            while True:
                held = dict(self._held())
                copies += 1
                if not self.world.collect(self.state, item):
                    break
                changed = {n: count - held.get(n, 0) for n, count in self._held().items()
                           if n != name and count != held.get(n, 0)}
                other = next(iter(changed), None)
                if len(changed) != 1 or changed[other] != 1 or other in levels \
                        or other not in self.world.item_name_to_id:
                    break
                levels.append(other)
            for _ in range(copies):
                self.world.remove(self.state, item)
            if dict(self._held()) != before:
                self.state = type(self.state)(self.world.multiworld)
            if levels:
                found[name] = {"base_item": name,
                               "items": [{"name": n, "level": level} for level, n in enumerate(levels, 1)]}
        return found

    def _held(self) -> Dict[str, Any]:
        return self.state.prog_items[self.player]

    def _amount(self, item: Any, counter: str) -> int:
        return self.effects[item.name].get(counter, 0)

    def _leave_out(self, counter: str, reason: str) -> None:
        self.left_out.setdefault(counter, reason)

    def _change(self, step: Any, item: Any) -> Dict[str, int]:
        """Run one collect or remove; return what it did to names that are not items."""
        before = dict(self._held())
        step(self.state, item)
        after = self._held()
        change = {}
        for name in before.keys() | after.keys():
            old, new = before.get(name, 0), after.get(name, 0)
            if name in self.item_names or (old == new and type(old) is type(new)):
                continue
            if type(old) is not int or type(new) is not int:
                self._leave_out(name, "not a whole number")
            else:
                change[name] = new - old
        return change

    def _measure(self, item: Any) -> Dict[str, int]:
        collect, remove = self.world.collect, self.world.remove
        changes: List[Dict[str, int]] = [self._change(step, item) for step in (collect, collect, remove, remove)]
        effect = {}
        for counter in set().union(*changes):
            first, second, third, fourth = (change.get(counter, 0) for change in changes)
            if first > 0 and first == second == -third == -fourth:
                effect[counter] = first
            else:
                self._leave_out(counter, f"'{item.name}' does not simply add to it")
        return effect

    def _replay(self, counters: Set[str], items: List[Any]) -> None:
        """Collect and remove all ``items``, in two orders, and drop a counter at its first unexpected step."""
        for order in (items, items[::-1]):
            for step, sign in ((self.world.collect, 1), (self.world.remove, -1)):
                for item in order:
                    watched = counters - self.left_out.keys()
                    if not watched:
                        return
                    before = {counter: self._held().get(counter, 0) for counter in watched}
                    step(self.state, item)
                    for counter in watched:
                        if self._held().get(counter, 0) - before[counter] != sign * self._amount(item, counter):
                            self._leave_out(counter, f"'{item.name}' does not always add the same")

    def _measure_items_outside_the_pool(self) -> List[Any]:
        """Items this seed does not hold can still arrive (a server command): give them their amounts too."""
        created = []
        for name in self.world.item_name_to_id:
            if name in self.effects:
                continue
            try:
                item = self.world.create_item(name)
                self.effects[name] = self._measure(item)
            except Exception:  # not every world can create every item it names
                continue
            created.append(item)
        return created
