# World Generator Test Results

[<- Back to Test Results Summary](./test-results-summary.md)

[📖 Learn about this test](../tests/test-world-generator.md)

**Generated:** 2026-12-16 04:08:19 UTC

**Source Data Created:** 2026-12-16 04:08:19

**Source Data Last Updated:** 2026-12-16 04:08:19

**Seed:** 1

**Mode:** Canonical (seed1 placement)

This report shows the results of round-trip testing the world generator.
Each game's rules.json is converted to a `_worldgen` world, and the generated
world is validated to produce equivalent game logic.

## Legend

- ✅ - Success/Pass
- ❌ - Failure
- `-` - Not applicable (previous step failed)
- `Skipped` - Test was skipped
- `Error` - An error occurred

### Columns

**Original World Tests** (prerequisite - must pass before worldgen testing):
- **Original Gen**: Generate a seed with the original Archipelago world
- **Original Spoiler**: Validate the original world's sphere log against its rules.json

**World Generator Tests** (the actual round-trip test):
- **World Gen** (Stage 1): Create `_worldgen` Python world files from rules.json
- **Seed Gen** (Stage 2): Generate a seed with the `_worldgen` world
- **Rules Comp** (Stage 3): Compare original rules.json with `_worldgen` rules.json
- **WorldGen Spoiler** (Stage 4): Validate the `_worldgen` world's sphere log against its rules
- **Cross-Validation** (Stage 5): Validate the **original** sphere log against `_worldgen` rules (proves equivalent logic)

## Summary

**Total Templates:** 1

| Step | Passed | Failed | Total |
|------|--------|--------|-------|
| Original Generation | 1 | 0 | 1 |
| Original Spoiler Test | 1 | 0 | 1 |
| Stage 1: World Generation | 1 | 0 | 1 |
| Stage 2: Seed Generation | 1 | 0 | 1 |
| Stage 3: Rules Comparison | 1 | 0 | 1 |
| Stage 4: WorldGen Spoiler Test | 1 | 0 | 1 |
| Stage 5: Cross-Validation | 1 | 0 | 1 |

## Detailed Results

| Game | Original Gen | Original Spoiler | World Gen | Seed Gen | Rules Comp | WorldGen Spoiler | Cross-Validation |
|------|--------------|------------------|-----------|----------|------------|------------------|------------------|
| Adventure | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

---

## Processing Times

Processing times for each test phase. Times are in seconds.

### Summary Statistics

| Metric | Original Gen | Original Spoiler | World Gen | Seed Gen | WorldGen Spoiler | Cross-Val |
|--------|--------------|------------------|-----------|----------|------------------|-----------|
| Total | 3.0s | 6.8s | 0.4s | 2.6s | 5.4s | 5.4s |
| Average | 3.0s | 6.8s | 0.4s | 2.6s | 5.4s | 5.4s |
| Max | 3.0s | 6.8s | 0.4s | 2.6s | 5.4s | 5.4s |
| Min | 3.0s | 6.8s | 0.4s | 2.6s | 5.4s | 5.4s |

### Slowest and Fastest Games

| Metric | Original Gen | Original Spoiler | World Gen | Seed Gen | WorldGen Spoiler | Cross-Val |
|--------|--------------|------------------|-----------|----------|------------------|-----------|
| Slowest | Adventure (3.0s) | Adventure (6.8s) | Adventure (0.4s) | Adventure (2.6s) | Adventure (5.4s) | Adventure (5.4s) |
| Fastest | Adventure (3.0s) | Adventure (6.8s) | Adventure (0.4s) | Adventure (2.6s) | Adventure (5.4s) | Adventure (5.4s) |

### Individual Game Processing Times

| Game | Original Gen | Original Spoiler | World Gen | Seed Gen | WorldGen Spoiler | Cross-Val |
|------|--------------|------------------|-----------|----------|------------------|-----------|
| Adventure | 3.0s | 6.8s | 0.4s | 2.6s | 5.4s | 5.4s |

### Top 10 Longest Processing Times

#### Original Generation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 3.0s |

#### Original Spoiler Test

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 6.8s |

#### World Generation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 0.4s |

#### Seed Generation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 2.6s |

#### WorldGen Spoiler Test

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 5.4s |

#### Cross-Validation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 5.4s |
