# Cloud report — slice `rules-chest-placement-gate`

Base: `origin/land/rules-chest-a` @ `86480fc0b79ac05250ad7f41f5d612c78d45d474` (main not merged).
Branch: `claude/ap-placement-p4h-apchest-iu5qjh`. Code commit `d26a4849`; this report is the last commit.

## Answer table

| Item | Result |
|---|---|
| **Rule** | `apLocationClassFor(vanillaType, capabilities)` at `frontend/modules/seedlingDemo/apPlacementRewriter.js:167`. It returns `Pickups::APChest` when the build declares `apchest` (`apChestRoster.declaresApChest`) **and** the rewriter's own `apItemAttrs(…, vanillaType).kind === AP_CHEST_KIND`. Otherwise it returns `Pickups::APItem` (`AP_ITEM_CLASS`, :155). It hardcodes no level and spells no class in the gate. |
| **Gate: H7 class row** | `check-seedling-ap-placement.mjs:760` `expectedClassOf(entry)` calls `apLocationClassFor(entry.entity.type, PAGE_CAPABILITIES)`. The row at :789–793 now reads "rewritten holds an <expected class>". |
| **Gate: roster-diff** | `placed` (:790) is built from the same `want`, so the expected only-in-rewritten set holds `APChest@…` for chests on p4h. |
| **Gate: M1** | `M1_CLASS` (:855–858) is derived from `M1_PAGE`'s manifest capabilities. M1's subject is `torchpickup@L30`, which is not a chest, so it is APItem on every build, p4h included. The rows at :1041/:1043 (class), :1090 (collect), :1160 (declared-clear) and :1891 (panel roster) all use `M1_CLASS`. |
| **Gate: header** | Lines 9–46 now describe both classes. The L40 note records `APItem@888,824` as the p4d/p4g reading and `APChest@888,824` as the p4h reading. |
| **Readers checked** | See the reader table below. No behaviour change was needed. 3 files got one-line comment fixes, and 1 stale module header was corrected. |
| **Mutant A** (in the rule: a chest on p4h expects APItem) | `apLocationClass.test.js`: **2 failed / 2 passed**. Both class rows red. Evidence: `mutant-A-vitest.txt` |
| **Mutant B** (in the gate: back to a hardcoded `'Pickups::APItem'`) | `apLocationClass.test.js`: **1 failed / 3 passed** (the source-pin row). Evidence: `mutant-B-vitest.txt` |
| **Gate run, p4h** (`node scripts/procgen/check-seedling-ap-placement.mjs`, the default `seedling_bot_ap_p4h`, local headless logic-only) | **93 PASS / 0 FAIL / 1 SKIP**, `ALL CHECKS PASSED`. The SKIP is P1-e, which runs only with `--win`, the same as on CI. Evidence: `gate-p4h.log` |
| **Vitest (bounded)** | 7 files, **151/151 passed** (list below). Evidence: `vitest-bounded.txt` |
| **Other headless gates touched by these files** | `check-seedling-wasm-pins.mjs` ALL PASS; `check-seedling-producer-boundaries.mjs --structure` ALL PASS. Evidence: `wasm-pins.log`, `producer-boundaries.log` |

### The four previously-red lines, now (from `gate-p4h.log`)
```
PASS: Lacste L40: chest@L40 — rewritten holds an APChest — Pickups::APChest at 888,824
PASS: Lacste L40: the two rosters differ in EXACTLY the 4 rewritten entities — only-in-rewritten [Pickups::APChest@888,824 Pickups::APItem@168,648 Pickups::APItem@664,536 Pickups::APItem@72,152] vs expected [Pickups::APChest@888,824 Pickups::APItem@168,648 Pickups::APItem@664,536 Pickups::APItem@72,152]; …
PASS: Bosiniad L71: chest@L71 — rewritten holds an APChest — Pickups::APChest at 168,264
PASS: Bosiniad L71: the two rosters differ in EXACTLY the 1 rewritten entities — only-in-rewritten [Pickups::APChest@168,264] vs expected [Pickups::APChest@168,264]; only-in-vanilla [] vs expected []
PASS: M1: the torchpickup@L30 tile holds an APItem — "Pickups::APItem" at 72,72
PASS: M1: the FOREIGN arm puts an APItem on the same tile too — "Pickups::APItem" at 72,72
```
The non-chest locations in L40 (`bosskey2`, two `totempart`) still expect APItem and still PASS. That shows the rule does not just turn every location into an APChest.

**For the planner's CI read:** the browser-gate shard is `seedling-ap-placement +17` (shard 8 of `ci-gates.mjs --plan --set=browser`). A push of this branch runs it. Quote `node scripts/procgen/ci-summary.mjs --gate="gate: seedling-ap-placement" --json` at the tip. The local value here was 93/0/1. The standing value (`84/0/1` at ef5ac9ba3e) is older than the chest-leg rows.

