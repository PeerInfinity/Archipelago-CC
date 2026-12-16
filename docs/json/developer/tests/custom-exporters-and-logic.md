# Custom Exporters and Game Logic

[← Back to Test Results Summary](../test-results/test-results-summary.md)

## Overview

Most games work with the generic exporter and Rule Builder. However, some games have unique structures or complex logic that require custom handling. The test results tables show which games use custom components.

| Column | ✅ Indicator | File Size Indicator |
|--------|--------------|---------------------|
| **Exporter** | Generic exporter | Custom Python exporter |
| **GameLogic** | Generic Rule Builder | Custom JavaScript logic |

## Custom Python Exporter

The **Exporter** column indicates whether a game uses custom export logic or the generic exporter.

### What is an Exporter?

When `Generate.py` creates a randomized game, the **exporter** converts the Python game state into a JSON rules file that the frontend can understand. This JSON file contains:
- All locations and their access rules
- All items and their effects
- Region connections and entrance rules
- Game-specific settings and options

### Generic vs Custom Exporters

| Type | Indicator | Description |
|------|-----------|-------------|
| **Generic** | ✅ | Uses the default export logic in `exporter/generic.py` |
| **Custom** | File size (e.g., "1.8KB") | Has a custom handler in `exporter/games/official/{world}.py` |

### Why Custom Exporters Exist

Some games need custom export handling because:
- **Missing regions**: Some games store regions in non-standard locations that the generic exporter doesn't find (e.g., Aquaria stores secret regions as attributes)
- **Complex rules**: Some access rules require special transformation to be expressed in the Rule Builder format
- **Custom data structures**: Some games use unique data patterns that need special handling

### Example: Aquaria Custom Exporter

```python
# exporter/games/official/aquaria.py
class AquariaGameExportHandler(GenericGameExportHandler):
    """Aquaria stores some regions as world.regions.X attributes
    that aren't added to multiworld.regions. This handler finds
    and adds them during export."""

    MISSING_REGION_ATTRS = [
        'first_secret', 'energy_temple_idol', 'frozen_feil', ...
    ]

    def postprocess_regions(self, multiworld, player):
        # Find and add the missing regions
        for attr_name in self.MISSING_REGION_ATTRS:
            region = getattr(world.regions, attr_name, None)
            if region:
                multiworld.regions.append(region)
```

### Key Files

| File/Directory | Purpose |
|----------------|---------|
| `exporter/generic.py` | Generic export handler (default) |
| `exporter/games/official/` | Custom exporters for official worlds |
| `exporter/games/unofficial/` | Custom exporters for community worlds |

## Custom JavaScript Game Logic

The **GameLogic** column indicates whether a game uses custom frontend logic or the generic Rule Builder.

### What is Game Logic?

The **game logic** is JavaScript code that runs in the frontend to evaluate whether locations are accessible based on the player's current items and game state. The generic rule engine evaluates the access rules; game-specific helpers are exported as JSON definitions in the rules file.

### Generic vs Custom Game Logic

| Type | Indicator | Description |
|------|-----------|-------------|
| **Generic** | ✅ | Uses only the generic helpers in `frontend/modules/shared/gameLogic/generic/`, plus the JSON helper definitions in the rules file's `helpers` block |
| **Custom** | File size | Had a JavaScript module in `frontend/modules/shared/gameLogic/{world}/`. **No game has one any more** (see below) |

### There is no per-game JavaScript logic now

The 12 games that had a per-game module were dropped on 2026-11-29 (js-helpers-removal, the maintainer's ruling): Bomb
Rush Cyberfunk, Jak and Daxter, Lingo, Pokemon Red and Blue, Pokemon Emerald, Secret of Evermore, SMZ3,
Starcraft 2, Stardew Valley, Super Metroid, Yacht Dice and Yu-Gi-Oh! 2006. Their JS module, their committed
preset and their custom Python exporter were removed, with no port. They are on `generation_exclude_list`,
`main_test_exclude_list` and `worldgen_test_exclude_list` in `scripts/data/template-exclude-list.json`.
`worlds/<game>/` and their templates are original Archipelago files and stay.

`gameLogicRegistry.js` now registers Generic only. A game's own helpers travel as JSON definitions:
`snapshotInterface.js` `executeHelper` evaluates the rules file's `helpers[player][name]` body first, and falls
back to the generic JS helpers (`has`, `count`, …) only when there is no body. ALttP has always worked this way.

### Key Files

| File/Directory | Purpose |
|----------------|---------|
| `frontend/modules/shared/ruleEngine/` | The rule engine |
| `frontend/modules/shared/gameLogic/generic/` | Generic game logic functions |
| `frontend/modules/shared/gameLogic/gameLogicRegistry.js` | The registry (Generic only) |

## Statistics

The test results summary pages show statistics for generic vs custom usage:

- **Passing with Generic Exporter**: Games that pass all tests using only the generic exporter
- **Passing with Generic Logic**: Games that pass all tests using only the generic Rule Builder
- **Passing with Both Generic**: Games that pass using both generic components (no custom code)

Higher percentages indicate that the generic systems handle more games without customization.

## Related Documentation

- [Spoiler Tests](./test-spoilers.md)
- [Template Types](./template-types.md)
