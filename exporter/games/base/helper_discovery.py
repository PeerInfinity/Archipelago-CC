"""Helper function discovery and analysis mixin for game export handlers.

This module handles discovering, analyzing, and exporting helper functions
used in game rules.
"""

import ast
import dataclasses
import enum
import functools
import importlib
import inspect
import json
import logging
import types
from pathlib import Path
from typing import Any, Callable, Dict, FrozenSet, List, Optional, Set, TYPE_CHECKING

from exporter.constants import MAX_HELPER_DISCOVERY_ITERATIONS

logger = logging.getLogger(__name__)

@functools.lru_cache(maxsize=None)
def _page_rule_names() -> Optional[FrozenSet[str]]:
    """Every rule name a layer of this project handles, from the rule-kind registry; None without it."""
    path = Path(__file__).resolve().parents[3] / 'frontend' / 'schema' / 'rule-kinds.json'
    try:
        return frozenset(json.loads(path.read_text(encoding='utf-8'))['kinds']['rb'])
    except (OSError, ValueError, KeyError):
        return None


class HelperDiscoveryMixin:
    """Mixin providing helper function discovery and analysis methods."""

    # These attributes are expected to be defined on the main handler class
    world: Any
    _discovered_helpers: Set[str]
    _discovered_helper_modules: Dict[str, str]
    _auto_preserved_helpers: Set[str]
    _lost_helpers: Dict[str, Any]
    _custom_rule_bodies: Dict[str, Optional[Dict[str, Any]]]
    _custom_rule_fields: Dict[str, FrozenSet[str]]
    _custom_rule_ranges: Dict[str, FrozenSet[str]]
    _helper_module_cache: Dict[str, Any]
    _analyzed_helper_cache: Dict[str, Any]
    AUTO_EXPORT_DISCOVERED_HELPERS: bool
    HELPER_PARAM_MAPPINGS: Dict[str, Dict[str, str]]
    ITEM_NAME_MODULES: List[str]

    if TYPE_CHECKING:
        DICT_SUM_HELPERS: Dict[str, str]
        def get_discovered_param_mappings(self, helper_name: Optional[str] = None) -> Dict[str, Any]: ...

    def _analyze_worldgen_helpers(self, rules_module, world) -> Dict[str, Any]:
        """
        Analyze helper functions from a worldgen Rules.py module.

        Worldgen worlds have helper functions defined as Python code in their Rules.py.
        This method finds all helper functions (those starting with '_' and taking
        state/player args) and analyzes them to produce AST definitions.

        Args:
            rules_module: The imported Rules.py module from a worldgen world
            world: The world object for this player

        Returns:
            A dictionary mapping helper names to their rule definitions.
        """
        from exporter.analyzer import analyze_rule

        helper_definitions = {}

        # Find all helper functions in the module
        # Helper functions take (state, player) or (state, player, *args) as parameters
        for name in dir(rules_module):
            if name.startswith('__'):
                continue

            obj = getattr(rules_module, name)

            # Skip internal functions (e.g., defeat rules) marked with _internal_function attribute
            if getattr(obj, '_internal_function', False):
                continue
            if not callable(obj) or not hasattr(obj, '__code__'):
                continue

            # Check if this looks like a helper function (has state and player params)
            code = obj.__code__
            if code.co_argcount < 2:
                continue

            varnames = code.co_varnames[:code.co_argcount]
            if len(varnames) < 2 or varnames[0] != 'state' or varnames[1] != 'player':
                continue

            # This is a helper function - analyze it
            try:
                rule = analyze_rule(
                    rule_func=obj,
                    game_handler=self,
                    player_context=world.player if hasattr(world, 'player') else None,
                    preserve_parameter_names=True
                )

                if rule and rule.get('type') != 'error':
                    # Extract parameter names beyond state/player
                    params = list(varnames[2:])  # Skip state, player
                    defaults = {}

                    # Get default values if any
                    if obj.__defaults__:
                        num_defaults = len(obj.__defaults__)
                        param_names_with_defaults = params[-num_defaults:]
                        for param_name, default_val in zip(param_names_with_defaults, obj.__defaults__):
                            if default_val is not None:
                                defaults[param_name] = default_val

                    # Extract the helper name without the worldgen prefix
                    # e.g., _shapezworldgen_can_cut_half -> can_cut_half
                    # The pattern is: _<gamename>worldgen_<helper_name>
                    # We need to match the unprefixed names used in the rules
                    helper_name = name
                    if name.startswith('_') and 'worldgen_' in name:
                        # Strip the _<gamename>worldgen_ prefix
                        prefix_end = name.find('worldgen_') + len('worldgen_')
                        helper_name = name[prefix_end:]

                    if params:
                        helper_def = {
                            'params': params,
                            'body': rule
                        }
                        if defaults:
                            helper_def['defaults'] = defaults
                        # Add param_mappings: prefer manual definition, fallback to auto-discovered
                        if helper_name in getattr(self, 'HELPER_PARAM_MAPPINGS', {}):
                            helper_def['param_mappings'] = self.HELPER_PARAM_MAPPINGS[helper_name]
                        elif hasattr(self, 'get_discovered_param_mappings'):
                            discovered = self.get_discovered_param_mappings(helper_name)
                            if discovered:
                                helper_def['param_mappings'] = discovered
                                logger.debug(f"Using auto-discovered param_mappings for worldgen helper '{helper_name}': {discovered}")
                        helper_definitions[helper_name] = helper_def
                    else:
                        helper_definitions[helper_name] = rule

                    logger.debug(f"Analyzed worldgen helper '{helper_name}'")

            except Exception as e:
                logger.warning(f"Failed to analyze worldgen helper '{name}': {e}")

        # Post-process: strip worldgen prefix from all helper references within rules
        helper_definitions = self._strip_worldgen_prefixes_from_rules(helper_definitions)

        return helper_definitions

    def _custom_rule_classes(self) -> Dict[str, Any]:
        """The rule types this game registered with the Rule Builder, by name."""
        game = getattr(self.world, "game", None)
        try:
            from rule_builder.rules import CustomRuleRegister
        except ImportError:
            return {}
        return CustomRuleRegister.custom_rules.get(game, {}) if game else {}

    @staticmethod
    def _custom_rule_export_name(qualname: str) -> str:
        """
        The name a game's own rule type is exported under.

        The page evaluates the names it knows itself, so a rule type that has one of those gets a
        number. Where the list of names is not there to read (the packed exporter), every one does.
        """
        kinds = _page_rule_names()
        return f'{qualname}__2' if kinds is None or qualname in kinds else qualname

    def _custom_rule_definitions(self, qualname: str, rule_fields: FrozenSet[str]) -> Optional[Dict[str, Any]]:
        """
        The helper definitions (the rule's body, and the methods it calls) for one of the game's
        own rule types, or None when the class can't be read with certainty.
        """
        from exporter.analyzer import analyze_rule
        from exporter.analyzer.custom_rules import CustomRuleReader, Unreadable, check_body

        if qualname in self._custom_rule_bodies:
            return self._custom_rule_bodies[qualname]
        self._custom_rule_bodies[qualname] = None
        name = self._custom_rule_export_name(qualname)
        definitions: Dict[str, Any] = {}
        try:
            reader = CustomRuleReader(self._custom_rule_classes()[qualname].Resolved, name, rule_fields)
            for export_name, (params, node, module_globals) in reader.read().items():
                functions = {n.id: module_globals[n.id] for n in ast.walk(node) if isinstance(n, ast.Name)
                             and n.id not in params and isinstance(module_globals.get(n.id), types.FunctionType)}
                rule = analyze_rule(ast_node=node, closure_vars=functions, game_handler=self,
                                    player_context=getattr(self.world, "player", None),
                                    preserve_parameter_names=True)
                check_body(rule, params)
                rule = self.expand_rule(self._clean_helper_rule(rule, self.world))
                check_body(rule, params)
                if not params:
                    definitions[export_name] = rule
                    continue
                definitions[export_name] = {"params": params, "body": rule}
                if export_name == name:
                    defaults = {f.name: f.default for f in reader.fields
                                if isinstance(f.default, (bool, int, float, str))}
                    if defaults:
                        definitions[export_name]["defaults"] = defaults
        except Unreadable as e:
            logger.info(f"Rule type '{qualname}' can't be read, so it has no body: {e}")
            return None
        except Exception as e:
            logger.warning(f"Rule type '{qualname}' can't be read, so it has no body: "
                           f"{type(e).__name__}: {e}")
            return None
        self._custom_rule_bodies[qualname] = definitions
        self._custom_rule_ranges[qualname] = frozenset(reader.range_fields)
        return definitions

    def custom_rule_node(self, rule: Any) -> Optional[Dict[str, Any]]:
        """The node for a rule of one of the game's own types; None for any other rule."""
        qualname = getattr(type(rule), 'rule_name', '')
        custom = self._custom_rule_classes().get(qualname)
        if custom is None or getattr(custom, 'Resolved', None) is not type(rule):
            return None
        return self._custom_rule_node(rule, qualname)

    def rule_to_dict(self, rule: Any) -> Dict[str, Any]:
        """A Rule Builder rule as JSON, with the game's own rule types carrying what their body needs."""
        from exporter.analyzer.custom_rules import is_rule, is_rule_list
        from exporter.foreign_rule_builder import serialize_foreign_resolved_rule

        node = self.custom_rule_node(rule)
        if node is not None:
            return node
        if not callable(getattr(rule, 'to_dict', None)):
            return serialize_foreign_resolved_rule(rule, self.custom_rule_node)
        node = dict(rule.to_dict())
        children = getattr(rule, 'children', None)
        if is_rule_list(children) and len(node.get('children') or ()) == len(children):
            node['children'] = [self.rule_to_dict(child) for child in children]
        if is_rule(getattr(rule, 'child', None)) and isinstance(node.get('child'), dict):
            node['child'] = self.rule_to_dict(rule.child)
        return node

    def _custom_rule_node(self, rule: Any, qualname: str) -> Dict[str, Any]:
        from exporter.analyzer.custom_rules import (INFRA_FIELDS, MAX_ITEMS, Unreadable, fixed_answer, is_rule,
                                                    is_rule_list, plain_value)
        name = self._custom_rule_export_name(qualname)
        values = {f.name: getattr(rule, f.name) for f in dataclasses.fields(rule) if f.name not in INFRA_FIELDS}
        rules = frozenset(k for k, v in values.items() if is_rule(v) or is_rule_list(v))
        known = self._custom_rule_fields.setdefault(qualname, rules)
        readable = self._custom_rule_definitions(qualname, known) is not None
        args: Dict[str, Any] = {}
        try:
            if not (rules <= known and all(values[k] == () for k in known - rules)):
                raise Unreadable('a field holds rules in one rule and something else in another')
            for key, value in values.items():
                if is_rule(value):
                    args[key] = self.rule_to_dict(value)
                elif key in known:
                    args[key] = {"rule": "List", "args": {"value": [self.rule_to_dict(v) for v in value]}}
                else:
                    args[key] = plain_value(value)
                length = value if key in self._custom_rule_ranges.get(qualname, ()) else (
                    len(value) if isinstance(value, (tuple, list, set, frozenset)) else 0)
                if not isinstance(length, int) or length > MAX_ITEMS:
                    raise Unreadable(f"'{key}' makes a loop too long for the page")
        except Unreadable as e:
            logger.info(f"Rule '{qualname}' has a value the page can't hold: {e}")
            readable, args = False, {}
        if not readable:
            answer = fixed_answer(rule)
            if answer is not None:
                return {"rule": "True_" if answer else "False_"}
            # A name nothing defines, so no function of the page's own answers for it
            name = f'{name}__unresolved'
        return {"rule": name, "args": args} if args else {"rule": name}

    def _analyze_custom_rules(self) -> Dict[str, Any]:
        """The bodies of the game's own rule types. One that can't be read has none and stays closed."""
        definitions: Dict[str, Any] = {}
        for qualname in self._custom_rule_classes():
            rule_fields = self._custom_rule_fields.get(qualname, frozenset())
            definitions.update(self._custom_rule_definitions(qualname, rule_fields) or {})
        return definitions

    def _strip_worldgen_prefixes_from_rules(self, helper_definitions: Dict[str, Any]) -> Dict[str, Any]:
        """
        Strip worldgen prefixes from all helper references within rule bodies.

        When the analyzer parses Python code like `_shapezworldgen_can_stack(state, player)`,
        it creates helper references with the full prefixed name. This method transforms
        all such references to use the unprefixed name (e.g., `can_stack`).
        """
        def strip_prefix(name: str) -> str:
            if name.startswith('_') and 'worldgen_' in name:
                prefix_end = name.find('worldgen_') + len('worldgen_')
                return name[prefix_end:]
            return name

        def transform_rule(rule: Any) -> Any:
            if isinstance(rule, dict):
                # Make a copy and recursively process all values
                result = {k: transform_rule(v) for k, v in rule.items()}
                # If this is a helper reference, strip the worldgen prefix from the name
                if result.get('type') == 'helper' and 'name' in result:
                    result['name'] = strip_prefix(result['name'])
                return result
            elif isinstance(rule, list):
                return [transform_rule(item) for item in rule]
            return rule

        return {name: transform_rule(definition) for name, definition in helper_definitions.items()}

    def _import_helper_module(self, module_path: str) -> Any:
        """The module, or None when it cannot be imported (tried and reported once)."""
        if module_path not in self._helper_module_cache:
            try:
                self._helper_module_cache[module_path] = importlib.import_module(module_path)
            except ImportError as e:
                logger.warning(f"Could not import helper module '{module_path}': {e}")
                self._helper_module_cache[module_path] = None
        return self._helper_module_cache[module_path]

    @staticmethod
    def _find_in_module(module: Any, helper_name: str) -> Any:
        """The callable of that name in the module, else in one of its classes, else None."""
        candidate = getattr(module, helper_name, None)
        if callable(candidate):
            return candidate
        for obj in vars(module).values():
            if isinstance(obj, type):
                method = getattr(obj, helper_name, None)
                if callable(method):
                    return method
        return None

    def find_helper_function(self, helper_name: str) -> Any:
        """The Python function behind an exported helper, also one whose body the game's own file writes; or None."""
        found = self._lost_helpers.get(helper_name)
        paths = set(self.get_helper_modules()) | set(self.get_discovered_helper_modules().values())
        for path in sorted(paths) if found is None else ():
            module = self._import_helper_module(path)
            found = self._find_in_module(module, helper_name) if module is not None else None
            if found is not None:
                break
        if found is None:
            found = getattr(self.world, helper_name, None)
        return getattr(found, '__func__', found)

    @classmethod
    def _names_object(cls, rule: Any, name: str) -> bool:
        """True when a name node for ``name`` is left anywhere in the rule."""
        if isinstance(rule, dict):
            return (rule.get('type') == 'name' and rule.get('name') == name
                    or any(cls._names_object(v, name) for v in rule.values()))
        return isinstance(rule, list) and any(cls._names_object(v, name) for v in rule)

    @staticmethod
    def _same_function(a: Any, b: Any) -> bool:
        """True for one function, and for a copy of it in another module that reads the same globals."""
        if a is b:
            return True
        x, y = getattr(a, '__code__', None), getattr(b, '__code__', None)
        if x is None or y is None:
            return False
        parts = ('co_code', 'co_consts', 'co_names', 'co_varnames', 'co_argcount', 'co_freevars')
        missing = object()
        return (all(getattr(x, p) == getattr(y, p) for p in parts)
                and a.__defaults__ == b.__defaults__ and a.__kwdefaults__ == b.__kwdefaults__
                and all(a.__globals__.get(n, missing) is b.__globals__.get(n, missing) for n in x.co_names))

    def register_lost_helper(self, helper_name: str, func: Any) -> Optional[str]:
        """
        Keep the function (or bound method) behind a helper call when the search by name in
        get_helper_definitions would not export it. Returns the name to export it under.

        None means the search finds exactly this function, which then exports as it always did.
        The search finds nothing for a world loaded from a zip. It finds the wrong body when
        another module of the world has a different function of that name. A class method is
        always kept, since its first parameter has to be bound.

        The name is a numbered one of its own, so that a call which could not be followed to its
        function (it keeps the plain name) never reaches this body. The plain name is used only
        when the search, or its fallback to the World's own methods, leads to this very function.
        """
        if (not self.AUTO_EXPORT_DISCOVERED_HELPERS or self.is_worldgen_world()
                or helper_name in self.get_helpers_to_export_blacklist()):
            return None
        plain = getattr(func, '__func__', func)
        receiver = getattr(func, '__self__', None)
        receiver = None if receiver is self.world else receiver
        paths = sorted(set(self.get_helper_modules()) | set(self.get_discovered_helper_modules().values()))
        try:
            found = [self._find_in_module(module, helper_name)
                     for module in map(self._import_helper_module, paths) if module is not None]
        except Exception as e:
            # A module that crashes on import stops get_helper_definitions too; nothing to add here
            logger.debug(f"Could not search for helper '{helper_name}': {e}")
            return None
        found = [f for f in found if f is not None]
        same = all(self._same_function(getattr(f, '__func__', f), plain) for f in found)
        known = self._lost_helpers
        if found and same and helper_name not in known and not isinstance(receiver, type):
            return None
        on_world = getattr(self.world, helper_name, None)
        if not found:
            same = getattr(on_world, '__func__', on_world) is plain
        plain_name = (same and (receiver is None or receiver is type(self.world))
                      and self.get_cached_helper(helper_name) is None)
        name, number = (helper_name, 1) if plain_name else (f'{helper_name}__2', 2)
        while name in known:
            other = known[name]
            other_receiver = getattr(other, '__self__', None)
            other_receiver = None if other_receiver is self.world else other_receiver
            if getattr(other, '__func__', other) is plain and other_receiver is receiver:
                return name
            number += 1
            name = f'{helper_name}__{number}'
        known[name] = func
        logger.debug(f"Keeping the function behind helper '{helper_name}' as '{name}'")
        return name

    def drop_uncalled_lost_helpers(self, definitions: Dict[str, Any], rules: Any) -> Dict[str, Any]:
        """
        The definitions without the numbered ones that nothing calls.

        The analyzer drops an inlined call that grew too large, and with it the calls inside it.
        """
        def names(node: Any) -> Set[str]:
            if isinstance(node, (dict, list)):
                return set().union(*map(names, node.values() if isinstance(node, dict) else node))
            return {node, f'can_{node}'} if isinstance(node, str) else set()

        numbered = {name for name in definitions if name in self._lost_helpers and '__' in name}
        if not numbered:
            return definitions
        kept = set(definitions) - numbered
        reached = names(rules).union(*(names(definitions[name]) for name in kept))
        while new := (numbered - kept) & reached:
            kept |= new
            reached = reached.union(*(names(definitions[name]) for name in new))
        return {name: definition for name, definition in definitions.items() if name in kept}

    def get_helper_definitions(self, world) -> Dict[str, Any]:
        """
        Extract helper function definitions and return them as rule structures.

        This method automatically finds and analyzes helper functions from the
        modules specified in HELPER_MODULES, converting them to rule structures
        that the frontend can evaluate directly.

        Helper discovery works in two ways:
        1. Automatic: Helpers discovered during rule analysis (via register_helper_usage)
        2. Manual: Helpers listed in HELPERS_TO_EXPORT_WHITELIST

        The blacklist (HELPERS_TO_EXPORT_BLACKLIST) excludes helpers from export.

        For worldgen worlds, helper functions are analyzed directly from the
        Rules.py module's Python code, converting them to AST format.

        Args:
            world: The world object for this player

        Returns:
            A dictionary mapping helper names to their rule definitions.
            Example: {"can_cut_half": {"type": "item_check", "item": "Cutter"}}
        """
        # Auto-extract helpers for rule_builder custom Rule subclasses (e.g. Baba
        # Is You's HasBlossoms). Empty for non-rule_builder worlds. Seeded into
        # the result so it survives every return path below; explicit helper
        # analysis wins on a name collision (handled by the merges below).
        custom_rule_helpers = self._analyze_custom_rules()

        # Check for worldgen worlds first - analyze helper functions from their Rules.py module
        try:
            if self.is_worldgen_world(world):
                # This is a worldgen world - analyze helper functions from Rules.py
                # world_module is like 'worlds.ahit_worldgen' - we need 'worlds.ahit_worldgen.Rules'
                world_module = type(world).__module__
                rules_module_name = world_module + '.Rules'
                try:
                    rules_module = importlib.import_module(rules_module_name)
                    worldgen_helpers = self._analyze_worldgen_helpers(rules_module, world)
                    # custom Rule subclasses apply to worldgen worlds too;
                    # explicit worldgen helpers win on a name collision.
                    worldgen_helpers = {**custom_rule_helpers, **worldgen_helpers}
                    if worldgen_helpers:
                        logger.debug(f"Analyzed {len(worldgen_helpers)} helper definitions from worldgen Rules.py")
                        return dict(sorted(worldgen_helpers.items()))
                except ImportError as e:
                    logger.debug(f"Could not import worldgen Rules module: {e}")
        except Exception as e:
            logger.debug(f"Error checking for worldgen helpers: {e}")

        # Import analyze_rule here to avoid circular imports
        from exporter.analyzer import analyze_rule
        from exporter.analyzer.object_params import OBJECT_PARAMS_KEY, RECEIVER_KEY

        # Seed with custom rule helpers so they're included via every return path.
        helper_definitions = dict(custom_rule_helpers)

        # Get helper configuration
        whitelist = self.get_helpers_to_export_whitelist()
        blacklist = self.get_helpers_to_export_blacklist()
        helper_modules = self.get_helper_modules()

        # Determine which helpers to export based on AUTO_EXPORT_DISCOVERED_HELPERS
        # When False (default), only whitelisted helpers are exported
        # When True, discovered helpers are also exported (minus blacklist)
        # Auto-preserved helpers (from AUTO_PRESERVE_LARGE_HELPERS) are always exported
        auto_preserved = self._auto_preserved_helpers if hasattr(self, '_auto_preserved_helpers') else set()
        if self.AUTO_EXPORT_DISCOVERED_HELPERS:
            discovered = self.get_discovered_helpers()
            helpers_to_export = discovered | whitelist | auto_preserved
        else:
            helpers_to_export = whitelist | auto_preserved

        # Collect modules to load - both manually specified and auto-discovered
        auto_discovered_modules = set(self.get_discovered_helper_modules().values())
        all_module_paths = set(helper_modules) | auto_discovered_modules

        if not helpers_to_export or not (all_module_paths or self._lost_helpers):
            return helper_definitions

        # Load helper modules
        loaded_modules = []
        for module_path in all_module_paths:
            module = self._import_helper_module(module_path)
            if module is not None:
                loaded_modules.append(module)

        if not loaded_modules and not self._lost_helpers:
            return helper_definitions

        # Process helpers iteratively to discover nested helper dependencies
        # When analyzing a helper, it may call other helpers which get registered
        # Keep iterating until no new helpers are discovered
        processed_helpers: Set[str] = set()

        for iteration in range(MAX_HELPER_DISCOVERY_ITERATIONS):
            # Get current set of helpers to export (may grow as we discover new ones)
            # Include auto-preserved helpers in each iteration (they may grow too)
            auto_preserved = self._auto_preserved_helpers if hasattr(self, '_auto_preserved_helpers') else set()
            if self.AUTO_EXPORT_DISCOVERED_HELPERS:
                discovered = self.get_discovered_helpers()
                current_helpers = discovered | whitelist | auto_preserved
            else:
                current_helpers = whitelist | auto_preserved

            # Find helpers that haven't been processed yet
            new_helpers = current_helpers - processed_helpers - blacklist

            if not new_helpers:
                logger.debug(f"Helper discovery complete after {iteration + 1} iteration(s)")
                break

            logger.debug(f"Iteration {iteration + 1}: Processing {len(new_helpers)} new helpers: {new_helpers}")

            for helper_name in new_helpers:
                processed_helpers.add(helper_name)

                # A function the calls handed over, bound to its object when it is a method
                lost = self._lost_helpers.get(helper_name)
                helper_func = getattr(lost, '__func__', lost)
                receiver_param = None
                receiver_vars: Dict[str, Any] = {}
                if isinstance(lost, types.MethodType):
                    receiver_param = helper_func.__code__.co_varnames[0]
                    receiver_vars = {RECEIVER_KEY: (helper_func, receiver_param, lost.__self__)}
                    # The world's own attributes stay references, as in every other helper
                    if lost.__self__ is not self.world:
                        receiver_vars[receiver_param] = lost.__self__

                # Otherwise find it in one of the loaded modules:
                # first module-level functions, then class methods
                if helper_func is None:
                    for module in loaded_modules:
                        helper_func = self._find_in_module(module, helper_name)
                        if helper_func is not None:
                            break

                # Fallback: check if this is a method on the World class itself
                # This handles games like Dark Souls 3 where helper methods like _can_get
                # are defined on the World class in __init__.py (which is skipped by module discovery)
                if helper_func is None and self.world is not None:
                    if hasattr(self.world, helper_name):
                        method = getattr(self.world, helper_name)
                        if callable(method):
                            # Get the underlying function from the bound method
                            helper_func = getattr(method, '__func__', method)
                            logger.debug(f"Found helper '{helper_name}' as method on World class")

                # Parameters the calls fill with the player's world or options: the body reads their values
                object_params = self.get_object_params(helper_name)

                # Check if we have a cached definition (from auto-preservation due to size)
                cached_def = self.get_cached_helper(helper_name) if lost is None else None
                if cached_def is not None:
                    # Apply game-specific rule expansion to cached definitions
                    # (e.g., TWW state method replacement, civ_6 subscript resolution)
                    if hasattr(self, 'expand_rule') and callable(self.expand_rule):
                        cached_def = self.expand_rule(cached_def)

                    # Extract parameter names and defaults from the function (excluding state, player, world, self)
                    params = []
                    defaults = {}
                    if helper_func and hasattr(helper_func, '__code__'):
                        all_params = helper_func.__code__.co_varnames[:helper_func.__code__.co_argcount]
                        params = [p for p in all_params if p not in ('state', 'player', 'world', 'self')
                                  and p not in object_params]

                        # Extract default values for parameters
                        if hasattr(helper_func, '__defaults__') and helper_func.__defaults__:
                            func_defaults = helper_func.__defaults__
                            num_defaults = len(func_defaults)
                            params_with_defaults = all_params[-num_defaults:]
                            for param_name, default_value in zip(params_with_defaults, func_defaults):
                                if param_name in params:
                                    if isinstance(default_value, (bool, int, float, str, type(None))):
                                        defaults[param_name] = default_value

                    # Store with params if the helper has parameters
                    if params:
                        helper_def = {
                            'params': params,
                            'body': cached_def
                        }
                        if defaults:
                            helper_def['defaults'] = defaults
                        # Add param_mappings: prefer manual definition, fallback to auto-discovered
                        if helper_name in self.HELPER_PARAM_MAPPINGS:
                            helper_def['param_mappings'] = self.HELPER_PARAM_MAPPINGS[helper_name]
                        elif hasattr(self, 'get_discovered_param_mappings'):
                            discovered = self.get_discovered_param_mappings(helper_name)
                            if discovered:
                                helper_def['param_mappings'] = discovered
                                logger.debug(f"Using auto-discovered param_mappings for '{helper_name}': {discovered}")
                        helper_definitions[helper_name] = helper_def
                        logger.debug(f"Using cached definition for helper '{helper_name}' with params {params}, defaults {defaults}")
                    else:
                        helper_definitions[helper_name] = cached_def
                        logger.debug(f"Using cached definition for helper '{helper_name}': {cached_def}")
                    continue

                if helper_func is None:
                    # Not found in helper modules - this is normal for built-in helpers
                    # like 'has', 'count', etc. that the frontend implements directly
                    logger.debug(f"Helper function '{helper_name}' not found in helper modules (may be a built-in)")
                    continue

                # Skip built-in functions (e.g., math.floor imported at module level)
                # These can't be analyzed via source inspection and are typically
                # handled directly by the frontend rule engine
                if inspect.isbuiltin(helper_func):
                    logger.debug(f"Helper '{helper_name}' is a built-in function, skipping analysis (handled by frontend)")
                    continue

                # Check if this is an enum class (e.g., Difficulty, HatType)
                # Enum constructors like Difficulty(value) are essentially identity functions
                # for rule purposes - they take a numeric value and return the enum member,
                # but for comparisons we only care about the underlying numeric value.
                if isinstance(helper_func, type) and issubclass(helper_func, enum.Enum):
                    logger.debug(f"Helper '{helper_name}' is an enum class - exporting as identity function")
                    # Export as a simple passthrough: takes one arg and returns it
                    # This allows Difficulty(world.options.LogicDifficulty) to work correctly
                    helper_definitions[helper_name] = {
                        'params': ['value'],
                        'body': {'type': 'name', 'name': 'value'}
                    }
                    continue

                # Check if this is a regular class (non-enum)
                # Classes like SMBool can't be analyzed via source inspection since they
                # don't have __code__ attributes. These classes are typically constructors
                # that the frontend implements directly.
                if isinstance(helper_func, type):
                    logger.debug(f"Helper '{helper_name}' is a class - skipping analysis (frontend-implemented)")
                    continue

                # Note: We previously checked for "dynamic for loops" here and blocked export.
                # Now that for_iter with tuple unpacking, map(), and dict methods are supported,
                # we allow the analysis to proceed. If the analyzer can't handle a specific case,
                # it will return an error or unsupported result.

                # Analyze the function to get its rule structure
                # This may discover new helpers via register_helper_usage
                # Use preserve_parameter_names=True so that default parameter values
                # are kept as name references (not inlined) for runtime resolution
                try:
                    rule = analyze_rule(
                        rule_func=helper_func,
                        closure_vars={**receiver_vars,
                                      **({**object_params, OBJECT_PARAMS_KEY: object_params} if object_params else {})},
                        game_handler=self,
                        player_context=world.player if hasattr(world, 'player') else None,
                        preserve_parameter_names=True
                    )

                    # Clean up the rule - resolve item names, convert state methods to rule types
                    rule = self._clean_helper_rule(rule, world)

                    # Expand helper calls in the rule (game-specific expansions)
                    if rule is not None and hasattr(self, 'expand_rule') and callable(self.expand_rule):
                        rule = self.expand_rule(rule)

                    if receiver_param in receiver_vars and self._names_object(rule, receiver_param):
                        logger.warning(f"Helper '{helper_name}' uses '{receiver_param}' in a way that has no JSON "
                                       f"form; leaving its body out, so the rule stays closed")
                        continue

                    if rule and rule.get('type') != 'error':
                        # Extract parameter names and defaults from the function (excluding state, player, world, self)
                        params = []
                        defaults = {}
                        if hasattr(helper_func, '__code__'):
                            all_params = helper_func.__code__.co_varnames[:helper_func.__code__.co_argcount]
                            params = [p for p in all_params if p not in ('state', 'player', 'world', 'self')
                                      and p not in object_params and p != receiver_param]

                            # Extract default values for parameters
                            if hasattr(helper_func, '__defaults__') and helper_func.__defaults__:
                                func_defaults = helper_func.__defaults__
                                # Defaults apply to the last N parameters
                                num_defaults = len(func_defaults)
                                params_with_defaults = all_params[-num_defaults:]
                                for param_name, default_value in zip(params_with_defaults, func_defaults):
                                    if param_name in params:  # Only include if it's not state/player/world
                                        # Only include simple JSON-serializable defaults
                                        if isinstance(default_value, (bool, int, float, str, type(None))):
                                            defaults[param_name] = default_value

                        # Store with params if the helper has parameters, otherwise just the rule
                        if params:
                            helper_def = {
                                'params': params,
                                'body': rule
                            }
                            if defaults:
                                helper_def['defaults'] = defaults
                            # Add param_mappings: prefer manual definition, fallback to auto-discovered
                            if helper_name in self.HELPER_PARAM_MAPPINGS:
                                helper_def['param_mappings'] = self.HELPER_PARAM_MAPPINGS[helper_name]
                            elif hasattr(self, 'get_discovered_param_mappings'):
                                discovered = self.get_discovered_param_mappings(helper_name)
                                if discovered:
                                    helper_def['param_mappings'] = discovered
                                    logger.debug(f"Using auto-discovered param_mappings for '{helper_name}': {discovered}")
                            helper_definitions[helper_name] = helper_def
                            logger.debug(f"Exported helper '{helper_name}' with params {params}, defaults {defaults}: {rule}")
                        else:
                            helper_definitions[helper_name] = rule
                            logger.debug(f"Exported helper '{helper_name}': {rule}")
                    else:
                        logger.warning(f"Failed to analyze helper '{helper_name}': {rule}")
                except Exception as e:
                    logger.error(f"Error analyzing helper '{helper_name}': {e}")
        else:
            logger.warning(f"Helper discovery reached max iterations ({MAX_HELPER_DISCOVERY_ITERATIONS}), may have circular dependencies")

        # Generate helpers from DICT_SUM_HELPERS configuration
        # These are helpers that sum values from item->value mappings
        # DICT_SUM_HELPERS overrides existing definitions because:
        # 1. The original helper may be too complex for frontend evaluation (loops, closures, etc.)
        # 2. DICT_SUM_HELPERS specifically provides simplified, evaluable versions
        # 3. The game exporter explicitly configures this to replace the complex version
        if hasattr(self, 'DICT_SUM_HELPERS') and self.DICT_SUM_HELPERS:
            for helper_name, mapping_name in self.DICT_SUM_HELPERS.items():
                if helper_name in helper_definitions:
                    logger.debug(f"DICT_SUM_HELPERS['{helper_name}'] overriding existing definition")

                helper_definitions[helper_name] = self._generate_dict_sum_helper(mapping_name)
                logger.debug(f"Generated sum helper '{helper_name}' from DICT_SUM_HELPERS")

        # Sort alphabetically for consistent output
        return dict(sorted(helper_definitions.items()))

    def _generate_dict_sum_helper(self, mapping_name: str) -> Dict[str, Any]:
        """
        Generate a sum_of helper that iterates over an item->value mapping.

        The generated helper sums values for items the player has:
        sum(value for item, value in mapping.items() if state.has(item))

        Args:
            mapping_name: The name of the setting containing the item->value dict

        Returns:
            A helper definition dict with params and body
        """
        return {
            'params': [],
            'body': {
                'type': 'sum_of',
                'iterator_info': {
                    'target': {
                        'type': 'tuple',
                        'elements': [
                            {'type': 'name', 'name': 'item_name'},
                            {'type': 'name', 'name': 'value'}
                        ]
                    },
                    'iterator': {
                        'type': 'method_call',
                        'object': {'type': 'world_attribute', 'attribute': mapping_name},
                        'method': 'items',
                        'args': []
                    }
                },
                'element_rule': {
                    'type': 'conditional',
                    'test': {
                        'type': 'item_check',
                        'item': {'type': 'name', 'name': 'item_name'}
                    },
                    'if_true': {'type': 'name', 'name': 'value'},
                    'if_false': {'type': 'constant', 'value': 0}
                }
            }
        }

    def _clean_helper_rule(self, rule: Optional[Dict[str, Any]], world) -> Optional[Dict[str, Any]]:
        """
        Clean up a helper rule by resolving attribute nodes and simplifying structure.

        This handles cases where the analyzer produces attribute nodes like
        ITEMS.cutter that need to be resolved to actual item names, and converts
        state method calls (has, has_any, has_all) to rule types the frontend
        can evaluate directly.

        Args:
            rule: The rule dictionary to clean up
            world: The world object for context

        Returns:
            The cleaned up rule dictionary
        """
        if not rule or not isinstance(rule, dict):
            return rule

        rule_type = rule.get('type')

        # Resolve item_check with attribute-based item names
        if rule_type == 'item_check':
            item = rule.get('item')
            if isinstance(item, dict) and item.get('type') == 'attribute':
                resolved_item = self._resolve_item_attribute(item)
                if resolved_item:
                    rule['item'] = resolved_item
            return rule

        # Handle state.has(item, player) -> item_check
        if rule_type == 'state_method' and rule.get('method') == 'has':
            args = rule.get('args', [])
            if len(args) >= 1:
                item_arg = args[0]
                if isinstance(item_arg, dict) and item_arg.get('type') == 'attribute':
                    resolved_item = self._resolve_item_attribute(item_arg)
                    if resolved_item:
                        return {'type': 'item_check', 'item': resolved_item}
                elif isinstance(item_arg, dict) and item_arg.get('type') == 'constant':
                    return {'type': 'item_check', 'item': item_arg.get('value')}
            return rule

        # Handle state.has_any((items), player) -> or of item_checks
        if rule_type == 'state_method' and rule.get('method') == 'has_any':
            args = rule.get('args', [])
            if len(args) >= 1:
                items_arg = args[0]
                items = self._resolve_items_collection(items_arg)
                if items:
                    return {
                        'type': 'or',
                        'conditions': [{'type': 'item_check', 'item': item} for item in items]
                    }
            return rule

        # Handle state.has_all((items), player) -> and of item_checks
        if rule_type == 'state_method' and rule.get('method') == 'has_all':
            args = rule.get('args', [])
            if len(args) >= 1:
                items_arg = args[0]
                items = self._resolve_items_collection(items_arg)
                if items:
                    return {
                        'type': 'and',
                        'conditions': [{'type': 'item_check', 'item': item} for item in items]
                    }
            return rule

        # Handle state.can_reach_location(location, player) -> location_check
        if rule_type == 'state_method' and rule.get('method') == 'can_reach_location':
            args = rule.get('args', [])
            if len(args) >= 1:
                location_arg = args[0]
                # Handle both constant and name (parameter reference) types
                if isinstance(location_arg, dict):
                    if location_arg.get('type') == 'constant':
                        return {'type': 'location_check', 'location': location_arg.get('value')}
                    elif location_arg.get('type') == 'name':
                        # Parameter reference - keep as location_check with the name node
                        return {'type': 'location_check', 'location': location_arg}
                elif isinstance(location_arg, str):
                    return {'type': 'location_check', 'location': location_arg}
            return rule

        # Handle state.can_reach_entrance(entrance, player) -> can_reach_entrance
        if rule_type == 'state_method' and rule.get('method') == 'can_reach_entrance':
            args = rule.get('args', [])
            if len(args) >= 1:
                entrance_arg = args[0]
                # Handle both constant and complex types (like f_string)
                if isinstance(entrance_arg, dict):
                    if entrance_arg.get('type') == 'constant':
                        return {'type': 'can_reach_entrance', 'entrance': entrance_arg.get('value')}
                    elif entrance_arg.get('type') in ('name', 'f_string'):
                        # Parameter reference or f-string - keep the node
                        return {'type': 'can_reach_entrance', 'entrance': entrance_arg}
                elif isinstance(entrance_arg, str):
                    return {'type': 'can_reach_entrance', 'entrance': entrance_arg}
            return rule

        # Recursively clean conditions
        if rule_type in ['and', 'or']:
            rule['conditions'] = [self._clean_helper_rule(c, world) for c in rule.get('conditions', [])]
            return rule

        if rule_type == 'not':
            rule['condition'] = self._clean_helper_rule(rule.get('condition'), world)
            return rule

        return rule

    def _resolve_item_attribute(self, attr_node: Dict[str, Any]) -> Optional[str]:
        """
        Resolve an attribute node (like ITEMS.cutter) to an item name string.

        Searches through the modules specified in ITEM_NAME_MODULES for classes
        that have the matching attribute.

        Args:
            attr_node: The attribute node dictionary from the analyzer

        Returns:
            The resolved item name string, or None if not found
        """
        if not attr_node or attr_node.get('type') != 'attribute':
            return None

        attr_name = attr_node.get('attr')
        obj = attr_node.get('object', {})

        # Get the class name (e.g., 'ITEMS')
        class_name = None
        if obj.get('type') == 'name':
            class_name = obj.get('name')

        if not class_name or not attr_name:
            return None

        # Search through item name modules for the class and attribute
        for module_path in self.get_item_name_modules():
            try:
                module = importlib.import_module(module_path)
                if hasattr(module, class_name):
                    item_class = getattr(module, class_name)
                    if hasattr(item_class, attr_name):
                        return getattr(item_class, attr_name)
            except ImportError:
                pass

        return None

    def _resolve_items_collection(self, collection_node: Dict[str, Any]) -> Optional[List[str]]:
        """
        Resolve a tuple/list/set of item attributes to a list of item name strings.

        Handles:
        - Constant nodes with list/tuple values (already resolved by analyzer)
        - Tuple/list/set nodes with attribute or constant elements
        - Set nodes used in has_any/has_all patterns

        Args:
            collection_node: The collection node dictionary from the analyzer

        Returns:
            A list of item name strings, or None if not resolvable
        """
        if not collection_node:
            return None

        items = []
        node_type = collection_node.get('type')

        # Handle constant type with list/tuple value (already resolved by analyzer)
        if node_type == 'constant':
            value = collection_node.get('value')
            if isinstance(value, (list, tuple)):
                return list(value)

        # Handle tuple, list, or set types
        if node_type in ('tuple', 'list', 'set'):
            elements = collection_node.get('elements', [])
            for elem in elements:
                if elem.get('type') == 'attribute':
                    item_name = self._resolve_item_attribute(elem)
                    if item_name:
                        items.append(item_name)
                elif elem.get('type') == 'constant':
                    value = elem.get('value')
                    if isinstance(value, str):
                        items.append(value)

        return items if items else None

    # These methods are expected to be provided by the main handler class
    def is_worldgen_world(self, world=None) -> bool:
        """Check if this is a worldgen world. Stub for mixin."""
        return False

    def get_helpers_to_export_whitelist(self) -> Set[str]:
        """Return the helper whitelist. Stub for mixin."""
        return set()

    def get_helpers_to_export_blacklist(self) -> Set[str]:
        """Return the helper blacklist. Stub for mixin."""
        return set()

    def get_helper_modules(self) -> List[str]:
        """Return the list of helper modules. Stub for mixin."""
        return []

    def get_item_name_modules(self) -> List[str]:
        """Return the list of item name modules. Stub for mixin."""
        return []

    def get_discovered_helpers(self) -> Set[str]:
        """Return the set of discovered helpers. Stub for mixin."""
        return set()

    def get_discovered_helper_modules(self) -> Dict[str, str]:
        """Return the dict of discovered helper modules. Stub for mixin."""
        return {}

    def get_cached_helper(self, helper_name: str) -> Optional[Dict[str, Any]]:
        """Get a cached helper definition. Stub for mixin."""
        return None

    def expand_rule(self, rule: Dict[str, Any], _depth: int = 0) -> Dict[str, Any]:
        """Expand a rule. Stub for mixin."""
        return rule
