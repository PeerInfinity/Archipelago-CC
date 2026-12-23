# World Generator

The world generator converts JSON rules files into complete, functional Archipelago world packages. Its primary purpose is enabling the [Universal Tracker's worldgen tracking mode](../docs/json/features/universal-tracker.md) — rebuilding a game's logic from exported JSON so the tracker can evaluate reachability and explain rules for any game.

## How It Fits Into Tracking

The standard Universal Tracker works by regenerating a world from YAML template files. This breaks for games with randomized logic (entrance shuffle, random starting locations, etc.) because the regenerated world won't match the actual seed.

The worldgen tracking mode solves this. During seed generation, the [exporter](../exporter/README.md) captures the game's actual logic — items, locations, regions, access rules, options — into a `_rules.json` file. When the tracker connects to a server, it uses the world generator to rebuild the world from that JSON, producing a world that matches the real seed exactly.

Because the rebuilt world uses [Rule Builder](../rule_builder/README.md) objects for all access rules, the tracker gets full `/explain` support — colored rule trees showing why a location is or isn't reachable given your current items. This works for every game, even those without native Rule Builder integration, since all rules are converted to Rule Builder objects during the rebuild.

The tracker's [hybrid mode](../worlds/tracker/docs/hybrid-mode.md) automatically selects the best tracking mode per game based on fuzz test results, trying worldgen first, then falling back to pickle or original regeneration.

## Other Uses

- **Testing and validation** — Generate a worldgen copy of any game and compare its behavior against the original to verify the export pipeline.
- **Bootstrapping new worlds** — Start from an exported rules file and customize the generated code, rather than writing everything from scratch.
- **Procedurally generated worlds** — The frontend's [procgen pipeline](../docs/json/developer/procgen/architecture.md) compiles generated worlds to `rules.json`; the world generator turns those into real APWorlds. Procgen-specific top-level keys (`preset_sidecars`, `procgen_metadata`, `loop_costs` — per-player maps; the package keeps the generated player's entry — and the slot blocks listed in the round-trip page, `action_nodes` among them) are preserved into package-local `_worldgen_*.json` files and re-injected by the exporter at export time, so the round-trip keeps generated worlds playable in the frontend (see [The Python round-trip](../docs/json/developer/procgen/architecture.md#the-python-round-trip)).

Generated worlds use the `_worldgen` suffix by convention (e.g., `tunic_worldgen`) to avoid conflicts with the original world.

## Quick Start

```bash
# Generate a world from exported rules
python -m world_generator frontend/presets/tunic/AP_14089154938208861744/AP_14089154938208861744_rules.json

# Specify output directory and game name
python -m world_generator rules.json -o worlds/mygame_worldgen --game-name "My Game WorldGen"

# Preview without writing files
python -m world_generator rules.json --dry-run
```

## CLI Options

| Option | Description |
|--------|-------------|
| `input` | Path to JSON rules file (required) |
| `-o, --output` | Output directory (default: auto-derived from game name) |
| `--game-name` | Override game name (useful to avoid conflicts) |
| `--force` | Overwrite existing files |
| `--dry-run` | Preview output without writing. With `--apworld`: print the path and size of the file it would write |
| `--lossy` | Emit an always-true placeholder for a rule kind with no codegen path or a helper name with no definition, listing each one (default: fail, naming the kind or helper and the game) |
| `--validate` | Validate JSON and report issues only |
| `--canonical-seed N` | Enable seed=N canonical placement |
| `--player-id` | Player ID to extract for multiworld (default: '1') |
| `--apply-name-substitutions` | Use the readable names the rules file publishes in `name_substitutions`, in a world directory and in an `--apworld` alike ([details](../docs/json/developer/guides/world-generator.md#name-substitutions)) |
| `--apworld DIR` | Write `DIR/<game_directory>.apworld` instead of a world directory. `--output` and `--force` aren't used then: an existing file is replaced |
| `-v, --verbose` | Verbose output |

## Directory Structure

```
world_generator/
├── __init__.py           # Public API exports
├── __main__.py           # CLI entry point
├── cli.py                # Command-line interface
├── generator.py          # Main orchestrator (WorldGenerator)
├── extractors.py         # JSON parsing and data extraction
├── rule_codegen.py       # Rule → Python code generation
├── templates.py          # File template generation
├── json_world_builder.py # Live world instantiation from JSON
├── constants.py          # Configuration constants
└── ext_template/         # Vendored rule_builder compat package (copied
                          # into each generated world as _ext/)
```

## Generated Output

Running the generator creates a complete Archipelago world package:

```
worlds/{game_directory}/
├── __init__.py           # World class (inherits RuleWorldMixin)
├── Items.py              # Item definitions with classifications
├── Locations.py          # Location definitions with regions
├── Regions.py            # Region structure and entrances
├── Rules.py              # Access rules (Rule Builder syntax)
├── Options.py            # Game-specific options
├── archipelago.json      # APWorld manifest
├── _worldgen_options.json # Options for canonical seed
├── _worldgen_rules.json  # The rules document sent in slot_data (see below)
├── _ext/                 # Vendored rule_builder compatibility package
│                         # (fork rule_builder when present, else vanilla
│                         # rule_builder.rules + vendored extras/mixin)
└── docs/en/setup.md      # Setup guide
```

Generated worlds are **self-contained**: all rule-builder names are imported
from the world's own `_ext/` package, which prefers the fork's extended
`rule_builder` and falls back to vanilla Archipelago's `rule_builder.rules`
plus vendored copies of the fork-only rule types and `RuleWorldMixin`
(registered under the world's game name via vanilla's per-game
`CustomRuleRegister`). A generated world therefore runs unchanged on this
fork, on unmodified vanilla Archipelago source (0.6.7+), and on compiled
(frozen) installs when packed as an `.apworld`.

### The rules document in slot_data (`worldgen_rules`)

Every package ships `_worldgen_rules.json`: the source rules.json after name
substitution and the `--game-name` rename (so it carries the BUILT world's
game, location and item IDs and region names), with every placement stripped
(`world_generator/_embedded_rules.py` lists the fields). An ID-less (event)
location KEEPS its item: the world fixes it, the seed does not place it, and
the client collects an event from this pairing alone (an event item is often
named apart from its location). `fill_slot_data`
sends it as `slot_data["worldgen_rules"]`, so the web client can play the room
without a local copy of the rules.

- The per-player option `rules_in_slot_data_max_kb` caps it (default 1024,
  range 0–8192, 0 = never). A larger document is not sent: the generation logs
  a warning and slot_data gets `worldgen_rules_omitted: {size_kb, cap_kb,
  reason}` instead. Generation never fails over it.
- The value is an envelope `{format, player, doc}`. `format` is
  `WORLDGEN_RULES_FORMAT`, bumped whenever the frontend retires a rules.json
  shape, so a newer client can name the cause and fall back to a local file.
- The document's options are the slot's rolled values, and a world with
  `option_effects` (Seedling Playthrough) gets them resolved in the document,
  as the exporter resolves them.
- A world whose entrances were shuffled (`entrance_shuffle`, below) sends the
  document with the layout written in, and always sends the layout itself as
  `entrance_layout`, also when the document is over the cap or the cap is 0.
- The exporter does not copy `worldgen_rules` into an export's
  `world[p].slot_data` (the export is itself a rules document).
- Package files are read with `pkgutil.get_data`, never `open()` on a path
  under `__file__`, so a packed `.apworld` (a zip) reads them too.

## Python API

### Generate a World

```python
from world_generator import WorldGenerator

generator = WorldGenerator(
    json_path='path/to/rules.json',
    output_dir='worlds/mygame/',
    game_name='My Game WorldGen',  # Optional override
    canonical_seed=1               # Optional: enable canonical placement
)
generator.load()
generator.generate()
```

### Build an .apworld

```python
from world_generator.apworld import build_apworld

built = build_apworld('path/to/rules.json', game_name='My Game WorldGen')
open(built['file_name'], 'wb').write(built['data'])   # <game_directory>.apworld
```

Generates into a temporary directory and packs it with the same rule as
`scripts/build/pack_apworld.py` (which imports it): `<game_directory>/` at the
archive root, `__pycache__` skipped, `version` and `compatible_version`
(both 7, upstream's values) stamped into `archipelago.json`. Use the returned `file_name` — AP loads an apworld only
when its file name matches its directory.

The APWorld Editor's `⭳ .apworld` button calls this same function in the
browser, under Pyodide ([module docs](../docs/json/modules/apworldEditor.md#the-apworld-button)).

### Instantiate a World from JSON

For tracking or testing, you can create a live world instance:

```python
from world_generator import create_world_from_json

# One-shot creation
world, multiworld, state = create_world_from_json('path/to/rules.json')

# Or use the builder for more control
from world_generator import JSONWorldBuilder

builder = JSONWorldBuilder('path/to/rules.json')
builder.load()
world = builder.build_world()
```

### Extract Data from JSON

```python
from world_generator import (
    extract_game_metadata,
    extract_items,
    extract_locations,
    extract_regions
)

with open('rules.json') as f:
    data = json.load(f)

metadata = extract_game_metadata(data)
items = extract_items(data)
locations = extract_locations(data)
regions = extract_regions(data)
```

## Key Features

### Canonical Seed Placement

When generating with `--canonical-seed 1`, the world will place items in their original locations when seed=1 is used. This enables perfect reproduction of the original world's item placement.

```bash
python -m world_generator rules.json --canonical-seed 1
```

### Rule Builder Integration

Generated worlds use Rule Builder syntax for clean, readable access rules:

```python
# Generated Rules.py example
def set_rules(world):
    set_rule(world.get_location("Fortress - East Shortcut"),
        Has("Ladder") | Has("Magic Orb"))
```

### Name Substitutions

Some worlds must use generic names at the class level (e.g. `"Statement 1"`, `"Prove Statement 1"`) because Archipelago's datapackage contract requires `item_name_to_id` to be fixed at class definition time. But when the world generator creates a *new* world from the exported JSON, it can use whatever names it wants.

If the source world publishes a `name_substitutions` attribute, the generator applies it to the raw JSON **before** extraction — so all generated code (Items.py, Locations.py, Rules.py, Regions.py) automatically gets meaningful names with zero manual fixup.

The substitutions dict has three sub-dicts:

```python
self.name_substitutions = {
    "items":     {"Statement 1": "2cn: |- 2 e. CC", ...},
    "locations": {"Prove Statement 1": "Prove 2cn: |- 2 e. CC", ...},
    "regions":   {"Prove Statement 1": "Prove 2cn: |- 2 e. CC", ...},
}
```

The generator replaces every occurrence of each generic name across all JSON sections (items, regions, access rules, canonical placements, starting items, itempool counts, completion condition, dependencies, etc.) before any data extraction happens.

See [Name Substitutions](../docs/json/developer/guides/world-generator.md#name-substitutions) in the developer guide for implementation details.

### Helper Function Expansion

The generator expands helper function references into self-contained rules, making the generated code independent of external helper modules.

### Option Effects

A rules.json may declare what the world's own options do, in `world[<player>].option_effects` (next to the
`option_definitions` that create the options). The document's rules stay the defaults; the effects act only in
the generated world, and an export resolves them to constants. Three kinds:

- `item_count` `{option, item, count}`: every `Has(item, count)` becomes `Has(item, FromOption(<Option>))`, and
  `generate_early` refuses, by name, a value larger than the pool holds.
- `location_items` `{option, value, item, locations}`: while the option holds `value`, the listed locations hold
  `item` instead of their canonical item, and the pool trades one for one.
- `entrance_shuffle` `{option, target_groups, exits: [{exit, reverse, group, place, label}], fixed: [{exit, reverse, group}],
  source}`: while the option is on,
  `connect_entrances` re-joins the listed exits with Archipelago's generic entrance randomizer, always coupled (there
  is no field to turn that off, and an unknown field is refused). A layout is drawn again, up to `MAX_DRAWS` times from
  the player's own random stream, when the start reaches fewer locations than in the original layout, the world's
  own items no longer reach every location, or an entrance leads back into the place it leaves (two exits with one
  `place` stand in the same place; the producer says which). The spoiler lists the pairs. The option needs `randomize_items`:
  `generate_early` stops with one sentence that names both. The mechanism is `ext_template/_entrance_shuffle.py`,
  copied into the package.
  The layout is told in the shapes a rules document already has for an entrance randomization (`er` on each exit, the
  slot's `entrance_randomization` block): a rules export carries both, and so does the document in the slot data. The
  slot data's `entrance_layout` = `{format, option, er, entrance_randomization}` (`er` keyed by exit name) lets a client
  lay out rules of its own (`frontend/modules/procgenCore/entranceLayout.js`). When Universal Tracker generates the
  world again, `interpret_slot_data` hands it the slot data and the world takes that layout instead of drawing one.

The block is opt-in: a document without it generates byte for byte as before. Seedling Playthrough's
`seals_required`, `boss_location_items` and `shuffle_staircases` are the first use (`_template_option_effects.py`).

A `toggle` in `option_definitions` may carry a `description`: the player's text, written into the option's docstring
(so into the yaml template) and into the package's game page.

### State Counter Detection

Automatically detects counter item patterns like:
- `"50 coins"` - Space-prefixed format
- `"5 REP"` - Numeric + uppercase suffix
- `"50 Rupees"` - Numeric + title case suffix

Any other counter comes from the `additive` entries of the document's `progression_mapping`, which say how much each
item adds. The generated world gets them as `counter_items`, and its `collect()` and `remove()` follow them.

## Key Classes

| Class | Purpose |
|-------|---------|
| `WorldGenerator` | Main orchestrator for generation |
| `JSONWorldBuilder` | Instantiate live world from JSON |
| `RuleCodeGenerator` | Convert JSON rules to Python code |
| `ExtractedData` | Container for all extracted data |

## Dependencies

The generator itself imports only the Python standard library (`rule_builder`
is used when present, with a fallback). That is a requirement, not an accident:
the browser runs it under Pyodide, and
`test/test_world_generator_apworld.py` builds from an isolated copy with
`python -I` to hold it.

The worlds it WRITES import Archipelago's base classes (`BaseClasses`,
`Options`, `worlds.AutoWorld`) and `rule_builder` (vendored as `_ext/`), so
they need an Archipelago install (0.6.7+) to load.

## Related Documentation

- **[World Generator Guide](../docs/json/developer/guides/world-generator.md)** - Detailed usage guide
- **[World Generator Tests](../docs/json/developer/tests/test-world-generator.md)** - Round-trip testing documentation
- **[Exporter](../exporter/README.md)** - Creates the JSON files this consumes
- **[Rule Builder](../rule_builder/README.md)** - Rule definition system used in generated worlds
- **[Universal Tracker Enhancements](../docs/json/features/universal-tracker.md)** - Tracking modes that use generated worlds
- **[CLAUDE.md](../CLAUDE.md)** - Quick reference with common commands

## Example Workflow

1. **Export rules** from an existing world:
   ```bash
   python Generate.py --weights_file_path "Templates/TUNIC.yaml" --multi 1 --seed 1
   ```

2. **Generate a worldgen world**:
   ```bash
   python -m world_generator frontend/presets/tunic/AP_14089154938208861744/AP_14089154938208861744_rules.json \
       -o worlds/tunic_worldgen \
       --game-name "TUNIC WorldGen" \
       --canonical-seed 1
   ```

3. **Create templates** for the new world:
   ```bash
   python -c "from Options import generate_yaml_templates; generate_yaml_templates('Players/Templates')"
   ```

4. **Test the generated world**:
   ```bash
   python scripts/test/test-all-templates.py --include-list "TUNIC WorldGen.yaml" -p
   ```
