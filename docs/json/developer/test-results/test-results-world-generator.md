# World Generator Test Results

[<- Back to Test Results Summary](./test-results-summary.md)

[📖 Learn about this test](../tests/test-world-generator.md)

**Generated:** 2026-12-15 04:33:31 UTC

**Source Data Created:** 2026-12-15 04:33:30

**Source Data Last Updated:** 2026-12-15 04:33:30

**Seed:** 1

**Mode:** Both (Canonical and Random)

This report shows the results of round-trip testing the world generator.
Each game's rules.json is converted to a `_worldgen` world, and the generated
world is validated to produce equivalent game logic.

Tests are run in two modes:
- **Canonical**: Uses `--canonical-seed` which places items in their original locations when seed matches
- **Random**: Standard randomized item placement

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

---

# Canonical Mode Results

Tests run with `--canonical-seed` (items placed in original locations).

## Canonical Summary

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

## Canonical Detailed Results

| Game | Original Gen | Original Spoiler | World Gen | Seed Gen | Rules Comp | WorldGen Spoiler | Cross-Validation |
|------|--------------|------------------|-----------|----------|------------|------------------|------------------|
| Adventure | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

---

# Random Mode Results

Tests run with standard randomized item placement.

## Random Summary

**Total Templates:** 1

| Step | Passed | Failed | Total |
|------|--------|--------|-------|
| Original Generation | 1 | 0 | 1 |
| Original Spoiler Test | 1 | 0 | 1 |
| Stage 1: World Generation | 1 | 0 | 1 |
| Stage 2: Seed Generation | 1 | 0 | 1 |
| Stage 3: Rules Comparison | 0 | 1 | 1 |
| Stage 4: WorldGen Spoiler Test | 1 | 0 | 1 |
| Stage 5: Cross-Validation | 1 | 0 | 1 |

## Random Detailed Results

| Game | Original Gen | Original Spoiler | World Gen | Seed Gen | Rules Comp | WorldGen Spoiler | Cross-Validation |
|------|--------------|------------------|-----------|----------|------------|------------------|------------------|
| Adventure | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ |

---

# Processing Times

## Canonical Processing Times

Processing times for each test phase. Times are in seconds.

### Summary Statistics

| Metric | Original Gen | Original Spoiler | World Gen | Seed Gen | WorldGen Spoiler | Cross-Val |
|--------|--------------|------------------|-----------|----------|------------------|-----------|
| Total | 3.3s | 8.6s | 0.5s | 3.1s | 5.4s | 5.6s |
| Average | 3.3s | 8.6s | 0.5s | 3.1s | 5.4s | 5.6s |
| Max | 3.3s | 8.6s | 0.5s | 3.1s | 5.4s | 5.6s |
| Min | 3.3s | 8.6s | 0.5s | 3.1s | 5.4s | 5.6s |

### Slowest and Fastest Games

| Metric | Original Gen | Original Spoiler | World Gen | Seed Gen | WorldGen Spoiler | Cross-Val |
|--------|--------------|------------------|-----------|----------|------------------|-----------|
| Slowest | Adventure (3.3s) | Adventure (8.6s) | Adventure (0.5s) | Adventure (3.1s) | Adventure (5.4s) | Adventure (5.6s) |
| Fastest | Adventure (3.3s) | Adventure (8.6s) | Adventure (0.5s) | Adventure (3.1s) | Adventure (5.4s) | Adventure (5.6s) |

### Individual Game Processing Times

| Game | Original Gen | Original Spoiler | World Gen | Seed Gen | WorldGen Spoiler | Cross-Val |
|------|--------------|------------------|-----------|----------|------------------|-----------|
| Adventure | 3.3s | 8.6s | 0.5s | 3.1s | 5.4s | 5.6s |

### Top 10 Longest Processing Times

#### Original Generation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 3.3s |

#### Original Spoiler Test

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 8.6s |

#### World Generation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 0.5s |

#### Seed Generation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 3.1s |

#### WorldGen Spoiler Test

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 5.4s |

#### Cross-Validation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 5.6s |

---

## Random Processing Times

Processing times for each test phase. Times are in seconds.

### Summary Statistics

| Metric | Original Gen | Original Spoiler | World Gen | Seed Gen | WorldGen Spoiler | Cross-Val |
|--------|--------------|------------------|-----------|----------|------------------|-----------|
| Total | 3.6s | 9.7s | 0.5s | 3.3s | 6.5s | 6.3s |
| Average | 3.6s | 9.7s | 0.5s | 3.3s | 6.5s | 6.3s |
| Max | 3.6s | 9.7s | 0.5s | 3.3s | 6.5s | 6.3s |
| Min | 3.6s | 9.7s | 0.5s | 3.3s | 6.5s | 6.3s |

### Slowest and Fastest Games

| Metric | Original Gen | Original Spoiler | World Gen | Seed Gen | WorldGen Spoiler | Cross-Val |
|--------|--------------|------------------|-----------|----------|------------------|-----------|
| Slowest | Adventure (3.6s) | Adventure (9.7s) | Adventure (0.5s) | Adventure (3.3s) | Adventure (6.5s) | Adventure (6.3s) |
| Fastest | Adventure (3.6s) | Adventure (9.7s) | Adventure (0.5s) | Adventure (3.3s) | Adventure (6.5s) | Adventure (6.3s) |

### Individual Game Processing Times

| Game | Original Gen | Original Spoiler | World Gen | Seed Gen | WorldGen Spoiler | Cross-Val |
|------|--------------|------------------|-----------|----------|------------------|-----------|
| Adventure | 3.6s | 9.7s | 0.5s | 3.3s | 6.5s | 6.3s |

### Top 10 Longest Processing Times

#### Original Generation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 3.6s |

#### Original Spoiler Test

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 9.7s |

#### World Generation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 0.5s |

#### Seed Generation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 3.3s |

#### WorldGen Spoiler Test

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 6.5s |

#### Cross-Validation

| Rank | Game | Time |
|------|------|------|
| 1 | Adventure | 6.3s |
