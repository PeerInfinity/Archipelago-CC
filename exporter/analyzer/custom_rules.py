"""
The body of a rule type that a game defines itself, read from the game's own class.

A Rule Builder rule class keeps its logic in ``Resolved._evaluate(self, state)``. This module
rewrites that method (and the methods it calls on itself) into plain functions of the rule's
fields, which the analyzer can read like any other rule helper:

- ``self.count`` becomes the parameter ``count``;
- ``self.total(state)`` becomes a call of a second exported function;
- a module constant, enum member or table becomes its value;
- ``for rule in self.children: if rule(state)`` reads the child's answer, since the page
  evaluates the child rules before it calls the body.

Whatever has no certain equivalent raises Unreadable. The rule is then exported without a body,
and the page keeps it closed. A partly read body must never be exported: it could open a place early.
"""

import ast
import builtins
import dataclasses
import enum
import inspect
import math
import textwrap
import types
from typing import Any, Callable, Dict, FrozenSet, List, Optional, Set, Tuple

# Fields every resolved rule has for bookkeeping
INFRA_FIELDS = frozenset({'player', 'caching_enabled'})
# A name nothing binds: the page finds no value for it, so the answer stays undetermined
UNDETERMINED = '__undetermined__'
# Names the analyzer gives a meaning of their own
RESERVED = frozenset({'state', 'player', 'world', 'self', 'cls', 'logic', 'options', 'location'})
# The page stops a loop after this many rounds
MAX_ITEMS = 1000
_MAX_METHOD_DEPTH = 20


class Unreadable(Exception):
    """The rule's code has no certain equivalent."""


# The built-in functions the page also has
PAGE_FUNCTIONS = frozenset({'any', 'all', 'len', 'min', 'max', 'sum', 'int', 'bool', 'range'})
# Built-in functions whose answer depends on nothing but their arguments
_PURE_FUNCTIONS = PAGE_FUNCTIONS | {'abs', 'str', 'float', 'list', 'tuple', 'set', 'sorted', 'reversed',
                                    'enumerate', 'zip'}
_DICT_READS = frozenset({'items', 'keys', 'values', 'get'})


class _StateRead(BaseException):
    """The rule looked at the state."""


def _stand_in_state(uses: List[str]) -> Any:
    """An object in the place of the state. Any use of it is noted in ``uses``, then refused."""
    def refuse(name: str) -> Callable[..., Any]:
        def method(self: Any, *args: Any, **kwargs: Any) -> Any:
            uses.append(name)
            raise _StateRead(name)
        return method

    names = ('getattribute setattr delattr bool len iter next contains getitem setitem delitem call eq ne lt le gt '
             'ge hash str repr format bytes int float index enter exit dir').split()
    return type('StandInState', (), {f'__{n}__': refuse(n) for n in names})()


def _is_data(value: Any, depth: int = 0) -> bool:
    """
    Fixed data: numbers, text, enum members, and containers, records and functions (never called) in them.
    A world, a state or any other object is not.
    """
    if value is None or isinstance(value, (bool, int, float, str, enum.Enum, types.FunctionType)):
        return True
    if depth > 5:
        return False
    if isinstance(value, dict):
        return all(_is_data(k, depth + 1) and _is_data(v, depth + 1) for k, v in value.items())
    if isinstance(value, (tuple, list, set, frozenset)):
        return all(_is_data(v, depth + 1) for v in value)
    if dataclasses.is_dataclass(value) and not isinstance(value, type) and not is_rule(value):
        return all(_is_data(getattr(value, f.name), depth + 1) for f in dataclasses.fields(value))
    return False


