# [Kingdom Hearts 2] Time of Generation in the Mod's Description

**Live upstream as of `9694ed3596`:** yes. `worlds/kh2/OpenKH.py:484` (ArchipelagoMW/Archipelago main) still writes the time into the description. Not reported upstream.

**Status:** Fixed in fork

**Files:** `worlds/kh2/OpenKH.py`

**Diff:** `docs/json/developer/diffs/diff-files/world-minor-fixes.diff`

---

## Problem Summary

`patch_kh2()` puts the date and time of the generation into the description of the game mod:

```python
self.mod_yml["description"] = f"Seed ... - Player {self.player} at {curr_timestamp} UTC. Have fun! ..."
```

`mod_yml` is an attribute of the world, so the JSON export contains it.

**Impact:** Two exports of the same seed differ in this one text. The logic is not affected.

---

## The Fix

The description no longer has the time:

```python
self.mod_yml["description"] = f"Seed ... - Player {self.player}. Have fun! ..."
```

The name of the mod's file keeps the date and time.

---

## Upstream Status

This exists in upstream Archipelago. It has not been reported or changed upstream.

---

## Shipping

The fork's fixed `worlds/kh2/OpenKH.py` is overlaid onto vanilla worlds by the JSON Tools installer's opt-in
`upstream_fixes` component (`--upstream-fixes`). Without it, exports on a vanilla install still contain the time.

The rules export add-on (`upstream_rules_addon`) does not need the fix: it makes its document before the game writes
the mod, so the description is not in it.
