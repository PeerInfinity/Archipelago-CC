# Diff Files from Upstream

This directory contains diff files showing changes made to this repository compared to the upstream Archipelago repository. The diffs are generated against upstream commit `e6e0bc30` (June 20, 2026, Archipelago 0.6.8).

## Available Diff Files

### 1. `diff-files/core-files.diff` (85 lines)
Changes to the main Archipelago core files:
- **settings.py** - `skip_required_files` global, `Group.__getattribute__` bypass for missing ROM paths, and early extraction from host.yaml `json_tools` section
- **Main.py** - two fixes:
  - JSON Tools artifacts are kept out of the hostable seed `.zip`, which a stock WebHost would otherwise reject.
  - Each sphere is iterated in a stable `(player, address)` order when building `multidata["spheres"]`. Without this, the same seed gave `.archipelago` files with different bytes on different runs. For details, see [Non-Deterministic Sphere Sets](../../upstream-bugs/core/nondeterministic-sphere-sets.md).

All other core files (`BaseClasses.py`, `Utils.py`, `CommonClient.py`, `Launcher.py`) match upstream exactly. JSON export and sphere logging are handled entirely by monkey patches at runtime.

### 2. `diff-files/config-files.diff` (727 lines)
Changes to configuration and repository setup files:
- **.gitattributes** - Git attribute configurations (merge strategy for .gitignore and README.md)
- **.github/workflows/codeql-analysis.yml** - Code analysis workflow modifications (explicit permissions for forks; since 2026-10-21 no `push`/`pull_request` trigger, only the weekly cron and `workflow_dispatch`)
- **.github/workflows/scan-build.yml** - Added a `workflow_dispatch` trigger
- **.github/workflows/unittests.yml** - Windows/macOS legs only on a pull request or a `full_matrix` dispatch; a main push of an already-green SHA skips the matrix; the `Test Python 3.11.2` leg pinned to `ubuntu-24.04` (setup-python has no 3.11.2 for ubuntu-26.04); UTF-8 env for pytest-xdist on Windows
- **.gitignore** - Ignore patterns for project-specific files (extensive additions)
- **pytest.ini** - Added `test_json` to testpaths for fork-specific test modules
- **README.md** - Project documentation

These files configure the development environment and CI/CD pipeline. Note: `requirements.txt` differs from upstream only in the typing_extensions pin (`>=4.15.0,<5` instead of `==4.15.0`, so world requirements upgrading it don't break the exact core pin).

### 3. `diff-files/alttp-bunny-rules.diff` (27 lines)
Bug fixes for ALttP's `set_bunny_rules()` function:
- **worlds/alttp/Rules.py** - Fixed Python late binding bug in superbunny path lambdas (pre-compute `path_rule` outside lambda, use default argument binding)

These bugs caused superbunny access rules to capture the wrong loop variable in glitch modes with entrance shuffle. For full details, see [ALttP Bunny Rules Bug Documentation](../../upstream-bugs/alttp/bunny-rules.md).

### 4. `diff-files/world-minor-fixes.diff` (57 lines)
Minor fixes to upstream world files that improve output consistency or fix UT tracking bugs:
- **worlds/lufia2ac/Options.py** - Changed `Boss.extra_options` from `set(random_groups)` to `list(random_groups)` so that `enumerate()` in `AssembleCustomizableChoices.__new__` assigns stable integer keys to the random group names. Without this, set iteration order is non-deterministic, causing the `boss` option's `name_lookup` to map different integers to different group names on each run, producing inconsistent JSON export output.
- **worlds/landstalker/Hints.py** - Changed `list(set(hint_texts))` to `sorted(set(hint_texts))` so that deduplication produces a stable ordering before the seeded `random.shuffle`. Without this, the set iteration order is non-deterministic, causing different hints to be assigned to different Foxy NPCs on each run even with the same seed.
- **worlds/shapez/__init__.py** - Removed forced `early_balancer_tunnel_and_trash = 0` override during UT regeneration. The override made UT more permissive than the server by removing balancer/tunnel/trash requirements from region transitions when the player's YAML had them set to `3_buildings` or `5_buildings`.
- **worlds/kh2/OpenKH.py** - The description of the generated mod no longer contains the date and time of the generation, which ended up in the JSON export and made two exports of one seed differ. The name of the mod's file keeps them. See [Time of Generation in the Mod's Description](../../upstream-bugs/kh2/timestamp-in-mod-description.md).

