"""Finding the source a function was made from."""

import ast
import linecache
import types
from typing import Any, Dict, List, Set, Tuple

from ..custom_rules import Unreadable

_files: Dict[str, Any] = {}
_nodes: Dict[types.CodeType, Any] = {}
_names: Dict[Any, Set[str]] = {}


def _file(code: types.CodeType, module_globals: Dict[str, Any]) -> Tuple[Dict[Tuple[str, int], List[Any]],
                                                                         Set[types.CodeType]]:
    """The functions of a source file, by name and first line, and the code they compile to."""
    known = _files.get(code.co_filename)
    if known is None:
        source = ''.join(linecache.getlines(code.co_filename, module_globals))
        if not source:
            raise Unreadable(f'no source for {code.co_name}')
        try:
            tree = ast.parse(source)
            compiled = compile(source, code.co_filename, 'exec', dont_inherit=True)
        except (SyntaxError, ValueError) as e:
            raise Unreadable(f'no readable source for {code.co_name}') from e
        codes, todo = set(), [compiled]
        while todo:
            c = todo.pop()
            codes.add(c)
            todo += [x for x in c.co_consts if isinstance(x, types.CodeType)]
        functions: Dict[Tuple[str, int], List[Any]] = {}
        for node in ast.walk(tree):
            if isinstance(node, ast.FunctionDef):
                first = min([node.lineno] + [d.lineno for d in node.decorator_list])
                functions.setdefault((node.name, first), []).append(node)
            elif isinstance(node, ast.Lambda):
                functions.setdefault(('<lambda>', node.lineno), []).append(node)
        known = _files[code.co_filename] = (functions, codes)
    return known


def function_node(func: types.FunctionType) -> Any:
    """The Lambda or FunctionDef that `func` was made from, also when several share a line."""
    code = func.__code__
    if code not in _nodes:
        _nodes[code] = _find_node(func, code)
    return _nodes[code]


def _find_node(func: types.FunctionType, code: types.CodeType) -> Any:
    functions, codes = _file(code, func.__globals__)
    if code not in codes:
        raise Unreadable(f'the source of {code.co_name} is not what runs')
    names = list(code.co_varnames[:code.co_argcount])
    found = [node for node in functions.get((code.co_name, code.co_firstlineno), [])
             if [a.arg for a in node.args.posonlyargs + node.args.args] == names]
    if len(found) > 1 and code.co_name == '<lambda>':
        spans = [((a, c), (b, d)) for a, b, c, d in code.co_positions()
                 if a is not None and b is not None and c is not None and d is not None and (c, d) != (0, 0)]

        def span(n: ast.Lambda) -> Tuple[Tuple[int, int], Tuple[int, int]]:
            return (n.body.lineno, n.body.col_offset), (n.body.end_lineno or 0, n.body.end_col_offset or 0)
        found = [n for n in found if spans and min(s for s, _ in spans) == span(n)[0]
                 and max(e for _, e in spans) == span(n)[1]]
    if len(found) != 1:
        raise Unreadable(f'cannot tell which code {code.co_name} is')
    return found[0]


def assigned_names(node: Any) -> Set[str]:
    """The names a function's own body binds (not those of functions and comprehensions in it)."""
    if node in _names:
        return _names[node]
    names: Set[str] = set()

    def walk(n: ast.AST) -> None:
        if isinstance(n, ast.FunctionDef):
            names.add(n.name)
            return
        if isinstance(n, (ast.Lambda, ast.ListComp, ast.SetComp, ast.GeneratorExp, ast.DictComp)):
            return
        if isinstance(n, (ast.Import, ast.ImportFrom)):
            names.update((a.asname or a.name.split('.')[0]) for a in n.names)
            return
        if isinstance(n, (ast.Global, ast.Nonlocal, ast.ClassDef, ast.AsyncFunctionDef,
                          ast.Yield, ast.YieldFrom, ast.Await, ast.NamedExpr)):
            raise Unreadable(f'{type(n).__name__} in a rule')
        if isinstance(n, ast.Name) and not isinstance(n.ctx, ast.Load):
            names.add(n.id)
        if isinstance(n, (ast.MatchAs, ast.MatchStar)) and n.name:
            names.add(n.name)
        if isinstance(n, ast.MatchMapping) and n.rest:
            names.add(n.rest)
        for child in ast.iter_child_nodes(n):
            walk(child)
    for part in node.body if isinstance(node.body, list) else [node.body]:
        walk(part)
    _names[node] = names
    return names


def clear_source_caches() -> None:
    _files.clear()
    _nodes.clear()
    _names.clear()
