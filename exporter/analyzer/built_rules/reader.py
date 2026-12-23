"""Walking a rule's statements and expressions."""

import ast
import types
from typing import Any, Callable, Dict, List, Optional, Tuple

from ..custom_rules import Unreadable
from .calls import CallReader, Closure, Frame, Made, ProgItems
from .plain import BINARY, COMPARE, CONTAINERS, KEYS, NUMBER_COMPARE, OP_TEXT, is_option, is_plain, plain
from .values import (
    Cond, MISSING, Maybe, Num, POISON, Poison, STATE, Sym, TooLarge, add, answer_like, both, choose, compare,
    constant_node, either, full_node, in_order, is_whole, negate, never_negative, opaque, plus, simple, to_num)

MAX_STEPS = 200_000
WRAPPED = types.WrapperDescriptorType


def known_key(key: Any) -> bool:
    """Whether looking `key` up runs no code of the game: its == and hash are Python's own."""
    if type(key) is tuple:
        return all(known_key(k) for k in key)
    if is_plain(key):
        return True
    return all(isinstance(getattr(type(key), n), WRAPPED) or getattr(type(key), n).__module__ == 'enum'
               for n in ('__eq__', '__hash__') if getattr(type(key), n))


class BuiltRuleReader(CallReader):
    """Reads the rules of one player."""

    def read(self, rule: Any) -> Dict[str, Any]:
        """
        The rule as an AST-format node; Unreadable where it has no certain equivalent.

        Any other exception is what Python would raise for these values, or a value misjudged here.
        """
        self.start()
        try:
            answer = self.truth(self.call(rule, [STATE], {}))
        except RecursionError as e:
            raise TooLarge('nested too deep') from e
        return constant_node(answer) if isinstance(answer, bool) else answer.node

    # -- statements ---------------------------------------------------------------------------
    def block(self, body: List[ast.stmt], frame: Frame) -> None:
        for i, statement in enumerate(body):
            live = negate(either(frame.returned, frame.broke, frame.skipped))
            if live is False:
                return
            if live is not True:
                self.branch(live, frame, lambda rest=body[i:]: self.block(rest, frame), None,
                            frame.broke is False and frame.skipped is False)
                return
            self.statement(statement, frame)

    def enter(self, side: Callable[[], Any], test: Any = None) -> Any:
        self.entered += 1
        self.branches.append(self.entered)
        self.tests.append(test)
        result = side()
        self.branches.pop()
        self.tests.pop()
        return result

    def branch(self, test: Any, frame: Frame, yes: Optional[Callable[[], None]],
               no: Optional[Callable[[], None]], left: bool = False) -> None:
        """
        Walk both sides of a question to the state and join what they leave behind.

        `left`: where the answer is no, the function has returned already, so its variables no longer matter.
        """
        def flags() -> Tuple[Any, Any, Any, Any]:
            return frame.returned, frame.broke, frame.skipped, frame.value
        before, old = dict(frame.env), flags()
        ends = []
        for side, on in ((yes, test), (no, negate(test))):
            frame.env.clear()
            frame.env.update(before)
            frame.returned = frame.broke = frame.skipped = False
            frame.value = MISSING
            if side is not None:
                self.enter(side, on)
            ends.append((dict(frame.env), flags()))
        (env_yes, now_yes), (env_no, now_no) = ends
        # What a side that returned leaves in its variables no longer matters (after break it does)
        gone_yes, gone_no = now_yes[0] is True, now_no[0] is True or left
        frame.env.clear()
        for name in {**env_yes, **env_no}:
            a, b = env_yes.get(name, MISSING), env_no.get(name, MISSING)
            frame.env[name] = b if gone_yes else a if gone_no else choose(test, a, b)
        frame.returned, frame.broke, frame.skipped = (
            either(o, choose(test, a, b)) for o, a, b in zip(old[:3], now_yes[:3], now_no[:3]))
        value = now_no[3] if now_yes[3] is MISSING else now_yes[3] if now_no[3] is MISSING else \
            choose(test, now_yes[3], now_no[3])
        frame.value = old[3] if value is MISSING else value if old[3] is MISSING else choose(old[0], old[3], value)

    def statement(self, s: ast.stmt, frame: Frame) -> None:
        self.steps += 1
        if self.steps > MAX_STEPS:
            raise TooLarge('too many steps')
        if isinstance(s, ast.Pass):
            return
        if isinstance(s, ast.Expr):
            if not isinstance(s.value, ast.Constant):
                self.eval(s.value, frame)
        elif isinstance(s, ast.Return):
            frame.value = self.eval(s.value, frame) if s.value else None
            frame.returned = True
        elif isinstance(s, ast.If):
            test = self.truth(self.eval(s.test, frame))
            if isinstance(test, bool):
                self.block(s.body if test else s.orelse, frame)
            else:
                self.branch(test, frame, lambda: self.block(s.body, frame), lambda: self.block(s.orelse, frame))
        elif isinstance(s, ast.Assign):
            value = self.eval(s.value, frame)
            for target in s.targets:
                self.assign(target, value, frame)
        elif isinstance(s, ast.AnnAssign):
            if s.value is not None:
                self.assign(s.target, self.eval(s.value, frame), frame)
        elif isinstance(s, ast.AugAssign) and isinstance(s.target, ast.Name):
            old, value = self.lookup(s.target.id, frame), self.eval(s.value, frame)
            if isinstance(old, (list, set, dict)):
                if type(old) is not list or not isinstance(s.op, ast.Add):
                    raise Unreadable('a change of a collection')
                self.call(old.extend, [value], {})
            else:
                frame.env[s.target.id] = self.binary(old, s.op, value)
        elif isinstance(s, ast.AugAssign) and isinstance(s.target, (ast.Attribute, ast.Subscript)):
            load = ast.parse(ast.unparse(s.target), mode='eval').body
            self.assign(s.target, self.binary(self.eval(load, frame), s.op, self.eval(s.value, frame)), frame)
        elif isinstance(s, ast.Assert):
            if self.truth(self.eval(s.test, frame)) is not True:
                raise Unreadable('an assert that can fail')
        elif isinstance(s, (ast.Import, ast.ImportFrom)):
            self.bring_in(s, frame)
        elif isinstance(s, ast.For):
            self.loop(s, frame)
        elif isinstance(s, ast.While) and not s.orelse:
            outer = frame.broke, frame.skipped
            frame.broke = frame.skipped = False
            while True:
                test = self.truth(self.eval(s.test, frame))
                if test is False:
                    break
                if test is not True:
                    raise Unreadable('a while loop that depends on the state')
                self.block(s.body, frame)
                frame.skipped = False
                stop = either(frame.returned, frame.broke)
                if stop is True:
                    break
                if stop is not False:
                    raise Unreadable('a while loop that depends on the state')
            frame.broke, frame.skipped = outer
        elif isinstance(s, ast.Break):
            frame.broke = True
        elif isinstance(s, ast.Continue):
            frame.skipped = True
        elif isinstance(s, ast.Match):
            self.match(s, frame)
        elif isinstance(s, ast.FunctionDef) and not s.decorator_list:
            frame.env[s.name] = self.closure(s, frame)
        else:
            raise Unreadable(f'{type(s).__name__} statement')

    def loop(self, s: ast.For, frame: Frame) -> None:
        outer = frame.broke, frame.skipped
        frame.broke = frame.skipped = False

        def one(item: Any) -> Callable[[], None]:
            def step() -> None:
                self.assign(s.target, item, frame)
                self.block(s.body, frame)
            return step
        for item in self.items(self.eval(s.iter, frame), maybe=True):
            live = negate(either(frame.returned, frame.broke))
            left = frame.broke is False and not isinstance(item, Maybe)
            if isinstance(item, Maybe):
                live, item = both(live, item.guard), item.value
                if live is False:
                    continue
            if live is False:
                break
            if live is True:
                one(item)()
            else:
                self.branch(live, frame, one(item), None, left)
            frame.skipped = False
        if s.orelse:
            rest = negate(frame.broke)
            if rest is True:
                frame.broke = False
                self.block(s.orelse, frame)
            elif rest is not False:
                raise Unreadable('for ... else')
        frame.broke, frame.skipped = outer

    def match(self, s: ast.Match, frame: Frame) -> None:
        subject = self.eval(s.subject, frame)
        for case in s.cases:
            if self.matches(case.pattern, subject, frame):
                guard = self.truth(self.eval(case.guard, frame)) if case.guard else True
                if not isinstance(guard, bool):
                    raise Unreadable('a guard that depends on the state')
                if guard:
                    self.block(case.body, frame)
                    return

    def matches(self, pattern: ast.pattern, subject: Any, frame: Frame) -> bool:
        if isinstance(pattern, ast.MatchAs):
            if pattern.pattern is not None and not self.matches(pattern.pattern, subject, frame):
                return False
            if pattern.name:
                frame.env[pattern.name] = subject
            return True
        if isinstance(pattern, ast.MatchOr):
            return any(self.matches(p, subject, frame) for p in pattern.patterns)
        if isinstance(pattern, ast.MatchSingleton):
            if isinstance(subject, Sym):
                raise Unreadable('match on the state')
            return subject is pattern.value
        if isinstance(pattern, ast.MatchValue):
            return bool(plain(subject, 'match') == plain(self.eval(pattern.value, frame), 'match'))
        raise Unreadable(f'{type(pattern).__name__} pattern')

    def assign(self, target: ast.expr, value: Any, frame: Frame) -> None:
        if isinstance(target, ast.Name):
            frame.env[target.id] = value
        elif isinstance(target, (ast.Tuple, ast.List)) and not any(isinstance(e, ast.Starred) for e in target.elts):
            values = self.items(value)
            if len(values) != len(target.elts):
                raise Unreadable('unpacking')
            for t, v in zip(target.elts, values):
                self.assign(t, v, frame)
        elif isinstance(target, ast.Subscript):
            owner = self.eval(target.value, frame, filling=True)
            key = self.eval(target.slice, frame)
            if type(owner) is not dict:
                raise Unreadable('a change of a collection')
            guard = self.guard_of(owner)
            plain(key, 'a key')
            waiting = self.partial.get(id(owner), {})
            if guard is not True and key not in owner:
                # so far only on one side of a question; the other side usually follows
                where, old = waiting.get(key, (False, value))
                where, value = either(where, guard), choose(guard, value, old)
                if value is POISON:
                    raise Unreadable('a collection that depends on the state')
                if where is not True:
                    self.partial.setdefault(id(owner), {})[key] = (where, value)
                    return
            elif guard is not True:
                value = choose(guard, value, owner[key])
                if value is POISON:
                    raise Unreadable('a collection that depends on the state')
            waiting.pop(key, None)
            owner[key] = value
        elif isinstance(target, ast.Attribute):
            owner = self.eval(target.value, frame)
            if not isinstance(owner, Made) or owner.cls.__setattr__ is not object.__setattr__ \
                    or hasattr(getattr(owner.cls, target.attr, None), '__set__'):
                raise Unreadable("a change of the game's own data")
            name, guard = self.mangled(target.attr, frame), self.guard_of(owner)
            if guard is not True:
                value = choose(guard, value, owner.values.get(name, MISSING))
            owner.values[name] = value
        else:
            raise Unreadable('assignment to something other than a name')

    # -- expressions --------------------------------------------------------------------------
    def closure(self, node: Any, frame: Frame) -> Closure:
        return Closure(node, frame, [self.eval(d, frame) for d in node.args.defaults],
                       {a.arg: self.eval(d, frame) for a, d in zip(node.args.kwonlyargs, node.args.kw_defaults)
                        if d is not None})

    def eval(self, node: ast.expr, frame: Frame, filling: bool = False) -> Any:
        self.steps += 1
        if self.steps > MAX_STEPS:
            raise TooLarge('too many steps')
        method = getattr(self, f'eval_{type(node).__name__}', None)
        if method is None:
            raise Unreadable(f'{type(node).__name__} expression')
        value = method(node, frame)
        if not filling and self.partial.get(id(value)):
            raise Unreadable('a collection that depends on the state')
        return value

    def eval_Constant(self, node: ast.Constant, frame: Frame) -> Any:
        return node.value

    def eval_Name(self, node: ast.Name, frame: Frame) -> Any:
        return self.lookup(node.id, frame)

    def eval_Attribute(self, node: ast.Attribute, frame: Frame) -> Any:
        return self.attribute(self.eval(node.value, frame), self.mangled(node.attr, frame))

    def eval_Lambda(self, node: ast.Lambda, frame: Frame) -> Any:
        return self.closure(node, frame)

    def eval_Call(self, node: ast.Call, frame: Frame) -> Any:
        func = self.eval(node.func, frame)
        if func is globals and not node.args and not node.keywords:
            where: Any = frame
            while where.func is None:
                where = where.parent
            return where.func.__globals__
        if func is super and not node.args and not node.keywords:
            where = frame
            while where.func is None:
                where = where.parent
            first = where.func.__code__.co_varnames[0]
            return self.call(func, [self.lookup('__class__', where), self.lookup(first, where)], {})
        args: List[Any] = []
        for a in node.args:
            if isinstance(a, ast.Starred):
                args += self.items(self.eval(a.value, frame))
            else:
                args.append(self.eval(a, frame))
        kwargs: Dict[str, Any] = {}
        for k in node.keywords:
            value = self.eval(k.value, frame)
            new = {k.arg: value} if k.arg is not None else value
            if type(new) is not dict or set(new) & set(kwargs):
                raise Unreadable('keyword arguments')
            kwargs.update(new)
        return self.call(func, args, kwargs)

    def eval_BoolOp(self, node: ast.BoolOp, frame: Frame) -> Any:
        stop = isinstance(node.op, ast.Or)
        result = self.eval(node.values[0], frame)
        if len(node.values) == 1:
            return result
        test = self.truth(result)
        rest = ast.BoolOp(node.op, node.values[1:])
        if isinstance(test, bool):
            return result if test is stop else self.eval_BoolOp(rest, frame)
        other = self.enter(lambda: self.eval_BoolOp(rest, frame), negate(test) if stop else test)
        joined = choose(test, result, other) if stop else choose(test, other, result)
        if joined is POISON:  # which value it is can't be said, but whether it counts as true can
            truth = (either if stop else both)(test, self.truth(other))
            return truth.as_soft(True) if isinstance(truth, Cond) else truth
        if isinstance(result, Cond) and not result.soft and answer_like(other):
            # `a or b` and `a and b` of answers need no "not a"
            short = either(test, self.truth(other)) if stop else both(test, self.truth(other))
            soft = other is None or getattr(other, 'soft', False)
            return short.as_soft(soft) if isinstance(short, Cond) else short
        return joined

    def eval_IfExp(self, node: ast.IfExp, frame: Frame) -> Any:
        test = self.truth(self.eval(node.test, frame))
        if isinstance(test, bool):
            return self.eval(node.body if test else node.orelse, frame)
        yes = self.enter(lambda: self.eval(node.body, frame), test)
        no = self.enter(lambda: self.eval(node.orelse, frame), negate(test))
        result = choose(test, yes, no)
        if result is POISON:
            raise Unreadable('a choice with no rule node')
        return result

    def eval_UnaryOp(self, node: ast.UnaryOp, frame: Frame) -> Any:
        value = self.eval(node.operand, frame)
        if isinstance(node.op, ast.Not):
            return negate(self.truth(value))
        if isinstance(node.op, ast.USub):
            return simple(add(Num(0, []), to_num(value), -1)) if isinstance(value, Sym) else -plain(value, 'minus')
        raise Unreadable('unary operator')

    def eval_BinOp(self, node: ast.BinOp, frame: Frame) -> Any:
        return self.binary(self.eval(node.left, frame), node.op, self.eval(node.right, frame))

    def binary(self, left: Any, op: ast.operator, right: Any) -> Any:
        if isinstance(op, (ast.BitOr, ast.BitAnd)) and all(type(v) in (bool, Cond) and not getattr(v, 'soft', False)
                                                            for v in (left, right)):
            return either(left, right) if isinstance(op, ast.BitOr) else both(left, right)
        if isinstance(left, Sym) or isinstance(right, Sym):
            left, right = (v.value if is_option(v) and is_plain(v) else v for v in (left, right))
            if isinstance(op, (ast.Add, ast.Sub)):
                return plus(left, right, 1 if isinstance(op, ast.Add) else -1)
            if isinstance(op, ast.Mult) and not (isinstance(left, Sym) and isinstance(right, Sym)):
                number, factor = (left, right) if isinstance(left, Sym) else (right, left)
                number, factor = to_num(number), to_num(factor).const
                if (type(factor) is int and is_whole(number)) or (
                        number.const == 0 and len(number.terms) == 1 and number.terms[0][0] == 1):
                    return simple(add(Num(0, []), number, factor))
            if type(op) not in OP_TEXT:
                raise Unreadable('arithmetic on the state')
            if isinstance(op, (ast.Div, ast.FloorDiv, ast.Mod)) and (isinstance(right, Sym) or right <= 0):
                raise Unreadable('a division by the state')
            whole = isinstance(op, (ast.Mult, ast.FloorDiv, ast.Mod)) and is_whole(left) and is_whole(right)
            node = {'type': 'binary_op', 'left': full_node(left), 'op': OP_TEXT[type(op)], 'right': full_node(right)}
            if isinstance(op, ast.Mod) and not never_negative(left):
                # -1 % 3 is 2 in Python and -1 on the page. With 3 added and the rest taken again both say 2
                if not whole:
                    raise Unreadable('the rest of a fraction that can be negative')
                node = {'type': 'binary_op', 'left': {'type': 'binary_op', 'left': node, 'op': '+',
                                                      'right': full_node(right)}, 'op': '%', 'right': full_node(right)}
            return opaque(node, [left, right], whole)
        sets = (set, frozenset, KEYS)
        if isinstance(op, (ast.BitOr, ast.BitAnd, ast.Sub)) and type(left) in sets and type(right) in sets:
            a, b = (frozenset(plain(v, 'a set')) for v in (left, right))
            return a | b if isinstance(op, ast.BitOr) else a & b if isinstance(op, ast.BitAnd) else a - b
        if type(op) not in BINARY:
            raise Unreadable(f'operator {type(op).__name__}')
        if isinstance(op, ast.Add) and type(left) is type(right) and type(left) in (list, tuple):
            return self.own(left + right)
        if isinstance(op, ast.Mult) and any(type(v) in (str, list, tuple) for v in (left, right)):
            many, one = (left, right) if type(left) in (str, list, tuple) else (right, left)
            if type(one) not in (int, bool) or len(many) * one > 5_000:
                raise Unreadable('a repeated text or list')
            return self.own(many * one)
        return BINARY[type(op)](plain(left, 'arithmetic'), plain(right, 'arithmetic'))

    def eval_Compare(self, node: ast.Compare, frame: Frame) -> Any:
        left, results = self.eval(node.left, frame), []
        for op, right_node in zip(node.ops, node.comparators):
            right = self.eval(right_node, frame)
            result = self.compare_one(left, op, right)
            if result is False:
                return False
            results.append(result)
            left = right
        return both(*results)

    def compare_one(self, left: Any, op: ast.cmpop, right: Any) -> Any:
        if isinstance(op, (ast.Is, ast.IsNot)):
            if (left is None and isinstance(right, Num)) or (right is None and isinstance(left, Num)):
                return isinstance(op, ast.IsNot)  # a number is never None
            for v in (left, right):
                if isinstance(v, (Num, Poison)) or (isinstance(v, Cond) and v.soft):
                    raise Unreadable('is')
            if left is not None and right is not None:
                if isinstance(left, Cond) or isinstance(right, Cond):
                    raise Unreadable('is')
            return (left is right) is isinstance(op, ast.Is)
        if isinstance(op, (ast.In, ast.NotIn)) and type(right) in (list, tuple, set) \
                and any(isinstance(v, Maybe) for v in right):
            plain(left, 'in')  # compared below by Python's own ==
            found = either(*[(self.present(v) if plain(v.value, 'in') == left else False) if isinstance(v, Maybe)
                             else plain(v, 'in') == left for v in in_order(right)])
            return found if isinstance(op, ast.In) else negate(found)
        if isinstance(op, (ast.In, ast.NotIn)):
            inside = self.special(right, '__contains__')
            if inside is not None:
                found = self.truth(self.call(inside, [left], {}))
                return found if isinstance(op, ast.In) else negate(found)
        if isinstance(left, Sym) or isinstance(right, Sym):
            if type(op) not in COMPARE:
                raise Unreadable('in')
            left, right = (v.value if is_option(v) and is_plain(v) else v for v in (left, right))
            return compare(left, COMPARE[type(op)], right)
        plain(left, 'comparison')
        plain(list(right) if type(right) is dict and isinstance(op, (ast.In, ast.NotIn)) else right, 'comparison')
        if isinstance(op, (ast.In, ast.NotIn)):
            return (left in right) is isinstance(op, ast.In)
        result = NUMBER_COMPARE[COMPARE[type(op)]](left, right)
        if not isinstance(result, bool):
            raise Unreadable('comparison')
        return result

    def eval_Subscript(self, node: ast.Subscript, frame: Frame) -> Any:
        owner = self.eval(node.value, frame)
        if isinstance(owner, ProgItems):
            key = self.eval(node.slice, frame)
            if owner.player is not None:
                return self.held(key)
            if key != self.player:
                raise Unreadable('a question about another player')
            return ProgItems(key)
        item = self.special(owner, '__getitem__')
        if item is not None and not isinstance(node.slice, ast.Slice):
            return self.call(item, [self.eval(node.slice, frame)], {})
        if isinstance(owner, str) and type(owner) is not str:
            owner = self.text(owner)
        if isinstance(owner, dict) and type(owner) is not dict and type(owner).__getitem__ is dict.__getitem__:
            key = plain(self.eval(node.slice, frame), 'a key')
            if key in owner:  # a missing key would add it
                return dict.__getitem__(owner, key)
            raise Unreadable(f'a missing element of {type(owner).__name__}')
        if type(owner) not in (list, tuple, str, dict, range):
            raise Unreadable(f'an element of {type(owner).__name__}')
        if type(owner) in CONTAINERS and any(isinstance(v, Maybe) for v in owner):
            raise Unreadable('a collection that depends on the state')
        if isinstance(node.slice, ast.Slice):
            cut = slice(*[None if p is None else plain(self.eval(p, frame), 'a slice')
                          for p in (node.slice.lower, node.slice.upper, node.slice.step)])
            return self.own(owner[cut]) if isinstance(owner, list) else owner[cut]
        key = self.eval(node.slice, frame)
        if type(owner) is dict:
            try:
                hash(key)
            except TypeError as e:
                raise Unreadable('an index') from e
            if not known_key(key):
                raise Unreadable(f'an index of {type(key).__name__}')
        else:
            plain(key, 'an index')
        if type(owner) is dict and key not in owner:
            raise Unreadable('a missing key')
        return owner[key]

    def eval_JoinedStr(self, node: ast.JoinedStr, frame: Frame) -> Any:
        text = ''
        for part in node.values:
            if isinstance(part, ast.Constant):
                text += part.value
            elif isinstance(part, ast.FormattedValue) and part.conversion == -1:
                value = plain(self.eval(part.value, frame), 'text')
                form = self.eval(part.format_spec, frame) if part.format_spec else ''
                text += format(value, form)
            else:
                raise Unreadable('text')
        return text

    def _elements(self, node: Any, frame: Frame) -> List[Any]:
        result: List[Any] = []
        for e in node.elts:
            if isinstance(e, ast.Starred):
                result += self.items(self.eval(e.value, frame))
            else:
                result.append(self.eval(e, frame))
        return result

    def eval_List(self, node: ast.List, frame: Frame) -> Any:
        return self.own(self._elements(node, frame))

    def eval_Tuple(self, node: ast.Tuple, frame: Frame) -> Any:
        return tuple(self._elements(node, frame))

    def eval_Set(self, node: ast.Set, frame: Frame) -> Any:
        return self.own(set(plain(self._elements(node, frame), 'a set')))

    def eval_Dict(self, node: ast.Dict, frame: Frame) -> Any:
        if any(k is None for k in node.keys):
            raise Unreadable('unpacked dict')
        return self.own({plain(self.eval(k, frame), 'a key'): self.eval(v, frame)
                         for k, v in zip(node.keys, node.values) if k is not None})

    def _comprehension(self, node: Any, frame: Frame) -> List[Any]:
        result: List[Any] = []
        inner = Frame(set(), frame.func, frame)
        for g in node.generators:
            if g.is_async:
                raise Unreadable('async')
            inner.locals |= {n.id for n in ast.walk(g.target) if isinstance(n, ast.Name)}

        def step(i: int, where: Frame) -> None:
            if i == len(node.generators):
                result.append(self.eval(node.elt, inner))
                return
            for item in self.items(self.eval(node.generators[i].iter, where), maybe=True):
                guard: Any = True
                if isinstance(item, Maybe):
                    guard, item = item.guard, item.value
                self.assign(node.generators[i].target, item, inner)
                for test in node.generators[i].ifs:
                    guard = both(guard, self.truth(self.eval(test, inner)))
                    if guard is False:
                        break
                if guard is False:
                    continue
                before = len(result)
                if guard is True:
                    step(i + 1, inner)
                else:
                    self.enter(lambda: step(i + 1, inner), guard)
                    result[before:] = [Maybe(both(guard, v.guard), v.value) if isinstance(v, Maybe) else Maybe(guard, v)
                                       for v in result[before:]]
        step(0, frame)
        return result

    def eval_ListComp(self, node: ast.ListComp, frame: Frame) -> Any:
        return self.own(self._comprehension(node, frame))

    eval_GeneratorExp = eval_ListComp

    def eval_DictComp(self, node: ast.DictComp, frame: Frame) -> Any:
        pairs = ast.ListComp(ast.Tuple([node.key, node.value], ast.Load()), node.generators)
        done = self._comprehension(pairs, frame)
        if any(isinstance(v, Maybe) for v in done):
            raise Unreadable('a collection that depends on the state')
        return self.own({plain(k, 'a key'): v for k, v in done})

    def eval_SetComp(self, node: ast.SetComp, frame: Frame) -> Any:
        return self.own(set(plain(self._comprehension(node, frame), 'a set')))
