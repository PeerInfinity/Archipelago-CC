# Cloud report: rules-no-wand-kills (PHASE 0, prototype + report, nothing lands)

Ruling implemented: ⚖ the maintainer 2026-12-16: the rules never expect a Wand kill (normal, ER, maze); no setting.
Base: `origin/main` 74e53e386da6ec2312bfdcf2fab0d394ef70c539. Branch `claude/wand-kills-rules-slice-49j277`, four
commits marked "PROTOTYPE, not for landing", tree at variant **A**. Evidence: `CC/docs/cloud-reports/rules-no-wand-kills-evidence/`.
No game witness was run: every answer below is a LOGIC measurement on the rules/maze/certifiers, except where it cites an
existing witness.

## Answer table

| Question | Variant A (no Wand) | Variant B (fused Wand counts) |
|---|---|---|
| Rows (31 Wand rows per preset, 3 presets) | 29 STRICTER, 2 SAME (L22/L25, not kills), 0 LOOSER, 0 GONE, 0 NEW, 0 moved outside the set | same counts (Wand → Fire Wand + Fusion arm) |
| All items reach | 92/92 locations, 261 regions, all 3 presets | 92/92, 261 |
| Losing holdings (of 1039) playthrough / ER / maze | 20 / 37 / 20 | 15 / 32 / 15 |
| Every loser holds the Wand and neither Sword nor Ghost Spear | yes | yes |
| Seed 1 seedling_playthrough: placement, spheres | Spoiler + sphere log byte-identical to main; completes | identical; completes |
| Vanilla self-lock (Wand at L43) | none; Wand collected in sweep round 12 (playthrough) / 10 (ER), 92/92 | none |
| ER 40 seeds generate + empty sweep collects The Seed | 40/40, 40/40, 0 layouts or draw counts differ from base | 40/40, 40/40, 0 differ |
| Vanilla derived-rule certifier | 1 problem / 15 accepted / 0 threw (pre-existing L63): PASS | 1/16/0: DRIFT `certifier.accepted` 15→16 |
| ER whole-game certifier (`--arms=new`) | 1/15/0 PASS | 1/15/0 PASS |
| Derived table verdicts | unchanged (only `inputs.payloadMd5` moves) | unchanged |
| Maze agrees (no Wand-only admission the rule refuses) | yes, 0 hits | 1 hit, pre-existing and not a Wand admission (below) |
| Maze payload: seals, entrances, carriers, tiles lost | none; 12 sidecars change only in gate clear-rules | same 12, same shape |
| D*-ON nightly probe (`probe-rule-k-dstar-on.mjs`) | ALL CHECKS PASSED | not run |
| In game | the plain Wand CAN kill (GAME YES, existing L40/L54/L98 witnesses); A removes it by ruling, so needs no witness | the fused Wand kill is UNWITNESSED on every row it would carry |

**Recommendation: A.** A costs 20 / 37 / 20 holdings (all of them Wand-without-Sword-or-Spear) and keeps 92/92 with all
items, every seed, ER and every certifier pin unchanged. B saves only 5 holdings per preset, needs a fused-Wand game
witness on ~29 rows that has never been made, and moves the vanilla certifier pin 15→16.

## 1. Classification (same 31 rows on all three AP_1 presets)

Main line numbers. `KILL_ARM_CONDITION` is `seedlingPlaythroughOverlay.js:499`; kill-lock `items` :612; `GATED` :706;
chaser guard `killArmOf` `scripts/procgen/seedlingChaserPursuitGuard.js:231/:239`. Game: `Enemy.as:22` `hitsMax=3`,
`:138-176` `hit` (immunity `hitsTimerMax` 30, `onlyHitBy` at `:149`); `WandShot.as:29` damage 0.5, `:57` fused damage 1.

