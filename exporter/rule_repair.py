"""
The last step of an export: the rules are read again, from the game's own functions.

While the regions are processed, RuleSources remembers which function each rule came from. When the rules are
finished (after the helpers and the game's own exporter file), `reread_rules` puts in what BuiltRuleReader reads,
with the game's named functions kept as helpers. A rule the reader can't read stays as it is.

If that makes the player's file too large (`largest_allowed`), only the visibly incomplete rules are read again,
unless that would leave a rule the page can't read: large and right is better than small and wrong.

`reread_goal` does the same for the player's goal, after all rules: it changes no rule and no helper.
"""

import json
import logging
from collections import Counter
from typing import Any, Callable, Dict, List, NamedTuple, Optional, Tuple

from BaseClasses import CollectionState

from .analyzer.built_rules import BuiltRuleReader, Unreadable
from .analyzer.built_rules.held_items import for_held_items
from .analyzer.built_rules.named import NamedFunctions, helper_table, texts
from .analyzer.rule_completeness import PAGE_HELPERS, PAGE_RULES, RuleCompleteness

logger = logging.getLogger(__name__)

Place = Tuple[int, str, str, str]

# A file may double, since that is harmless for a small one, and it may always grow by 1 MB, which the page hardly
# notices. Beyond both, a game gets a slow download and nothing for it.
MAX_GROWTH_FACTOR = 2
MAX_GROWTH_BYTES = 1_000_000
# Only ends a runaway. It is counted without spaces; the largest file known has 17 MB with them
RUNAWAY_BYTES = 20_000_000


def largest_allowed(size: int) -> int:
    """How large a file of `size` bytes may become."""
    return max(MAX_GROWTH_FACTOR * size, size + MAX_GROWTH_BYTES)


class RuleSources:
    """The rule function behind each location and exit. One place can have only one."""

    def __init__(self) -> None:
        # place -> (the function, whether its analysis failed); None for a place with two functions
        self._known: Dict[Place, Optional[Tuple[Any, bool]]] = {}
        # player -> how to find the Python function behind a helper
        self.find_helper: Dict[int, Callable[[str], Any]] = {}

    def add(self, player: int, kind: str, region: str, name: str, rule: Any, failed: bool) -> None:
        place = (player, kind, region, name)
        known = self._known.get(place, (rule, failed))
        self._known[place] = (rule, failed) if known is not None and known[0] is rule else None

    def of(self, player: int) -> Dict[Tuple[str, str, str], Optional[Tuple[Any, bool]]]:
        return {place[1:]: source for place, source in self._known.items() if place[0] == player}


class Spot(NamedTuple):
    """A location or exit with a rule that can be read again."""
    data: Dict[str, Any]
    today: Any  # its rule before
    function: Any
    missing: Optional[str]  # what is visibly missing in the rule of today
    label: str


class Reading(NamedTuple):
    """New rules, not yet in the export."""
    rules: List[Tuple[Spot, Any]]
    helpers: Dict[str, Any]
    done: Counter
    longer: bool  # than the rules and helpers of today


