"""
The game's own named functions stay calls: a rule that asks `can_swim(state, player)` keeps that name, and the
function's body is written once, in the file's helper table.

One function called with other arguments can come out with another body. Then it gets a number: `can_swim__2`.
"""

import enum
import json
import types
from typing import Any, Dict, Iterable, Iterator, List, Optional, Set, Tuple

from .plain import CONTAINERS, is_option, is_plain
from .source import function_node
from .values import Cond, Counted, Num, STATE, constant_node, num_node

# Archipelago's own modules: their functions are no names a player knows from the game
CORE = ('BaseClasses', 'Options', 'Utils', 'NetUtils', 'rule_builder', 'worlds.AutoWorld', 'worlds.generic')
# Parameters that say nothing about the question asked
UNSPOKEN = ('state', 'player', 'self', 'world')


class Named:
    """One function with one set of arguments: the call node that all rules share, and the body."""

    def __init__(self, base: str, params: List[str], node: Dict[str, Any], body: Any, answer: Any):
        self.base, self.params, self.node, self.body, self.answer = base, params, node, body, answer


def in_core(value: Any) -> bool:
    module = getattr(value, '__module__', None) or ''
    return any(module == core or module.startswith(core + '.') for core in CORE)


def attributes(value: Any) -> List[Any]:
    """What an object of the game holds, without running its code."""
    if isinstance(value, (type, types.ModuleType)) or in_core(type(value)) \
            or not isinstance(type(value).__getattribute__, types.WrapperDescriptorType):
        return []
    return list(getattr(value, '__dict__', {}).values())


class NamedFunctions:
    """The functions kept as calls while one player's rules are read."""

    def __init__(self, world: Any = None):
        self.world = world
        # The world, the objects it holds, and what the game's own objects among those hold
        held = list(vars(world).values()) if world is not None else []
        self.owners = {id(v) for v in [world, *held, *(v for h in held for v in attributes(h))]}
        self.known: Dict[Any, Tuple[Any, Named]] = {}
        self.order: List[Named] = []  # a body calls only functions that come before it

    def key(self, func: types.FunctionType, args: List[Any], kwargs: Dict[str, Any]) -> Optional[Any]:
        """What tells this call from others; None for a call that has to be written out."""
        given = args + list(kwargs.values())
        if func.__name__ == '<lambda>' or '<locals>' in func.__qualname__ or in_core(func) \
                or not any(a is STATE for a in given):
            return None
        parts: List[Any] = []
        for i, a in enumerate(given):
            if a is STATE:
                parts.append('state')
            elif is_plain(a) and not isinstance(a, type):
                parts.append((type(a).__name__, repr(a.value) if is_option(a) else repr(a)))
            elif type(a) in CONTAINERS + (dict,) or in_reader(a):
                return None  # it depends on the state, was made on the way, or can't be shown
            elif not isinstance(a, type) and i == 0 and args and '.' in func.__qualname__ \
                    and not self.is_the_worlds(a):
                return None  # a method of one object of many: the name alone doesn't say whose
            else:
                parts.append(('object', id(a)))
        return id(func), tuple(kwargs), tuple(parts)

    def is_the_worlds(self, value: Any) -> bool:
        """Is it the world or one of its logic objects? Those are held by the world, or hold it themselves."""
        return id(value) in self.owners or \
            self.world is not None and any(v is self.world for v in attributes(value))

    def get(self, key: Any) -> Optional[Named]:
        return self.known[key][1] if key in self.known else None

    def keep(self, key: Any, func: types.FunctionType, args: List[Any], kwargs: Dict[str, Any], result: Any) -> Any:
        """The answer the caller sees: a call, unless the function came down to a fixed value."""
        body: Any
        # a name of its own until the end: two calls that look alike can be different functions
        node: Dict[str, Any] = {'type': 'helper', 'name': f'{func.__name__}#{len(self.known)}'}
        if isinstance(result, Cond):
            body, answer = result.node, Cond(node, 1, result.soft)
        elif isinstance(result, Num) and result.terms:
            body = num_node(result)
            if result.const != 0:
                body = {'type': 'binary_op', 'left': body, 'op': '+', 'right': constant_node(result.const)}
            answer = Num(0, [(1, Counted(node))])
        else:
            return result
        params, values = shown_arguments(func, args, kwargs)
        if values:
            node['args'] = values
        named = Named(func.__name__, params, node, body, answer)
        self.known[key] = (func, args, kwargs), named  # keeps the objects, so that their ids stay theirs
        self.order.append(named)
        return answer