### 5. `diff-files/test-files.diff` (49 lines)
Changes to upstream test files for fork compatibility:
- **test/general/test_items.py** - Added `DLCQuest` coins to item exclusion dict; added logic to propagate exclusions from base games to WorldGen variant worlds (e.g., "A Link to the Past WorldGen" inherits "A Link to the Past" exclusions).
- **test/general/test_reachability.py** - Added `shapez` "Achievements needing a MAM" to unreachable regions; added same WorldGen variant propagation logic as test_items.py.

### 6. `diff-files/test-rule-builder-fork.diff` (642 lines)
Fork-only additions to the upstream Rule Builder test file:
- **test/general/test_rule_builder.py** - Added ~600 lines of evaluation tests for fork-only rule types: CountItem, CountFromList, CountGroup, Compare, Arithmetic, MinValue, MaxValue, WeightedSum, UniqueCount, OptionValue, EntranceAccessRuleCall, and ASTRule. These tests are appended after the existing upstream tests.

### 7. `diff-files/world-init-files.diff` (392 lines)
Changes to world implementation files to support `skip_required_files` (ROM-less) mode:
- **worlds/alttp/__init__.py** - A Link to the Past
- **worlds/alttp/EnemyShuffle.py** - A Link to the Past (skip the enemizer base-ROM read in `generate_enemy_shuffle_state` when the ROM is absent; enemy shuffle is a ROM-only effect, so the state stays `None`)
- **worlds/ff1/__init__.py** - Final Fantasy I
- **worlds/lufia2ac/__init__.py** - Lufia II Ancient Cave
- **worlds/mmbn3/__init__.py** - Mega Man Battle Network 3
- **worlds/oot/__init__.py** - Ocarina of Time
- **worlds/smw/__init__.py** - Super Mario World
- **worlds/soe/__init__.py** - Secret of Evermore
- **worlds/tloz/__init__.py** - The Legend of Zelda
- **worlds/yoshisisland/__init__.py** - Yoshi's Island

These modifications allow world generation to proceed without ROM files when `skip_required_files` is enabled, enabling JSON export for games without requiring their base ROMs. The romless world patches import `check_rom_available` from `worlds.RomlessUtils` (a new file in this repository). The JSON Tools installer ships these via its `romless_patches` component (applied with `--apply-romless-patches`).

### 8. Rule Builder Modifications (documented separately)
Changes to the Rule Builder module (`rule_builder/`), which exists in upstream since PR #5048 was merged:
As of the 2026-06-25 overlay re-base, the fork's `rule_builder/` is the clean upstream base plus separate overlay modules rather than a monolithic `rules.py`:
- **rule_builder/__init__.py** - Upstream: empty file (0 bytes). Fork: re-exports the full API surface (57 names) across the split modules plus the upstream field_resolvers
- **rule_builder/rules.py** - Upstream base kept byte-identical except minimal additive edits (base `get_value`/`get_count`/`to_dict`/`__lshift__`, widened `Has.count`, `_make_hashable` for HelperCall args)
- **rule_builder/extra_rules.py**, **world_mixin.py**, **ast_format.py / ast_explain.py / _ast_utils.py / pathfinding.py** - Fork overlay modules: the 15 fork rule types, `RuleWorldMixin` / `RuleBuilderLogicMixin`, and AST-format + pathfinding support

These changes are not included in the `.diff` files because of their size. Instead, they are documented in:
- **[fork-vs-upstream-rule-builder.md](./rule-builder/fork-vs-upstream-rule-builder.md)** - Detailed API comparison table
- **[rule-builder-modifications.md](./rule-builder/rule-builder-modifications.md)** - Overview of all modifications and new modules
- **[upstream-rule-builder-changes.md](./rule-builder/upstream-rule-builder-changes.md)** - Upstream Rule Builder evolution between fork base and current target

Note: `rule_builder/cached_world.py` and `rule_builder/options.py` are **unmodified** from upstream.