class RuleRereading:
    """The rules of one player."""

    def __init__(self, export_data: Dict[str, Any], sources: RuleSources, player: int, world: Any = None,
                 file_size: Optional[Callable[[], int]] = None):
        self.export_data, self.player, self.world = export_data, player, world
        self.file_size = file_size
        self.had_helpers = str(player) in (export_data.get('helpers') or {})
        self.no_helpers = 'helpers' not in export_data
        self.old_helpers = self.own('helpers')
        self.regions = self.own('regions')
        # What the page can count beside items: progressive items and counters it follows
        self.resolved = texts([self.own('progression_mapping'), self.own('game_info')])
        self.found: Counter = Counter()
        self.completeness = RuleCompleteness(self.old_helpers, self.own('world'), sources.find_helper.get(player))
        self.spots = self.find_spots(sources)
        self._old_size: Optional[int] = None

    def own(self, part: str) -> Any:
        return (self.export_data.get(part) or {}).get(str(self.player)) or {}

    def find_spots(self, sources: RuleSources) -> List[Spot]:
        known = sources.of(self.player)
        completeness = self.completeness
        spots = []
        for region_name, region in self.regions.items():
            for kind in ('locations', 'exits'):
                for data in region.get(kind) or []:
                    place = (kind, region_name, data.get('name'))
                    label = f"{kind[:-1]} '{data.get('name')}' in '{region_name}'"
                    source, rule = known.get(place), data.get('access_rule')
                    if source is None:
                        self.found['two functions' if place in known else 'no function'] += 1
                    if isinstance(rule, dict) and 'rule' in rule:
                        continue  # a Rule Builder rule says itself what it is
                    missing = None
                    try:
                        if rule is not None:
                            missing = completeness.missing(rule)
                        elif source is not None and source[1]:
                            missing = 'no rule'
                    except Exception as e:
                        logger.warning(f"Checking the rule of {label} failed: {type(e).__name__}: {e}")
                    if missing:
                        self.found['incomplete'] += 1
                        if source is None:
                            self.found['incomplete without a function'] += 1
                    if source is not None:
                        spots.append(Spot(data, rule, source[0], missing, label))
        return spots

    # -- reading ------------------------------------------------------------------------------
    def read(self, spots: List[Spot], allowed: Callable[[], int]) -> Optional[Reading]:
        """
        The rules of `spots` from their functions; None where they grow larger than `allowed`.

        Counted is the text without spaces, which is far shorter than what is written, so a stop here is only for
        rules that are too large for certain. `allowed` is asked only when it can matter.
        """
        from .exporter import sort_rule_for_consistency
        named = NamedFunctions(self.world)
        reader = BuiltRuleReader(self.player, named, self.world, self.resolved)
        rules: List[Tuple[Spot, Any]] = []
        done: Counter = Counter()
        size = bodies = 0
        for spot in spots:
            try:
                new = reader.read(spot.function)
            except Exception as e:
                done['refused'] += 1
                if isinstance(e, Unreadable):
                    logger.debug(f"Kept the rule of {spot.label} ({spot.missing or 'complete'}): {e}")
                else:
                    logger.warning(f"Reading the rule of {spot.label} failed, kept as it is: {type(e).__name__}: {e}")
                continue
            done['read'] += 1
            size += _length(new)
            for function in named.order[bodies:]:
                size += _length(function.body)
            bodies = len(named.order)
            if size > MAX_GROWTH_BYTES and size > allowed():
                return None
            if spot.today is None and new == {'type': 'constant', 'value': True}:
                continue  # no rule says the same
            rules.append((spot, new))
        self.put(rules, self.old_helpers)
        helpers = self.old_helpers
        if rules:
            regions = [{k: v for k, v in region.items() if k != 'entrances'}  # these don't reach the file
                       for region in self.regions.values()]
            player = str(self.player)
            others = [part[player] if isinstance(part, dict) and player in part else part
                      for key, part in self.export_data.items() if key not in ('regions', 'helpers')]
            helpers = helper_table(named, regions, others, self.old_helpers, self.reserved_names())
        self.undo()
        # The parts of a rule in the order that the rest of the export has. The calls have their final names now
        rules = [(spot, sort_rule_for_consistency(new)) for spot, new in rules]
        longer = sum(_length(new) for _, new in rules) + _length(helpers) \
            > sum(_length(spot.today) for spot, _ in rules) + _length(self.old_helpers)
        return Reading(rules, helpers, done, longer)

    def reserved_names(self) -> set:
        """Names the page answers before it looks for a helper."""
        from rule_builder.rules import DEFAULT_RULES, CustomRuleRegister
        own = CustomRuleRegister.custom_rules.get(self.world.game, {}) if self.world is not None else {}
        return {*PAGE_HELPERS, *PAGE_RULES, *DEFAULT_RULES, *own}

    # -- the export ---------------------------------------------------------------------------
    def put(self, rules: List[Tuple[Spot, Any]], helpers: Dict[str, Any]) -> None:
        for spot, new in rules:
            spot.data['access_rule'] = new
        if helpers or self.had_helpers:
            self.export_data.setdefault('helpers', {})[str(self.player)] = helpers

    def undo(self) -> None:
        for spot in self.spots:
            if spot.data.get('access_rule') is not spot.today:
                spot.data['access_rule'] = spot.today
        if self.had_helpers:
            self.export_data['helpers'][str(self.player)] = self.old_helpers
        elif 'helpers' in self.export_data:
            self.export_data['helpers'].pop(str(self.player), None)
            if not self.export_data['helpers'] and self.no_helpers:
                del self.export_data['helpers']

    def size_with(self, reading: Reading) -> int:
        assert self.file_size is not None
        self.put(reading.rules, reading.helpers)
        try:
            return self.file_size()
        finally:
            self.undo()

    def old_size(self) -> int:
        """The file without anything read again."""
        assert self.file_size is not None
        if self._old_size is None:
            self._old_size = self.file_size()
        return self._old_size

    def choose(self) -> Optional[Reading]:
        """Every rule, or only the incomplete ones where every rule makes the file too large; None for no rule."""
        if self.file_size is None:
            return self.read(self.spots, lambda: RUNAWAY_BYTES)
        every = self.read(self.spots, lambda: largest_allowed(self.old_size()))
        size = None
        if every is not None:
            if not every.longer:
                return every
            size = self.size_with(every)
            if size <= largest_allowed(self.old_size()):
                return every
        # Too large next to the file without any reading. What counts is the file with the incomplete rules read
        incomplete = self.read([s for s in self.spots if s.missing], lambda: RUNAWAY_BYTES)
        if incomplete is None:
            logger.warning(f"No rule of player {self.player} is read from the game's own code: even the incomplete "
                           f"ones alone take more than {RUNAWAY_BYTES:,} bytes")
            return None
        base = self.size_with(incomplete)
        if every is None and largest_allowed(base) > largest_allowed(self.old_size()):
            every = self.read(self.spots, lambda: largest_allowed(base))
            size = None if every is None else self.size_with(every)
        if every is not None and size is not None and size <= largest_allowed(base):
            return every
        needed = self.needed(every, incomplete)
        if needed is not None:
            return needed
        larger = f'{size:,}' if size else f'over {largest_allowed(base):,}'
        logger.info(f"Player {self.player}: only the incomplete rules are read from the game's own code. With every "
                    f"rule the file would have {larger} bytes instead of {base:,}")
        incomplete.done['too large with every rule'] += 1
        return incomplete

    def needed(self, every: Optional[Reading], incomplete: Reading) -> Optional[Reading]:
        """Every rule in spite of its size, if the page can't read some rule otherwise."""
        read = {id(spot.data) for spot, _ in incomplete.rules}
        lost = [spot for spot in self.spots if id(spot.data) not in read
                and (spot.missing or self.completeness.unreadable(spot.today))]
        if not lost:
            return None
        if every is None:
            every = self.read(self.spots, lambda: RUNAWAY_BYTES)
        if every is None:
            logger.warning(f"Player {self.player}: {len(lost)} rules can't be read by the page, such as that of "
                           f"{lost[0].label}. Reading every rule from the game's own code takes more than "
                           f"{RUNAWAY_BYTES:,} bytes")
            return None
        read = {id(spot.data) for spot, _ in every.rules}
        cured = [spot for spot in lost if id(spot.data) in read]
        if not cured:
            return None
        logger.info(f"Player {self.player}: every rule is read from the game's own code although the file gets "
                    f"large. Otherwise {len(cured)} rules can't be read by the page, such as that of "
                    f"{cured[0].label}")
        every.done['large, but needed'] += 1
        return every


