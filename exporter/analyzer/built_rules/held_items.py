"""
A rule that asks only for held items, in shapes that need nothing but a list of these items.

The page checks a goal against the held items alone (`client/core/goalCheck.js`): it has no state there, so it can't
answer `state.has_all(...)` or a question about an item group. An `and` of item checks says the same without a state.
A question about a region or a location has no such shape and stays as it is.
"""

from typing import Any, Callable, Dict, List


def for_held_items(node: Any, group_items: Callable[[str], List[str]]) -> Any:
    """`node` with the questions to the state written as rules about items; `group_items` lists an item group."""
    if isinstance(node, list):
        return [for_held_items(n, group_items) for n in node]
    if not isinstance(node, dict):
        return node
    node = {key: for_held_items(value, group_items) for key, value in node.items()}
    kind = node.get('type')
    if kind == 'state_method':
        return _method(node)
    if kind == 'group_check':
        return _rule('HasFromList', item_names=group_items(node['group']), count=node.get('count', 1))
    if kind in ('and', 'or'):
        node['conditions'] = [inner for c in node['conditions']
                              for inner in (c['conditions'] if isinstance(c, dict) and c.get('type') == kind else [c])]
    return node


def _method(node: Dict[str, Any]) -> Dict[str, Any]:
    args = node.get('args') or []
    if not all(isinstance(a, dict) and a.get('type') == 'constant' for a in args):
        return node
    method, values = node['method'], [a['value'] for a in args]
    if method in ('has_all', 'has_any'):
        return {'type': 'and' if method == 'has_all' else 'or',
                'conditions': [{'type': 'item_check', 'item': item} for item in values[0]]}
    if method in ('has_from_list', 'has_from_list_unique'):
        return _rule('HasFromList' if method == 'has_from_list' else 'HasFromListUnique',
                     item_names=values[0], count=values[1])
    if method == 'count':
        return _rule('CountItem', item_name=values[0])
    return node


def _rule(name: str, **args: Any) -> Dict[str, Any]:
    return {'rule': name, 'args': args}