### 9. UT Pickle Mode Modifications (documented separately)
Changes to Universal Tracker enabling **pickle mode** (tracking from a serialized multiworld pickle) are documented in their own subdirectory rather than the `.diff` files above:
- **[ut_pickle/](./ut_pickle/README.md)** - Overview of the UT pickle-mode changes, the line-by-line [diff explanation](./ut_pickle/diff-explanation.md), and the [test script](./ut_pickle/test-script.md)

## How to Use These Diffs

### Viewing Changes
```bash
# View a diff file
less docs/json/developer/diffs/diff-files/core-files.diff

# Or with syntax highlighting
git diff --no-index /dev/null docs/json/developer/diffs/diff-files/core-files.diff
```

### Applying Changes
To apply these changes to a fresh upstream checkout:
```bash
# From repository root
git apply docs/json/developer/diffs/diff-files/core-files.diff
git apply docs/json/developer/diffs/diff-files/config-files.diff
git apply docs/json/developer/diffs/diff-files/world-minor-fixes.diff
git apply docs/json/developer/diffs/diff-files/world-init-files.diff
# Also copy worlds/RomlessUtils.py (needed by world-init-files patches)
```

## Notes

- These diffs are generated against upstream commit `e6e0bc30` (Archipelago 0.6.8)
- Total lines across the diff files: 1,979 lines (core 85 + config 727 + bunny 27 + minor 57 + test 49 + rule-builder 642 + init 392)
- Additionally, 2 files are modified but documented separately (rule_builder/__init__.py, rule_builder/rules.py)
- These diffs only include modifications to existing files that also exist in upstream
- New files and new directories are not included in these diffs
- For categorized file lists, see [file-lists/](./file-lists/):
  - [New Directories](./file-lists/new-directories.md) ([annotated](./file-lists/new-directories-annotated.md)) — directories in fork but not upstream
  - [New Files in Existing Dirs](./file-lists/new-files-in-existing-dirs.md) ([annotated](./file-lists/new-files-in-existing-dirs-annotated.md)) — files added to dirs that exist upstream
  - [Changed Files](./file-lists/changed-files.md) ([annotated](./file-lists/changed-files-annotated.md)) — files modified from upstream versions
  - [Deleted Files](./file-lists/deleted-files.md) ([annotated](./file-lists/deleted-files-annotated.md)) — files removed from upstream dirs
  - [Deleted Directories](./file-lists/deleted-directories.md) ([annotated](./file-lists/deleted-directories-annotated.md)) — directories entirely removed
- For a complete overview of all changes, see [repository-changes.md](./repository-changes.md)

## When to Use These Diffs

