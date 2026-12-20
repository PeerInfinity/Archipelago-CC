"""Walking a rule's statements and expressions."""

import ast
from typing import Any, Callable, Dict, List, Optional, Tuple

from ..custom_rules import Unreadable
from .calls import CallReader, Closure, Frame
from .plain import BINARY, COMPARE, KEYS, NUMBER_COMPARE, is_option, is_plain, plain
from .values import (
    Cond, MISSING, Num, POISON, Poison, STATE, Sym, TooLarge, add, answer_like, both, choose, compare,
    constant_node, either, negate, simple, to_num)

MAX_STEPS = 200_000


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
                self.branch(live, frame, lambda rest=body[i:]: self.block(rest, frame), None)
                return
            self.statement(statement, frame)

    def enter(self, side: Callable[[], Any]) -> Any:
        self.entered += 1
        self.branches.append(self.entered)
        result = side()
        self.branches.pop()
        return result

    def branch(self, test: Any, frame: Frame, yes: Optional[Callable[[], None]],
               no: Optional[Callable[[], None]]) -> None:
        """Walk both sides of a question to the state and join what they leave behind."""
        def flags() -> Tuple[Any, Any, Any, Any]:
            return frame.returned, frame.broke, frame.skipped, frame.value
        before, old = dict(frame.env), flags()
        ends = []
        for side in (yes, no):
            frame.env.clear()
            frame.env.update(before)
            frame.returned = frame.broke = frame.skipped = False
            frame.value = MISSING
            if side is not None:
                self.enter(side)
            ends.append((dict(frame.env), flags()))
        (env_yes, now_yes), (env_no, now_no) = ends
        # What a side that returned leaves in its variables no longer matters (after break it does)
        gone_yes, gone_no = now_yes[0] is True, now_no[0] is True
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
                self.change(old)
                if type(old) is not list or not isinstance(s.op, ast.Add):
                    raise Unreadable('a change of a collection')
                old.extend(self.items(value))
            else:
                frame.env[s.target.id] = self.binary(old, s.op, value)
        elif isinstance(s, ast.For):
            self.loop(s, frame)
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
        for item in self.items(self.eval(s.iter, frame)):
            live = negate(either(frame.returned, frame.broke))
            if live is False:
                break
            if live is True:
                one(item)()
            else:
                self.branch(live, frame, one(item), None)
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
            owner, key = self.eval(target.value, frame), self.eval(target.slice, frame)
            if type(owner) is not dict:
                raise Unreadable('a change of a collection')
            self.change(owner)
            owner[plain(key, 'a key')] = value
        else:
            raise Unreadable('assignment to something other than a name')

    # -- expressions --------------------------------------------------------------------------
    def closure(self, node: Any, frame: Frame) -> Closure:
        return Closure(node, frame, [self.eval(d, frame) for d in node.args.defaults],
                       {a.arg: self.eval(d, frame) for a, d in zip(node.args.kwonlyargs, node.args.kw_defaults)
                        if d is not None})

    def eval(self, node: ast.expr, frame: Frame) -> Any:
        self.steps += 1
        if self.steps > MAX_STEPS:
            raise TooLarge('too many steps')
        method = getattr(self, f'eval_{type(node).__name__}', None)
        if method is None:
            raise Unreadable(f'{type(node).__name__} expression')
        return method(node, frame)

    def eval_Constant(self, node: ast.Constant, frame: Frame) -> Any:
        return node.value

    def eval_Name(self, node: ast.Name, frame: Frame) -> Any:
        return self.lookup(node.id, frame)

    def eval_Attribute(self, node: ast.Attribute, frame: Frame) -> Any:
        return self.attribute(self.eval(node.value, frame), node.attr)

    def eval_Lambda(self, node: ast.Lambda, frame: Frame) -> Any:
        return self.closure(node, frame)

    def eval_Call(self, node: ast.Call, frame: Frame) -> Any:
        func = self.eval(node.func, frame)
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
        other = self.enter(lambda: self.eval_BoolOp(rest, frame))
        joined = choose(test, result, other) if stop else choose(test, other, result)
        if joined is POISON or isinstance(result, Num) or isinstance(other, Num):
            raise Unreadable('and/or of values that are not answers')
        if isinstance(result, Cond) and not result.soft and answer_like(other):
            # `a or b` and `a and b` of answers need no "not a"
            short = either(test, self.truth(other)) if stop else both(test, self.truth(other))
            soft = other is None or getattr(other, 'soft', False)
            return Cond(short.node, short.size, soft) if isinstance(short, Cond) else short
        return joined

    def eval_IfExp(self, node: ast.IfExp, frame: Frame) -> Any:
        test = self.truth(self.eval(node.test, frame))
        if isinstance(test, bool):
            return self.eval(node.body if test else node.orelse, frame)
        yes = self.enter(lambda: self.eval(node.body, frame))
        no = self.enter(lambda: self.eval(node.orelse, frame))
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
        if isinstance(left, Sym) or isinstance(right, Sym):
            left, right = (v.value if is_option(v) and is_plain(v) else v for v in (left, right))
            if isinstance(op, (ast.Add, ast.Sub)):
                return simple(add(to_num(left), to_num(right), 1 if isinstance(op, ast.Add) else -1))
            if isinstance(op, ast.Mult) and not (isinstance(left, Sym) and isinstance(right, Sym)):
                number, factor = (left, right) if isinstance(left, Sym) else (right, left)
                return simple(add(Num(0, []), to_num(number), to_num(factor).const))
            raise Unreadable('arithmetic on the state')
        sets = (set, frozenset, KEYS)
        if isinstance(op, (ast.BitOr, ast.BitAnd, ast.Sub)) and type(left) in sets and type(right) in sets:
            a, b = (frozenset(plain(v, 'a set')) for v in (left, right))
            return a | b if isinstance(op, ast.BitOr) else a & b if isinstance(op, ast.BitAnd) else a - b
        if type(op) not in BINARY:
            raise Unreadable(f'operator {type(op).__name__}')
        if isinstance(op, ast.Add) and type(left) is type(right) and type(left) in (list, tuple):
            return self.own(left + right)
        if isinstance(op, ast.Mult) and any(type(v) in (str, list, tuple) for v in (left, right)):
            raise Unreadable('a repeated text or list')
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

    @staticmethod
    def compare_one(left: Any, op: ast.cmpop, right: Any) -> Any:
        if isinstance(op, (ast.Is, ast.IsNot)):
            for v in (left, right):
                if isinstance(v, (Num, Poison)) or (isinstance(v, Cond) and v.soft):
                    raise Unreadable('is')
            if left is not None and right is not None:
                if isinstance(left, Cond) or isinstance(right, Cond):
                    raise Unreadable('is')
            return (left is right) is isinstance(op, ast.Is)
        if isinstance(left, Sym) or isinstance(right, Sym):
            if type(op) not in COMPARE:
                raise Unreadable('in')
            left, right = (v.value if is_option(v) and is_plain(v) else v for v in (left, right))
            return compare(left, COMPARE[type(op)], right)
        plain(left, 'comparison')
        plain(right, 'comparison')
        if isinstance(op, (ast.In, ast.NotIn)):
            return (left in right) is isinstance(op, ast.In)
        result = NUMBER_COMPARE[COMPARE[type(op)]](left, right)
        if not isinstance(result, bool):
            raise Unreadable('comparison')
        return result

    def eval_Subscript(self, node: ast.Subscript, frame: Frame) -> Any:
        owner = self.eval(node.value, frame)
        if type(owner) not in (list, tuple, str, dict, range):
            raise Unreadable(f'an element of {type(owner).__name__}')
        if isinstance(node.slice, ast.Slice):
            cut = slice(*[None if p is None else plain(self.eval(p, frame), 'a slice')
                          for p in (node.slice.lower, node.slice.upper, node.slice.step)])
            return self.own(owner[cut]) if isinstance(owner, list) else owner[cut]
        key = plain(self.eval(node.slice, frame), 'an index')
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
            for item in self.items(self.eval(node.generators[i].iter, where)):
                self.assign(node.generators[i].target, item, inner)
                for test in node.generators[i].ifs:
                    answer = self.truth(self.eval(test, inner))
                    if answer is False:
                        break
                    if answer is not True:
                        raise Unreadable('a collection that depends on the state')
                else:
                    step(i + 1, inner)
        step(0, frame)
        return result

    def eval_ListComp(self, node: ast.ListComp, frame: Frame) -> Any:
        return self.own(self._comprehension(node, frame))

    eval_GeneratorExp = eval_ListComp

    def eval_SetComp(self, node: ast.SetComp, frame: Frame) -> Any:
        return self.own(set(plain(self._comprehension(node, frame), 'a set')))
