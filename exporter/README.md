# Exporter

The exporter converts Archipelago game logic — Python rules, regions, items, locations, and options — into JSON files that the [web frontend](../frontend/README.md) uses for item tracking and logic visualization. It is the bridge between Archipelago's Python-based randomizer and the browser-based tracker.

## How It Works

During seed generation (`python Generate.py ...`), Archipelago builds an in-memory `MultiWorld` object containing all the game logic: which items exist, which locations are available, what rules govern access, and how regions connect. The exporter hooks into this process (via the `json_tools_installer` post-output hook) and converts that Python object graph into JSON.

The core of this conversion is **rule analysis**: Python access-rule functions (lambdas like `lambda state: state.has('Sword')`) are decompiled via AST analysis into a portable JSON representation (e.g., `{"type": "has", "args": ["Sword"]}`). Most games need no code of their own; a few have a game-specific handler.

The exporter produces two main output formats:
- **Rules JSON** — A complete JSON export of rules, regions, items, locations, and options. Available in Rule Builder format (default) or Archipelago-CC AST format.
- **Pickle** — A compressed `dill` pickle of the entire `MultiWorld` object, preserving lambdas and closures directly. Faster to load since no regeneration is needed.

For worlds created by the frontend's [procgen pipeline](../docs/json/developer/procgen/architecture.md), the base handler also re-injects the procgen-specific top-level keys (`preset_sidecars`, `procgen_metadata`, `loop_costs` — all three per-player maps, each package's file merged under its exporting player) from the world package's `_worldgen_*.json` sidecar files, so a multiworld export of a generated world stays playable in the frontend ([The Python round-trip](../docs/json/developer/procgen/architecture.md#the-python-round-trip)). It does the same for the page blocks `flash_panel` and `region_atlas`, and for an Action Nodes world's `action_nodes` block. The upstream Seedling world ships no package files, so its `flash_panel` comes from `games/unofficial/seedling.py`, which reads the shared wiring `frontend/modules/procgenPipeline/flashPanelWiring.json`.

## Usage

The exporter runs automatically during seed generation when enabled in `host.yaml`. No manual invocation is needed for normal use.

### Enabling Export

Configure which exports to produce in `host.yaml` under `json_tools`:

```yaml
json_tools:
  save_rules_json: true           # Export rules as JSON
  rules_json_format: "rule_builder" # "rule_builder", "ast", or "both"
  save_tracker_pickle: true       # Export multiworld as pickle
  update_frontend_presets: true   # Copy exports to frontend/presets/
  save_sphere_log: true           # Export sphere log (playthrough data)
```

Or use a preset to configure common combinations:

```bash
python scripts/setup/update_host_settings.py full-spoilers    # enables rules JSON + sphere log
python scripts/setup/update_host_settings.py ut-pickle         # enables pickle export
```

### Running Seed Generation

Once configured, just run seed generation as normal:

```bash
python Generate.py --weights_file_path "Templates/GameName.yaml" --multi 1 --seed 1
```

The exporter runs automatically after generation completes. Output goes to the same directory as other seed files, and optionally copies to `frontend/presets/` for the web tracker.

### Programmatic Use

```python
from exporter import export_game_rules

# Export rules for a generated multiworld
export_game_rules(
    multiworld,
    output_dir="frontend/presets/",
    filename_base="rules",
    rules_json_format="rule_builder"  # or "ast" or "both"
)
```