def _reads_only_fixed_data(rule: Any, func: types.FunctionType) -> bool:
    """True when all ``func`` can read, besides the state, is the rule's own plain fields and fixed tables."""
    try:
        for f in dataclasses.fields(rule):
            plain_value(getattr(rule, f.name))
        tree = _method_tree(func)
    except (Unreadable, TypeError):
        return False
    code = func.__code__
    if func.__closure__ or hasattr(func, '__wrapped__') or code.co_argcount != 2:
        return False
    self_name, state_name = code.co_varnames[:2]
    fields = {f.name for f in dataclasses.fields(rule)}
    own = _bound_names(tree) | {state_name}
    for node in ast.walk(tree):
        if isinstance(node, (ast.Global, ast.Nonlocal, ast.Import, ast.ImportFrom, ast.Lambda)):
            return False
        if isinstance(node, ast.Call):
            root: ast.AST = node.func
            while isinstance(root, (ast.Attribute, ast.Subscript, ast.Call)):
                root = root.func if isinstance(root, ast.Call) else root.value
            on_state = isinstance(root, ast.Name) and root.id == state_name
            pure = isinstance(node.func, ast.Name) and node.func.id in _PURE_FUNCTIONS - set(func.__globals__)
            reads = isinstance(node.func, ast.Attribute) and node.func.attr in _DICT_READS
            if not (on_state or pure or reads):
                return False
    body = [n for s in tree.body for n in ast.walk(s)]
    on_self = [n.value for n in body if isinstance(n, ast.Attribute) and n.attr in fields
               and isinstance(n.value, ast.Name) and n.value.id == self_name]
    for node in body:
        if not isinstance(node, ast.Name) or not isinstance(node.ctx, ast.Load) or node.id in own:
            continue
        if node.id == self_name:
            if node not in on_self:
                return False
        elif node.id in func.__globals__:
            value = func.__globals__[node.id]
            if not (_is_data(value) or isinstance(value, type) and issubclass(value, (enum.Enum, BaseException))):
                return False
        elif not hasattr(builtins, node.id):
            return False
    return True


def fixed_answer(rule: Any) -> Optional[bool]:
    """
    The answer of a rule whose fields decide it, else None.

    The game's own method is asked twice with a stand-in for the state. The answer counts only when
    the state was never touched (also not inside a try of the game's own), both answers are the same
    True or False, and the method can read nothing that could change later.
    """
    func = inspect.getattr_static(type(rule), '_evaluate', None)
    if not isinstance(func, types.FunctionType) or not _reads_only_fixed_data(rule, func):
        return None
    answers = []
    for _ in range(2):
        uses: List[str] = []
        try:
            answers.append(func(rule, _stand_in_state(uses)))
        except (_StateRead, Exception):
            return None
        if uses:
            return None
    if not all(isinstance(a, bool) for a in answers) or answers[0] != answers[1]:
        return None
    return answers[0]


def is_rule(value: Any) -> bool:
    """A resolved rule, of this fork's Rule Builder or of upstream's (which has no to_dict)."""
    return (hasattr(value, '_evaluate') and dataclasses.is_dataclass(value) and not isinstance(value, type)
            and isinstance(getattr(type(value), 'rule_name', None), str))


def is_rule_list(value: Any) -> bool:
    return isinstance(value, (tuple, list)) and bool(value) and all(map(is_rule, value))


def plain_value(value: Any) -> Any:
    """``value`` as JSON data that compares the same on the page, else Unreadable."""
    if isinstance(value, enum.Enum):
        # Only a str/int enum member equals its value in Python
        if not isinstance(value, (str, int, float)):
            raise Unreadable(f'enum {type(value).__name__}')
        return plain_value(value.value)
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float) and math.isfinite(value):
        return value
    if isinstance(value, (tuple, list)):
        return [plain_value(v) for v in value]
    if isinstance(value, (set, frozenset)):
        return sorted((plain_value(v) for v in value), key=lambda v: (type(v).__name__, str(v)))
    raise Unreadable(f'value of type {type(value).__name__}')


def _literal(value: Any) -> ast.expr:
    data = plain_value(value)
    if isinstance(data, list) and len(data) > MAX_ITEMS:
        raise Unreadable(f'a table of {len(data)} entries')

    def node(v: Any) -> ast.expr:
        return ast.List([node(x) for x in v], ast.Load()) if isinstance(v, list) else ast.Constant(v)
    return node(data)


def _method_tree(func: types.FunctionType) -> ast.FunctionDef:
    try:
        body = ast.parse(textwrap.dedent(inspect.getsource(func))).body
    except (OSError, TypeError, SyntaxError) as e:
        raise Unreadable(f'no source for {func.__qualname__}') from e
    if len(body) != 1 or not isinstance(body[0], ast.FunctionDef):
        raise Unreadable(f'{func.__qualname__} is not a plain function')
    return body[0]


def _bound_names(tree: ast.AST) -> Set[str]:
    return {n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and not isinstance(n.ctx, ast.Load)}


def _ends(body: List[ast.stmt]) -> bool:
    """True when running ``body`` never continues after it."""
    last = body[-1] if body else None
    if isinstance(last, ast.If):
        return bool(last.orelse) and _ends(last.body) and _ends(last.orelse)
    return isinstance(last, (ast.Return, ast.Raise, ast.Continue, ast.Break))