## Readers checked

| Reader | Verdict |
|---|---|
| `flashPanel/flashBridgeAdapter.js:149, :524` (H6 stand-down, "an APItem that grants nothing") | **Behaviour unchanged, and correct for APChest.** `APChest.as:31-33` (vendor/seedling @169247c4c4): *"this class GRANTS NOTHING, as for `APItem`. The slot clear is `Game.pendingCheck`, and the host grants the item."* The stand-down holds as is. Comment changed to "APItem/APChest". |
| `flashPanel/seedlingCheckBinding.js:182` | Same reasoning; comment-only fix. Lines :7 and :48 describe history and are still accurate. |
| `flashPanel/seedlingRegionGlue.js:511` | Same reasoning; comment-only fix. |
| `flashPanel/seedlingWasmPlayback.js:754` | Unchanged. It already adds the APChest rows through `withApChestRows` on `apchest` builds (seedling-p4h-beside). |
| `seedlingDemo/apChestRoster.js` (header) | Comment fixed. It said the rewriter "writes `{tag, look}` today, so every location is still an APItem on p4h", which is stale since rules-ap-chest-solid. The code (the union roster) was already correct. |
| `flashPanel/seedlingRandomizerEligibility.js:87`, `watchWasm.js:132`, `probe-seedling-level-set-transport.mjs:70` | Unchanged. These describe build history (the `apitem` capability / p4d) and are accurate. |
| `seedlingDemo/levelWorld.js`, `levelRun.js`, `solverBot.js`, `contactFidelity.js`, `chest.js`, `apChestDelivery.js`, `jsRuntimeCore.js`, `wasmWalkTape.js`, `decisionTrace.js`, `bossTotem.js`, `apReportBosses.js`, `seedlingSetPatches.js` | **Not touched (out of scope).** These are the model / JS runtime, which the Stops reserve for the fidelity arc's W58. For the record: `apChestDelivery.js`'s header already describes the p4h APChest, and the model still treats a chest location as an overlap APItem. That is the gap the fidelity arc is measuring. |
| `seedlingEnemySkin.js:356`, `seedlingEnemyArt.js`, `extract-seedling-art-packs.mjs`, `seedlingPackProvenance.js` | Unchanged. These cover art coverage and provenance of the APItem graphic and assert nothing about which class stands at a location. |
| `probe-seedling-f2-apitem.mjs`, `probe-seedling-l25-apitem.mjs`, `probe-seedling-certifier-tail.mjs`, `probe-seedling-oneway-census.mjs` | Unchanged. These probes are not part of the gate battery. `probe-seedling-l25-apitem.mjs:6` says L25's chest is a "NON-SOLID APItem". That is the p4g/model reading, and it belongs to the fidelity arc's measurement. **Flagged, not edited.** |

## Unit rows (`frontend/modules/seedlingDemo/apLocationClass.test.js`, new, default tier)
1. The manifest: the default build is p4h and declares `apchest`; p4g declares `apitem` but not `apchest`.
2. Literal cases: a chest is APChest on p4h and APItem on p4g, `[]` and `null`. Every other type is APItem on both builds.
3. Over the REAL corpus (the seed-1 preset, the committed map, `R7_GOAL_LEDGER`), each rewritten location's delivered element is found in `rewriteRecordSet`'s output. For both builds, `apLocationClassFor` must equal an independent restatement of the game's rule taken from that element (`apchest` && `attrs.kind === 'chest'`). On p4h the APChest count equals the ledger's chest rows, and both counts are non-zero. `chest@L40` and `chest@L71` are among the APChests.
4. Source pin: the gate references `apLocationClassFor`, has no `'Pickups::APItem'`/`'Pickups::APChest'` string literal, and no `const AP_ITEM_CLASS =`.

## Vitest (bounded, explicit paths): 7 files, 151 tests, all passed
`seedlingDemo/apLocationClass.test.js` (4), `seedlingDemo/apPlacementRewriter.test.js` (29), `seedlingDemo/p4hBeside.test.js` (12),
`seedlingDemo/fidelityL25ApItem.test.js` (10), `flashPanel/flashBridgeAdapter.test.js` (34), `flashPanel/seedlingCheckBinding.test.js` (28),
`flashPanel/seedlingRegionGlue.test.js` (34).

## Stops respected
`git diff --name-only 86480fc0b7..HEAD` lists only: the gate, `apPlacementRewriter.js`, `apChestRoster.js`, the 3 comment-only flashPanel files, the new test, and this report and its evidence. There are no presets, atlases, `worlds/`, `make-seedling-*`, `wasmPlayback.js`, solver/levelRun/levelWorld/`chest.js`/model, submodule pointer or `.github/` changes. The new import (`apPlacementRewriter` → `apChestRoster` → `seedlingRandomizerEligibility`) creates no cycle: `apChestRoster` imports only the eligibility module, which is already in the rewriter's closure.
