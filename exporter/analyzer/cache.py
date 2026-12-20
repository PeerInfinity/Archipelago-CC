"""
Caching infrastructure for AST and file content.

This module provides module-level caches to avoid repeated file I/O
and AST parsing during rule analysis.
"""

import ast
from typing import Any, Callable, Dict, Optional, Set, Tuple

# Module-level caches
file_content_cache: Dict[str, str] = {}  # Raw file content as strings
ast_cache: Dict[str, ast.AST] = {}  # Parsed AST objects

# Cache for cleaned source code: (filename, lineno) -> cleaned source string
# This avoids re-extracting and cleaning source for the same function
clean_source_cache: Dict[Tuple[str, int], Optional[str]] = {}

# Cache for unparsed lambda source: (filename, lineno) -> unparsed source string
# This avoids re-finding and unparsing lambdas in the AST
unparsed_lambda_cache: Dict[Tuple[str, int], Optional[str]] = {}

# Cache for parameterless function analysis results
# Key: (filename, lineno) for functions that only take state/player/world
# This avoids re-analyzing the same helper function multiple times
parameterless_func_cache: Dict[Tuple[str, int], Dict[str, Any]] = {}

# Cache for closure function analysis results by function identity
# Key: id(func) for regular functions, or (id(instance), id(func.__func__)) for bound methods
# (every access of a bound method makes a new object).
# Value: (the function or bound method itself, its result). An id is only unique while its
# object lives; holding the function (and through a bound method its instance) keeps a later
# function from getting the same id, and so this function's answer.
# This caches results for functions with closures, where the same object
# will always have the same closure values (unlike parameterless_func_cache
# which caches by source location). This is especially important for
# entrance shuffle which creates deeply nested add_rule chains.
closure_func_identity_cache: Dict[Any, Tuple[Callable[..., Any], Dict[str, Any]]] = {}

# Source files already reported as unreadable, so rule source failures are
# logged once per file instead of once per rule (a source-free install fails
# for every location, which buries the one actionable message).
# FROZEN_WORLD_SOURCE_KEY is the sentinel for the install-wide diagnostic.
FROZEN_WORLD_SOURCE_KEY = "<frozen install without world source>"
source_unavailable_reported: Set[str] = set()


def clear_caches():
    """
    Clear all caches (useful for testing or memory management).

    Call this between generations or when you want to free memory.
    """
    file_content_cache.clear()
    ast_cache.clear()
    clean_source_cache.clear()
    unparsed_lambda_cache.clear()
    parameterless_func_cache.clear()
    closure_func_identity_cache.clear()
    source_unavailable_reported.clear()
