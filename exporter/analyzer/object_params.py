"""
Recognise the player's own world object and options object by identity.

A rule helper may take the world (or its options) under any parameter name:

    this_world = my_world.options
    set_rule(loc, lambda state: can_enter(state, player, this_world, my_world))

Such an argument has no JSON form. Like an argument named `world`, it is dropped
from the exported call; the exported body reads the object's attributes as this
player's values instead (the helpers block is per player).
"""

import ast
import dis
import inspect
import types
from typing import Any, Callable, Dict, Optional, Tuple

# closure_vars key: {parameter name: object} for the parameters of the function under
# analysis that hold the player's own world or options object. Set only when there is
# one, so every other analysis sees no new key.
OBJECT_PARAMS_KEY = '__object_params__'

# closure_vars key: (function, parameter name, object) for an exported method body, whose `self`
# or `cls` parameter is not bound by a call.
RECEIVER_KEY = '__receiver__'

# Objects whose methods are rule helpers when called by these names.
RECEIVER_NAMES = ('self', 'cls', 'logic')

# Names the analyzer already handles by name; their behaviour is not changed here.
NAMED_OBJECTS = ('world', 'self')


def is_player_object(value: Any, world: Any) -> bool:
    """True when ``value`` is this player's world or its options, by identity.

    Another player's world, the multiworld and look-alikes are not."""
    if value is None or world is None:
        return False
    return value is world or value is getattr(world, 'options', None)


def _own_code(func: Any) -> Optional[types.CodeType]:
    return getattr(getattr(func, '__func__', func), '__code__', None)


def positional_params(func: Any) -> Tuple[str, ...]:
    """The names a call's positional arguments fill (a bound method's ``self`` is already filled)."""
    code = _own_code(func)
    if code is None:
        return ()
    names = code.co_varnames[:code.co_argcount]
    return names[1:] if isinstance(func, types.MethodType) else names


def rebinds(func: Any, name: str) -> bool:
    """True when the function's own code assigns or deletes ``name``, so its value is not fixed."""
    code = _own_code(func)
    if code is None:
        return True
    return any(i.opname.startswith(('STORE_', 'DELETE_')) and _touches(i.argval, name)
               for i in dis.get_instructions(code))


def _touches(argval: Any, name: str) -> bool:
    # Python 3.13 fuses two local stores/loads into one instruction with a tuple argument.
    return argval == name or (isinstance(argval, tuple) and name in argval)


def resolve_player_object(name: str, func: Optional[Callable], closure_vars: Dict[str, Any], world: Any) -> Any:
    """
    The player's world or options object that ``name`` holds inside ``func``, else None.

    closure_vars is merged down the call chain, so a callee also sees its callers'
    names. A name that is the callee's own parameter or local therefore counts only
    through its own binding, never through a caller's variable of the same name.
    """
    if name in NAMED_OBJECTS:
        return None
    bound = closure_vars.get(OBJECT_PARAMS_KEY) or {}
    code = _own_code(func)
    if code is None:
        value = closure_vars.get(name)
    elif name in code.co_varnames[:code.co_argcount + code.co_kwonlyargcount]:
        if rebinds(func, name):
            return None
        value = bound.get(name)
        if value is None:
            value = _default_value(func, name)
    elif name in code.co_varnames or name in code.co_cellvars:
        return None
    elif name in code.co_freevars and getattr(func, '__closure__', None):
        try:
            value = func.__closure__[code.co_freevars.index(name)].cell_contents
        except ValueError:
            return None
    else:
        value = closure_vars.get(name, getattr(func, '__globals__', {}).get(name))
    return value if is_player_object(value, world) else None


def _default_value(func: Any, name: str) -> Any:
    """The default of parameter ``name`` (``lambda state, w=my_world: ...``), else None."""
    code = _own_code(func)
    names, defaults = code.co_varnames[:code.co_argcount], getattr(func, '__defaults__', None) or ()
    if name in names[len(names) - len(defaults):]:
        return defaults[names.index(name) - (len(names) - len(defaults))]
    return (getattr(func, '__kwdefaults__', None) or {}).get(name)


def own_function(func: Any, world: Any) -> Optional[types.FunctionType]:
    """
    The plain function behind ``func`` when its source is the whole rule: written in the
    world's own package, at module or class level, and not wrapped by a decorator.
    """
    plain = getattr(func, '__func__', func)
    if not isinstance(plain, types.FunctionType) or world is None or hasattr(plain, '__wrapped__'):
        return None
    if '<locals>' in plain.__qualname__ or plain.__name__ == '<lambda>':
        return None
    package = '.'.join(type(world).__module__.split('.')[:2])
    return plain if f'{plain.__module__}.'.startswith(f'{package}.') else None


def resolve_method(obj_name: Optional[str], method_name: str, func: Optional[Callable],
                   closure_vars: Dict[str, Any], world: Any) -> Any:
    """
    The method that ``obj_name.method_name(...)`` calls inside ``func``, bound to its object, else None.

    Only `self`, `cls` and `logic` are followed, through the binding Python itself would use.
    """
    if obj_name not in RECEIVER_NAMES:
        return None
    receiver = _receiver(obj_name, func, closure_vars)
    if receiver is None or isinstance(receiver, types.ModuleType):
        return None
    is_class = isinstance(receiver, type)
    raw = inspect.getattr_static(receiver if is_class else type(receiver), method_name, None)
    if not isinstance(raw, (types.FunctionType, classmethod, staticmethod)):
        return None
    if is_class and isinstance(raw, types.FunctionType):
        return None
    return getattr(receiver, method_name) if own_function(raw, world) else None


def _receiver(name: str, func: Optional[Callable], closure_vars: Dict[str, Any]) -> Any:
    code = _own_code(func)
    if code is None:
        return None
    if name in code.co_varnames:
        if name not in code.co_varnames[:code.co_argcount + code.co_kwonlyargcount] or rebinds(func, name):
            return None
        if isinstance(func, types.MethodType) and name == code.co_varnames[0]:
            return func.__self__
        bound = closure_vars.get(RECEIVER_KEY)
        if bound and bound[0] is func and bound[1] == name:
            return bound[2]
        return _default_value(func, name)
    if name in code.co_freevars and getattr(func, '__closure__', None):
        try:
            return func.__closure__[code.co_freevars.index(name)].cell_contents
        except ValueError:
            return None
    return None


def arguments_line_up(node: ast.Call, func: Any, args_with_nodes: Any, kwargs_with_nodes: Any,
                      object_params: Any, is_special: Callable[[Any, Any], bool]) -> bool:
    """
    True when the arguments a call drops (state, player, world) are the parameters the exported
    body drops. Otherwise the remaining arguments would reach the wrong parameters.
    """
    if any(kw.arg is None for kw in node.keywords):
        return False
    names = positional_params(func)
    # An unpacked *argument is a single argument in the source
    if len(args_with_nodes) != len(node.args) or len(node.args) > len(names):
        return False
    pairs = [(names[i], arg, result) for i, (arg, result) in enumerate(args_with_nodes)]
    pairs += [(kw.arg, kw.value, result) for kw, result in kwargs_with_nodes]
    return all(name in object_params or is_special(arg, result) == (name in ('state', 'player', 'world', 'self'))
               for name, arg, result in pairs)
