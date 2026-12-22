# Upstream Bugs

This directory documents bugs found in the upstream Archipelago repository while this fork was developed and tested. **None of them has been reported upstream.** They are recorded here, in this repository, and nothing has been filed with ArchipelagoMW. The bug-report pages are drafts in upstream's issue format, kept for anyone who wants to use them.

Each page opens with a "Live upstream as of `<sha>`" line, which says whether the bug is still in upstream main and names the file and lines that were checked. All pages were last checked against ArchipelagoMW/Archipelago main `8d0b7201c8` (2026-11-26): every bug below is still live there, except the Landstalker memory leak, which was never an upstream bug. The APWorld Manager bug is in silasary's package, not ArchipelagoMW, and is still live in its release 0.0.26.

## Bug Index

### Core

| Bug | Status | Description |
|-----|--------|-------------|
| [Non-Deterministic Sphere Sets](./core/nondeterministic-sphere-sets.md) | Fixed in fork | `Main.py` builds `multidata["spheres"]` by iterating a `set[Location]` (hashed by `id()`), so the same seed's `.archipelago` bytes vary between runs |

### A Link to the Past (ALttP)

| Bug | Status | Description |
|-----|--------|-------------|
| [Bunny Rules](./alttp/bunny-rules.md) | Fixed in fork | Superbunny path rules always evaluate to True due to missing invocation and late binding bugs |

### Satisfactory

| Bug | Status | Description |
|-----|--------|-------------|
| [Belt Speed Dead Code](./satisfactory/belt-speed-dead-code.md) | No effect on the export | Belt speed rule callable never invoked with `(state)`, always evaluates truthy |

### APWorld Manager

| Bug | Status | Description |
|-----|--------|-------------|
| [flake8 F821 Errors](./apworld-manager/flake8.md) | Not fixed (silasary package) | `md_app.py` references Kivy classes without importing them |

### Kingdom Hearts 2

| Bug | Status | Description |
|-----|--------|-------------|
| [Time in the Mod's Description](./kh2/timestamp-in-mod-description.md) | Fixed in fork | The description of the generated mod contains the date and time, so two JSON exports of one seed differ |

### Landstalker

| Bug | Status | Description |
|-----|--------|-------------|
| [Non-Deterministic Hints](./landstalker/nondeterministic-hints.md) | Fixed in fork | `list(set(hint_texts))` before the seeded shuffle gives unstable ordering, so the same seed assigns different hints to NPCs |
| [Memory Leak](./landstalker-memory-leak.md) | False alarm | Initially thought to be upstream bug, but was fork-specific (exporter called `fill_slot_data` after cleanup) |

### Lufia II Ancient Cave

| Bug | Status | Description |
|-----|--------|-------------|
| [Non-Deterministic Boss Groups](./lufia2ac/nondeterministic-boss-groups.md) | Fixed in fork | `Boss.extra_options` built from a `set`, so `enumerate()` assigns unstable integer keys to random-group names → non-deterministic JSON export |

### shapez

| Bug | Status | Description |
|-----|--------|-------------|
| [UT Balancer Accuracy](./shapez/ut-balancer-accuracy.md) | Fixed in fork | UT regen force-cleared `early_balancer_tunnel_and_trash`, making UT region logic more permissive than the server |

## Document Types

For each bug, we maintain up to three types of documentation:

| Type | Purpose | Example |
|------|---------|---------|
| **Technical doc** | Detailed analysis for developers | [bunny-rules.md](./alttp/bunny-rules.md) |
| **Bug report** | A draft in upstream's issue format (not filed) | [bunny-rules-bug-report.md](./alttp/bunny-rules-bug-report.md) |
| **Diff file** | Patch to fix the bug | [alttp-bunny-rules.diff](../developer/diffs/diff-files/alttp-bunny-rules.diff) |

## Related Documentation

- [Diffs from Upstream](../developer/diffs/README.md) - Patch files for all upstream modifications
- [Fuzz Tests](../developer/tests/test-fuzz.md) - Testing methodology that discovered several bugs
- [Repository Changes](../developer/diffs/repository-changes.md) - Complete list of changes from upstream