class CustomRuleReader:
    """Turns one resolved rule class into ``{exported name: (params, function node, globals)}``."""

    def __init__(self, resolved: type, export_name: str, rule_fields: FrozenSet[str]):
        self.resolved = resolved
        self.name = export_name
        self.rule_fields = rule_fields
        try:
            self.fields = [f for f in dataclasses.fields(resolved) if f.name not in INFRA_FIELDS]
        except TypeError as e:
            raise Unreadable('not a dataclass') from e
        self.field_names = [f.name for f in self.fields]
        if RESERVED & set(self.field_names):
            raise Unreadable('a field has a reserved name')
        self.functions: Dict[str, Tuple[List[str], ast.FunctionDef, Dict[str, Any]]] = {}
        self.signatures: Dict[str, Any] = {}
        # Fields that say how long a loop is
        self.range_fields: Set[str] = set()

    def read(self) -> Dict[str, Tuple[List[str], ast.FunctionDef, Dict[str, Any]]]:
        func = inspect.getattr_static(self.resolved, '_evaluate', None)
        if not isinstance(func, types.FunctionType):
            raise Unreadable('no _evaluate of its own')
        if func.__code__.co_argcount != 2:
            raise Unreadable('unexpected _evaluate signature')
        self._function(self.name, func, {func.__code__.co_varnames[1]: 'state'}, [], 0)
        return self.functions

    def _function(self, export_name: str, func: types.FunctionType, special: Dict[str, str],
                  own_params: List[str], depth: int) -> None:
        if depth > _MAX_METHOD_DEPTH:
            raise Unreadable('methods nested too deep')
        if hasattr(func, '__wrapped__') or func.__closure__ or func.__code__.co_flags & (
                inspect.CO_VARARGS | inspect.CO_VARKEYWORDS | inspect.CO_GENERATOR | inspect.CO_COROUTINE):
            raise Unreadable(f'{func.__qualname__} is not a plain function')
        tree = _method_tree(func)
        if [d for d in tree.decorator_list if getattr(d, 'id', getattr(d, 'attr', None)) != 'override']:
            raise Unreadable(f'{func.__qualname__} is decorated')
        params = self.field_names + own_params
        self.functions[export_name] = (params, tree, {})  # placeholder: a recursive method is refused below
        body = _Rewriter(self, func, tree, special, own_params, depth).statements()
        source = '\n'.join(ast.unparse(s) for s in body)
        node = ast.parse(f"def _rule({', '.join(['state', 'player'] + params)}):\n"
                         + textwrap.indent(source, '    ')).body[0]
        assert isinstance(node, ast.FunctionDef)
        self.functions[export_name] = (params, node, func.__globals__)


