# Upstream Merge Guide

Step-by-step guide for merging upstream Archipelago changes into the fork. This complements the [release checklist](release-checklist.md) step 1.2.

## Overview

The fork modifies 29 upstream files (measured 2026-12-15 against `e6e0bc3042`, the last merged upstream commit;
`docs/json/developer/diffs/file-lists/changed-files.md` lists the same 29). During an upstream merge, only the files
modified in **both** fork and upstream will conflict. The rest merge cleanly.

`<LAST_MERGE_COMMIT>` is the newest upstream commit already in `main`: `git merge-base HEAD <X.Y.Z>`. It is named
at the top of `docs/json/developer/diffs/README.md`. It need not be a release tag: before the release-aligned
policy the fork merged `upstream/main`, so today it is `e6e0bc3042` (2026-06-20, past 0.6.7). Count the real delta
from it, not from the previous tag: `e6e0bc3042..0.6.8` is 107 commits and 200 files, where `0.6.7..0.6.8` is 185
commits and 379 files.

Before merging, identify which fork-modified files are also changed upstream:

```bash
# Files changed in both fork and upstream since the last merge
LAST=$(git merge-base HEAD <X.Y.Z>)
comm -12 \
  <(git diff --name-only $LAST <X.Y.Z> | sort) \
  <(git diff --name-status $LAST HEAD | awk '$1=="M"{print $2}' | sort)
```

At 0.6.8 that lists 11 files: `.gitignore`, `Main.py`, `README.md`, `pytest.ini`, `requirements.txt`,
`rule_builder/rules.py`, `test/general/test_items.py`, `test_reachability.py`, `test_rule_builder.py`,
`worlds/alttp/Rules.py`, `worlds/tloz/__init__.py`. Files the fork ADDED that upstream also adds (an add/add
conflict) are not in that list: see Category 7.

## File Categories and Merge Strategy

### Category 1: `merge=ours` in `.gitattributes` (resolve by hand: the driver is not configured)

These files are marked `merge=ours` in `.gitattributes`:

| File | Notes |
|------|-------|
| `.gitignore` | Fork has extensive additions |
| `README.md` | Completely replaced with fork docs |

⚠ `merge=ours` names a merge driver, and git only runs it when the clone defines it
(`git config merge.ours.driver true`). That setting is per-clone config, not tracked, and no clone here or in CI
sets it (`git config --get merge.ours.driver` prints nothing). Without it git does an ordinary text merge. At
0.6.8 (trial merge, 2026-12-14) `README.md` conflicted and `.gitignore` merged textually, picking up upstream's
`*.nds`, `*.iso` and `/data/jak1/` lines.

**Action:** resolve both to ours by hand. `README.md`: `git checkout --ours README.md`. `.gitignore`: after the
merge, read `git diff HEAD -- .gitignore` (before committing) and keep or drop upstream's added lines.

### Category 2: Fork-only changes (no conflict possible)

These files are only modified in the fork. Upstream hasn't touched them, so there's nothing to merge:

| File | Fork change |
|------|------------|
| `.gitattributes` | Added `merge=ours` strategy |
| `.github/workflows/codeql-analysis.yml` | Added explicit permissions; since 2026-10-21 no `push`/`pull_request` trigger (weekly cron + `workflow_dispatch` only) |
| `.github/workflows/scan-build.yml` | One added line |
| `settings.py` | `skip_required_files` support |

If upstream does touch any of these in a future merge, use the diff files to understand the fork changes:
- `diff-files/config-files.diff` covers `.gitattributes`, `.github/workflows/codeql-analysis.yml`, `scan-build.yml`
- `diff-files/core-files.diff` covers `settings.py`

**Action:** Nothing — these files won't conflict.

**Fork-modified files upstream also edits** (they usually merge textually; check the result):

