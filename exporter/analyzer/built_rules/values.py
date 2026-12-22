"""Values that depend on the state, and how `and`, `or`, `not`, sums and comparisons join them into rule nodes."""

import itertools
import math
from functools import partial
from typing import Any, Callable, Dict, Iterable, List, Optional, Tuple

from ..custom_rules import Unreadable
from .plain import NUMBER_COMPARE, is_plain

MAX_NODES = 3_000
# Fractions are added one after the other, so each is one level deeper in the file
MAX_STEPS_IN_A_ROW = 100


class TooLarge(Unreadable):
    """The rule passes one of the limits."""


class State:
    """Stands for the state argument."""


STATE = State()
MISSING = object()


class Poison:
    """A variable whose value depends on the state in a way that has no rule node."""


POISON = Poison()


class Sym:
    __slots__ = ()


class Cond(Sym):
    """A yes/no answer. `soft`: where it is "no", Python may have None instead of False."""
    __slots__ = ('node', 'size', 'soft', 'parts', 'opposite')

    def __init__(self, node: Dict[str, Any], size: int, soft: bool = False, parts: Optional[List['Cond']] = None,
                 opposite: Optional['Cond'] = None):
        if size > MAX_NODES:
            raise TooLarge('the rule grows too large')
        self.node, self.size, self.soft = node, size, soft
        self.parts = parts  # of an `and` or `or`, where they are known
        self.opposite = opposite  # what this was turned from, so that turning it again gives the same node

    def as_soft(self, soft: bool) -> 'Cond':
        return self if self.soft is soft else Cond(self.node, self.size, soft, self.parts, self.opposite)


class Num(Sym):
    """const + the sum of factor * term, where a term is a Cond (1 or 0) or a counting node."""
    __slots__ = ('const', 'terms')

    def __init__(self, const: Any, terms: List[Tuple[Any, Any]]):
        self.const, self.terms = const, terms
        if sum(_size(t) for _, t in terms) > MAX_NODES:
            raise TooLarge('the rule grows too large')


class Counted:
    """A counting node, such as the number of one item. `whole`: always a whole number."""
    __slots__ = ('node', 'size', 'item', 'whole')

    def __init__(self, node: Dict[str, Any], size: int = 1, item: Optional[str] = None, whole: bool = True):
        self.node, self.size, self.item, self.whole = node, size, item, whole


class Maybe:
    """
    An element that is in its collection only where `guard` is true.

    `put_in`: the branch of the walk that added it. For as long as the walk is inside, the element is there.
    """
    __slots__ = ('guard', 'value', 'number', 'put_in')
    _numbers = itertools.count()

    def __init__(self, guard: Any, value: Any, put_in: Optional[int] = None):
        self.guard, self.value, self.number, self.put_in = guard, value, next(self._numbers), put_in


def in_order(values: Iterable[Any]) -> List[Any]:
    """The elements of a collection that can have a Maybe among them; those of a set in an order of their own."""
    if isinstance(values, (list, tuple)):
        return list(values)
    return sorted(values, key=lambda v: (1, v.number, '') if isinstance(v, Maybe) else (0, 0, str(v)))


def full_node(value: Any) -> Dict[str, Any]:
    """A number, whether it depends on the state or not, as one node."""
    num = to_num(value)
    if not num.terms:
        return constant_node(num.const)
    node = num_node(num)
    return node if num.const == 0 else {'type': 'binary_op', 'left': node, 'op': '+', 'right': constant_node(num.const)}


def is_whole(value: Any) -> bool:
    """Is it always a whole number? Those can be added in any order; fractions are rounded at every step."""
    num = to_num(value)
    return isinstance(num.const, int) and all(
        isinstance(f, int) and (isinstance(t, Cond) or t.whole) for f, t in num.terms)


def never_negative(value: Any) -> bool:
    """Is it for certain 0 or more? Known are answers and numbers of an item, and what only adds those up."""
    num = to_num(value)
    return num.const >= 0 and all(f >= 0 and (isinstance(t, Cond) or t.item is not None) for f, t in num.terms)