class _Rewriter(ast.NodeTransformer):
    def __init__(self, reader: CustomRuleReader, func: types.FunctionType, tree: ast.FunctionDef,
                 special: Dict[str, str], own_params: List[str], depth: int):
        self.reader, self.func, self.tree, self.depth = reader, func, tree, depth
        self.self_name = func.__code__.co_varnames[0]
        self.special = special  # this function's name -> 'state' | 'player'
        assigned = _bound_names(tree)
        if assigned & ({self.self_name} | set(special)):
            raise Unreadable('self or state is reassigned')
        self.locals = assigned | set(own_params)
        clash = self.locals & (set(reader.field_names) | RESERVED)
        if clash & set(own_params):
            raise Unreadable('a parameter has the name of a field')
        self.rename = {name: f'{name}__local' for name in clash}
        self.rule_vars: Set[str] = set()

    # -- statements ---------------------------------------------------------------------------
    def statements(self) -> List[ast.stmt]:
        body = self.tree.body
        if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant):
            body = body[1:]
        falls_off = not _ends(body)
        result = self._block(body)
        if falls_off:
            # Python answers None here. For the rule itself that is False
            result.append(ast.Return(ast.Constant(False)) if self.depth == 0 else self._unknown())
        if any(isinstance(n, ast.If) and (len(n.body) > 1 or len(n.orelse) > 1)
               for s in result for n in ast.walk(s)):
            # Makes the analyzer read every statement instead of the first of each branch
            result.insert(0, ast.Assign([ast.Name('_', ast.Store())], ast.Constant(None)))
        return [ast.fix_missing_locations(s) for s in result]

    @staticmethod
    def _unknown() -> ast.stmt:
        return ast.Return(ast.Name(UNDETERMINED, ast.Load()))

    def _block(self, body: List[ast.stmt]) -> List[ast.stmt]:
        return [new for s in body for new in self._statement(s)]

    def _statement(self, s: ast.stmt) -> List[ast.stmt]:
        if isinstance(s, (ast.Pass, ast.Break, ast.Continue)):
            return [s]
        if isinstance(s, ast.Raise):
            return [self._unknown()]
        if isinstance(s, ast.Return):
            return [ast.Return(self.visit(s.value) if s.value else ast.Constant(None))]
        if isinstance(s, ast.If):
            return [ast.If(self.visit(s.test), self._block(s.body), self._block(s.orelse))]
        if isinstance(s, ast.AnnAssign):
            if s.value is None:
                return []
            s = ast.Assign([s.target], s.value)
        if isinstance(s, ast.AugAssign) and isinstance(s.target, ast.Name):
            # The page's own `x += y` treats an unknown x as 0
            s = ast.Assign([s.target], ast.BinOp(ast.Name(s.target.id, ast.Load()), s.op, s.value))
        if isinstance(s, ast.Assign) and len(s.targets) == 1:
            return [ast.Assign([self._target(s.targets[0])], self.visit(s.value))]
        if isinstance(s, ast.For) and not s.orelse:
            iterable = self._iterable(s.iter, s.target)
            return [ast.For(self._target(s.target), iterable, self._block(s.body), [])]
        raise Unreadable(f'{type(s).__name__} statement')

    def _target(self, t: ast.expr) -> ast.expr:
        if isinstance(t, ast.Name):
            return ast.Name(self.rename.get(t.id, t.id), ast.Store())
        if isinstance(t, ast.Tuple) and all(isinstance(e, ast.Name) for e in t.elts):
            return ast.Tuple([self._target(e) for e in t.elts], ast.Store())
        raise Unreadable('assignment to something other than a name')

    # -- rules held in fields -----------------------------------------------------------------
    def _field(self, node: ast.AST) -> Any:
        """``name`` for ``self.name``, else None."""
        if (isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name)
                and node.value.id == self.self_name):
            return node.attr
        return None

    def _iterable(self, it: ast.expr, target: ast.expr) -> ast.expr:
        """The iterable of a loop. Looping over a field of rules makes the loop variable a rule."""
        field = self._field(it)
        if field in self.reader.rule_fields:
            if not isinstance(target, ast.Name) or self._stores(target.id) != 1:
                raise Unreadable('a loop over rules with an unusual variable')
            self.rule_vars.add(target.id)
            return ast.Name(field, ast.Load())
        return self._table(it) or self.visit(it)

    def _stores(self, name: str) -> int:
        return sum(isinstance(n, ast.Name) and n.id == name and isinstance(n.ctx, ast.Store)
                   for n in ast.walk(self.tree))

    def _table(self, node: ast.expr) -> Optional[ast.expr]:
        """A constant dict that is looped over or searched, as a list."""
        method = None
        if (isinstance(node, ast.Call) and not node.args and not node.keywords
                and isinstance(node.func, ast.Attribute) and node.func.attr in ('items', 'keys', 'values')):
            method, node = node.func.attr, node.func.value
        found, value = self._constant(node)
        if not found or not isinstance(value, dict):
            return None
        return _literal(list(getattr(value, method or 'keys')()))

    def visit_comprehension(self, node: ast.comprehension) -> ast.comprehension:
        raise AssertionError('handled by _comprehension')

    def _comprehension(self, node: Any) -> Any:
        if len(node.generators) != 1 or node.generators[0].is_async:
            raise Unreadable('nested comprehension')
        gen = node.generators[0]
        iterable = self._iterable(gen.iter, gen.target)
        new = ast.comprehension(self._target(gen.target), iterable, [self.visit(i) for i in gen.ifs], 0)
        return type(node)(self.visit(node.elt), [new])

    visit_GeneratorExp = visit_ListComp = visit_SetComp = _comprehension

    # -- expressions --------------------------------------------------------------------------
    def _is_state(self, node: ast.expr) -> bool:
        return isinstance(node, ast.Name) and self.special.get(node.id) == 'state'

    def _is_player(self, node: ast.expr) -> bool:
        return self._field(node) == 'player' or (isinstance(node, ast.Name)
                                                 and self.special.get(node.id) == 'player')

    def visit_Call(self, node: ast.Call) -> ast.expr:
        # A child rule called with the state: the page has already evaluated it
        if len(node.args) == 1 and not node.keywords and self._is_state(node.args[0]):
            if isinstance(node.func, ast.Name) and node.func.id in self.rule_vars:
                return ast.Name(self.rename.get(node.func.id, node.func.id), ast.Load())
            child = self._field(node.func)
            if child in self.reader.rule_fields:
                return ast.Name(child, ast.Load())
        if isinstance(node.func, ast.Name) and node.func.id == 'len' and len(node.args) == 1:
            children = self._field(node.args[0])
            if children in self.reader.rule_fields:
                return ast.Call(node.func, [ast.Name(children, ast.Load())], [])
        method = self._field(node.func)
        if method is not None:
            return self._method_call(method, node)
        if any(kw.arg is None for kw in node.keywords) or any(isinstance(a, ast.Starred) for a in node.args):
            raise Unreadable('unpacked arguments')
        if isinstance(node.func, ast.Name):
            func: ast.expr = self._function_name(node.func)
            if node.func.id == 'range':
                self._check_range(node)
        elif isinstance(node.func, ast.Attribute) and self._on_state(node.func):
            func = ast.Attribute(self.visit(node.func.value), node.func.attr, ast.Load())
        else:
            raise Unreadable('call of something other than a function or a method of the state')
        return ast.Call(func, [self.visit(a) for a in node.args],
                        [ast.keyword(k.arg, self.visit(k.value)) for k in node.keywords])

    def _function_name(self, node: ast.Name) -> ast.Name:
        if node.id in self.locals or node.id in self.special or node.id in self.reader.field_names:
            raise Unreadable(f"call of '{node.id}'")
        value = self.func.__globals__.get(node.id)
        if not isinstance(value, types.FunctionType) and (value is not None or node.id not in PAGE_FUNCTIONS):
            raise Unreadable(f"call of '{node.id}'")
        return node

    def _on_state(self, node: ast.expr) -> bool:
        while isinstance(node, (ast.Attribute, ast.Subscript, ast.Call)):
            node = node.func if isinstance(node, ast.Call) else node.value
        return self._is_state(node)

    def _check_range(self, node: ast.Call) -> None:
        """The page cuts a long loop short, so its length must be known: numbers, or fields checked per rule."""
        for arg in node.args:
            if isinstance(arg, ast.Constant) and isinstance(arg.value, int) and abs(arg.value) <= MAX_ITEMS:
                continue
            field = self._field(arg)
            if field is None or field not in self.reader.field_names:
                raise Unreadable('a range of unknown length')
            self.reader.range_fields.add(field)

    def _method_call(self, method: str, node: ast.Call) -> ast.expr:
        reader = self.reader
        func = inspect.getattr_static(reader.resolved, method, None)
        if method in reader.field_names or not isinstance(func, types.FunctionType):
            raise Unreadable(f"call of 'self.{method}'")
        try:
            bound = inspect.signature(func).bind(None, *node.args, **{k.arg: k.value for k in node.keywords})
        except TypeError as e:
            raise Unreadable(f"arguments of 'self.{method}'") from e
        special: Dict[str, str] = {}
        own: List[str] = []
        values: List[ast.expr] = []
        for name in list(inspect.signature(func).parameters)[1:]:
            arg = bound.arguments.get(name)
            if arg is None:
                values.append(_literal(inspect.signature(func).parameters[name].default))
                own.append(name)
            elif self._is_state(arg):
                special[name] = 'state'
            elif self._is_player(arg):
                special[name] = 'player'
            else:
                values.append(self.visit(arg))
                own.append(name)
        export_name = f'{reader.name}__{method}'
        known = reader.functions.get(export_name)
        key = (tuple(sorted(special.items())), tuple(own))
        if known is None:
            reader.signatures[export_name] = key
            reader._function(export_name, func, special, own, self.depth + 1)
        elif reader.signatures.get(export_name) != key or not known[2]:
            raise Unreadable(f"'self.{method}' calls itself, or is called in two ways")
        return ast.Call(ast.Name(export_name, ast.Load()),
                        [ast.Name(n, ast.Load()) for n in ['state', 'player'] + reader.field_names] + values, [])

    def _constant(self, node: ast.AST) -> Tuple[bool, Any]:
        """The fixed value of a module name, or of an attribute of a module, class or enum member."""
        if isinstance(node, ast.Name):
            if (node.id in self.locals or node.id in self.special or node.id == self.self_name
                    or node.id not in self.func.__globals__):
                return False, None
            return True, self.func.__globals__[node.id]
        if isinstance(node, ast.Attribute):
            found, owner = self._constant(node.value)
            if found and isinstance(owner, (types.ModuleType, type, enum.Enum)) and hasattr(owner, node.attr):
                return True, getattr(owner, node.attr)
        return False, None

    def visit_Attribute(self, node: ast.Attribute) -> ast.expr:
        field = self._field(node)
        if field is not None:
            if field == 'player':
                return ast.Name('player', ast.Load())
            if field in self.reader.rule_fields:
                raise Unreadable(f"'self.{field}' used as a value")
            if field in self.reader.field_names:
                return ast.Name(field, ast.Load())
            value = inspect.getattr_static(self.reader.resolved, field, UNDETERMINED)
            if value is UNDETERMINED or field in INFRA_FIELDS:
                raise Unreadable(f"'self.{field}'")
            return _literal(value)
        found, value = self._constant(node)
        if found:
            return _literal(value)
        return ast.Attribute(self.visit(node.value), node.attr, ast.Load())

    def visit_Name(self, node: ast.Name) -> ast.expr:
        if node.id in self.special:
            return ast.Name(self.special[node.id], ast.Load())
        if node.id in self.rule_vars or node.id == self.self_name:
            raise Unreadable(f"'{node.id}' used as a value")
        if node.id in self.locals:
            return ast.Name(self.rename.get(node.id, node.id), ast.Load())
        found, value = self._constant(node)
        if found:
            return _literal(value)
        raise Unreadable(f"unknown name '{node.id}'")

    def visit_Compare(self, node: ast.Compare) -> ast.expr:
        right = [(self._table(c) if isinstance(op, (ast.In, ast.NotIn)) else None) or self.visit(c)
                 for op, c in zip(node.ops, node.comparators)]
        return ast.Compare(self.visit(node.left), node.ops, right)

    def generic_visit(self, node: ast.AST) -> ast.AST:
        if isinstance(node, (ast.operator, ast.unaryop, ast.boolop, ast.cmpop, ast.expr_context,
                             ast.Constant, ast.BinOp, ast.BoolOp, ast.UnaryOp, ast.IfExp, ast.Subscript,
                             ast.List, ast.Tuple, ast.Set)):
            return super().generic_visit(node)
        raise Unreadable(f'{type(node).__name__} expression')


