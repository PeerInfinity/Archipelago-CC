# Changed Files (Annotated)

Files modified from their upstream versions (commit `e6e0bc30`).

## Root Directory (7 files)

- `.gitattributes`

  Added `merge=ours` strategy for `.gitignore` and `README.md` to preserve fork versions during upstream merges.

  [Diff](../diff-files/config-files.diff)

- `.gitignore`

  Added patterns for fork-specific files: JSDoc output, frontend presets, test results, node_modules, worldgen output, and disabled worlds.

  [Diff](../diff-files/config-files.diff)

- `Main.py`

  Excludes JSON-Tools exporter artifacts (rules JSON, sphere log, pickle) from the hostable .zip so a stock WebHost upload doesn't reject the archive. Also iterates each sphere in `(player, address)` order when building `multidata["spheres"]`, so the same seed gives byte-identical `.archipelago` files ([Non-Deterministic Sphere Sets](../../../upstream-bugs/core/nondeterministic-sphere-sets.md)).

- `README.md`

  Replaced upstream README with fork-specific documentation describing the JSON Export Tools project and web client demo.

  [Diff](../diff-files/config-files.diff)

- `pytest.ini`

  Added `test_json` to pytest test discovery paths for fork-specific test modules.

- `requirements.txt`

  Relaxed the typing_extensions pin from `==4.15.0` to `>=4.15.0,<5`. CI's ModuleUpdate --force pip-installs every world's requirements file with --upgrade; zillion's `typing-extensions>=4.7,<5` upgraded past the exact core pin when 4.16.0 released, killing every unittests matrix job at setup.

- `settings.py`

  Added `skip_required_files` global, `Group.__getattribute__` bypass for missing ROM paths, and early extraction from host.yaml `json_tools` section.

  [Diff](../diff-files/core-files.diff) | [Skip Required Files Proposal](../../proposals/skip-required-files-proposal.md)

## `.github/workflows/` (3 files)

- `.github/workflows/codeql-analysis.yml`

  Added explicit `security-events`, `actions`, and `contents` permissions for safer fork operation.

  [Diff](../diff-files/config-files.diff)

- `.github/workflows/scan-build.yml`

  Added a `workflow_dispatch` trigger so the native-code static analysis can be run manually.

- `.github/workflows/unittests.yml`

  Adds PYTHONUTF8/PYTHONIOENCODING env to the Unittests step so pytest-xdist stdout teardown doesn't fail on Windows cp1252.

## `rule_builder/` (2 files)

- `rule_builder/__init__.py`

  Full API exports for all rule types, AST format support, pathfinding tools, and documentation. Upstream file is empty.

  [Rule Builder README](../../../../../rule_builder/README.md) | [Fork vs Upstream Comparison](../rule-builder/fork-vs-upstream-rule-builder.md)

- `rule_builder/rules.py`

  Upstream base kept byte-identical except minimal additive edits (base get_value/get_count/to_dict/__lshift__, widened Has.count, _make_hashable for HelperCall args). The 15 fork rule types, RuleWorldMixin, and AST support live in separate overlay modules (extra_rules.py, world_mixin.py, ast_*).

  [Rule Builder Modifications](../rule-builder/rule-builder-modifications.md) | [Fork vs Upstream Comparison](../rule-builder/fork-vs-upstream-rule-builder.md)

## `test/general/` (3 files)

- `test/general/test_items.py`

  Added DLCQuest coin exclusion and logic to propagate item exclusions from base games to WorldGen variant worlds.

- `test/general/test_reachability.py`

  Added shapez unreachable region and logic to propagate unreachable regions from base games to WorldGen variant worlds.

- `test/general/test_rule_builder.py`

  Added ~600 lines of evaluation tests for fork-only Rule Builder rule types: CountItem, CountFromList, Compare, Arithmetic, MinValue, MaxValue, WeightedSum, and more.

  [Rule Builder Modifications](../rule-builder/rule-builder-modifications.md)

## `worlds/alttp/` (3 files)

- `worlds/alttp/EnemyShuffle.py`

  Skip the enemizer base-ROM read in `generate_enemy_shuffle_state()` when the ROM is absent (`check_rom_available`); enemy shuffle is a ROM-only effect, so the state stays `None`.

  [Diff](../diff-files/world-init-files.diff)

- `worlds/alttp/Rules.py`

  Fixed Python late binding bug in superbunny path lambdas that caused rules to always evaluate to True.

  [ALttP Bunny Rules Bug](../../../upstream-bugs/alttp/bunny-rules.md) | [Diff](../diff-files/alttp-bunny-rules.diff)

- `worlds/alttp/__init__.py`

  Added `check_rom_available()` to skip ROM generation when `skip_required_files` is enabled.

  [Diff](../diff-files/world-init-files.diff) | [Skip Required Files Proposal](../../proposals/skip-required-files-proposal.md)

## `worlds/ff1/` (1 files)

- `worlds/ff1/__init__.py`

  Added skip_required_files support to allow generation without key items.

  [Diff](../diff-files/world-init-files.diff)

## `worlds/kh2/` (1 files)

- `worlds/kh2/OpenKH.py`

  The description of the generated mod no longer contains the date and time, for deterministic JSON export.

  [Diff](../diff-files/world-minor-fixes.diff)

## `worlds/landstalker/` (1 files)

- `worlds/landstalker/Hints.py`

  Changed `list(set(...))` to `sorted(set(...))` for deterministic hint ordering before seeded shuffle.

  [Diff](../diff-files/world-minor-fixes.diff)

## `worlds/lufia2ac/` (2 files)

- `worlds/lufia2ac/Options.py`

  Changed `set(random_groups)` to `list(random_groups)` so `enumerate()` assigns stable integer keys for deterministic JSON export.

  [Diff](../diff-files/world-minor-fixes.diff)

- `worlds/lufia2ac/__init__.py`

  Added `check_rom_available()` to skip ROM generation when `skip_required_files` is enabled.

  [Diff](../diff-files/world-init-files.diff)

## `worlds/mmbn3/` (1 files)

- `worlds/mmbn3/__init__.py`

  Added `check_rom_available()` to skip ROM generation when `skip_required_files` is enabled.

  [Diff](../diff-files/world-init-files.diff)

## `worlds/oot/` (1 files)

- `worlds/oot/__init__.py`

  Added `check_rom_available()` to skip ROM generation when `skip_required_files` is enabled.

  [Diff](../diff-files/world-init-files.diff)

## `worlds/shapez/` (1 files)

- `worlds/shapez/__init__.py`

  Removed forced `early_balancer_tunnel_and_trash = 0` override during UT regeneration that made UT more permissive than the server.

  [Diff](../diff-files/world-minor-fixes.diff)

## `worlds/smw/` (1 files)

- `worlds/smw/__init__.py`

  Added `check_rom_available()` to skip ROM generation when `skip_required_files` is enabled.

  [Diff](../diff-files/world-init-files.diff)

## `worlds/soe/` (1 files)

- `worlds/soe/__init__.py`

  Added `check_rom_available()` to skip ROM generation when `skip_required_files` is enabled.

  [Diff](../diff-files/world-init-files.diff)

## `worlds/tloz/` (1 files)

- `worlds/tloz/__init__.py`

  Added `check_rom_available()` to skip ROM generation when `skip_required_files` is enabled.

  [Diff](../diff-files/world-init-files.diff)

## `worlds/yoshisisland/` (1 files)

- `worlds/yoshisisland/__init__.py`

  Added `check_rom_available()` to skip ROM generation when `skip_required_files` is enabled.

  [Diff](../diff-files/world-init-files.diff)

---

**Total:** 29 changed files
