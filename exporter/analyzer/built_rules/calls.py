"""What a call, a name or an attribute in a rule stands for."""

import ast
import builtins
import copy
import enum
import functools
import inspect
import logging
import sys
import types
from collections import Counter
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from ..custom_rules import Unreadable
from .named import NamedFunctions, in_reader
from .plain import CONTAINERS, KEYS, NATIVE, PLAIN_METHODS, core_behaviour, is_option, is_plain, plain
from .source import assigned_names, function_node
from .values import (
    Cond, Counted, MISSING, Maybe, Num, POISON, STATE, Sym, TooLarge, add, answer_like, both, choose, compare,
    either, full_node, has, has_from_list_unique, in_order, is_whole, method_node, negate, opaque, plus, simple, to_num)

logger = logging.getLogger(__name__)

MAX_DEPTH = 150
_signature = functools.lru_cache(maxsize=None)(inspect.signature)


class Above:
    """super() of a class and an object."""

    def __init__(self, cls: type, of: Any):
        self.cls, self.of = cls, of


class Closure:
    """A function made while walking."""

    def __init__(self, node: Any, frame: 'Frame', defaults: List[Any], kw_defaults: Dict[str, Any]):
        self.node, self.frame, self.defaults, self.kw_defaults = node, frame, defaults, kw_defaults


class Iter(list):
    """What is left of an iterator."""


class Made:
    """An object of one of the game's classes, made while walking."""

    def __init__(self, cls: type):
        self.cls = cls
        self.values: Dict[str, Any] = {}


class ProgItems:
    """state.prog_items, or one player's part of it."""

    def __init__(self, player: Optional[int] = None):
        self.player = player


class ProgGet:
    """prog_items[player].get"""


class StateMethod:
    def __init__(self, name: str):
        self.name = name


class Frame:
    def __init__(self, local_names: Set[str], func: Optional[types.FunctionType], parent: Optional['Frame']):
        self.locals, self.func, self.parent = local_names, func, parent
        self.env: Dict[str, Any] = {}
        self.returned: Any = False
        self.broke: Any = False
        self.skipped: Any = False
        self.value: Any = MISSING


def _is_count(value: Any) -> bool:
    """The number of one item, and nothing else."""
    return isinstance(value, Num) and value.const == 0 and len(value.terms) == 1 and value.terms[0][0] == 1 \
        and isinstance(value.terms[0][1], Counted) and value.terms[0][1].item is not None


