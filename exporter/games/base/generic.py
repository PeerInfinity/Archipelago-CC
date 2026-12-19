"""Generic fallback helper expander.

This is the recommended base class for new game export handlers.

GenericGameExportHandler extends BaseGameExportHandler with:
- Recognition of common helper naming patterns (can_*, is_*, open_*, unlock_*)
- LogicMixin pattern expansion (_*_has_item, _*_has_region, etc.)
- AUTO_EXPORT_DISCOVERED_HELPERS enabled by default

To create a new game handler, simply inherit from GenericGameExportHandler
and add a GAME_NAME class attribute:

    class MyGameExportHandler(GenericGameExportHandler):
        GAME_NAME = 'My Game Name'

        # Override methods only when you need custom behavior

The handler will be automatically discovered and registered.
"""

from typing import Dict, Any, List, Optional
from .handler import BaseGameExportHandler
import re
import logging

logger = logging.getLogger(__name__)


class GenericGameExportHandler(BaseGameExportHandler):
    """Fallback expander that intelligently handles game-specific rules.

    This is the recommended base class for new game export handlers.
    Provides intelligent defaults for rule analysis and helper expansion.

    By default, AUTO_EXPORT_DISCOVERED_HELPERS is enabled. Override with False
    if your game has complex helpers that can't be automatically exported.
    """

    # Enable automatic helper export by default for GenericGameExportHandler
    # Most games benefit from this. Override with False if needed.
    AUTO_EXPORT_DISCOVERED_HELPERS = True

    # =========================================================================
    # Hook implementations - these extend Base's expand_rule behavior
    # =========================================================================

    def _expand_helper_by_pattern(self, helper_name: str, args: List[Any]) -> Optional[Dict[str, Any]]:
        """Relabel a helper call by common naming patterns, without guessing what it checks.

        `can_x` becomes the capability "x", which the page turns straight back into a call
        of `can_x`, and `is_x`, `open_x`, `unlock_x` become a generic_helper, also a call.
        `has_x`, `defeat_x` and `slay_x` stay calls: a name says nothing about the item or
        enemy behind it, and a made-up item counts as missing, which opens a `not has_x`.
        Without an exported body the call is undetermined, so the rule stays closed.
        """
        # Check if helper was auto-preserved or explicitly preserved
        is_auto_preserved = (hasattr(self, 'is_auto_preserved_helper') and
                             self.is_auto_preserved_helper(helper_name))
        if is_auto_preserved or self.should_preserve_as_helper(helper_name):
            return None

        # Don't pattern-expand helpers that have arguments - they are parametric
        # functions whose behavior depends on the args and cannot be reduced to a
        # simple item/capability check based on the helper name alone.
        # For example, has_logic_list_building(buildings, index, ...) checks different
        # items depending on args, not a single "Logic_List_Building" item.
        if args:
            return None

        # Try pattern-based expansion
        if self._is_common_helper_pattern(helper_name):
            return self._expand_common_helper(helper_name, args)

        return None

    def _expand_logic_mixin_patterns(self, method_name: str, args: List[Any]) -> Optional[Dict[str, Any]]:
        """Expand LogicMixin naming patterns to rule structures.

        Many games define wrapper methods like _game_has_item(player, item) that
        delegate to state.has(). We expand these inline to their underlying rule types.
        A call with more arguments (a count, say) is left alone: dropping one could open
        the rule too early.
        """
        # Pattern: _*_has_item(player, item) -> item_check
        if method_name.endswith('_has_item') and len(args) == 1:
            item = args[0]
            item_name = item.get('value') if isinstance(item, dict) else item
            logger.debug(f"Expanding LogicMixin {method_name} to item_check for '{item_name}'")
            return {'type': 'item_check', 'item': item_name}

        # Pattern: _*_has_region(player, region) -> can_reach
        if method_name.endswith('_has_region') and len(args) == 1:
            region = args[0]
            region_name = region.get('value') if isinstance(region, dict) else region
            logger.debug(f"Expanding LogicMixin {method_name} to can_reach for '{region_name}'")
            return {'type': 'can_reach', 'region': region_name}

        # Pattern: _*_has_item_and_region(player, item, region) -> and(item_check, can_reach)
        if method_name.endswith('_has_item_and_region') and len(args) == 2:
            item = args[0]
            region = args[1]
            item_name = item.get('value') if isinstance(item, dict) else item
            region_name = region.get('value') if isinstance(region, dict) else region
            logger.debug(f"Expanding LogicMixin {method_name} to and(item_check, can_reach)")
            return {
                'type': 'and',
                'conditions': [
                    {'type': 'item_check', 'item': item_name},
                    {'type': 'can_reach', 'region': region_name}
                ]
            }

        return None

    # =========================================================================
    # Helper methods for the hooks above
    # =========================================================================

    def _is_common_helper_pattern(self, helper_name: str) -> bool:
        """Check if a helper name matches common naming patterns across games."""
        common_patterns = [
            # Item access patterns
            r'^has_.*',
            r'^can_use_.*',
            r'^can_access_.*',
            r'^can_reach_.*',
            r'^has_access_to_.*',
            # General capability patterns
            r'^can_.*',
            r'^is_.*',
            # Game-specific but common
            r'^slay_.*',
            r'^defeat_.*',
            r'^open_.*',
            r'^unlock_.*',
        ]

        for pattern in common_patterns:
            if re.match(pattern, helper_name):
                return True
        return False

    def _expand_common_helper(self, helper_name: str, args: List[Any]) -> Optional[Dict[str, Any]]:
        """Expand common helper functions based on naming convention."""
        # Extract the object of the helper (what it applies to)
        parts = helper_name.split('_')
        action = parts[0] if parts else ''
        subject = '_'.join(parts[1:]) if len(parts) > 1 else ''

        if not subject:
            return None

        # Create appropriate rule based on helper type
        if action in ('has', 'defeat', 'slay'):
            return None
        if action == 'can':
            return {
                'type': 'capability',
                'capability': subject,
                'inferred': True,
                'description': f"Requires ability to {subject.replace('_', ' ')}"
            }

        # Generic helper description when we can't infer more
        return {
            'type': 'generic_helper',
            'name': helper_name,
            'args': args,
            'description': f"Requires {helper_name.replace('_', ' ')}"
        }