**Format fallback.** If `rule_builder` or `both` is requested and the Rule Builder output cannot be produced — the converter (`exporter/converter`) or the extended `rule_builder` fails to import, or conversion raises — the exporter still writes the rules in **AST format** (kept deliberately). It is never silent: (1) a log line names the requested and written format and the cause (exception type, message and raising `file:line`; an import failure's full traceback is logged once per process) — at ERROR, except an import-time fallback on a compiled install, which is expected and logs at WARNING (its traceback at DEBUG); a conversion error is always ERROR; (2) every slot's `exporter["<player>"]` block in the file gets a `format_fallback` record `{requested, written, reason, rule_builder_output}` (`rule_builder_output: "dropped"` when `both` lost its Rule Builder half; the `_rules-ast.json` is still written) — declared in `frontend/schema/rules.schema.json` and absent on a normal export; (3) a `Generate.py` run ends with `WARNING: N rules file(s) written in ast instead of <requested>: <paths>`. On a compiled Archipelago install, where the extended Rule Builder cannot load, this fallback is expected on every run (hence WARNING there; the record and the summary line are unchanged). Implementation: `exporter/format_fallback.py`.

## Pickle Export

The pickle exporter provides an alternative export format that preserves the multiworld object directly, including lambdas and closures in access rules. This is faster than JSON-based worldgen tracking since no regeneration is needed.

```python
from exporter import export_multiworld_pickle

# Export multiworld as pickle for tracker use
export_multiworld_pickle(
    multiworld,
    output_dir="frontend/presets/game/AP_seed/",
    filename_base="AP_seed",
    save_presets=True
)
```

### Output Files

| File | Description |
|------|-------------|
| `{filename_base}.pkl.gz` | Gzip-compressed dill pickle of the multiworld |
| `{filename_base}_pickle_meta.json` | JSON metadata for discovery and validation |

### Metadata Format

The metadata JSON contains:
- `schema_version`: Metadata format version
- `archipelago_version`: Archipelago version used for generation
- `generation_seed`: Numeric seed value
- `seed_name`: Seed name string (e.g., "14089154938208861744")
- `players`: Per-player info (name, game, world_directory)

### Settings

Enable pickle export in `host.yaml`:

```yaml
general_options:
  save_tracker_pickle: true
```

Or use the `ut-pickle` preset:

```bash
python scripts/setup/update_host_settings.py ut-pickle
```

### Loading Pickles

```python
from exporter import load_multiworld_pickle, find_pickle_for_seed

# Load directly from path
multiworld = load_multiworld_pickle("path/to/AP_seed.pkl.gz")

# Find and load by seed name
pickle_path = find_pickle_for_seed("14089154938208861744", game_directory="adventure")
if pickle_path:
    multiworld = load_multiworld_pickle(pickle_path)
```

### Requirements

Pickle export requires the `dill` library for serializing lambdas:

```
dill>=0.3.8
```

## Directory Structure

```
exporter/
├── exporter.py              # Main export orchestrator
├── pickle_exporter.py       # Pickle-based multiworld export
├── constants.py             # Safety limits & configuration
├── rule_repair.py           # Last step: reads every rule again from the game's own function
├── sphere_logger.py         # Sphere tracking during generation
├── profiling.py             # Performance profiling
│
├── analyzer/                # Python → JSON rule conversion
│   ├── analysis.py          # Main entry point: analyze_rule()
│   ├── rule_analyzer.py     # Core AST visitor (RuleAnalyzer)
│   ├── expression_resolver.py
│   ├── cache.py
│   ├── rule_completeness.py # Which rules are visibly incomplete
│   ├── built_rules/         # The reader used by rule_repair.py
│   └── ast_visitors/        # Modular AST node handlers
│
├── converter/               # Bidirectional format conversion
│   ├── cli.py               # Command-line interface
│   ├── python_to_json.py    # Python → JSON
│   ├── json_to_python.py    # JSON → Python
│   ├── ast_to_rule_builder.py
│   └── rule_builder_to_ast.py
│
└── games/                   # Export handlers
    ├── base/                # Base classes & mixins, and GenericGameExportHandler (default)
    ├── official/            # Handlers of games that ship with Archipelago
    └── unofficial/          # Handlers of other games
```

## Key Components

### Analyzer (`analyzer/`)

Converts Python rule functions to JSON rule trees using AST analysis.

```python
from exporter.analyzer import analyze_rule

# Analyze a rule function
rule_dict = analyze_rule(
    rule_func=lambda state: state.has('Sword'),
    game_handler=handler,
    player_context=1
)
# Result: {"type": "has", "args": ["Sword"]}
```

**Key files:**
- `analysis.py` - Main API entry point
- `rule_analyzer.py` - `RuleAnalyzer` class that traverses Python AST
- `ast_visitors/` - Modular visitors for different AST node types

### Reading every rule from the game's own function (`rule_repair.py`, `analyzer/built_rules/`)

When the analyzer and the game handlers are done, `reread_rules()` goes through each player's locations and exits once more. The reader walks the rule function itself, with the values it really holds in this seed (options, item names, other functions), so only what depends on the collected items is left in the rule. It does this for every game and has no list of game names.

- **What it can't read stays as it was.** A rule is refused rather than guessed, for instance when it uses a counter that the page doesn't know.
- **Named helpers stay calls.** A named function or method of the game becomes a `helper` node, with its body once in the player's `helpers`. A second body for the same name, or a name that the page uses itself, gets a number: `can_dive__2`. Old helpers that nothing calls any more are left out.
- **Size limit, per player.** If the file would get more than twice as large and more than 1 MB larger than with only the visibly incomplete rules read, only those are read. The limit doesn't count if a rule would then stay without a readable form.
- **The goal too.** `reread_goal()` then reads each player's goal (`completion_condition`) in the same way and writes it without helpers, because the page checks a goal against the held items alone. A goal that asks about a region or a location stays without an answer there; a goal the reader can't read, a Rule Builder goal and a goal reached from the start stay as they were.
- **In the log:** `Rules of player 1 read from the game's own code: {'incomplete': 90, 'read': 304}`. With `--log_level debug` each refused rule is listed with the reason.

### Converter (`converter/`)

Bidirectional conversion between rule formats.

```bash
# CLI usage
python -m exporter.converter input.json -o output.json --format cc
python -m exporter.converter --python "state.has('Sword')" --to-json
```

**Supported conversions:**
- Python code ↔ Archipelago-CC JSON format
- Archipelago-CC ↔ Rule Builder format

See `converter/README.md` for detailed usage.

⚠ `converter/` is a lighter, separate re-implementation. For the conversion an
export actually performs, use `script_api.py` below.

### Script API (`script_api.py`)

Python source ⇄ the rules.json `helpers` format, through the production code
paths: `python_to_helpers(source)` runs this analyzer the way an export runs it
on a worldgen `Rules.py` (calls between the script's functions stay
`{"type": "helper"}` references; parameters and defaults become
`params`/`defaults`), and `helpers_to_python(helpers, rules=None)` runs
world_generator's helper codegen (a rules document supplies the option
definitions — without them an option reads back as a world attribute). Both
return `{helpers|code, warnings, errors}`.