| File | Fork change | At 0.6.8 |
|------|------------|----------|
| `pytest.ini` | Added `test_json` to testpaths (`config-files.diff`) | upstream added a `markers` block; merged textually |
| `Main.py` | Stable sphere order; JSON Tools artifacts kept out of the hostable `.zip` (`core-files.diff`) | merged textually |
| `requirements.txt` | `typing_extensions` as a range, not upstream's exact pin (CONTRIBUTING.md, Dependency notes) | merged textually; upstream bumped other pins (see Step 4b) |

**Upstream workflows the fork customises, which upstream DOES edit** (expect a conflict there and keep both sides):
`.github/workflows/unittests.yml` carries three fork additions, each marked `Fork addition` / `Fork change` in the
file: the *Python tests needed?* guard job and the branch-push `concurrency` group (2026-10-10, F1/F3), and the
Windows/macOS `include` legs moved behind `pull_request` or a `full_matrix` dispatch (2026-10-21).

### Category 3: World bug/determinism fixes (verify upstream hasn't fixed independently)

| File | Fork fix | Diff file |
|------|----------|-----------|
| `worlds/alttp/Rules.py` | Lambda late-binding closure fix | `alttp-bunny-rules.diff` |
| `worlds/kh2/OpenKH.py` | No date and time in the mod's description | `world-minor-fixes.diff` |
| `worlds/landstalker/Hints.py` | `list(set())` → `sorted(set())` | `world-minor-fixes.diff` |
| `worlds/lufia2ac/Options.py` | `set()` → `list()` for determinism | `world-minor-fixes.diff` |
| `worlds/shapez/__init__.py` | Remove forced UT option override | `world-minor-fixes.diff` |
| `worlds/alttp/EnemyShuffle.py` | Skip enemy-shuffle state when there is no base ROM (romless) | `world-init-files.diff` |

**Action:** After merging, check if upstream fixed these bugs independently. If not, reapply from the diff files. If upstream fixed them differently, compare approaches and keep whichever is better.

### Category 4: Romless world patches (reapply if upstream changed the file)

9 world `__init__.py` files have romless patches (`check_rom_available()` calls). These are documented in `diff-files/world-init-files.diff`.

| File | Pattern |
|------|---------|
| `worlds/alttp/__init__.py` | `check_rom_available()` guard |
| `worlds/ff1/__init__.py` | `skip_required_files` guard |
| `worlds/lufia2ac/__init__.py` | `check_rom_available()` guard |
| `worlds/mmbn3/__init__.py` | `check_rom_available()` guard |
| `worlds/oot/__init__.py` | `check_rom_available()` guard |
| `worlds/smw/__init__.py` | `check_rom_available()` guard |
| `worlds/soe/__init__.py` | `check_rom_available()` guard |
| `worlds/tloz/__init__.py` | `check_rom_available()` guard |
| `worlds/yoshisisland/__init__.py` | `check_rom_available()` guard |

**Action:** If any of these files were changed upstream, resolve the conflict by accepting the upstream changes and then reapplying the romless patch from `world-init-files.diff`. The patches are small (a few lines each) and always go in the same place (around ROM generation methods).

### Category 5: Test file modifications (reapply from diff files)

| File | Fork change | Diff file |
|------|------------|-----------|
| `test/general/test_items.py` | DLCQuest exclusion + WorldGen propagation | `test-files.diff` |
| `test/general/test_reachability.py` | shapez exclusion + WorldGen propagation | `test-files.diff` |
| `test/general/test_rule_builder.py` | ~600 lines of fork-only tests appended | `test-rule-builder-fork.diff` |

**Action:** After merging, reapply fork changes. For `test_rule_builder.py`, the fork tests are appended at the end of the file, so they should be straightforward to re-add even if upstream changed earlier parts of the file.

### Category 6: Rule Builder (keep ours, plus any upstream rule_builder commits)

