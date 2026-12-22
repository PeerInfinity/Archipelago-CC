"""
Whether the page can answer an exported rule: the signs that the exporter lost a part of it.

- a helper without a body (also a function in a variable, which the file can't hold);
- an argument that a helper needs and the call doesn't give;
- an argument that the helper's body never reads, although the call gives something special and the Python function
  reads it;
- a name that nothing sets;
- a sum of yes/no answers: the page adds only numbers.

A rule without any of these can still be wrong. It only isn't visibly incomplete.
"""

import dis
from typing import Any, Callable, Dict, FrozenSet, Iterable, Iterator, List, Optional, Set

# Helpers the page answers without a body (astHelpers.js, genericLogic.js)
PAGE_HELPERS = frozenset({
    'any', 'all', 'min', 'max', 'set', 'list', 'tuple', 'int', 'bool', 'len', 'sqrt', 'floor', 'ceil', 'getattr',
    'hasattr', 'iter', 'next', 'can_buy', 'can_buy_unlimited', 'has', 'count', 'location_item_name'})
# Names the page knows by itself (snapshotInterface.js). It also answers to logic, StateLogic, Bosses, sm and
# smbm, but only with the few general helpers, so a rule that needs one of those is incomplete.
PAGE_NAMES = frozenset({
    'True', 'False', 'None', 'state', 'self', 'player', 'world', 'location', 'inventory', 'settings', 'flags',
    'regions', 'locations', 'items', 'groups', 'dungeons', 'hat_type_to_item'})
# Names the exporter itself writes for something the page resolves from the attribute that follows
EXPORTER_NAMES = frozenset({'multiworld', 'options', 'logic'})
# Rule kinds the page answers before it looks for a helper of that name (ruleBuilderEvaluator.js). Most are Rule
# Builder rules, which the exporter knows from Rule Builder itself; these are the others.
PAGE_RULES = frozenset({
    'AST_all_of', 'AST_any_of', 'AST_block', 'AST_count_true', 'AST_dict_lambda_lookup', 'AST_function_call',
    'AST_location_rule_ref', 'AST_placement_lookup', 'AST_placement_search', 'AST_prog_item_count',
    'AST_weighted_count_true', 'Attribute', 'Constant', 'Count', 'CountCheck', 'CountGroupUnique',
    'EntranceAccessRule', 'ItemCheck', 'List', 'Name', 'StateMethod', 'Tuple', 'WorldAttribute', 'bool',
    'unique_count', 'weighted_sum'})
# Kinds that say the analyzer found no form for a part of the rule; the page answers none of them
UNREADABLE_KINDS = frozenset({'error', 'setting_in', 'unknown'})

_YES_NO = frozenset({'item_check', 'and', 'or', 'not', 'compare', 'can_reach'})


def unread_params(function: Any) -> FrozenSet[str]:
    """The parameters a Python function takes and never reads."""
    code = getattr(function, '__code__', None)
    if code is None:
        return frozenset()
    read: Set[str] = set()
    for step in dis.get_instructions(code):
        if step.opname.startswith('LOAD'):  # one step of Python 3.13 can read two names
            read.update(step.argval if isinstance(step.argval, tuple) else [str(step.argval)])
    return frozenset(code.co_varnames[:code.co_argcount + code.co_kwonlyargcount]) - read