def _length(value: Any) -> int:
    try:
        return len(json.dumps(value, separators=(',', ':'), default=str))
    except TypeError:
        return len(repr(value))  # today's rules are not cleaned yet: Yacht Dice has tuples as keys


def reread_rules(export_data: Dict[str, Any], sources: RuleSources, player: int, world: Any = None,
                 file_size: Optional[Callable[[], int]] = None) -> Counter:
    """
    Replace the player's rules by what the game's own functions say, where the reader can read them.

    `file_size` tells how large the player's file is with the export as it is at that moment; without it there is
    no size limit. Returns what was done, counted.
    """
    rereading = RuleRereading(export_data, sources, player, world, file_size)
    try:
        reading = rereading.choose()
    except Exception:
        # The export goes on with the rules it has: a fault here must not cost the player the whole file
        logger.exception(f"Reading the rules of player {player} from the game's own code failed, all are kept")
        rereading.undo()
        rereading.found['failed'] += 1
        return rereading.found
    done = rereading.found
    if reading is not None:
        rereading.put(reading.rules, reading.helpers)
        done += reading.done
    if done['read'] or done['refused']:
        logger.info(f"Rules of player {player} read from the game's own code: {dict(done)}")
    return done


def reread_goal(export_data: Dict[str, Any], player: int, world: Any, goal: Callable[[Any], Any]) -> bool:
    """
    Replace the player's goal by what the game's own function `goal` says, where the reader can read it.

    It is written without helpers, for the page checks it against the held items alone. A goal that is reached from
    the start has none in the export, and that stays so. Returns whether the goal is now the one read here.
    """
    from .exporter import sort_rule_for_consistency
    slot = str(player)
    info = (export_data.get('game_info') or {}).get(slot)
    if info is None:
        return False
    today = info.get('completion_condition')
    if isinstance(today, dict) and 'rule' in today:
        return False  # a Rule Builder rule says itself what it is
    try:
        if today is None and goal(CollectionState(world.multiworld)):
            return False
        resolved = texts([(export_data.get('progression_mapping') or {}).get(slot) or {}, info])
        new = sort_rule_for_consistency(BuiltRuleReader(player, None, world, resolved).read(goal))
        if new.get('type') == 'constant':
            return False
        items = (export_data.get('items') or {}).get(slot) or {}
        info['completion_condition'] = for_held_items(
            new, lambda group: [name for name, item in items.items() if group in (item.get('groups') or [])])
    except Unreadable as e:
        logger.debug(f"Kept the goal of player {player}: {e}")
        return False
    except Exception as e:
        logger.warning(f"Reading the goal of player {player} failed, kept as it is: {type(e).__name__}: {e}")
        return False
    return True
