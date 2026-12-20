# Cloud report — rules-checker-fixes (the four certifier improvements)

Slice `rules-checker-fixes`, branch `claude/rules-checker-fixes-seedling-xcyisk`, base origin/main `1d342997d8`.
⚖ the maintainer 2026-12-20 chose F1–F4 of the report `rules-checker-leftovers`. This slice changes only what the certifier
COMPARES; no game rule, preset, atlas, maze payload or `worlds/` file moves (`regen-seedling.mjs --write` is byte-identical).

**Land this SHA: `39626c7bd4`** (the last code commit: the four fixes, the docs, the one re-record, and a test-only commit that
fixes F3's slow/train pins after CI caught them, §9). To land WITHOUT F3, apply
`rules-checker-fixes-evidence/patches/remove-f3-walkins.patch` on top of it (§3).

## 1. Answer table

Counts are problems / accepted / threw, from whole-game probes run in this container (4 shards). The certifier wall time is
the probe's `wall`.

| Arm | origin/main | F1 + F4 + F2 (no F3) | + F3 (this branch) |
|---|---|---|---|
| vanilla, OFF | 1 / 14 / 0 · 59.7 s | 0 / 16 / 0 · 58.5 s | 7 / 32 / 0 · 68.3 s |
| ER, OFF | 1 / 14 / 0 · 57.5 s | 0 / 16 / 0 · 65.2 s | 7 / 32 / 0 · 68.9 s |
| vanilla, `rule-k-dstar` ON | 1 / 20 / 0 · 62.4 s | 0 / 22 / 0 · 52.2 s | 7 / 38 / 0 · 66.6 s |
| ER, ON | 1 / 20 / 0 · 60.8 s | 0 / 22 / 0 · 52.5 s | 7 / 38 / 0 · 72.3 s |

The "no F3" column was measured on the real tree without F3: `fb47f929d0` with the removal patch applied (the same tree as `39626c7bd4` with
its patch; the later commit only touches tests that the patch also restores). It also equals
`walkIns: false` on the final tree (the fixture run: 0 problems, 16 accepted, 766 lines both ways).

| Fix | Commit | Effect on the counts | New rows |
|---|---|---|---|
| F1: fence the permissive excuse | `a196e90e` | none (the list is empty) | none. Plant p13 goes RED. |
| F4: list every reason | `8e62da54` | none (`accepted` keeps one entry per row and first excuse) | none |
| F2: the foothold rule | `8c6c5aaf` | problems −1 (the L63 r6c9 → r0c1 row closes); accepted +2 | that pair is now ACCEPTED (STRICTER from r6c9's fresh pocket arrival), by Progressive Swim and by the unadmitted fresh arrival |
| F3: walk-ins | `43f28f80` | problems +7 (all LOOSER); accepted +16 | 7 problem rows (§4), all framing; 16 accepted rows, named in §5 |
| docs | `62d6c123` | — | — |
| the one re-record | `fb47f929` | — | — |
| F3's slow/train test pins (CI caught them) | `39626c7b` | — | — |

Wall time: without F3 the probe runs −16% to +13% of main's time per arm (run-to-run noise in this container is of that order). F3 adds +14% to +19% on the whole-game probe (4
shards; under the 25% line). On one thread it costs more: the native slow-tier fixture pass goes 96 s → 145 s (+51%), and
the train sample's native pass 72 s → 107 s (+48%). Most of that is L12's one world (L12 alone: 12.7 s → 40.9 s; the
CPU profile gives the sibling entry walk `deriveEntryLogic` ~19 s and the row comparison ~10 s of its 28 s). It is already
down from a first cut that took 147 s on the probe: one entry walk per (world, sibling root) serves every rooted member it
reaches (`deriveEntryLogic`'s new `owners` option), plus memoised in-world closures and a lattice-point cache. For that reason F3 raises the
train test's timeout 1,800 → 2,700 s and the slow fixture test's 300 → 600 s (CI took 322 s, §9).

## 2. The four fixes

**F1 (fenced permissive).** A `permissive` entry is now `{location, derived, why}` (a bare string still parses, as
`derived: null`). It excuses a STRICTER point only while the row's measured derived rule equals `derived` at every point of
the row's axis (`fencePermissive`). A bare name or another measured rule leaves the row a problem, and the reason says why
("its entry states no expected derived rule, so it excuses nothing" / "states derived X, measured Y"). The producer's list
stays empty. Tested through a gadget input in `regionAtlasLevelWorld.test.js`: a bare name gives a problem, a stated rule
is accepted, and a mutated stated rule gives a problem. The mutant (an unfenced name excuses) goes red.

**F4 (every reason).** `acceptedRows` lists one entry per accepted row: label, source, the union `by`, and
`points: [{point, by: [every excuse]}]`. `impossibleSkipped` counts the points dropped as `impossible`, kept apart from
`skipped` so the slow tier's skip census does not move. The whole-game probe prints `ACCEPTED-ROW[…]` and
`SKIPPED[impossible]` lines and both counts on its ARM line. **Counting choice:** `accepted` is unchanged (one entry per
row and first excuse), so every pinned total stays comparable; the new detail is in the extra field `acceptedRows`. The
mutant (first excuse only) goes red in `certifyPocketTalk.test.js`.

**F2 (the foothold rule).** In the pair comparison, a pair A → B counts B as reached only where the search stands on one of
B's ARRIVAL cells, the cells B is priced from (`arrivalsOf`: its game landings, else its entrance). Before, any cell B owns
counted. The cells are read from the world (`arrivalCells`, `deriveLevelWorldLogic`'s `foothold`), with no level literal.
- The anchor is not the entrance alone. That version gave a new STRICTER problem: L89 r1c15 → r1c10 [Swim]. r1c10's
  entrance (13,0) is the L91 exit tile, gated Swim×2, while the game lands that crossing on (13,1). The arrival cells fix
  it. A test pins both readings: the `'entrance'` mutant gives that row, the shipped rule gives none.
- **One-way members.** A member whose anchors are never reached at the top point, although its owned cells are, keeps the
  old owned-cells reading for that pair (`foothold: 'one-way'`), and a member with no anchor reads `'no entrance'`. So a
  member entered only through its back is not judged unreachable. Tested with a gadget (`certifyPocketTalk.test.js`): one
  wall cell is handed to r0c1 in a copy of the world, which gives `'one-way'` with the same minimal sets; an empty anchor
  list gives `'no entrance'`. Forcing `'entrance'` there goes red.
- The L63 row closes as expected. r6c9 → r0c1 now costs f1 from r6c9's fresh pocket arrival, as AP's crossing does. It is
  STRICTER only at points no crossing into r6c9 admits, and accepted by that excuse and by the Swim. `EXPLAINED_PROBLEMS`
  is empty, and the fixture's `OPEN_L63` is a CLOSED note.
- **The derived-rule table does not move.** Its 98 rows, counts and exclusions were measured equal after F2+F3 and on the
  no-F3 tree, so no old derivation had to be kept for the table.

**F3 (walk-ins).** A ROOTED member's own locations and cross-world exits are also priced from each sibling root's arrival
whose AP closure reaches it, as `certifyFromInbound` prices internal-only members. These rows are labelled
`(walk-in from <root>)`, their lines `<~<root>`. They are never derived-rule rows (`rows`), so the table's inputs do not
move. `walkIns: false` is the test-only mutant. `certifyWalkIns.test.js` pins three things: the L11 walk-in row exists; the
mutant drops every walk-in row; and the derived-rule rows are equal with and without walk-ins. Both mutants (walk-ins off by
default; walk-in rows recorded into `rows`) go red.

## 3. Splitting F3 off

`rules-checker-fixes-evidence/patches/remove-f3-walkins.patch` (24 files), applied on `39626c7bd4`, removes F3 completely:
the code, its tests, the fixture's `OPEN_WALK_INS`, the maze.md bullet, the docs index, and F3's part of the four expected
files. The pins are re-measured on that tree:
- the four expected files read 0 / 16 / 0 and 0 / 22 / 0;
- the derived-rule table's `engineMd5` is `20c8597e52dc2950888a71db293ead3c`;
- `HAND_RULE_ENGINE_MD5` is the same value, and `VERIFIER_SOURCE` is re-recorded without a bump.

The derived-rules probe's summary matches both derived expected files (`expectedMismatches` = []). The table's rows, counts
and exclusions equal the committed ones.

One more test edit was owed: `wholeGameTools.test.js`'s "a vanished problem" mutant takes a pinned row from the ER pin,
which has none without F3, so the patch plants one. With the patch applied:
- the bounded default-tier list passes (23 files, 238 tests, on a scratch tree);
- `mazeHandRule`, `tileArrival`, `tileArrivalCertify` and the procgen-docs generated check pass on the real tree (136
  tests). They fail to import on the scratch tree only because its symlinked submodule registers backends twice;
- the slow tier `deriveLevelWorldLogic.slow.test.js` passes (2/2), and so does `sphereOrderLevels.slow.test.js` (34/34);
- the train pin `tileArrival.train.test.js` (b) passes on the real tree (139 s: 0 problems, 0 explained).

## 4. The seven F3 rows

All seven are LOOSER (the maze true, AP false), so AP is the stricter side, the safe side for logic. None is a rule change
to make. Each is a FRAMING difference, not a real logic error:
- Rows 1–6: the maze fires an event from a cell the walking root owns, while AP binds that event's location to the far
  member and charges the crossing into it.
- Row 7: AP is judged at the bare point, without the rope-cut event the walk produces.

The live rules below are from the compiled whole-game rules document (the committed presets). Full witnesses are in
`rules-checker-fixes-evidence/walkins.txt`. No game tape was played in this slice, so the "matches the game" column cites
earlier game evidence or the source line, and says which.

| # | Row (from → target, holding) | Live AP rule | Maze (from the root) | Witness end | Source line | Matches the game | Kind |
|---|---|---|---|---|---|---|---|
| 1 | L11 r0c2 ⇒ r4c2 @ `L11 flag 0: chest@32,48`, [] | location `True_` in r4c2; r0c2 → r4c2 `Or(Swim, the chest event)` | `True_` | (2,2), r0c2's | `Chest.as:61-65` (the chest opens when the Player touches the line under it) | the maze, per the one-sided chest witnessed by rules-ap-chest-solid (probe S); UNWITNESSED here | framing (event credited to the far part) |
| 2 | L25 r2c7 ⇒ r7c6 @ `L25 flag 0: chest@96,96`, [] | location `True_` in r7c6; r2c7 → r7c6 `Has(the chest event)` | `True_` | (6,5), r2c7's | `Chest.as:61-65` | the maze (as 1); UNWITNESSED here | framing |
| 3 | L25 r3c2 ⇒ r7c6 @ the same chest, [Ghost Spear] | as 2; r3c2 → r2c7 `Or(Sword, Spear, Shield, Wand)` | `Or(Spear, Shield, Sword, Wand)` | (6,5), r2c7's | `Chest.as:61-65` | the maze (as 1); UNWITNESSED here | framing |
| 4 | L38 r0c9 ⇒ r8c9 @ `L38 flag 1: chest@144,112`, [] | location `True_` in r8c9; r0c9 → r8c9 `Has(the chest event)` | `True_` | (9,6), r0c9's | `Chest.as:61-65` | the maze (as 1); UNWITNESSED here | framing |
| 5 | L101 r4c9 ⇒ r4c2 @ `L101 flag 0: lightpole@144,64`, [Ghost Spear] | location `Has(Ghost Spear)` in r4c2; r4c9 → r4c2 `And(Ghost Sword Fusion, Ghost Spear, Sword)` | `Has(Ghost Spear)` | (10,5), r4c9's cell (the pole's side is r4c2) | `LightPole.as` (Activators), struck from the stances `struck_from` derives from the game's hit rects | the maze, per its derived stances; UNWITNESSED here | framing |
| 6 | L60 r5c9 ⇒ r5c0 @ `L60 flag 0: lock@128,80`, [Ghost Spear] | location `And(Swim, Or(Shield×2, Spear, Sword, Wand))` in r5c0; both crossings carry the same And | `Has(Ghost Spear)` | (9,5), r5c9's arrival, 0 inputs | `RockLock.as` (opens when `totalEnemies() == 0`); the Spear's thrust kills the jellyfish across the shut lock | the maze: GAME YES, witnessed by rules-l60-l71-killlock (49/49 + 30/30), the CLOSED_L60 grade | framing |
| 7 | L16 r1c1 ⇒ r3c7 → L17 (ER: → level_98__r3c3), [Fire] | exit `Has(L16 flag 0: rope cut)`; every in-world crossing to r3c7 `Has(rope cut)` | `Or(Fire, Ghost Spear, rope cut, Sword)` | (7,4), r3c7's | the rope is cut by Fire / Spear / Sword (`playthroughRopeEvents`) | both: the AP closure grants the cut from Fire; only the comparison judges AP without it | artefact of the comparison (AP judged without the event the walk produced) |

**`walkin-credit-collected-events.patch`** judges a walk-in's AP side holding the events the closure collected on the walk.
It clears row 7 only, and adds two one-sided STRICTER rows: `level_101__r4c9 → level_102__r5c9` from r4c2 and
`level_38__r0c9 → level_39__r25c9` from r8c9. They appear because the maze side (`arrivalBlocked`) is not credited the same
way. It can hide only LOOSER rows, where AP is the stricter side; that cannot hide a mistake that makes logic expect
something impossible. It is not adopted because it is one-sided (the vanilla run with it: 8 / 32 / 0).

## 5. Accepted rows that are new

All four arms add the same 18:
- F2 (2): `level_63__r6c9 → level_63__r0c1`, by Progressive Swim and by "no AP crossing into level_63__r6c9 from outside its
  world admits this arrival".
- F3 (16):
  - `level_39__r0c9 @ Level 039 - Totem Part 72,40` and `level_39__r0c9 → level_40__r35c20` (walk-in from r25c9, the L38
    teleporter pocket), by the press `L39 flag 8`, as r25c9's own pairs are.
  - L63 r0c1's lightpole (L62 flag 0), its exits to L61 r0c10, L61 r6c12 and L62, r10c2's lightpole (L63 flag 6), and its
    exits to L61 r13c12 and L65 r0c2 (walk-in from r6c9), each by Progressive Swim and by r6c9's unadmitted fresh arrival,
    as r6c9's pairs into them are.

No accepted row goes.

## 6. Plants (the leftovers' 14, re-run before and after)

`tools/plantrun.mjs` runs them over the same 13 levels on origin/main and on this tree; output is in `plants/out/`. A plant is
RED when it makes a problem the unplanted run does not. After, the unplanted run's one problem is F3's L38 chest row.

| Plant | Before | After |
|---|---|---|
| p2, p3, p4, p8, p14 | RED (×1, ×1, ×1, ×3, ×3) | RED (×1, ×1, ×1, ×3, ×3) |
| p5 | RED ×2 | RED ×5 (also named from the walk-ins) |
| p10 | RED ×2 | RED ×3 |
| p12 | RED ×1 | RED ×2 |
| **p13** (p3 + the King of Fire by bare permissive name) | swallowed | **RED ×1** (F1) |
| p1, p6, p7, p9, p11 | swallowed | swallowed |

No red plant turned green. The five still swallowed after the change were all swallowed before. The leftovers report showed
why each one is harmless: no AP state can use it (p1 by the fresh arrival; p6, p7 and p11 by the Ghost Spear; p9 by the
inbound Dark Suit).

## 7. The four expected files, line by line (origin/main → `fb47f929d0`; `39626c7bd4` leaves them alone)

- `seedling-derived-rules-expected.json`: `summary.certifier.problems` 1 → 7 (F2 −1, F3 +7); `accepted` 14 → 32 (F2 +2,
  F3 +16); its `$comment` gains the RE-RECORDED note. No other line moves.
- `seedling-derived-rules-expected.rule-k-dstar-on.json`: `problems` 1 → 7, `accepted` 20 → 38 (same reasons); its
  `$comment` gains the note. No other line moves.
- `seedling-er-whole-game-certify-expected.json`: the one `problems` row (L63 r6c9 → r0c1, F2 closes it) is replaced by the
  seven F3 rows, each with its `$why`. In ER, row 7 reads `level_16__r3c7 → level_98__r3c3`, where the shuffle sends L16's
  stairs. `accepted` 14 → 32; `$comment` gains the note.
- `seedling-er-whole-game-certify-expected.rule-k-dstar-on.json`: the same rows, `accepted` 20 → 38, and the same note.

Every derived-summary leaf other than the certifier triple (labels, echoes, arrivals, routeA, `table.rows` 98) is equal:
`expectedMismatches` returns [] against both container summaries.

## 8. The other pins

- **Derived-rule table** (`seedling-playthrough-derived-rules.json`): only `inputs.engineMd5`
  (`7a9afdb9…` → `eb1e788e91bc9f51c9513682204e078a`) and `measuredAt` (→ `43f28f80de`, the tree measured) change. Its 98 rows,
  `counts` and `excluded` are byte-equal to the committed ones. **The `--dispatch` was refused in this container**
  (`HTTP 403: Resource not accessible by integration`), so the probe ran in the container on the F3 tree
  (`probe-seedling-derived-rules.mjs`). I edited those two fields by hand and copied nothing else; `--no-chain` is moot,
  because the regen is byte-identical (below).
- `HAND_RULE_ENGINE_MD5` → `eb1e788e…` (the certifier and `deriveLevelWorldLogic.js` are in the engine closure).
- `VERIFIER_SOURCE` moves: `913bada0…` → `f52847d3d1ca16615ff6513021fea5d1`. It is re-recorded WITHOUT a version bump
  because the only change in the check's four source files is the `HAND_RULE_ENGINE_MD5` value; the check's code is
  byte-identical, so no verdict can change (the file's own precedent: rule-page-python-ops, rule-page-count-filter).
- The fixture's `OPEN_WALK_INS` pins F3's seven rows by name; it is not an excuse. The slow, train and calib tiers expect
  them as problems. In `certifyEventLocations`, `encounterKillArms`, `certifyLavaPulls` and `certifyPocketTalk`, each
  re-recorded line names F3 as its reason.

**To redo the re-record commit** (drop `fb47f929`; after any change to the four fixes):
```
node scripts/procgen/refresh-seedling-derived-rules.mjs --dispatch        # or, where dispatch is refused:
node scripts/procgen/probe-seedling-derived-rules.mjs --out=<dir>         # then copy inputs.engineMd5 (rows must be equal)
node scripts/procgen/seedlingDerivedRuleTable.js --print-engine-closure   # → HAND_RULE_ENGINE_MD5
cat frontend/modules/mazeRoom/{mazeHandRule,mazeHazardRule,mazeHazardLaw,mazeForcedPush}.js | md5sum   # → VERIFIER_SOURCE
node scripts/procgen/probe-seedling-whole-game-certify.mjs --arms=new --source=er --out=<dir>          # ER OFF pin
# ON: in a scratch worktree, node scripts/procgen/regen-seedling.mjs --write --rule-k-dstar --only=rules,partition,maze,er,
# then SEEDLING_RULE_K_DSTAR=on for the ER probe and the derived probe (the .rule-k-dstar-on pins).
```

## 9. Gates

- Certifier on both arms, OFF and ON, before and after: §1.
- `regen-seedling.mjs --write` at the re-record tree: exit 0; `git status --porcelain` is identical before and after (every
  preset, atlas and world file byte-identical).
- Bounded vitest:
  - default tier: every file that imports the certifier (21 files), plus `derivedRuleTableFresh`, `mazeHandRule`,
    `refreshSeedlingDerivedRules`, `derivedRuleOverride`, `labRulesText` and the new `certifyWalkIns`: all pass;
  - slow tier `deriveLevelWorldLogic.slow.test.js`: 2/2;
  - the plans-path guard: 2/2;
  - `node --check` passes on every touched JS file and every evidence tool.
- Mutants (each red against its new property):
  - F1: an unfenced name excuses;
  - F4: first excuse only;
  - F2: `foothold: 'entrance'` (the L89 row) and `footholdRule: false` (the L63 row returns);
  - F3: walk-ins off by default, and walk-in rows recorded into `rows`.
- Procgen docs: `maze.md` covers F1–F4; `generate-procgen-reference.mjs` was run (bare).
- **CI, JavaScript Unit Tests.**
  - At `fb47f929d0` (run `50668536738`): the default shards were green (37,478 passed, 0 failed); two slow shards were RED
    with 7 tests. Six are `sphereOrderLevels.slow.test.js` cases whose "certify clean" pins now saw F3's rows. I had left
    that file out of my bounded runs, which was my miss. The seventh is the fixture's native every-region case, which took
    322 s against a 300 s timeout.
  - `39626c7bd4` fixes both, test-only. The five cases expect the `OPEN_WALK_INS` rows in their levels, the N4 door pin
    counts walk-in rows apart, the L38–L40 accepted list adds the two L39 walk-in rows, and the timeout is 600 s. The same
    commit fixes the train pin `tileArrival.train.test.js` (b), which would have failed the same way.
  - Local runs at the new tip: `sphereOrderLevels.slow` 34/34; `tileArrival.train` (b) passes in 165 s with exactly the 7
    rows at PLAY's landings; `sphereOrderLevels.train` 1/1.
  - **At `39626c7bd4` (run `50673374920`): success.** The default suite: 37,478 passed, 7 skipped, 0 failed. The slow
    battery: 861/861.
- **Train tier: NOT dispatched.** `gh workflow run unittests_frontend.yml … -f train_only=true` was refused here
  (HTTP 403); the planner owes that dispatch. In the container I ran the train files that import the certifier:
  `tileArrival.train` (b) and `sphereOrderLevels.train` (above), and the scripted sample `deriveLevelWorldLogic.train`:
  1/1 in 919 s (under its new 2,700 s timeout; the container is not a CI runner, so CI's time will differ).

## 10. Not done / caveats

- No game tape was played; the bootstrap built the wasm (READY), but `WASM_PAGE` was not quoted. The "matches the game"
  column in §4 rests on earlier witnesses and the source lines.
- The seven F3 rows are reported, not fixed: no excuse, no `EXPLAINED_PROBLEMS` entry, no rule change.
- The personal-info hook is not installed in this container; `PERSONAL_INFO_GUARD` was not used.
