"""What a call, a name or an attribute in a rule stands for."""

import ast
import builtins
import enum
import functools
import inspect
import types
from typing import Any, Dict, List, Optional, Set, Tuple

from ..custom_rules import Unreadable
from .named import NamedFunctions
from .plain import CONTAINERS, KEYS, NATIVE, PLAIN_METHODS, core_behaviour, is_option, is_plain, plain
from .source import assigned_names, function_node
from .values import (
    Cond, Counted, MISSING, Num, POISON, Poison, STATE, State, Sym, TooLarge, add, answer_like, both, choose,
    compare, either, has, has_from_list_unique, method_node, simple, to_num)

MAX_DEPTH = 60
_signature = functools.lru_cache(maxsize=None)(inspect.signature)


class Closure:
    """A function made while walking."""

    def __init__(self, node: Any, frame: 'Frame', defaults: List[Any], kw_defaults: Dict[str, Any]):
        self.node, self.frame, self.defaults, self.kw_defaults = node, frame, defaults, kw_defaults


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


class CallReader:
    """Calls, names and attributes. The subclass walks the statements and expressions."""

    def __init__(self, player: int, named: Optional[NamedFunctions] = None):
        self.player = player
        self.named = named  # None: every function is written out
        self.refused_calls: Dict[Any, Tuple[Any, str]] = {}
        # What functions of only the state answer, or why they can't be read. Rules share such functions
        self.answers: Dict[int, Tuple[Any, Any]] = {}
        self.refused: Dict[int, Tuple[Any, str]] = {}
        self.start()

    def start(self) -> None:
        """Begin a new rule."""
        self.steps = 0
        self.depth = 0
        # The state-dependent branches we are inside of, each with a number of its own
        self.branches: List[int] = [0]
        self.entered = 0
        # Collections made while walking, with the branch they were made in. Only there may they be changed
        self.owned: Dict[int, Tuple[Any, int]] = {}

    def eval(self, node: ast.expr, frame: Frame) -> Any:
        raise NotImplementedError

    def block(self, body: List[ast.stmt], frame: Frame) -> None:
        raise NotImplementedError

    # -- answers ------------------------------------------------------------------------------
    def truth(self, value: Any) -> Any:
        if isinstance(value, Cond):
            return Cond(value.node, value.size)
        if isinstance(value, Num):
            return compare(value, '!=', 0)
        if isinstance(value, (types.FunctionType, types.MethodType, Closure, StateMethod)):
            return True
        if value is POISON or value is STATE:
            raise Unreadable('truth of an unknown value')
        if type(value) in CONTAINERS or type(value) is dict:
            return bool(value)
        return bool(plain(value, 'truth'))

    # -- calls --------------------------------------------------------------------------------
    def call(self, func: Any, args: List[Any], kwargs: Dict[str, Any]) -> Any:
        if isinstance(func, StateMethod):
            return self.state_call(func.name, args, kwargs)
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
        if not isinstance(func, types.FunctionType) or func.__module__ != 'BaseClasses':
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
            return has(self.text(given['item']), count)
        if name == 'count':
            item = self.text(given['item'])
            return Num(0, [(1, Counted(method_node('count', item), 1, item))])
        if name in ('has_all_counts', 'has_any_count'):
            table = plain(given['item_counts'], 'counts')
            checks = [has(self.text(k), v.value if is_option(v) else v) for k, v in table.items()]
            return both(*checks) if name == 'has_all_counts' else either(*checks)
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
            total = simple(add(Num(0, []), Num(0, [(1, Counted(method_node('count', i), 1, i)) for i in items])))
            if name == 'count_from_list':
                return total
            if name == 'has_from_list':
                return True if count <= 0 else compare(total, '>=', count)
        raise Unreadable(f'state.{name}')

    @staticmethod
    def text(value: Any) -> str:
        if type(value) is str:
            return value
        if isinstance(value, str) and isinstance(value, enum.Enum) and core_behaviour(value):
            return value.value
        raise Unreadable('a name that is not fixed text')

    def items(self, value: Any) -> List[Any]:
        """The elements of a fixed collection, in order."""
        if type(value) in (set, frozenset):
            if all(type(v) is int for v in value):
                return list(value)
            return sorted(plain(value, 'iteration'), key=lambda v: (type(v).__name__, str(v)))
        if type(value) in (list, tuple, range, str, dict, KEYS):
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
        if getattr(builtins, name, None) is func and not kwargs:
            if name in ('any', 'all', 'sum', 'min', 'max', 'list', 'tuple', 'set', 'frozenset', 'enumerate', 'zip',
                        'reversed', 'dict'):
                return self.collection(name, args)
            if name == 'bool' and len(args) == 1:
                return self.truth(args[0])
            if name == 'int' and len(args) == 1 and isinstance(args[0], Sym):
                return simple(to_num(args[0]))
            if name == 'len' and len(args) == 1 and type(args[0]) in CONTAINERS + (dict,):
                return len(args[0])
            if name == 'callable' and len(args) == 1 and not isinstance(args[0], Sym):
                return isinstance(args[0], (Closure, StateMethod)) or callable(args[0])
            if name == 'isinstance' and len(args) == 2 and not isinstance(args[0], (Sym, State, Poison, Closure)) \
                    and type(args[1]) is type:
                return isinstance(*args)
            if name in NATIVE:
                for a in args:
                    plain(a, name)
                result = func(*args)
                return self.own(result) if isinstance(result, list) else result
        owner = getattr(func, '__self__', None)
        if isinstance(func, types.BuiltinMethodType) and owner is not None:
            kind = type(owner)
            if name in ('append', 'extend') and kind is list and len(args) == 1 and not kwargs:
                self.change(owner)
                if name == 'append':
                    owner.append(args[0])
                else:
                    owner.extend(self.items(args[0]))
                return None
            if name == 'add' and kind is set and len(args) == 1 and not kwargs:
                self.change(owner)
                owner.add(plain(args[0], 'a set'))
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
            values = self.items(args[0]) if args else []
            if name in ('set', 'frozenset'):
                plain(values, name)
            if name == 'dict' and args and type(args[0]) is dict:
                return self.own(dict(args[0]))
            return self.own({'list': list, 'tuple': tuple, 'set': set, 'frozenset': frozenset, 'dict': dict}[name](
                values))
        if name in ('min', 'max'):
            values = args if len(args) > 1 else self.items(args[0])
            if any(isinstance(v, Sym) for v in values):
                raise Unreadable(name)
            return min(plain(values, name)) if name == 'min' else max(plain(values, name))
        lists = [self.items(a) for a in args]
        if name == 'zip':
            return self.own(list(zip(*lists)))
        if name == 'enumerate' and len(args) == 1:
            return self.own(list(enumerate(lists[0])))
        if name == 'reversed' and type(args[0]) in (list, tuple, range):
            return self.own(lists[0][::-1])
        if len(args) != 1:
            raise Unreadable(name)
        if name == 'any':
            return either(*[self.truth(v) for v in lists[0]])
        if name == 'all':
            return both(*[self.truth(v) for v in lists[0]])
        if name == 'sum':
            total = Num(0, [])
            for v in lists[0]:
                total = add(total, to_num(v))
            return simple(total)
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
            return StateMethod(name)
        if isinstance(owner, (Sym, Closure, StateMethod, Poison)):
            raise Unreadable(f".{name} of a value that depends on the state")
        if type(owner) in PLAIN_METHODS:
            return getattr(owner, name)
        if isinstance(owner, types.ModuleType):
            if name not in vars(owner):
                raise Unreadable(f'{owner.__name__}.{name}')
            return vars(owner)[name]
        if isinstance(owner, enum.Enum) and name in ('value', 'name'):
            return owner._value_ if name == 'value' else owner._name_
        if not isinstance(owner, type) and type(owner).__getattribute__ is not object.__getattribute__:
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
        if hasattr(type(found), '__get__'):
            raise Unreadable(f"'{name}' is computed")
        return found