def in_reader(value: Any) -> bool:
    """A value of the reader itself, such as one that depends on the state."""
    return type(value).__module__.startswith(__name__.rpartition('.')[0] + '.')


def shown_arguments(func: types.FunctionType, args: List[Any], kwargs: Dict[str, Any]) -> Tuple[List[str], List[Any]]:
    """The simple arguments of a call, for the reader of the file. The body has them worked in already."""
    spec = function_node(func).args
    names = [a.arg for a in spec.posonlyargs + spec.args]
    pairs = [(names[i] if i < len(names) else f'arg{i}', a) for i, a in enumerate(args)] + list(kwargs.items())
    params, values = [], []
    for name, a in pairs:
        value = a.value if is_plain(a) and (is_option(a) or isinstance(a, enum.Enum)) else a
        if name not in UNSPOKEN and type(value) in (str, int, float, bool):
            params.append(name)
            values.append(constant_node(value))
    return params, values


def nodes(value: Any) -> Iterator[Dict[str, Any]]:
    todo = [value]
    while todo:
        v = todo.pop()
        if isinstance(v, dict):
            yield v
            todo.extend(v.values())
        elif isinstance(v, (list, tuple)):
            todo.extend(v)


def texts(value: Any, skip: Iterable[int] = ()) -> Set[str]:
    """Every text in some data, except in the nodes `skip`."""
    found: Set[str] = set()
    todo = [value]
    while todo:
        v = todo.pop()
        if isinstance(v, str):
            found.add(v)
        elif isinstance(v, dict):
            if id(v) not in skip:
                todo.extend(v)
                todo.extend(v.values())
        elif isinstance(v, (list, tuple, set, frozenset)):
            todo.extend(v)
    return found


def helper_table(named: NamedFunctions, rules: Any, others: Any, old: Dict[str, Any],
                 reserved: Iterable[str]) -> Dict[str, Any]:
    """
    The player's helpers after `rules` were read, and the final names in the call nodes.

    An old helper stays if its name is still found as a text beside or inside the rules, in the rest of the file
    (`others`), or in a helper that stays. New ones are added where a rule reaches them.
    """
    new = {id(n.node): n for n in named.order}
    used: Set[int] = set()
    todo = [rules]
    while todo:
        for node in nodes(todo.pop()):
            if id(node) in new and id(node) not in used:
                used.add(id(node))
                todo.append(new[id(node)].body)
    found = texts([rules, others, [new[i].body for i in used]], new)
    table: Dict[str, Any] = {}
    grew = True
    while grew:
        grew = False
        for name, definition in old.items():
            if name not in table and (name in found or f'can_{name}' in found):
                table[name] = definition
                found |= texts(definition)
                grew = True
    table = {name: definition for name, definition in old.items() if name in table}
    taken = set(reserved)
    written = {json.dumps([name, d], sort_keys=True, default=str): name for name, d in table.items()}
    for n in named.order:
        if id(n.node) not in used:
            continue
        definition = {'params': n.params, 'body': n.body} if n.params else n.body
        text = json.dumps([n.base, definition], sort_keys=True, default=str)
        if text not in written:
            name, i = n.base, 1
            while name in table or name in taken:
                i += 1
                name = f'{n.base}__{i}'
            table[name] = definition
            written[text] = name
        n.node['name'] = written[text]
    return table