def plus(a: Any, b: Any, sign: int = 1) -> Any:
    """`a + b` or `a - b`."""
    if (is_whole(a) and is_whole(b)) or not (isinstance(a, Sym) or isinstance(b, Sym)):
        return simple(add(to_num(a), to_num(b), sign))
    if not isinstance(b, Sym) and b == 0:
        return a
    # Fractions: each part is added after the ones before it, as the game does
    left, right = in_steps(to_num(a)), to_num(b)
    if len(right.terms) == 1 and right.const == 0:
        return Num(0, left + [(right.terms[0][0] * sign, right.terms[0][1])])
    if not right.terms:
        return Num(right.const * sign, left)
    return Num(0, left + [(sign, Counted(full_node(b), 1 + sum(_size(t) for _, t in right.terms), None, is_whole(b)))])


def in_steps(num: 'Num') -> List[Tuple[Any, Any]]:
    """The terms of a number, with its constant as the last of them."""
    if num.const == 0:
        return list(num.terms)
    return [*num.terms, (1, Counted(constant_node(num.const), 1, None, isinstance(num.const, int)))]


def opaque(node: Dict[str, Any], of: List[Any], whole: bool) -> 'Num':
    """A number worked out by `node` from the values `of`, which is not looked into any more."""
    size = 1 + sum(1 + sum(_size(t) for _, t in to_num(v).terms) for v in of)
    return Num(0, [(1, Counted(node, size, None, whole))])


def _size(term: Any) -> int:
    return term.size


def _same(a: Any, b: Any) -> bool:
    return a is b or a.node == b.node


def constant_node(value: Any) -> Dict[str, Any]:
    return {'type': 'constant', 'value': value}


def _parts(kind: str, value: Cond) -> List[Cond]:
    if value.node['type'] == kind:
        return value.parts or [Cond(n, node_size(n)) for n in value.node['conditions']]
    return [value]


def node_size(node: Any) -> int:
    if isinstance(node, dict):
        return ('type' in node) + sum(node_size(v) for v in node.values() if isinstance(v, (dict, list)))
    if isinstance(node, list):
        return sum(node_size(v) for v in node if isinstance(v, (dict, list)))
    return 0


def _join(kind: str, values: List[Any]) -> Any:
    """`and`/`or` of answers; True/False are folded."""
    absorbing = kind == 'or'
    parts: List[Cond] = []
    for value in values:
        if value is absorbing:
            return absorbing
        if value is (not absorbing):
            continue
        for part in _parts(kind, value):
            if not any(_same(part, p) for p in parts):
                parts.append(part)
    parts = _without_opposites(kind, parts)
    if parts is None:
        return absorbing
    if not parts:
        return not absorbing
    if len(parts) == 1:
        return parts[0].as_soft(False)
    return Cond({'type': kind, 'conditions': [p.node for p in parts]}, 1 + sum(p.size for p in parts), parts=parts)


def _without_opposites(kind: str, parts: List[Cond]) -> Any:
    """`a or not a` is certain (None); `a or (not a and b)` is `a or b`. The same for `and`."""
    nodes = [p.node for p in parts]
    opposite = [negate(p).node for p in parts]
    for node in nodes:
        if node['type'] == 'not':
            inner = node['condition']
            if inner in nodes or (inner['type'] == kind and all(n in nodes for n in inner['conditions'])):
                return None
    other = 'and' if kind == 'or' else 'or'
    result: List[Cond] = []
    for part in parts:
        if part.node['type'] == other:
            kept = [n for n in part.node['conditions'] if n not in opposite and not (
                n['type'] == 'not' and n['condition']['type'] == kind  # `a or b or (not (a or b) and c)`
                and all(c in nodes for c in n['condition']['conditions']))]
            if not kept:
                return None
            if len(kept) < len(part.node['conditions']):
                node = kept[0] if len(kept) == 1 else {'type': other, 'conditions': kept}
                part = Cond(node, node_size(node))
        result.append(part)
    return result


def both(*values: Any) -> Any:
    return _join('and', list(values))


def either(*values: Any) -> Any:
    return _join('or', list(values))


def negate(value: Any) -> Any:
    if isinstance(value, bool):
        return not value
    if value.opposite is not None:
        return value.opposite
    if value.node['type'] == 'not':
        return Cond(value.node['condition'], value.size - 1)
    kind = value.node['type']
    if kind in ('and', 'or'):
        parts = _parts(kind, value)
        if 2 * sum(p.node['type'] == 'not' for p in parts) >= len(parts):
            # `not (not a or not b)` is `a and b`; only where fewer negations are left than before
            other = 'or' if kind == 'and' else 'and'
            turned = [t for p in parts for t in _parts(other, negate(p))]
            return Cond({'type': other, 'conditions': [t.node for t in turned]}, 1 + sum(t.size for t in turned),
                        parts=turned, opposite=value.as_soft(False))
    return Cond({'type': 'not', 'condition': value.node}, value.size + 1)