def check_body(body: Any, params: List[str]) -> None:
    """
    Refuse an analyzed body that lost something on the way.

    The analyzer answers None for what it can't read, and leaves a free name where it can't
    resolve one. The page reads a missing else branch as True.
    """
    bound = set(params) | {'state', 'player', UNDETERMINED}

    def collect(node: Any) -> None:
        for n in node.values() if isinstance(node, dict) else node:
            if isinstance(n, (dict, list)):
                collect(n)
        if isinstance(node, dict):
            if node.get('type') in ('assign', 'for_iter', 'for_range', 'tuple_assign', 'comprehension_details'):
                for key in ('name', 'var', 'target'):
                    if isinstance(node.get(key), str):
                        bound.add(node[key])
                    elif isinstance(node.get(key), dict):
                        targets(node[key])
                for key in ('vars', 'targets'):
                    bound.update(v for v in node.get(key) or () if isinstance(v, str))

    def targets(node: Any) -> None:
        if isinstance(node, dict):
            if node.get('type') == 'name':
                bound.add(node['name'])
            for v in node.values():
                targets(v)
        elif isinstance(node, list):
            for v in node:
                targets(v)

    def check(node: Any) -> None:
        if isinstance(node, list):
            for n in node:
                check(n)
        elif isinstance(node, dict):
            kind = node.get('type')
            if kind == 'constant':
                return
            if kind == 'error':
                raise Unreadable('the analyzer failed')
            if kind == 'name' and node.get('name') not in bound:
                raise Unreadable(f"unresolved name '{node.get('name')}'")
            for value in node.values():
                if value is None:
                    raise Unreadable(f'a part of a {kind} was not read')
                check(value)

    if not isinstance(body, dict):
        raise Unreadable('the analyzer returned no rule')
    collect(body)
    check(body)
