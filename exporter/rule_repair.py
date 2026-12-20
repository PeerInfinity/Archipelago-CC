"""
The last step of an export: rules that are visibly incomplete are read again, from the game's own function.

While the regions are processed, RuleSources remembers which function each rule came from. When the rules are
finished (after the helpers and the game's own exporter file), `repair_incomplete_rules` looks at each of them and
puts in what BuiltRuleReader reads. A rule the reader can't read stays as it is.
"""

import logging
from collections import Counter
from typing import Any, Callable, Dict, Optional, Tuple

from .analyzer.built_rules import BuiltRuleReader, Unreadable
from .analyzer.rule_completeness import RuleCompleteness

logger = logging.getLogger(__name__)

Place = Tuple[int, str, str, str]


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


def repair_incomplete_rules(export_data: Dict[str, Any], sources: RuleSources, player: int) -> Counter:
    """Replace the player's incomplete rules where the reader can read them. Returns what was done, counted."""
    def own(part: str) -> Any:
        return (export_data.get(part) or {}).get(str(player)) or {}

    known = sources.of(player)
    completeness = RuleCompleteness(own('helpers'), own('world'), sources.find_helper.get(player))
    reader = BuiltRuleReader(player)
    done: Counter = Counter()
    for region_name, region in own('regions').items():
        for kind in ('locations', 'exits'):
            for spot in region.get(kind) or []:
                place = (kind, region_name, spot.get('name'))
                source = known.get(place)
                rule = spot.get('access_rule')
                if source is None:
                    done['two functions' if place in known else 'no function'] += 1
                if isinstance(rule, dict) and 'rule' in rule:
                    continue  # a Rule Builder rule says itself what it is
                missing = None
                try:
                    if rule is None:
                        missing = 'no rule' if source is not None and source[1] else None
                    else:
                        missing = completeness.missing(rule)
                    if not missing:
                        continue
                    done['incomplete'] += 1
                    if source is None:
                        done['incomplete without a function'] += 1
                        continue
                    spot['access_rule'] = reader.read(source[0])
                    done['read'] += 1
                    logger.debug(f"Read the rule of {kind[:-1]} '{spot.get('name')}' from its function: {missing}")
                except Unreadable as e:
                    done['refused'] += 1
                    logger.debug(f"Kept the incomplete rule of {kind[:-1]} '{spot.get('name')}' ({missing}): {e}")
                except Exception as e:
                    done['refused'] += 1
                    logger.warning(f"Reading the rule of {kind[:-1]} '{spot.get('name')}' in '{region_name}' "
                                   f"failed, kept as it is: {type(e).__name__}: {e}")
    if done['incomplete']:
        logger.info(f"Incomplete rules of player {player}: {dict(done)}")
    return done