def at_least(n: int, conds: List[Cond]) -> Any:
    if n <= 0:
        return True
    if n > len(conds):
        return False
    if n == len(conds):
        return both(*conds)
    if n == 1:
        return either(*conds)
    items = [c.node.get('item') for c in conds if c.node['type'] == 'item_check' and 'count' not in c.node]
    if len(items) == len(conds):
        return has_from_list_unique(items, n)
    return Cond({'type': 'count_true', 'conditions': [c.node for c in conds], 'count': n},
                1 + sum(c.size for c in conds))


def has(item: str, count: Any = 1) -> Any:
    if count <= 0:
        return True
    node: Dict[str, Any] = {'type': 'item_check', 'item': item}
    if count != 1:
        node['count'] = math.ceil(count)
    return Cond(node, 1)


def method_node(name: str, *args: Any) -> Dict[str, Any]:
    return {'type': 'state_method', 'method': name, 'args': [constant_node(a) for a in args]}


def has_from_list_unique(items: List[str], count: Any) -> Any:
    if count <= 0:
        return True
    if count > len(items):
        return False
    return Cond(method_node('has_from_list_unique', list(items), math.ceil(count)), 1 + len(items) // 4)


def to_num(value: Any) -> Num:
    if isinstance(value, Num):
        return value
    if isinstance(value, Cond):
        if value.soft:
            raise Unreadable('None used as a number')
        return Num(0, [(1, value)])
    if isinstance(value, (bool, int, float)) and math.isfinite(value):
        return Num(int(value) if isinstance(value, bool) else value, [])
    raise Unreadable(f'{type(value).__name__} used as a number')


def add(a: Num, b: Num, factor: Any = 1) -> Any:
    terms = list(a.terms)
    for f, term in b.terms:
        for i, (g, known) in enumerate(terms):
            if type(known) is type(term) and _same(known, term):
                terms[i] = (g + f * factor, known)
                break
        else:
            terms.append((f * factor, term))
    return Num(a.const + b.const * factor, [(f, t) for f, t in terms if f != 0])


def simple(value: Any) -> Any:
    return value.const if isinstance(value, Num) and not value.terms else value


def num_node(num: Num) -> Dict[str, Any]:
    """The terms of `num` as one node (without its constant)."""
    parts = []
    for factor, term in num.terms:
        if isinstance(term, Cond):
            node = {'type': 'conditional', 'test': term.node, 'if_true': constant_node(factor),
                    'if_false': constant_node(0)}
        elif factor == 1:
            node = term.node
        else:
            node = {'type': 'binary_op', 'left': term.node, 'op': '*', 'right': constant_node(factor)}
        parts.append(node)
    if is_whole(Num(0, num.terms)):
        return _sum(parts)
    if len(parts) > MAX_STEPS_IN_A_ROW:
        raise TooLarge('a sum of too many fractions')
    result = parts[0]
    for part in parts[1:]:
        result = {'type': 'binary_op', 'left': result, 'op': '+', 'right': part}
    return result


def _sum(parts: List[Dict[str, Any]]) -> Dict[str, Any]:
    """A long sum as a tree: hundreds of levels are too deep for the writer."""
    if len(parts) == 1:
        return parts[0]
    cut = len(parts) // 2 if len(parts) > 16 else len(parts) - 1
    return {'type': 'binary_op', 'left': _sum(parts[:cut]), 'op': '+', 'right': _sum(parts[cut:])}


def compare(left: Any, op: str, right: Any) -> Any:
    """`left op right` for numbers of which at least one depends on the state."""
    if not (is_whole(left) and is_whole(right)):  # as it is written: to move a part to the other side can round it
        return Cond({'type': 'compare', 'left': full_node(left), 'op': op, 'right': full_node(right)},
                    2 + sum(1 + _size(t) for v in (left, right) for _, t in to_num(v).terms))
    diff = add(to_num(left), to_num(right), -1)
    bound = -diff.const
    if not diff.terms:
        return NUMBER_COMPARE[op](0, bound)
    if op in ('<', '<='):
        return negate(compare(left, '>=' if op == '<' else '>', right))
    if op == '!=':
        return negate(compare(left, '==', right))
    factors = {f for f, _ in diff.terms}
    whole = all(isinstance(v, int) for v in factors | {bound})
    if whole and len(factors) == 1 and next(iter(factors)) < 0 and op == '==':
        return compare(right, op, left)
    if whole and len(factors) == 1 and next(iter(factors)) > 0:
        factor = next(iter(factors))
        need = -(-bound // factor) if op != '>' else bound // factor + 1
        conds = [t for _, t in diff.terms if isinstance(t, Cond)]
        exact = op == '=='
        if exact and bound % factor:
            return False
        reach: Optional[Callable[[int], Any]] = None
        if len(conds) == len(diff.terms):
            reach = partial(at_least, conds=conds)
        elif len(diff.terms) == 1 and diff.terms[0][1].item is not None:
            reach = partial(has, diff.terms[0][1].item)
        if reach is not None:
            return both(reach(need), negate(reach(need + 1))) if exact else reach(need)
    return Cond({'type': 'compare', 'left': num_node(diff), 'op': op, 'right': constant_node(bound)},
                2 + sum(2 + _size(t) for _, t in diff.terms))


def choose(test: Any, yes: Any, no: Any) -> Any:
    """`yes if test else no`, POISON where that has no node."""
    if isinstance(test, bool):
        return yes if test else no
    if yes is no:
        return yes
    if yes is POISON or no is POISON or yes is MISSING or no is MISSING:
        return POISON
    if answer_like(yes) and answer_like(no):
        soft = any(v is None or getattr(v, 'soft', False) for v in (yes, no))
        if not (yes is None and no is None):
            result = either(both(test, yes or False), both(negate(test), no or False)) \
                if yes is not True and no is not False else \
                (either(test, no or False) if yes is True else both(test, yes or False))
            return result.as_soft(soft) if isinstance(result, Cond) else (
                result if not soft else POISON)
        return None
    if _number_like(yes) and _number_like(no):
        if not (is_whole(yes) and is_whole(no)):
            return _choose_fraction(test, yes, no)
        low = to_num(no)
        diff = add(to_num(yes), low, -1)
        gated: List[Tuple[Any, Any]] = [(diff.const, test)] if diff.const else []
        return simple(add(low, Num(0, gated + _where(test, diff.terms))))
    if type(yes) is type(no) and is_plain(yes) and is_plain(no) and not isinstance(yes, (list, dict, set)) \
            and yes == no:
        return yes
    return POISON


def _where(test: Any, terms: List[Tuple[Any, Any]]) -> List[Tuple[Any, Any]]:
    """The terms, each 0 where `test` is not true."""
    gated: List[Tuple[Any, Any]] = []
    for factor, term in terms:
        if isinstance(term, Cond):
            inner = both(test, term)
            if inner is not False:
                gated.append((factor, inner))
        elif term.node['type'] == 'constant':
            gated.append((factor * term.node['value'], test))
        else:
            gated.append((factor, Counted({'type': 'conditional', 'test': test.node, 'if_true': term.node,
                                            'if_false': constant_node(0)},
                                           2 + test.size + term.size, None, term.whole)))
    return gated


def _choose_fraction(test: Any, yes: Any, no: Any) -> Any:
    """The same for fractions. Mostly one side has gone on adding where the other stopped."""
    a, b = in_steps(to_num(yes)), in_steps(to_num(no))
    same = 0
    while same < min(len(a), len(b)) and a[same][0] == b[same][0] and _same(a[same][1], b[same][1]):
        same += 1
    if same == len(b):
        return Num(0, b + _where(test, a[same:]))
    if same == len(a):
        return Num(0, a + _where(negate(test), b[same:]))
    return opaque({'type': 'conditional', 'test': test.node, 'if_true': full_node(yes), 'if_false': full_node(no)},
                  [test, yes, no], False)


def answer_like(value: Any) -> bool:
    return value is None or isinstance(value, (bool, Cond))


def _number_like(value: Any) -> bool:
    return isinstance(value, (bool, int, float, Num)) or (isinstance(value, Cond) and not value.soft)