| Rows | Condition source | What the Wand does | Enemies (class, `hitsMax`) |
|---|---|---|---|
| L18 ×3 | kill-lock `items` (:612) via `KILL_ARM_CONDITION` | kill | spinner@48,96, @112,48 (3) |
| L26 ×3 | kill-lock (rocklock) | kill | puncher@32,208, @80,168 (3) |
| L53 ×3 | kill-lock | kill | jellyfish ×3, puncher@136,96 (3) |
| L60 ×3 | kill-lock | kill | jellyfish ×2 (3) |
| L98 r3c3→L99 | kill-lock | kill | jellyfish ×3, iceturret@104,24 (3) |
| L98 r2c4→r3c3 | rule K-b′ bottleneck, `killArmOf` | kill | jellyfish@56,48 (3) |
| L40 ×7 | rule K-b′ bottlenecks, `killArmOf` | kill | bob@192,480 (r31c8→r30c10, r30c10→r26c13 Shield×1 lure); puncher@128,624 (r31c8→r35c20); bob@736,752 (r35c20↔r48c46, Shield×1); bob@736,800 (r48c46↔r51c46) (all 3) |
| L56/L57/L58 ×5 + Tentacled Beast | `TENTACLE_ARENA` (:1048 hand condition; :1405) | kill | Tentacle (1, `Tentacle.as:52`) |
| L69, L70 exits + Lights | `LIGHTS_ARENA` (:1073; :1417) | kill | LightBoss (3, `LightBoss.as:47`) |
| L22 r8c0→r0c6, L25 r3c2→r2c7 | `seedlingNoHitDirectionalGates.json` | NOT a kill: knockback reverses the WallFlyer (`WallFlyer.as:172`), parking it | WallFlyer (3) — **left alone** |

Count: 29 kill rows + 2 non-kill rows = 31. The trap-tongue guard (`scripts/procgen/seedlingTrapTongueGuard.js`) already
never grants the Wand (`ARM_TIME_UNDECIDED`): nothing to change. OUT rows untouched: magical locks, L12/L43 doors, the Witch,
the L101 fused lock. The Totem (`:837` bosstotem, `:1411` totem@L43) keeps the Wand through a property read from class data:
`TOTEM_KILL_ARM` = arms whose `hitType` equals `BOSS_TOTEM.kill.onlyHitBy` (`BossTotem.as:262`) = `hasWand` in every variant.
Maze-only member of the same family: L54 `atlas_gate_2` (jellyfish@136,360 K-b′ gate, cells (6,22)/(7,22)); no AP row
(L54 AP exits are Swim-only).

## 2. The prototype (one place)

`frontend/modules/flashPanel/seedlingPlaythroughOverlay.js`:
- `KILL_ARM_ITEMS` rows carry `hitType` and `killWeapon`. Sword, Ghost Spear, Dark Shield: `killWeapon: true`. Wand:
  `killWeapon` only in `base`. New `hasFireWand` row (`hitType 'Wand'`, `fusedOf: 'hasWand'`): `killWeapon` only in B.
- `killArmsFor(flags, { onlyHitBy })` derives every kill arm: keeps kill weapons, substitutes a fused row when that one
  counts, filters by `hitType` for an `onlyHitBy` class, throws when nothing is left. `KILL_ARM_CONDITION`, kill-lock
  `items`, both arenas and the Totem arm all go through it. No level literal.
- Variant switch for the prototype only: `SEEDLING_WAND_KILL_VARIANT` = `base` | `A` (default) | `B`. `base` reproduced
  main byte-identically (`regen-seedling --check --only=rules,partition,maze,er` all OK). A build keeps one variant and
  drops the switch.
- `scripts/procgen/seedlingChaserPursuitGuard.js`: `ARM_DELIVERY.hasFireWand` (delay `WAND_WINDOW.fireTick`, 1 body).
- `scripts/procgen/seedlingWeaponEffect.js`: `ARM_EFFECT.hasFireWand` (damage `WAND_SHOT.firewand.damage`); the lavarunner
  verdict for it is `null` (unwitnessed) and `effectiveArmOf` takes the strict side on `null`.

### How the `WITNESS_COUNTEREXAMPLES` pin changes
The "Keep 4 rules" pin (⚖ the maintainer 2026-12-12) kept the L40 and L98 Wand arms. This ruling replaces it for the Wand
only: `lost(killArmOf)` now equals the 4 `hasWand` counterexample rows "by ruling", the delivered L40/L98 rules must NOT
contain "Wand", and L40 must still contain Ghost Spear (the Puncher arm stays). `mutant('puncher')` → the hasSpear row only;
`mutant('jellyfish')` → []. Under B, the weapon-effect formula says the fused Wand clears neither the lavarunner, the puncher
nor the jellyfish (2/3/3 deliveries), so B's fused arm survives on those rows only by the unwitnessed `null`.