**Contributing to upstream Archipelago or maintaining your own clean fork:** Fork the [main ArchipelagoMW repository](https://github.com/ArchipelagoMW/Archipelago), copy the new directories from this repository, and apply these diffs.

**Contributing to this project (Archipelago-CC):** You don't need these diffs. Just clone or fork normally. The commit history contains large files which will increase clone size, but won't affect your work.

## Alternative: JSON Tools Installer APWorld

If you just want to **use** the JSON Tools with an existing Archipelago installation (rather than maintaining a fork), there's an easier option: the **JSON Tools Installer APWorld**.

### What It Does

The JSON Tools Installer is a packaged APWorld that automatically:
- Downloads the JSON Tools suite (exporter, rule builder, world generator, frontend)
- Patches your Archipelago core files with backup/restore capability
- Integrates with the Archipelago Launcher (adds GUI components)
- Detects your AP version and applies compatible patches

### Quick Start

1. Download [`json_tools_installer.apworld`](https://github.com/PeerInfinity/Archipelago-CC/raw/main/apworlds/json_tools_installer.apworld)
2. Place it in your Archipelago `custom_worlds/` directory (create it if it doesn't exist)
3. Restart the Launcher
4. Use the new "JSON Tools Installer" component in the Launcher

For full setup instructions (including cloning Archipelago from source), see the [JSON Tools Installer README](../../../../worlds/json_tools_installer/README.md).

Or via command line:
```bash
# Install stable version
python -m worlds.json_tools_installer install

# Install development version with all components
python -m worlds.json_tools_installer install --version dev --all

# Check status
python -m worlds.json_tools_installer status
```

### Components Available

| Component | Description | Default |
|-----------|-------------|---------|
| `exporter` | Export game logic to JSON format | Yes |
| `rule_builder` | Build access rules from JSON definitions (fork overlay; replaces vanilla `rule_builder/` — required by `world_generator`) | Yes |
| `world_generator` | Generate world packages from JSON rules | Yes |
| `frontend` | Web UI for viewing game logic (excludes presets) | Yes |
| `presets` | Pre-generated game data (~75MB, requires frontend) | No |
| `docs` | JSON Tools documentation | Yes |
| `scripts` | Utility scripts for testing and setup | Yes |
| `romless_patches` | Patched world files for generation without ROMs (applied with `--apply-romless-patches`) | Yes |
| `upstream_fixes` | Fork fixes for upstream world bugs overlaid onto vanilla worlds (ALttP bunny rules, shapez UT accuracy, lufia2ac/landstalker/kh2 determinism) — opt-in via `--upstream-fixes` | No |
| `tracker` | Universal Tracker integration world | Yes |
| `testing` | Test scripts/data | Yes |
| `demo_worlds` | Demo/example custom worlds | No |
| `worldgen_worlds` | Auto-generated `*_worldgen` world packages | No |

> `upstream_fixes` is intentionally **not** a default component: it overlays
> fork-modified copies of upstream world files, so it stays opt-in (or included by
> `--all`) until those files are reviewed against the current upstream versions.
> The fixes it carries are catalogued in
> [upstream-bugs/](../../upstream-bugs/README.md) and `world-minor-fixes.diff` /
> `alttp-bunny-rules.diff` above.

### Version Sources

- **Stable**: `PeerInfinity/Archipelago` @ `JSONExport` branch
- **Development**: `PeerInfinity/Archipelago-CC` @ `main` branch

### When to Use the Installer vs Diffs

| Use Case | Recommended Approach |
|----------|---------------------|
| End user wanting JSON export features | JSON Tools Installer |
| Maintaining your own fork of Archipelago | Apply diffs manually |
| Contributing to upstream Archipelago | Apply diffs manually |
| Development/testing on vanilla AP | JSON Tools Installer |
| CI/CD pipelines | Either (installer supports CLI) |

For full documentation, see [worlds/json_tools_installer/README.md](../../../../worlds/json_tools_installer/README.md).

## Generation Commands

### Diff Files

The `.diff` files in `diff-files/` were created using:
```bash
diff -u --label a/[file] --label b/[file] <vanilla-clone>/[file] [file] > [output.diff]
```
Where `<vanilla-clone>` is the directory of a clean clone of upstream at commit `e6e0bc30`. The `--label` flags produce clean `a/`/`b/` relative paths (standard git diff format) instead of absolute paths.

To regenerate one file from the repository root, with no separate clone (`git archive` extracts the upstream copies; `config-files.diff` shown — swap in another diff's file list):
```bash
V=$(mktemp -d)
F=".gitattributes .github/workflows/codeql-analysis.yml .github/workflows/scan-build.yml .github/workflows/unittests.yml .gitignore README.md pytest.ini"
git archive e6e0bc30 $F | tar -x -C "$V"
D=docs/json/developer/diffs/diff-files/config-files.diff; : > "$D"
for f in $F; do echo "diff --git a/$f b/$f" >> "$D"; diff -u --label "a/$f" --label "b/$f" "$V/$f" "$f" >> "$D"; done
```
The `diff --git` header line lets `git apply` read the file; check the result with `git apply --check` in a tree extracted the same way. To find which upstream files a diff should cover, `git diff --stat --diff-filter=M e6e0bc30 HEAD -- <paths>`.

### File Lists

The file lists in `file-lists/` were generated using:
```bash
python scripts/docs/generate-file-diff-lists.py
```
This compares the current fork against the `upstream` remote's `main` branch using git diff. Run with `--help` for options.

## Related Documentation

- **[repository-changes.md](./repository-changes.md)** - Complete overview of all changes from upstream
- **[fuzzer-modifications.md](./fuzzer-modifications.md)** - Changes made to the Archipelago fuzzer
- **[universal-tracker-modifications.md](./universal-tracker-modifications.md)** - Changes made to Universal Tracker
- **[rule-builder-modifications.md](./rule-builder/rule-builder-modifications.md)** - Changes made to Rule Builder
- **[JSON Tools Installer](../../../../worlds/json_tools_installer/README.md)** - APWorld for automated installation on vanilla Archipelago
- **[Main README](../../../../README.md)** - Project overview and getting started guide