class CallReader:
    """Calls, names and attributes. The subclass walks the statements and expressions."""

    def __init__(self, player: int, named: Optional[NamedFunctions] = None, world: Any = None,
                 resolved: Iterable[str] = ()):
        """
        `named`: keeps the game's functions as calls; without it every function is written out.
        `resolved`: names that are no items, but that the page can count all the same.
        """
        self.player, self.named, self.world, self.resolved = player, named, world, frozenset(resolved)
        self.refused_calls: Dict[Any, Tuple[Any, str]] = {}
        # What functions of only the state answer, or why they can't be read. Rules share such functions
        self.answers: Dict[int, Tuple[Any, Any]] = {}
        self.refused: Dict[int, Tuple[Any, str]] = {}
        self._pool: Optional[Dict[str, int]] = None
        self._first_copies: Optional[Dict[str, Dict[str, int]]] = None
        self._new_and_full: Optional[Tuple[Any, Any]] = None
        self.start()

    def start(self) -> None:
        """Begin a new rule."""
        self.steps = 0
        self.depth = 0
        # The state-dependent branches we are inside of, each with a number of its own
        self.branches: List[int] = [0]
        self.tests: List[Any] = [True]  # ... and what each of them asks
        self.entered = 0
        self.kept: Dict[str, Any] = {}  # what the game keeps on the state, see kept_on_state
        # Collections made while walking, with the branch they were made in. Only there may they be changed
        self.owned: Dict[int, Tuple[Any, int]] = {}
        # Dictionary keys set so far only where something holds: {id: {key: (where, value)}}
        self.partial: Dict[int, Dict[Any, Tuple[Any, Any]]] = {}

    def eval(self, node: ast.expr, frame: Frame) -> Any:
        raise NotImplementedError

    def block(self, body: List[ast.stmt], frame: Frame) -> None:
        raise NotImplementedError

    # -- answers ------------------------------------------------------------------------------
    def truth(self, value: Any) -> Any:
        if isinstance(value, Cond):
            return value.as_soft(False)
        if isinstance(value, Num):
            return compare(value, '!=', 0)
        if isinstance(value, (types.FunctionType, types.MethodType, Closure, StateMethod)):
            return True
        if type(value) in CONTAINERS and value and all(isinstance(v, Maybe) for v in value):
            return either(*[v.guard for v in in_order(value)])
        if type(value) in CONTAINERS or type(value) is dict:
            return bool(value)
        if in_reader(value) and not isinstance(value, Made):
            raise Unreadable('truth of an unknown value')
        for name in ('__bool__', '__len__'):
            asked = self.special(value, name)
            if asked is not None:
                return self.truth(self.call(asked, [], {}))
        cls = value.cls if isinstance(value, Made) else type(value)
        if not is_plain(value) and cls.__module__ != 'builtins' \
                and not any(hasattr(cls, name) for name in ('__bool__', '__len__')):
            return True  # an object that says nothing about it
        return bool(plain(value, 'truth'))

    # -- calls --------------------------------------------------------------------------------
    def call(self, func: Any, args: List[Any], kwargs: Dict[str, Any]) -> Any:
        if isinstance(func, StateMethod):
            return self.state_call(func.name, args, kwargs)
        if isinstance(func, ProgGet):
            if kwargs or not args or (len(args) > 1 and args[1] != 0):
                raise Unreadable('prog_items.get')
            return self.held(args[0])
        if isinstance(func, functools.partial):
            return self.call(func.func, list(func.args) + args, {**func.keywords, **kwargs})
        if isinstance(func, type) and func.__module__ not in ('builtins', 'BaseClasses', 'Options') \
                and func.__new__ is object.__new__ and type(func) is type:
            return self.make(func, args, kwargs)
        special = self.special(func, '__call__')
        if special is not None:
            return self.call(special, args, kwargs)
        if isinstance(func, types.MethodType):
            reach = self.can_reach(func, args, kwargs)
            if reach is not None:
                return reach
            return self.call(func.__func__, [func.__self__] + args, kwargs)
        if isinstance(func, Closure):
            return self.run(func.node, Frame(set(), None, func.frame), func.defaults, func.kw_defaults, args, kwargs)
        if isinstance(func, types.FunctionType):
            if not func.__module__ or func.__code__.co_flags & (
                    inspect.CO_GENERATOR | inspect.CO_COROUTINE | inspect.CO_ASYNC_GENERATOR):
                raise Unreadable(f'call of {func.__qualname__}')
            key = self.named.key(func, args, kwargs) if self.named is not None else None
            if key is not None:
                return self.named_call(key, func, args, kwargs)
            if len(args) == 1 and args[0] is STATE and not kwargs:
                return self.ask(func)
            return self.run_function(func, args, kwargs)
        return self.builtin(func, args, kwargs)

    def named_call(self, key: Any, func: types.FunctionType, args: List[Any], kwargs: Dict[str, Any]) -> Any:
        """A call of one of the game's named functions: read once, then answered by a call of its helper."""
        assert self.named is not None
        known = self.named.get(key)
        if known is not None:
            return known.answer
        if key in self.refused_calls:
            raise Unreadable(self.refused_calls[key][1])
        collections = [a for a in args + list(kwargs.values()) if type(a) in (list, set, dict)]
        before = repr(collections)
        try:
            result = self.run_function(func, args, kwargs)
        except TooLarge:  # says something about the whole rule, not about this function
            raise
        except Unreadable as e:
            self.refused_calls[key] = (func, args, kwargs), str(e)
            raise
        if repr(collections) != before:
            return result  # it did more than answer
        return self.named.keep(key, func, args, kwargs, result)

    def make(self, cls: type, args: List[Any], kwargs: Dict[str, Any]) -> Any:
        """A new object of one of the game's classes."""
        made = self.own(Made(cls))
        init = inspect.getattr_static(cls, '__init__')
        if cls.__getattribute__ is not object.__getattribute__ or not isinstance(init, types.FunctionType) and (
                args or kwargs):
            raise Unreadable(f'{cls.__name__} is made another way')
        if not isinstance(init, types.FunctionType):
            return made
        if '__dataclass_fields__' in vars(cls) and init.__code__.co_filename == '<string>':  # written by dataclass
            bound = _signature(init).bind(made, *args, **kwargs)
            bound.apply_defaults()
            if hasattr(cls, '__post_init__') or any(type(v).__name__ == '_HAS_DEFAULT_FACTORY_CLASS'
                                                    for v in bound.arguments.values()):
                raise Unreadable(f'{cls.__name__} is made another way')
            made.values.update(list(bound.arguments.items())[1:])
            return made
        if cls.__setattr__ is not object.__setattr__:
            raise Unreadable(f'{cls.__name__} is made another way')
        self.run_function(init, [made] + args, kwargs)
        return made

    @staticmethod
    def special(value: Any, name: str) -> Any:
        """The game's own method behind an operator, None where there is none."""
        if isinstance(value, Made):
            cls = value.cls
        elif in_reader(value) or isinstance(value, (type, types.FunctionType, types.MethodType,
                                                    types.BuiltinFunctionType, types.ModuleType)) or is_plain(value):
            return None
        else:
            cls = type(value)
        if cls.__module__ in ('builtins', 'BaseClasses', 'Options'):
            return None
        found = inspect.getattr_static(cls, name, None)
        return types.MethodType(found, value) if isinstance(found, types.FunctionType) else None

    @staticmethod
    def mangled(name: str, frame: Optional['Frame']) -> str:
        """The name Python really uses for `__name` inside a class."""
        if not name.startswith('__') or name.endswith('__'):
            return name
        while frame is not None and frame.func is None:
            frame = frame.parent
        owner = frame.func.__qualname__.split('.<locals>')[0].rpartition('.')[0].rpartition('.')[2] if frame else ''
        return f'_{owner.lstrip("_")}{name}' if owner else name

    def guard_of(self, value: Any) -> Any:
        """What has to be true, since `value` was made, for the walk to be here."""
        if id(value) not in self.owned:
            raise Unreadable("a change of the game's own data")
        made_in = self.owned[id(value)][1]
        if made_in not in self.branches:
            raise Unreadable('a collection that depends on the state')
        return both(*[t for t in self.tests[self.branches.index(made_in) + 1:]])

    def branch_for(self, value: Any) -> Optional[int]:
        """The branch an element is added in; None for what is kept on the state, which other rules' answers use too."""
        return None if any(value is kept for kept in self.kept.values()) else self.branches[-1]

    def present(self, element: Maybe) -> Any:
        """
        Whether the element is in its collection, asked from here. Without this a walk that keeps a list of the places
        it has visited would not see that it comes from there, and would never end.
        """
        return True if element.put_in in self.branches else element.guard

    def held(self, name: Any) -> Any:
        """prog_items[player][name]: an item, or a counter the world keeps."""
        item = self.text(name)
        if self.world is not None and not self.is_item(item) and item not in self.resolved \
                and item not in self.first_copies:
            raise Unreadable(f"the counter '{item}'")
        return self.count_of(item)

    def count_of(self, item: str) -> Any:
        if self.world is None or self.is_item(item) or item not in self.first_copies:
            return Num(0, [(1, Counted(method_node('count', item), 1, item))])
        total: Any = 0
        for name, amount in self.first_copies[item].items():
            total = simple(add(to_num(total), to_num(has(name)), amount))
        return total

    @property
    def first_copies(self) -> Dict[str, Dict[str, int]]:
        """Counters of the world that only the first copy of an item raises: {counter: {item: amount}}."""
        if self._first_copies is None:
            from ...games.base.collect_counters import find_first_copy_counters
            try:
                self._first_copies = find_first_copy_counters(self.world)
            except Exception as e:
                logger.warning(f"{self.world.game}: could not check collect() for counters: {e!r}")
                self._first_copies = {}
        return self._first_copies

    def kept_on_state(self, name: str) -> Any:
        """
        A value the game keeps on the state, as a new state has it. Only for one that collecting every item leaves as
        it was: then nothing but rules writes it, so it is a cache, and a rule may start from an empty one.
        """
        if name not in self.kept:
            if self.world is None:
                raise Unreadable(f'state.{name}')
            if self._new_and_full is None:
                from ...games.base.collect_counters import new_and_full_state
                self._new_and_full = new_and_full_state(self.world)
            new, full = (getattr(state, name, MISSING) for state in self._new_and_full)
            if new is MISSING or not is_plain(new) or not is_plain(full) or new != full:
                raise Unreadable(f'state.{name}')
            self.kept[name] = copy.deepcopy(new)
            self.owned[id(self.kept[name])] = (self.kept[name], 0)
        return self.kept[name]

    def is_item(self, name: str) -> bool:
        return name in self.pool or name in self.world.item_name_to_id

    @property
    def pool(self) -> Dict[str, int]:
        """How many of each item the player can have in this multiworld."""
        if self._pool is None:
            multiworld = self.world.multiworld
            items = {id(i): i for i in [*multiworld.itempool, *multiworld.precollected_items.get(self.player, []),
                                        *(place.item for place in multiworld.get_filled_locations())]}
            self._pool = dict(Counter(i.name for i in items.values() if i.player == self.player))
        return self._pool

    def most(self, num: Any) -> int:
        """The highest value a count can have with the items of this multiworld."""
        total = num.const
        for factor, term in num.terms:
            if isinstance(term, Cond):
                total += max(factor, 0)
            elif term.item is not None and self.world is not None and self.is_item(term.item):
                total += max(factor, 0) * self.pool.get(term.item, 0)
            else:
                raise Unreadable('a loop with no known end')
        return total

    @staticmethod
    def bring_in(s: Any, frame: 'Frame') -> None:
        """An import inside a function. The module is loaded already where the rule has been asked once."""
        func, where = frame.func, frame
        while func is None:
            assert where.parent is not None
            where = where.parent
            func = where.func
        for a in s.names:
            if isinstance(s, ast.Import):
                module = sys.modules.get(a.name if a.asname else a.name.split('.')[0])
                value = module
            else:
                base = s.module or ''
                if s.level:
                    package = (func.__globals__.get('__package__') or '').split('.')
                    package = package[:len(package) - s.level + 1]
                    base = '.'.join(package + ([s.module] if s.module else []))
                module = sys.modules.get(base)
                value = vars(module).get(a.name, sys.modules.get(f'{base}.{a.name}')) if module else None
            if value is None:
                raise Unreadable('an import inside the rule')
            frame.env[a.asname or a.name.split('.')[0]] = value

    def ask(self, func: types.FunctionType) -> Any:
        """The answer of a function that takes only the state, worked out once for all rules."""
        if id(func) in self.answers:
            return self.answers[id(func)][1]
        if id(func) in self.refused:
            raise Unreadable(self.refused[id(func)][1])
        try:
            result = self.run_function(func, [STATE], {})
        except TooLarge:  # says something about the whole rule, not about this function
            raise
        except Unreadable as e:
            self.refused[id(func)] = func, str(e)
            raise
        if answer_like(result) or isinstance(result, Num):  # a collection could still be changed by the caller
            self.answers[id(func)] = func, result
        return result

    def run_function(self, func: types.FunctionType, args: List[Any], kwargs: Dict[str, Any]) -> Any:
        return self.run(function_node(func), Frame(set(), func, None), list(func.__defaults__ or ()),
                        dict(func.__kwdefaults__ or {}), args, kwargs)

    def run(self, node: Any, frame: Frame, defaults: List[Any], kw_defaults: Dict[str, Any], args: List[Any],
            kwargs: Dict[str, Any]) -> Any:
        self.depth += 1
        if self.depth > MAX_DEPTH:
            raise TooLarge('nested too deep')
        frame.locals = self.bind(node.args, frame.env, defaults, kw_defaults, args, kwargs) | assigned_names(node)
        if isinstance(node, ast.Lambda):
            result = self.eval(node.body, frame)
        else:
            self.block(node.body, frame)
            result = choose(frame.returned, frame.value, None)
            if result is POISON:
                raise Unreadable('a returned value with no rule node')
        self.depth -= 1
        return result

    @staticmethod
    def bind(spec: ast.arguments, env: Dict[str, Any], defaults: List[Any], kw_defaults: Dict[str, Any],
             args: List[Any], kwargs: Dict[str, Any]) -> Set[str]:
        names = [a.arg for a in spec.posonlyargs + spec.args]
        kwargs = dict(kwargs)
        if len(args) > len(names) and not spec.vararg:
            raise Unreadable('too many arguments')
        env.update(zip(names, args))
        if spec.vararg:
            env[spec.vararg.arg] = tuple(args[len(names):])
        with_default = dict(zip(names[len(names) - len(defaults):], defaults)) if defaults else {}
        for name in names[len(args):]:
            if name in kwargs:
                env[name] = kwargs.pop(name)
            elif name in with_default:
                env[name] = with_default[name]
            else:
                raise Unreadable(f"no value for '{name}'")
        for arg in spec.kwonlyargs:
            if arg.arg in kwargs:
                env[arg.arg] = kwargs.pop(arg.arg)
            elif arg.arg in kw_defaults:
                env[arg.arg] = kw_defaults[arg.arg]
            else:
                raise Unreadable(f"no value for '{arg.arg}'")
        if spec.kwarg:
            env[spec.kwarg.arg] = kwargs
        elif kwargs:
            raise Unreadable('unexpected keyword arguments')
        return set(env)

    def can_reach(self, func: types.MethodType, args: List[Any], kwargs: Dict[str, Any]) -> Any:
        """The node for `place.can_reach(state)` of Archipelago's own region, location or entrance."""
        import BaseClasses
        kinds = ((BaseClasses.Region, 'can_reach', 'region'), (BaseClasses.Location, 'location_check', 'location'),
                 (BaseClasses.Entrance, 'can_reach_entrance', 'entrance'))
        for cls, kind, key in kinds:
            if func.__func__ is cls.can_reach:
                if args != [STATE] or kwargs or func.__self__.player != self.player:
                    raise Unreadable('can_reach of another player')
                return Cond({'type': kind, key: func.__self__.name}, 1)
        return None

    def state_call(self, name: str, args: List[Any], kwargs: Dict[str, Any]) -> Any:
        import BaseClasses
        func = BaseClasses.CollectionState.__dict__.get(name)
        if isinstance(func, types.FunctionType) and func.__module__ != 'BaseClasses':
            return self.call(func, [STATE] + args, kwargs)  # a method the game added
        if not isinstance(func, types.FunctionType):
            raise Unreadable(f'state.{name}')
        bound = _signature(func).bind(None, *args, **kwargs)
        bound.apply_defaults()
        given = bound.arguments
        if name == 'can_reach':
            spot, hint = given['spot'], given['resolution_hint']
            if not isinstance(spot, str):
                reach = self.can_reach(spot.can_reach, [STATE], {}) if hasattr(type(spot), 'can_reach') else None
                if reach is None:
                    raise Unreadable('can_reach of an unknown place')
                return reach
            name = {'Location': 'can_reach_location', 'Entrance': 'can_reach_entrance'}.get(hint, 'can_reach_region')
        if given.get('player', MISSING) is MISSING or type(given['player']) is not int \
                or given['player'] != self.player:
            raise Unreadable('a question about another player')
        if name in ('can_reach_region', 'can_reach_location', 'can_reach_entrance'):
            kind, key = {'can_reach_region': ('can_reach', 'region'),
                         'can_reach_location': ('location_check', 'location'),
                         'can_reach_entrance': ('can_reach_entrance', 'entrance')}[name]
            return Cond({'type': kind, key: self.text(given['spot'])}, 1)
        count = given.get('count', 1)
        if is_option(count) and is_plain(count):
            count = count.value
        if type(count) not in (int, float, bool):
            raise Unreadable('a count that is not a fixed number')
        if name == 'has':
            number = self.count_of(self.text(given['item']))
            return has(given['item'], count) if type(given['item']) is str and _is_count(number) \
                else compare(number, '>=', count) if isinstance(number, Sym) else number >= count
        if name == 'count':
            return self.count_of(self.text(given['item']))
        if name in ('has_all_counts', 'has_any_count'):
            table = plain(given['item_counts'], 'counts')
            checks = [has(self.text(k), v.value if is_option(v) else v) for k, v in table.items()]
            return both(*checks) if name == 'has_all_counts' else either(*checks)
        if 'item_name_group' in given:
            group = self.text(given['item_name_group'])
            if name == 'has_group':
                return True if count <= 0 else Cond({'type': 'group_check', 'group': group, 'count': count}, 1)
            if self.world is None or group not in self.world.item_name_groups:
                raise Unreadable('an unknown item group')
            names = sorted(self.world.item_name_groups[group])
            if name == 'count_group':  # the page can't count a group
                return self.count_all([n for n in names if self.is_item(n)])
            if name == 'has_group_unique':
                return has_from_list_unique(names, count)
            if name == 'count_group_unique':
                return simple(Num(0, [(1, has(i)) for i in names]))
        if 'items' in given:
            items = [self.text(i) for i in self.items(given['items'])]
            if name in ('has_all', 'has_any'):
                if not items:
                    return name == 'has_all'
                if len(items) == 1:
                    return has(items[0])
                return Cond(method_node(name, items), 1 + len(items) // 4)
            if name == 'has_from_list_unique':
                return has_from_list_unique(items, count)
            if name == 'count_from_list_unique':
                return Num(0, [(1, has(i)) for i in items])
            if name == 'count_from_list':
                return self.count_all(items)
            if name == 'has_from_list':
                return True if count <= 0 else bool(items) and compare(self.count_all(items), '>=', count)
        raise Unreadable(f'state.{name}')

    @staticmethod
    def count_all(items: List[str]) -> Any:
        return simple(add(Num(0, []), Num(0, [(1, Counted(method_node('count', i), 1, i)) for i in items])))

    @staticmethod
    def text(value: Any) -> str:
        if type(value) is str:
            return value
        if isinstance(value, str) and isinstance(value, enum.Enum) and core_behaviour(value):
            return value.value
        raise Unreadable('a name that is not fixed text')

    def items(self, value: Any, maybe: bool = False) -> List[Any]:
        """The elements of a collection, in order. `maybe`: the caller knows what to do with a Maybe among them."""
        if type(value) in CONTAINERS + (Iter,) and any(isinstance(v, Maybe) for v in value):
            if not maybe or type(value) not in (list, tuple):
                raise Unreadable('a collection that depends on the state')
        if type(value) in (set, frozenset):
            if all(type(v) is int for v in value):
                return list(value)
            # an order that doesn't change per run
            names = [v if is_plain(v) else getattr(v, 'name', None) for v in value]
            if not all(is_plain(n) and n is not None for n in names) or len({str(n) for n in names}) < len(names):
                raise Unreadable(f'iteration of {type(next(iter(value))).__name__}')
            return [v for _, v in sorted(zip(names, value), key=lambda v: (type(v[0]).__name__, str(v[0])))]
        if type(value) in (list, tuple, range, str, dict, KEYS, Iter):
            if len(value) > 5_000:
                raise Unreadable('a long loop')
            return list(value)
        if is_option(value) and is_plain(value) and hasattr(type(value), '__iter__'):
            return self.items(value.value)
        raise Unreadable(f'a loop over {type(value).__name__}')

    def own(self, value: Any) -> Any:
        self.owned[id(value)] = (value, self.branches[-1])
        return value

    def builtin(self, func: Any, args: List[Any], kwargs: Dict[str, Any]) -> Any:
        name = func.__name__ if isinstance(func, (type, types.BuiltinFunctionType)) else ''
        if func is super and len(args) == 2:
            return Above(*args)
        if getattr(builtins, name, None) is func and not kwargs:
            if name in ('any', 'all', 'sum', 'min', 'max', 'list', 'tuple', 'set', 'frozenset', 'enumerate', 'zip',
                        'reversed', 'dict'):
                return self.collection(name, args)
            if name == 'bool' and len(args) == 1:
                return self.truth(args[0])
            if name == 'int' and len(args) == 1 and isinstance(args[0], Sym):
                if is_whole(args[0]):
                    return simple(to_num(args[0]))
                return opaque({'type': 'helper', 'name': 'int', 'args': [full_node(args[0])]}, args, True)
            if name == 'range' and any(isinstance(a, Sym) for a in args):
                if len(args) > 2 or (len(args) == 2 and isinstance(args[0], Sym)) or not is_whole(args[-1]):
                    raise Unreadable('range')
                end, first = to_num(args[-1]), args[0] if len(args) == 2 else 0
                return self.own([Maybe(compare(end, '>', i), i) for i in range(first, self.most(end))])
            if name == 'len' and len(args) == 1 and type(args[0]) in CONTAINERS \
                    and any(isinstance(v, Maybe) for v in args[0]):
                values = [(v.guard, v.value) if isinstance(v, Maybe) else (True, v)
                          for v in in_order(args[0])]
                if type(args[0]) not in (list, tuple):  # a set has each of them once
                    once: Dict[Any, Any] = {}
                    for guard, v in values:
                        once[v] = either(once.get(v, False), guard)
                    values = [(guard, v) for v, guard in once.items()]
                total: Any = 0
                for guard, _ in values:
                    total = plus(total, guard)
                return total
            if name == 'len' and len(args) == 1 and type(args[0]) in CONTAINERS + (dict,):
                return len(args[0])
            if name == 'callable' and len(args) == 1 and (isinstance(args[0], Closure) or not in_reader(args[0])):
                return isinstance(args[0], Closure) or callable(args[0])
            if name == 'isinstance' and len(args) == 2 and type(args[1]) is type:
                if isinstance(args[0], Made):
                    return issubclass(args[0].cls, args[1])
                if not in_reader(args[0]):
                    return isinstance(args[0], args[1])
            if name == 'type' and len(args) == 1 and not in_reader(args[0]):
                return type(args[0])
            if name == 'getattr' and len(args) == 2 and type(args[1]) is str:
                return self.attribute(args[0], args[1])
            if name == 'map' and len(args) >= 2:
                return self.own([self.call(args[0], list(a), {}) for a in zip(*[self.items(v) for v in args[1:]])])
            if name == 'iter' and len(args) == 1:
                return self.own(Iter(self.items(args[0])))
            if name == 'next' and args and type(args[0]) is Iter and len(args) == 2:
                self.change(args[0])
                return args[0].pop(0) if args[0] else args[1]
            if name in NATIVE:
                for a in args:
                    plain(a, name)
                result = func(*args)
                return self.own(result) if isinstance(result, list) else result
        if isinstance(func, types.BuiltinFunctionType) and func.__module__ == 'math' and not kwargs:
            if any(isinstance(a, Sym) for a in args):
                if func.__name__ in ('sqrt', 'floor', 'ceil') and len(args) == 1:
                    return opaque({'type': 'helper', 'name': func.__name__, 'args': [full_node(args[0])]}, args,
                                  func.__name__ != 'sqrt')
                raise Unreadable(f'math.{func.__name__}')
            return func(*[plain(a, 'math') for a in args])
        owner = getattr(func, '__self__', None)
        if isinstance(func, types.BuiltinMethodType) and owner is not None:
            kind = type(owner)
            if name in ('append', 'extend') and kind is list and len(args) == 1 and not kwargs:
                guard = self.guard_of(owner)
                new = [args[0]] if name == 'append' else self.items(args[0], maybe=True)
                if guard is not True:
                    here = self.branch_for(owner)
                    new = [Maybe(both(guard, v.guard), v.value) if isinstance(v, Maybe) else Maybe(guard, v, here)
                           for v in new]
                owner.extend(new)
                return None
            if name == 'remove' and kind is list and len(args) == 1 and not kwargs:
                guard = self.guard_of(owner)
                where = [i for i, v in enumerate(owner)
                         if plain(v.value if isinstance(v, Maybe) else v, 'remove') == plain(args[0], 'remove')]
                if len(where) != 1 or isinstance(owner[where[0]], Maybe):
                    raise Unreadable('remove')
                if guard is True:
                    del owner[where[0]]
                else:
                    owner[where[0]] = Maybe(negate(guard), args[0])
                return None
            if name == 'add' and kind is set and len(args) == 1 and not kwargs:
                guard = self.guard_of(owner)
                plain(args[0], 'a set')
                owner.add(args[0] if guard is True else Maybe(guard, args[0], self.branch_for(owner)))
                return None
            if name in PLAIN_METHODS.get(kind, ()) and not kwargs:
                if kind is dict:
                    if args:
                        plain(args[0], 'a lookup')
                    for key in owner:
                        plain(key, 'a lookup')
                else:
                    plain(owner, name)
                    for a in args:
                        plain(a, name)
                result = func(*args)
                if name == 'keys':
                    return dict.fromkeys(owner).keys()  # in order, and still a set to | and &
                if kind is dict and name != 'get':
                    result = dict(result) if name == 'copy' else list(result)
                    return self.own(result)
                return self.own(result) if name in ('copy', 'split', 'rsplit') else result
        raise Unreadable(f"call of {getattr(func, '__qualname__', type(func).__name__)}")

    def change(self, value: Any) -> None:
        if id(value) not in self.owned:
            raise Unreadable("a change of the game's own data")
        if self.owned[id(value)][1] != self.branches[-1]:
            raise Unreadable('a collection that depends on the state')

    def collection(self, name: str, args: List[Any]) -> Any:
        if name in ('list', 'tuple', 'set', 'frozenset', 'dict'):
            values = self.items(args[0], maybe=name in ('list', 'tuple')) if args else []
            if name in ('set', 'frozenset'):
                plain(values, name)
            if name == 'dict' and args and type(args[0]) is dict:
                return self.own(dict(args[0]))
            return self.own({'list': list, 'tuple': tuple, 'set': set, 'frozenset': frozenset, 'dict': dict}[name](
                values))
        if name in ('min', 'max'):
            values = args if len(args) > 1 else self.items(args[0])
            if any(isinstance(v, Sym) for v in values):
                return opaque({'type': 'helper', 'name': name, 'args': [full_node(v) for v in values]}, list(values),
                              all(is_whole(v) for v in values))
            return min(plain(values, name)) if name == 'min' else max(plain(values, name))
        lists = [self.items(a, maybe=name in ('any', 'all', 'sum')) for a in args]
        if name == 'zip':
            return self.own(list(zip(*lists)))
        if name == 'enumerate' and len(args) == 1:
            return self.own(list(enumerate(lists[0])))
        if name == 'reversed' and type(args[0]) in (list, tuple, range):
            return self.own(lists[0][::-1])
        if len(args) != 1:
            raise Unreadable(name)
        if name == 'any':
            return either(*[both(v.guard, self.truth(v.value)) if isinstance(v, Maybe) else self.truth(v)
                            for v in lists[0]])
        if name == 'all':
            return both(*[either(negate(v.guard), self.truth(v.value)) if isinstance(v, Maybe) else self.truth(v)
                          for v in lists[0]])
        if name == 'sum':
            total: Any = 0
            for v in lists[0]:
                total = plus(total, choose(v.guard, v.value, 0) if isinstance(v, Maybe) else v)
            return total
        raise Unreadable(name)

    # -- names and attributes -----------------------------------------------------------------
    def lookup(self, name: str, frame: Optional[Frame]) -> Any:
        func = None
        while frame is not None:
            if name in frame.locals:
                value = frame.env.get(name, MISSING)
                if value is MISSING or value is POISON:
                    raise Unreadable(f"'{name}' has no fixed value")
                return value
            func, frame = frame.func, frame.parent
        assert func is not None
        if name in func.__code__.co_freevars:
            try:
                return (func.__closure__ or ())[func.__code__.co_freevars.index(name)].cell_contents
            except (ValueError, IndexError) as e:
                raise Unreadable(f"'{name}' is not set") from e
        if name in func.__globals__:
            return func.__globals__[name]
        if hasattr(builtins, name):
            return getattr(builtins, name)
        raise Unreadable(f"unknown name '{name}'")

    def attribute(self, owner: Any, name: str) -> Any:
        if owner is STATE:
            if name == 'multiworld' and self.world is not None:
                return self.world.multiworld
            if name == 'prog_items':
                return ProgItems()
            import BaseClasses
            if name not in vars(BaseClasses.CollectionState):
                return self.kept_on_state(name)
            return StateMethod(name)
        if isinstance(owner, ProgItems) and owner.player is not None and name == 'get':
            return ProgGet()
        if isinstance(owner, Above):
            order = (owner.of.cls if isinstance(owner.of, Made) else type(owner.of)).__mro__
            for cls in order[order.index(owner.cls) + 1:]:
                if isinstance(vars(cls).get(name), types.FunctionType):
                    return types.MethodType(vars(cls)[name], owner.of)
            raise Unreadable(f'super().{name}')
        if isinstance(owner, Made):
            if name in owner.values:
                value = owner.values[name]
                if value is POISON or value is MISSING:
                    raise Unreadable(f"'{name}' has no fixed value")
                return value
            found = inspect.getattr_static(owner.cls, name, MISSING)
            if isinstance(found, property) and found.fget is not None:
                return self.call(found.fget, [owner], {})
            if isinstance(found, types.FunctionType):
                return types.MethodType(found, owner)
            return self.attribute(owner.cls, name)
        if in_reader(owner):
            raise Unreadable(f".{name} of a value that depends on the state")
        if type(owner) in PLAIN_METHODS:
            return getattr(owner, name)
        if isinstance(owner, types.ModuleType):
            if name not in vars(owner):
                raise Unreadable(f'{owner.__name__}.{name}')
            return vars(owner)[name]
        if isinstance(owner, enum.Enum) and name in ('value', 'name'):
            return owner._value_ if name == 'value' else owner._name_
        if not isinstance(owner, type) and not isinstance(type(owner).__getattribute__, types.WrapperDescriptorType):
            raise Unreadable(f"attributes of '{type(owner).__name__}' are computed")
        found = inspect.getattr_static(owner, name, MISSING)
        if found is MISSING:
            raise Unreadable(f"'{type(owner).__name__}' has no fixed '{name}'")
        if isinstance(found, property):
            if isinstance(owner, type) or found.fget is None:
                raise Unreadable(f'property {name}')
            return self.call(found.fget, [owner], {})
        in_instance = not isinstance(owner, type) and name in getattr(owner, '__dict__', {})
        if in_instance or isinstance(found, (types.MemberDescriptorType,)):
            return getattr(owner, name) if not in_instance else owner.__dict__[name]
        if isinstance(found, staticmethod):
            return found.__func__
        if isinstance(found, classmethod):
            return types.MethodType(found.__func__, owner if isinstance(owner, type) else type(owner))
        if isinstance(found, types.FunctionType):
            return found if isinstance(owner, type) else types.MethodType(found, owner)
        if isinstance(owner, enum.EnumMeta) and isinstance(found, owner):
            return found
        if isinstance(owner, enum.EnumMeta) and name in owner.__members__:
            return owner.__members__[name]
        if isinstance(owner, tuple) and type(found).__name__ == '_tuplegetter':
            return getattr(owner, name)
        if hasattr(type(found), '__get__'):
            raise Unreadable(f"'{name}' is computed")
        return found