## 3. Measurements

Tools in `…-evidence/tools/`; per-variant JSON in `A/`, `B/`, `base/`.

### 3.1 Rows by truth table (`compare.py`, files `{A,B}/compare-<preset>.json`)
Per preset and per variant: SAME 756, STRICTER 29, Wand rows left SAME 2 (L22, L25), LOOSER 0, GONE 0, NEW 0, moved
outside the classified set 0. No region was pruned (the sub-region partition's 210 sub-regions are identical; only its
atlas-id key moved), so the addendum's tile-dead-prune case does not arise.

### 3.2 Reach (1039 holdings: 1000 random with seed 1, plus all, all-less-one, only-one)

| Variant | Preset | Losing holdings | of them holding the Fire Wand | Locations lost under some holding |
|---|---|---|---|---|
| A | seedling_playthrough | 20 | 5 | 12 |
| A | seedling_er | 37 | — | 15 |
| A | seedling_playthrough_maze | 20 | — | 12 |
| B | seedling_playthrough | 15 | 0 | 12 |
| B | seedling_er | 32 | — | 15 |
| B | seedling_playthrough_maze | 15 | — | 12 |

All items: 92/92 locations, 261 regions in base, A and B; The Seed is never lost. Every losing holding holds the Wand and
neither Sword nor Ghost Spear. Locations lost (playthrough): L25 chest event, L26 rocklock event, L28 rope, L58 yeti, L60
lock, L62/L63 lightpoles, Level 025 Chest, Level 030 Torchpickup, Level 040 Chest, Level 057 Tentacled Beast, Level 064
Ghostspear. ER adds L18 lock, Level 017 Chest, Level 106 Ghostsword.

### 3.3 Seed 1 (seedling_playthrough)
`AP_14089154938208861744_Spoiler.txt` and `_sphere_log.jsonl` are byte-identical to main under A and B: no placement or
sphere moves; The Seed is in the sphere log. The `.archipelago` and `_rules.json` change (the rules themselves).
Vanilla-placement empty-inventory sweep (`vanillasweep.py`): identical in base/A/B, 92/92, no self-lock at L43 (its rule is
And(Totem Shard×5, Or(Sword, …)) with no Wand; the Wand is collected in round 12, ER round 10).

### 3.4 ER, 40 seeds (`er40.mjs`, `{base,A,B}/er40.json`)
Production engine, `seedlingErState()` seeds 1..40, each tree matching its variant: 40/40 generate, the empty-inventory
sweep collects The Seed on 40/40, 92/92 locations, max 15 draws. 0 layouts and 0 draw counts differ from base.
`stats.unbeatable` is not quoted.

### 3.5 Certifiers
- Vanilla (`probe-seedling-derived-rules.mjs`, `--shards=2`): A 1/15/0, pinned counts PASS. B 1/16/0, DRIFT
  `certifier.accepted` 15→16: the L57 Tentacled Beast entrance row's accepted "by" becomes [Fire, Progressive Swim]. B would
  re-record `seedling-derived-rules-expected.json`. The single problem is the pre-existing L63 one. Table verdicts unchanged.
- ER whole-game (`probe-seedling-whole-game-certify.mjs --source=er --arms=new --shards=2`): A and B 1/15/0, PASS against
  `seedling-er-whole-game-certify-expected.json`.

### 3.6 Maze (planner addendum)
`mazediff.py` (`{A,B}/mazediff-seedling_playthrough_maze.json`), base vs prototype per level: 12 sidecars change — L18,
L26, L40 (gates 6, 7), L53, L54, L56, L57, L58, L60, L69, L70, L98 — and only in `obstacleLib` gate clear-rules (the Wand
dropped). No tiles, entrance, exits, items or entry_gates move; no sidecar GONE or NEW; no seal, entrance or carrier lost;
standable tiles do not change at all (a Wand-only holder loses passage through the gate rule, not tiles).
`mazeagree.py`: in A no maze-derived row admits a Wand-only holder where the rule says no. In B one hit, level_57 →
level_58__r4c1 at "landing 6,4" (the post-kill mouth landing): its derived rule is Swim-only in base, A and B, labelled
echoed/looser and agreed by the certifier — pre-existing, not a Wand admission.

