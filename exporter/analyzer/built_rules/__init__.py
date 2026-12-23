"""
A rule read by following the rule function's own values.

    def boss_gate(boss, previous):
        return lambda state: previous(state) and state.has(boss, player)

The exporter normally translates a rule's text. That is not enough here: which function `previous` is,
and what `boss` holds, is known only to the function object. This package walks the rule's own code with
the values it really holds (closure cells, defaults, object attributes, as they are at export time).
Everything that does not depend on the state is worked out on the spot; what is left are questions to
the state, written as ordinary rule nodes.

The game's code is never run: its source is walked here, and only listed operations on plain data are
carried out. Anything else raises Unreadable, and the caller keeps the rule it has.

- reader.py: statements and expressions; `BuiltRuleReader(player).read(rule)` is the way in
- calls.py: calls, names and attributes
- values.py: values that depend on the state
- plain.py: values that don't
- source.py: the source of a function
- held_items.py: a finished rule in shapes that need only the held items (for the goal)
"""

from ..custom_rules import Unreadable
from .reader import BuiltRuleReader
from .source import clear_source_caches

__all__ = ['BuiltRuleReader', 'Unreadable', 'clear_source_caches']