> **Updated 2026-06-25.** As of the rule_builder upstream re-base (commits `3b523b214`→`010200be9`), this category is **much simpler** than it used to be. The fork's `rule_builder/` is now the **clean upstream base plus overlay files**, not a monolithic 4,200-line `rules.py`. See [[project_rule_builder_upstream_merge]] and `docs/json/developer/diffs/rule-builder/fork-vs-upstream-rule-builder.md`.

| File | Fork state | Merge action |
|------|-----------|--------------|
| `rule_builder/rules.py` | Upstream base + **minimal additive edits** (~2,100 lines) | Keep ours (`--ours`) |
| `rule_builder/__init__.py` | 57-name API export surface | Keep ours |
| `rule_builder/{cached_world,field_resolvers,options}.py` | Identical to upstream | Auto-merges clean |
| `rule_builder/{extra_rules,world_mixin,ast_format,ast_explain,_ast_utils,pathfinding}.py` | **Fork-only overlay files** (upstream has none) | No conflict |

**Key fact:** the fork's `rule_builder/` was re-based on upstream `5ccef9802`. It is no longer 0-drift: at 0.6.8
`git rev-list --count 5ccef9802..0.6.8 -- rule_builder/` is **2** (#6228 `Has("Item", 0)` optimisation, and #6421
`AtLeast` made a dataclass). So step 3 below applies. "Keep ours" alone would drop #6228: in the 0.6.8 trial the
`rules.py` conflict (`Has._instantiate`) was resolved by keeping the fork's Rule-valued-count path and adding
upstream's `count <= 0` short-circuit on the int path; #6421 merged textually.

**Action:**
1. Count the upstream rule_builder commits in the release you're merging:
   ```bash
   git rev-list --count <FORK_RB_BASE_COMMIT>..<X.Y.Z> -- rule_builder/   # FORK_RB_BASE_COMMIT = 5ccef9802 for the 2026-06 re-base
   ```
2. **If 0:** keep ours for any conflicting `rule_builder/` files — `git checkout --ours rule_builder/rules.py rule_builder/__init__.py`. The overlay files won't conflict. Done.
3. **If non-zero:** upstream changed `rule_builder/` after the re-base base. Apply those upstream changes to *our* files — most land in `rules.py` (base types) or as new upstream modules; the fork overlays (`extra_rules.py`, `world_mixin.py`, …) are unaffected. Then update `docs/json/developer/diffs/rule-builder/upstream-rule-builder-changes.md`.

### Category 7: `conftest.py` (add/add, and the world exclusion lists)

The fork's root `conftest.py` keeps upstream worlds (and WIP fork worlds) out of the pytest run. Upstream 0.6.8
added its own root `conftest.py` (31 lines: `AP_TEST_WORLDS` scoping through `pytest_configure`,
`pytest_ignore_collect`, and a `world` marker in `pytest_collection_modifyitems`), so the merge is an add/add
conflict.

**Action:**
1. Keep the fork's file (`git checkout --ours conftest.py`). It already carries upstream 0.6.8's three hooks,
   folded in ahead of the merge (⚖ the maintainer 2026-12-15). If the release changed upstream's conftest, carry
   the change into ours by hand: `git diff <PREVIOUS_TAG> <X.Y.Z> -- conftest.py`.
2. Check the exclusion still holds. 0.6.8's `worlds/__init__.py` binds `AutoWorldRegister.testable_worlds` as a
   copy of `world_types`, and `test/general` iterates the copy. The fork's conftest prunes it too whenever it
   exists. Without that prune the 0.6.8 trial gave 1,838 failures and 4 collection errors, all from upstream worlds.
   If a later release adds another copy of the world list, it needs the same prune.
3. Refresh `UPSTREAM_WORLDS` with the worlds the release adds
   (`git diff --name-only --diff-filter=A $LAST <X.Y.Z> -- 'worlds/*/__init__.py'`). At 0.6.8 the new world is
   `gl`, already listed.

## Merge Procedure

### Step 1: Pre-merge preparation