The frontend runs it under Pyodide (`frontend/modules/helperScript/`), serving
only the files `scripts/build/helper-script-files.mjs` lists, so that subset
must import nothing outside the standard library — no `BaseClasses`, `worlds`,
`Utils`, or `exporter.exporter` (hence the lazy `exporter/__init__.py`).
`test/test_exporter_script_api.py` holds it to that under `python -I -S`.

⚠ `python_to_helpers` IMPORTS the source (the analyzer reads functions through
`inspect`), so its top-level statements run.

### Game Handlers (`games/`)

Game-specific export customization, for the few games that still need it. `rule_repair.py` reads the rules from the game's own code, so a new game should first be tried without a handler. A handler can:
- Define which helpers to export
- Customize option handling
- Provide game-specific rule transformations

```python
from exporter.games import get_game_export_handler

# Get handler for a world (falls back to GenericGameExportHandler)
handler = get_game_export_handler(world=my_world)
```

**Creating a custom handler:**

```python
from exporter.games.base import GenericGameExportHandler

class MyGameHandler(GenericGameExportHandler):
    GAME_NAME = "My Game"
    HELPER_MODULES = ['worlds.mygame.rules']
    EXPORTED_OPTIONS = ['difficulty', 'starting_items']
    AUTO_EXPORT_DISCOVERED_HELPERS = True
```

The handlers there are: `ls exporter/games/official exporter/games/unofficial`. A file is found by its name, which is the world's folder name.

