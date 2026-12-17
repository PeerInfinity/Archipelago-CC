"""
Recognise the player's own world object and options object by identity.

A rule helper may take the world (or its options) under any parameter name:

    this_world = my_world.options
    set_rule(loc, lambda state: can_enter(state, player, this_world, my_world))

Such an argument has no JSON form. Like an argument named `world`, it is dropped
from the exported call; the exported body reads the object's attributes as this
player's values instead (the helpers block is per player).
"""

import dis
import types
from typing import Any, Callable, Dict, Optional, Tuple

# closure_vars key: {parameter name: object} for the parameters of the function under
# analysis that hold the player's own world or options object. Set only when there is
# one, so every other analysis sees no new key.
OBJECT_PARAMS_KEY = '__object_params__'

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