```bash
# Fetch upstream
git fetch upstream

# See how many commits are new
git log --oneline <LAST_MERGE_COMMIT>..<X.Y.Z>

# Identify which fork-modified files have upstream changes
git diff --name-only <LAST_MERGE_COMMIT>..<X.Y.Z>
```

### Step 2: Back up Rule Builder

```bash
cp rule_builder/rules.py rule_builder/rules.py.fork-backup
cp rule_builder/__init__.py rule_builder/__init__.py.fork-backup
```

### Step 3: Attempt the merge

Merge the upstream **release tag**, not `upstream/main` (the fork syncs once per
upstream release; see [release-checklist-autonomous.md §1.0](release-checklist-autonomous.md#10-release-cadence-one-sync-per-upstream-release-at-the-tag)):

```bash
git fetch upstream --tags
git merge <X.Y.Z>        # e.g. 0.6.8
```

⛔ The fetch brings upstream's release tags into the clone. Never `git push --tags`, and never push an upstream
tag by name: `.github/workflows/release.yml` runs on any pushed tag matching `v?N.N.N*`, so it would start
upstream's release build in the fork. Push the fork's own tags by name (`git push origin presets-<date>`).

### Step 4: Resolve conflicts

For each conflicting file, determine its category from the table above and follow the corresponding action:

1. **Rule Builder files** → keep ours (`git checkout --ours rule_builder/rules.py rule_builder/__init__.py`), then fold in the upstream rule_builder commits Category 6 counts
2. **Romless world patches** → Accept upstream changes, reapply patch from `world-init-files.diff`
3. **Test files** → Accept upstream changes, reapply fork additions from `test-files.diff` / `test-rule-builder-fork.diff`
4. **Bug fix files** → Check if upstream fixed the bug; if not, reapply from diff files
5. **`merge=ours` files** → resolve to ours by hand (Category 1: the driver is not configured)
6. **`conftest.py`** → Category 7

```bash
# After resolving all conflicts
git add <resolved files>
git commit
```

### Step 4b: Python requirement bumps (the shared venv)

Releases bump pins. List them: `git diff $LAST <X.Y.Z> -- requirements.txt WebHostLib/requirements.txt 'worlds/*/requirements.txt'`.
At 0.6.8: `platformdirs` 4.9.4 → 4.10.1, `mistune` 3.2.1 → 3.3.0 (WebHost), `PyMemoryEditor` ≥ 1.6.0 → ≥ 2.0.1
(jakanddaxter).

With the old venv, `import ModuleUpdate` (pulled in by `MultiServer` and others) finds the unmet pin and waits on
`input()`, so every pytest worker errors. Until the venv is upgraded, run the gates with
`SKIP_REQUIREMENTS_UPDATE=1` (CI's test step sets it too; CI installs fresh pins).

The primary tree's `.venv` is shared by every worktree (activated, not copied). Upgrade it when the merge lands:
`pip install -r requirements.txt -r WebHostLib/requirements.txt`, plus the bumped world requirement files. A
worktree still on the pre-merge base then has the reverse mismatch (its exact `platformdirs==4.9.4` pin), so its
pytest prompts until it merges `main` or sets `SKIP_REQUIREMENTS_UPDATE=1`.

### Step 5: Apply Rule Builder upstream changes

Per **Category 6**, first check `git rev-list --count <FORK_RB_BASE_COMMIT>..<X.Y.Z> -- rule_builder/`. If it's **0**, there is nothing to apply — keeping ours is complete. If it's non-zero (2 at 0.6.8), fold the upstream `rule_builder/` changes into our files:
- Bug fixes → always apply (to `rules.py` base types)
- New rule types → check if the fork already has equivalent functionality (likely in `extra_rules.py`)
- Refactoring / API changes → apply to `rules.py`; the fork overlay modules usually need no change

### Step 6: Clean up

```bash
rm rule_builder/rules.py.fork-backup
rm rule_builder/__init__.py.fork-backup
```

### Step 7: Verify

```bash
# Run tests to verify the merge
pytest test/general/test_rule_builder.py
pytest test/ -n 4            # the whole fork suite: shows a conftest exclusion gap (Category 7) at once
python scripts/test/test-all-templates.py --include-list "Adventure.yaml" -p
```

#### Re-check at each sync: upstream world tests pytest does not collect

`pytest.ini`'s `python_files` is `test_*.py Test*.py **/test*/**/__init__.py`. The last pattern needs a package
*below* a `test*` directory, so a world whose tests are defined directly in `worlds/<world>/test/__init__.py` has
those tests silently skipped by pytest (unittest's loader does find them). Measured at upstream 0.6.8 (2026-12-14),
with `--noconftest` against `unittest.loadTestsFromName('worlds.<w>.test')`: **shapez** 81 tests, **subnautica** 2.
**soe**'s `__init__.py` holds only `SoETestBase`, whose tests run through its subclasses, and **hk**'s holds no
tests, so both are fully collected.

This is upstream's configuration, and every upstream world is excluded from this fork's pytest run anyway
(`conftest.py` `UPSTREAM_WORLDS`), so nothing here changes the fork's CI. The fork's own worlds were moved off this
pattern in sdc-world-test-collection (`2342e25604`). To run an affected upstream world's tests:
`python -m unittest worlds.shapez.test`.

At each sync, list the `worlds/*/test/__init__.py` files that define `def test`, and compare the two collectors'
counts for each.

### Step 8: The Upstream Rules Add-on's pins

The add-on (`apworlds/upstream_rules_addon.apworld`, host guide `docs/json/features/upstream-rules-addon.md`)
carries a copy of `exporter/`, and `.github/workflows/upstream-rules-addon.yml` generates rooms with it on
pristine upstream at pinned refs: today the `0.6.8` tag and upstream main `3745641196` (Utils 0.6.9; upstream had
no 0.6.9 tag when the add-on was built).

1. Re-pack after the merge: `python scripts/build/pack_upstream_rules_addon.py` (its freshness test fails otherwise).
2. In the workflow's matrix, add the release tag this sync is at. When that tag is the version the main-SHA row
   stood in for (0.6.9 today), replace that row with the tag. Keep the oldest supported tag.
3. Dispatch it: `gh workflow run upstream-rules-addon.yml -R PeerInfinity/Archipelago-CC --ref <branch>`.
4. If the oldest tag is dropped, raise `minimum_ap_version` in `worlds/upstream_rules_addon/archipelago.json` to
   the oldest ref still in the matrix, and bump `world_version` with `__version__`.

## Diff Files Reference

All diff files are in `docs/json/developer/diffs/diff-files/`:

| File | Lines | Contents |
|------|-------|----------|
| `core-files.diff` | 85 | `settings.py`, `Main.py` modifications |
| `config-files.diff` | 727 | `.gitattributes`, `.gitignore`, `.github/` configs, `pytest.ini`, `README.md` |
| `alttp-bunny-rules.diff` | 27 | `worlds/alttp/Rules.py` bug fix |
| `world-minor-fixes.diff` | 57 | `worlds/kh2/OpenKH.py`, `worlds/lufia2ac/Options.py`, `worlds/landstalker/Hints.py`, `worlds/shapez/__init__.py` |
| `test-files.diff` | 49 | `test/general/test_items.py`, `test_reachability.py` |
| `test-rule-builder-fork.diff` | 642 | `test/general/test_rule_builder.py` fork additions |
| `world-init-files.diff` | 392 | 9 world `__init__.py` romless patches + `worlds/alttp/EnemyShuffle.py` |

(Line counts measured 2026-12-15, `world-minor-fixes.diff` 2026-12-22. `requirements.txt` is fork-modified but no diff file covers it.)

These diffs are generated against the last merged upstream commit. After each merge, regenerate them against the new commit:

```bash
git diff <NEW_COMMIT>..HEAD -- <file> > docs/json/developer/diffs/diff-files/<diff-file>.diff
```
