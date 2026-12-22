"""Plain data: values on which Python's own operators run no code of the game."""

import ast
import enum
import operator
from typing import Any, Callable, Dict

from ..custom_rules import Unreadable

_PLAIN = (type(None), bool, int, float, str, bytes, range)
KEYS = type({}.keys())
CONTAINERS = (list, tuple, set, frozenset, KEYS)
_OPERATOR_NAMES = frozenset('__eq__ __ne__ __lt__ __le__ __gt__ __ge__ __bool__ __len__ __str__ __int__ __contains__ '
                            '__iter__ __getitem__ __hash__ __add__ __sub__ __mul__ __floordiv__ __mod__ __truediv__ '
                            '__radd__ __rsub__ __rmul__ __rfloordiv__ __rmod__ __rtruediv__ __neg__ __format__ '
                            '__index__ __float__ __repr__ __round__ __abs__'.split())


def core_behaviour(value: Any) -> bool:
    """An option or enum member whose operators are Archipelago's or Python's own, not the game's."""
    for cls in type(value).__mro__:
        if cls.__module__ in ('Options', 'enum', 'builtins', 'numbers', 'abc', 'typing'):
            continue
        if _OPERATOR_NAMES & set(vars(cls)) - {'__hash__', '__repr__', '__format__', '__str__'}:
            return False
        if isinstance(value, enum.Enum):
            continue
        if _OPERATOR_NAMES & set(vars(cls)) - {'__hash__'}:
            return False
    return True


def is_option(value: Any) -> bool:
    return any(c.__module__ == 'Options' and c.__name__ == 'Option' for c in type(value).__mro__)


def is_plain(value: Any, depth: int = 0) -> bool:
    """Data on which Python's operators run no code of the game."""
    kind = type(value)
    if kind in _PLAIN or kind is type:
        return True
    if depth > 8:
        return False
    if kind in CONTAINERS:
        return all(is_plain(v, depth + 1) for v in value)
    if kind is dict:
        return all(is_plain(k, depth + 1) and is_plain(v, depth + 1) for k, v in value.items())
    return (is_option(value) or isinstance(value, enum.Enum)) and core_behaviour(value)


def plain(value: Any, what: str) -> Any:
    if not is_plain(value):
        raise Unreadable(f'{what} of {type(value).__name__}')
    return value


BINARY: Dict[type, Callable[[Any, Any], Any]] = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod, ast.Pow: operator.pow}
OP_TEXT = {ast.Mult: '*', ast.Div: '/', ast.FloorDiv: '//', ast.Mod: '%', ast.Pow: '**'}
NUMBER_COMPARE: Dict[str, Callable[[Any, Any], Any]] = {
    '==': operator.eq, '!=': operator.ne, '<': operator.lt, '<=': operator.le, '>': operator.gt, '>=': operator.ge}
COMPARE = {ast.Eq: '==', ast.NotEq: '!=', ast.Lt: '<', ast.LtE: '<=', ast.Gt: '>', ast.GtE: '>='}
NATIVE = {'len', 'range', 'str', 'int', 'float', 'abs', 'round', 'sorted', 'divmod', 'repr', 'ord', 'chr'}
PLAIN_METHODS = {
    str: {'split', 'rsplit', 'removeprefix', 'removesuffix', 'startswith', 'endswith', 'strip', 'lstrip', 'rstrip',
          'lower', 'upper', 'title', 'capitalize', 'replace', 'join', 'format', 'find', 'index', 'count', 'isdigit',
          'partition', 'rpartition', 'zfill'},
    dict: {'get', 'keys', 'values', 'items', 'copy'},
    list: {'index', 'count', 'copy'}, tuple: {'index', 'count'},
    set: {'union', 'intersection', 'difference', 'issubset', 'issuperset', 'copy'},
    frozenset: {'union', 'intersection', 'difference', 'issubset', 'issuperset', 'copy'}}