class RuleCompleteness:
    """Looks for what is missing in the finished rules of one player."""

    def __init__(self, helpers: Optional[Dict[str, Any]], world_data: Optional[Dict[str, Any]] = None,
                 find_helper: Optional[Callable[[str], Any]] = None):
        self.helpers = helpers or {}
        self.find_helper = find_helper or (lambda name: None)
        world = world_data if isinstance(world_data, dict) else {}
        # A name, or a parameter without an argument, can stand for one of the player's settings
        self.settings: Set[str] = set(world)
        for part in ('options', 'slot_data'):
            if isinstance(world.get(part), dict):
                self.settings |= set(world[part])
        self._verdicts: Dict[str, Optional[str]] = {}

    def missing(self, rule: Any) -> Optional[str]:
        """What the rule lacks, in words; None if nothing is visibly missing."""
        return self._missing(rule, ())

    def unreadable(self, rule: Any) -> bool:
        """Has a part of the rule, or of a helper it calls, no form that the page can read?"""
        seen: Set[str] = set()
        todo = [rule]
        while todo:
            for node in _nodes(todo.pop()):
                name = node.get('name')
                if node.get('type') in UNREADABLE_KINDS:
                    return True
                if node.get('type') == 'helper' and name in self.helpers and name not in seen:
                    seen.add(name)
                    todo.append(self.helpers[name])
        return False

    def _missing(self, rule: Any, params: Iterable[str]) -> Optional[str]:
        nodes = list(_nodes(rule))
        bound = set(params).union(*(_binds(node) for node in nodes))
        for node in nodes:
            kind = node.get('type')
            if kind == 'helper':
                reason = self._call(node)
                if reason:
                    return reason
            elif kind == 'name':
                name = node.get('name')
                if name not in bound and name not in PAGE_NAMES and name not in EXPORTER_NAMES \
                        and name not in self.settings:
                    return f"nothing sets '{name}'"
            elif kind == 'sum_of' and _kind(node.get('element_rule')) in _YES_NO:
                return 'a sum of yes/no answers'
        return None

    def _call(self, node: Dict[str, Any]) -> Optional[str]:
        name = node.get('name')
        if not isinstance(name, str) or 'body' in node:
            return None
        definition = self.helpers.get(name)
        if definition is None:
            return None if name in PAGE_HELPERS else f"helper '{name}' has no body"
        if isinstance(definition, dict) and definition.get('params') is not None:
            reason = self._arguments(node, name, definition)
            if reason:
                return reason
        if name not in self._verdicts:
            self._verdicts[name] = None  # for a helper that calls itself
            own = isinstance(definition, dict) and 'body' in definition
            reason = self._missing(definition['body'] if own else definition,
                                   definition.get('params') or () if own else ())
            self._verdicts[name] = reason and f"{reason} (in helper '{name}')"
        return self._verdicts[name]

    def _arguments(self, node: Dict[str, Any], name: str, definition: Dict[str, Any]) -> Optional[str]:
        args: List[Any] = node.get('args') or []
        named: Dict[str, Any] = node.get('kwargs') or {}
        defaults: Dict[str, Any] = definition.get('defaults') or {}
        # A parameter can also be a count in the table of has_all_counts, which is a constant
        read = {n.get('name') for n in _nodes(definition.get('body'), True) if n.get('type') in ('name', 'helper')}
        for i, param in enumerate(definition['params']):
            given = args[i] if i < len(args) else named.get(param)
            if param in read:
                if given is None and param not in defaults and param not in self.settings:
                    return f"helper '{name}' gets no '{param}'"
            elif given is not None and not (_kind(given) == 'constant' and param in defaults
                                            and given.get('value') == defaults[param]) \
                    and param not in unread_params(self.find_helper(name)):
                return f"helper '{name}' ignores its '{param}'"
        return None


def _kind(node: Any) -> Any:
    return node.get('type') if isinstance(node, dict) else None


def _nodes(value: Any, in_constants: bool = False) -> Iterator[Dict[str, Any]]:
    """All parts of a rule, without the data in its constants or with it."""
    todo = [value]
    while todo:
        value = todo.pop()
        if isinstance(value, dict):
            yield value
            if in_constants or value.get('type') != 'constant':
                todo.extend(reversed(list(value.values())))
        elif isinstance(value, (list, tuple)):
            todo.extend(reversed(value))


def _binds(node: Dict[str, Any]) -> Set[str]:
    """The names this one part sets."""
    kind = node.get('type')
    if kind == 'comprehension_details':
        return _targets(node.get('target'))
    if kind in ('lambda', 'helper'):
        return _targets(node.get('params'))
    if kind in ('assign', 'aug_assign', 'tuple_assign', 'for_iter', 'for_range'):
        return set().union(*(_targets(node.get(key)) for key in ('name', 'target', 'targets', 'var', 'vars')))
    return set()


def _targets(value: Any) -> Set[str]:
    if isinstance(value, str):
        return {value}
    if isinstance(value, (list, tuple)):
        return set().union(*map(_targets, value))
    if isinstance(value, dict):
        return _targets(value.get('name')) if value.get('type') == 'name' else \
            _targets(value.get('elements') or value.get('value'))
    return set()