## Configuration

### Handler Configuration Options

| Option | Default | Description |
|--------|---------|-------------|
| `GAME_NAME` | World class name | Display name for the game |
| `HELPER_MODULES` | `[]` | Modules containing helper functions |
| `EXPORTED_OPTIONS` | `[]` | Game options to include in export |
| `AUTO_EXPORT_DISCOVERED_HELPERS` | `True` | Auto-export discovered helpers |
| `EXPORT_CHOICE_OPTIONS_AS_NUMERIC` | `True` | Export choices as numbers vs strings |
| `HELPERS_TO_EXPORT_WHITELIST` | `set()` | Explicitly export these helpers |
| `HELPERS_TO_EXPORT_BLACKLIST` | `set()` | Never export these helpers |

### Safety Limits (`constants.py`)

| Constant | Default | Purpose |
|----------|---------|---------|
| `MAX_ANALYZE_RULE_CALLS` | 10000 | Prevent infinite loops |
| `MAX_ANALYZER_OPERATIONS` | 5000 | Limit AST visits per rule |
| `MAX_RULE_EXPANSION_DEPTH` | 100 | Prevent circular helper references |
| `MAX_RULE_SIZE_KB` | 100 | Flag unusually large rules |

## Base Classes & Mixins

The handler system uses composition via mixins:

- **`BaseGameExportHandler`** - Core class with configuration
- **`GenericGameExportHandler`** - Recommended base with intelligent defaults
- **`RuleExpansionMixin`** - Recursive helper expansion
- **`WorldDataMixin`** - Extract world data (items, regions, options)
- **`HelperDiscoveryMixin`** - Auto-discover helper functions
- **`OptionNormalizationMixin`** - Convert options to export format

## World Attribute Auto-Discovery

When `AUTO_DISCOVER_WORLD_ATTRIBUTES` is `True` (the default), the exporter automatically exports simple instance attributes from the world object into the `world.{player}` section of the JSON. This includes dicts, lists, strings, numbers, and booleans set on the world during generation.

One notable use of this is **name substitutions**: if a world sets `self.name_substitutions` (a dict mapping generic names to meaningful names), the exporter includes it in the JSON. The [world generator](../world_generator/README.md#name-substitutions) then applies these substitutions before extraction, so WorldGen worlds get meaningful item/location/region names automatically.

## Output Format

The exporter produces JSON files containing:

- **`rules`** - Location access rules as JSON AST
- **`regions`** - Region definitions and connections
- **`items`** - Item definitions and classifications
- **`locations`** - Location definitions
- **`options`** - Game option values
- **`helpers`** - Exported helper function definitions

## Related Documentation

- **[Format Converter](converter/README.md)** - Bidirectional conversion between Rule Builder and AST formats
- **[JSON Schema](../frontend/schema/README.md)** - Schema documentation for the rules files the exporter produces
- **[World Generator Guide](../docs/json/developer/guides/world-generator.md)** - Convert JSON back to Python worlds
- **[Testing Pipeline](../docs/json/developer/guides/testing-pipeline.md)** - How exports are validated
- **[Rule Types Reference](../docs/json/developer/reference/rule-types-reference.md)** - Supported rule types
- **[Handler Configuration Reference](../docs/json/developer/reference/handler-configuration.md)** - All handler class attributes
- **[State Method Transformations](../docs/json/developer/reference/state-method-transformations.md)** - How Python state calls become JSON
- **[Closure Function Analyzer](../docs/json/developer/reference/closure-function-analyzer.md)** - Closure analysis architecture
- **[Binary Operation Optimizations](../docs/json/developer/reference/binary-op-optimizations.md)** - Compile-time optimizations

## Development

### Running Tests

```bash
# Analyzer tests
python -m pytest exporter/analyzer/test_ast_visitors.py

# Converter tests
python -m pytest exporter/converter/
```

### Profiling

```python
from exporter.profiling import ExporterProfiler

with ExporterProfiler() as profiler:
    export_game_rules(multiworld, ...)

profiler.print_stats()
```