### 3.7 Tests (bounded, `--maxWorkers=3`)
211 files (scripts/procgen, flashPanel, seedlingDemo, mazeRoom, ER/derived/regen suites): green after the re-records.
`frontend/modules/nesRom/romAtlasLevel.test.js` fails only because the `nesRom/engine` submodule is not initialised here
(environmental). `node --check` passes on every touched JS file and every tool. `regen-seedling --check` (A): all OK except
census (`campaign-frontier.json` sources, needs the surveys).

## 4. Variant B: rows that would need a game witness
Every row whose arm names `hasFireWand`: L18, L26, L53, L60 and L98→L99 kill-locks; the L40 Bob ×3 and Puncher
bottlenecks; the L98 jellyfish bottleneck; the L56/57/58 Tentacle arena; the L69/L70 Lights arena; and the maze-only L54
gate. The fused shot does 1 damage (Sword-like: 3 shots, 2 waits on `hitsMax` 3) against the plain Wand's 6 shots, 5 waits
(2 shots for the Tentacle); but the weapon-effect formula already predicts the fused shot does NOT clear the lavarunner,
puncher or jellyfish in time, so several of those witnesses would likely come back GAME NO.

## 5. What a build moves, and the gates it owes
Engine closure md5 unchanged: 78e5a689f303c84e294982358f5414fb (43 files).
- Sources: `frontend/modules/flashPanel/seedlingPlaythroughOverlay.js` (drop the variant switch),
  `scripts/procgen/seedlingChaserPursuitGuard.js`, `scripts/procgen/seedlingWeaponEffect.js` (B only needs the fire rows;
  A can omit them).
- Producers' outputs: `atlases/seedling-playthrough.json` (id seedling-90cd68d6 → seedling-104640be),
  `seedling-subregion-partition.json` (atlas-id key), `seedling-playthrough-derived-rules.json` (`payloadMd5`),
  `atlas_files.json`, the three AP_1 presets, seed 1 `.archipelago` + `_rules.json`, `worlds/seedling_playthrough/`
  (`Rules.py`, `_worldgen_region_atlas.json`, `_worldgen_rules.json`, `_worldgen_sidecars.json`),
  `frontend/modules/seedlingDemo/fixtures/seedling-vanilla-overlay.json`, and `campaign-frontier.json` (sources; NOT
  regenerated here).
- Pins: `seedlingKillLocks`, `seedlingPlaythroughOverlay`, `seedlingMountKeyLevelSet` (3 digest rows), `countedRules`
  (mutant moved L18 → L22), `levelSetExporter`, `vanillaOverlay`, `seedlingAtlasDoorCensus`, `seedlingChaserDStar`,
  `seedlingChaserPinch`, `seedlingChaserPursuitGuard`, `seedlingLethalLandings`, `seedlingWeaponEffect` tests.
  B also: `seedling-derived-rules-expected.json` (accepted 16).
- Docs: `docs/json/developer/procgen/maze.md` (lines 457, 500 name the Wand in the kill arm) and the `KILL_ARM` doc
  comments; then `node scripts/procgen/generate-procgen-reference.mjs`.
- Gates: `regen-seedling --check` (incl. census after surveys); the derived-rules probe in CI (`seedling-probe.yml`);
  vanilla and ER whole-game certify; the D*-ON nightly probe; bounded vitest on the files above; the CI unit tests at the
  SHA; a dispatched train tier (a generator moves); the plans-path guard before landing.

## 6. Process notes
No `PERSONAL_INFO_GUARD` override used. No submodule pointer moved. No game probe ran (no WASM page used). Variants were
measured in separate worktrees whose trees matched their variant (the ER producer refuses a mismatched committed atlas).
