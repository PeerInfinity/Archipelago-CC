# seedling-hammer-l63-wandhit — `PRESS_WAIT_HIT_REFUSED` (OFF): a spear press billed a hit on its own waits refuses

Slice `seedling-hammer-l63-wandhit`; planner `seedling-hammer-phase-planning-23`; approved ⚖ 2026-12-06 *"L63 wand-fired hit"*.
Landing waits on the user's own SHA-bound OK, which the planner asks for. No planner follow-up arrived during the slice.

## 1. Start SHA, head, branch

| | |
|---|---|
| Branch | `claude/seedling-l63-wand-hit-kzrioz` |
| Start | `hammer-stack-off7` @ `23865d97a0d011dbb13f05e2002512b58222e167`, branched, not rebased |
| Code commit | `390a906182` the switch (OFF), its rows, the surface regeneration |
| Head | the report commit on top of `390a906182` (this file + `seedling-hammer-l63-wandhit-evidence/`) |

## 2. The answer first

- **The one thing to know first:** the hit is **not** wand-fired. It lands in `execSpearPress`'s **glide wait**: the verb
  thrusts the block and then idles until the block settles, and nothing certifies those idle ticks. The jellyfish
  drifts onto the standing player. The WandShot the walk fired at t130 *delayed* the hit: with that one press
  removed, contact comes at **t162** instead of t168 (the shot's knockback had pushed the jellyfish back). Its 30-tick
  window only overlaps the stand.
- **Both of the brief's fixes already exist as OFF switches:**
  - (a) "walk presses never fire a selected Wand": `STRIKE_SLOT` (a non-blade selection builds no strike policy and
    no dash plan; `solverBot.js:7135`, `:8861`).
  - (b) for this witness: `PRESS_GLIDE_FOLLOW` (the push chain's glide wait leans toward the next stance). It makes
    L63 **hitless, 483 ticks**. With `STRIKE_SLOT` too: **hitless, 443 ticks, no WandShot fired**.
  - `STRIKE_SLOT` alone does **not** remove the hit (450 t, the hit moves to t162). Nor does `WALK_BLADE_ARM`
    (411 t, hit at t164: the sword is selected and the jellyfish still reaches the stand).
- **What this slice adds:** `SEEDLING_PRESS_WAIT_HIT_REFUSED` (`withPressWaitHitRefused`, default OFF). It closes the
  general gap that `PRESS_GLIDE_FOLLOW` leaves open, because that switch certifies nothing and only applies to push
  chains. ON, a spear press whose own ticks were billed a model hit **refuses by name** instead of shipping. L63, ON:
  `… shove (route step 2/4: press): the press's own waits were billed 1 model hit(s) (first
  chaser:jellyfish@160,64@t168 18 tick(s) after the thrust) …`. ON + `PRESS_GLIDE_FOLLOW`: hitless, 483 t.
- **Thread:** the solve worker and node. Nothing on the main thread reads it. Page wiring:
  `?seedlingSolverEnv=SEEDLING_PRESS_WAIT_HIT_REFUSED=1`.
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024` at base, at head, at head with the switch ON,
  and at head with the switch + `SPEAR_PRESS_GATE_WAIT` + the W74 key ON.
- **Census (219 Wand-holding seed-1 legs × 2 selections; wand-chaser's 78 among them):** the switch moves **0** legs.
  No plan in the base arms takes any model hit, and none takes one inside 56 ticks of a spear press. Spear presses
  appear in 0 Wand-selected plans and in 3 route-default plans (§7).

## 3. The reproduction (measured)

Witness: `spearPressGateWait.test.js`'s staging (r8-solve-11 tape, boot L63 (144,104), Spear + Wand held, the Wand
selected and pressed on the one prefix tick), goal reach-exit (0,96) → L61. The contact keys are `wandShotTrapBodies`,
`wandShotEnemyBodies` and `wandShotChaserHit` (W74), with `SPEAR_PRESS_GATE_WAIT` ON. The tool is
`…-evidence/tools/l63.mjs`.

| arm | result |
|---|---|
| W74 key OFF | refused: `levelRun: a wand shot (wand@63#130) reached the enemy "jellyfish@160,64" at tick 138 …` |
| W74 key ON (the base the brief names) | **497 t**, verbs kill/shove/walk, `modelHits {1,0}`; hit `chaser:jellyfish@160,64` **t168**, knockback dx −2.616; `wandChaserHits` t138 (`wand@63#130`), t194, t204 (`jellyfish@192,56`), t472 |
| + `STRIKE_SLOT` | 450 t, 1 hit, **t162**, no WandShot |
| + `WALK_BLADE_ARM` | 411 t, 1 hit, **t164**, no WandShot (sword selected) |
| + `PRESS_GLIDE_FOLLOW` | **483 t, 0 hits** (the walk still fires the wand at t130) |
| + `PRESS_GLIDE_FOLLOW` + `STRIKE_SLOT` | **443 t, 0 hits, no WandShot** |
| + **`PRESS_WAIT_HIT_REFUSED`** | refused by name at route step 2/4 (the hit is t168, 18 ticks after the thrust) |
| + `PRESS_WAIT_HIT_REFUSED` + `STRIKE_SLOT` | refused by name at route step 2/4 (the hit is t162, 24 ticks after the thrust) |
| + `PRESS_WAIT_HIT_REFUSED` + `PRESS_GLIDE_FOLLOW` | 483 t, 0 hits |

**The timeline** (base arm, per-tick replay). Slots are `[sword, wand, spear]`; the equips are `[0→spear], [42→wand],
[144→spear], [184→wand] …`.

1. Route step 1's press selects the spear. On settling it **restores the prior slot, the Wand**:
   `solverBot.js:13030`, `if (prior !== p.slot) ctx.equip(prior)`.
2. The walk to step 2's stance runs with the Wand selected. `strikePolicyFor` builds its policy off the inventory
   (the sword is held, and `STRIKE_SLOT` is OFF). The policy presses `primary` at t130, at (121.3,105.8), and the game
   fires a WandShot. The shot lands on the jellyfish at t138: `hitsTimer` 30, `hits` 0.5, knockback (+1.42,+2.64).
3. Step 2's press: settle, face tap, gate wait. The thrust is at t150. The **glide wait then idles from t148 to t167**
   at (118.5,103.5).
4. During the wait the jellyfish closes from (133.8,112.2) to (125.8,107.6), with its window counting down (29 → 0).
   Contact comes at t168, when `hitsTimer` is 0.

**Counterfactual:** the same keys with the t130 `primary` removed, open-loop, give contact at **t162**. The window is
not what lets the hit through. It held the hit off; the stand is what lets it through.

### (a) Should a walk press `primary` with the Wand selected? What does the game do?

- The walk's X press is `useItem(Main.primary)` (`vendor/seedling/src/Player.as:1561-1563`).
- With slot item 2 that is `case 2: if (!wanding) wanding = true;` (`:1592-1596`). `set wanding` (`:832-848`) opens
  the window, and the shot is `new WandShot(...)` (`:1001`).
- So the policy's "strike" is a WandShot that the corridor probe priced as a swing. That is ruling 30(c)'s break, the
  same one the L65→L68 slice found (`walkBladeArm.js` header).

**Who relies on it today** (census, Wand selected, base arm; §7):
- **41** plans press `primary` with the Wand up (474 presses). Most of these are verbs that press X for their own
  reason. By verb set: talk(+walk) 9, totem+walk 13, totem+walk+wand 13, walk+wand 1, keylock+walk+wand 1, dodge+walk 1,
  walk 3.
- `STRIKE_SLOT` removes **16 presses in 4 plans**. Those are the walk-policy presses:
  - `level_104 <- in_L103_0_64 -> exit:out_teleporter_0_16` and `level_105 <- in_L106_256_0 -> exit:out_teleporter_224_64`:
    the two plans whose walk-fired shots land on a chaser. Without the shots they re-plan hitless, 349→339 t and
    381→388 t.
  - `level_112__r0c7 <- in_L113_64_144 -> exit:out_teleporter_112_0` and
    `level_112__r2c2 <- in_L111_128_48 -> exit:out_teleporter_32_224`: these 8 t and 7 t walks **rely** on the press.
    Without it they refuse: `waypoint 0 … stalled at (120,24)` and `(40,216)`.

So a walk should not press `primary` with the Wand selected *as a strike*, which is what `STRIKE_SLOT` says. Two L112
legs solve today only because of such an unpriced shot (§9).

### (b) Why does the shove's wait not see the window expiring?

**No reader is asked at all.** `execSpearPress` (`solverBot.js:12952`) spends its settle, face tap, freeze wait, gate
wait (`SPEAR_PRESS_GATE_WAIT`), thrust and glide wait (`:13017`) as plain run ticks:
- The corridor probe ends at the thrust stance.
- `spearPressGateWait.js` says it outright: "nothing here certifies a tick hitless".
- `pressGlideFollow.js` replaces idle ticks with a lean that is checked on a fork, but "certifies nothing" for the
  idle ticks it leaves, and only applies to push chains.

The window's closing is not what is missed. Any chaser in reach of the stand is missed, window or not; the
counterfactual and the `STRIKE_SLOT`/`WALK_BLADE_ARM` arms all hit with no window open.

## 4. Design + change, OFF identity

**The change is the smallest general one that enforces the no-hit rule on the verb's own ticks**, without duplicating
`STRIKE_SLOT` or `PRESS_GLIDE_FOLLOW`.

- **`frontend/modules/seedlingDemo/pressWaitHitRefused.js`** (new family file):
  - `PRESS_WAIT_HIT_REFUSED {enabled}` and `_DEFAULT = false`;
  - the counts instrument (`asked`, `refused[]`) and `withPressWaitHitRefused`;
  - pure `pressWaitHitRefusal(hits, {from, pressTick})`, which returns the named refusal or null.
  - It reads no run getter and holds no game constant (a row checks both).
- **`solverBot.js`** (+9 lines, 0 removed): one import; in `execSpearPress`, `hits0` = the `playerHits` ledger length
  at the verb's first tick (ON only); and, after the glide wait's own settle refusal and before the slot restore, one
  call that refuses when the verb's ticks were billed a hit. No tick is added or moved, so a press that took no hit is
  byte-identical ON.
- **`solverEnvChannel.js`**: `SEEDLING_PRESS_WAIT_HIT_REFUSED` in `SOLVER_ENV_NAMES` (sorted).
- **Regenerated:** `scripts/procgen/seedling-solver-surface.json` (`census-seedling-solver-surface.mjs --write`, 382 rows,
  `--check` GREEN). `generate-procgen-reference.mjs --check` (all 7 modules and 5 regions match) and
  `generate-docs-index.mjs --check` (current) needed no change.
- **Thread:** the solve worker + node.

**Why a refusal and not a dodge.** A general dodge would have to choose where to stand during a glide whose block still
covers the next stance tile. The stance walk refuses `STANCE_REENTRY` there, as `pressGlideFollow.js` measured. That
is a new search, and the lean that exists covers the chain case. The refusal makes the verb answer to the same no-hit
rule as a certified corridor. The search then treats it as any verb's refusal.

**OFF identity** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):

| arm | md5 |
|---|---|
| base `23865d97a0` | `391322d681b7aa0229d94b3f6906d024` |
| head `390a906182`, all OFF | `391322d681b7aa0229d94b3f6906d024` |
| head, `SEEDLING_PRESS_WAIT_HIT_REFUSED=1` | `391322d681b7aa0229d94b3f6906d024` |
| head, + `SEEDLING_SPEAR_PRESS_GATE_WAIT=1 SEEDLING_WAND_SHOT_CHASER_HIT=1` | `391322d681b7aa0229d94b3f6906d024` |

## 5. Rows + bounded vitest runs

`frontend/modules/seedlingDemo/pressWaitHitRefused.test.js` (default tier, **10/10 green**, ~4 s):

| row | pins |
|---|---|
| the switch | in `SOLVER_ENV_NAMES`; default false; the wrapper restores, including after a throw |
| pure, no hit | null; the ask is counted |
| pure, hits | the exact refusal text (count, first `source:id@t`, ticks after the thrust); "before the thrust" when earlier |
| placement | exactly one `pressWaitHitRefusal(` call; in `execSpearPress`, `hits0` before the thrust, the call after `if (settledAt === null)` and before the slot restore |
| no single-game constant | the family file, comments stripped: no level id, coordinate or class name, and no run getter |
| L63 OFF | 497 t, `modelHits {1,0}`, hits `['chaser:jellyfish@160,64@t168']`, first wand hit `wand@63#130->jellyfish@160,64@t138`; the counterfactual (row 130's press removed) hits at **t162** |
| L63 ON | the exact route step 2/4 refusal |
| L63 ON + PGF | 483 t, 0 hits |
| L63 ON + PGF + STRIKE_SLOT | 443 t, 0 hits, no WandShot landed |

**Bounded runs (path-scoped only):**
- `npx vitest run` on `pressWaitHitRefused.test.js`, `spearPressGateWait.test.js`, `pressGlideFollow.test.js`,
  `solverEnvChannel.test.js`, `scripts/procgen/seedlingSolverSurface.test.js` and `frontend/modules/procgenDocs/`:
  **13 files, 583 tests, all passed.**
- The suite number is CI's at the pushed SHA, per ruling 52. I did not run the unfiltered suite here.

## 6. Page play / game witness

**None.** The switch adds no plan: ON it only turns a hit-taking plan into a named refusal. The hitless L63 plans
(483 t, 443 t) are `PRESS_GLIDE_FOLLOW`'s and `STRIKE_SLOT`'s, both existing switches. A wasm witness of those plans
belongs to the slice or flip that ships them (§9). The witness is a synthetic staging (a modified tape boot), not a
sweep leg; the page harness that plays it (wand-chaser's `tools/play.mjs`) is there if the planner wants it.

## 7. Census

**Legs.** `seedling-divergence-legs.mjs` at base gives 896 legs. The census takes **every leg whose sphere inventory
holds the Wand: 219**. wand-chaser's 78 (`census/keys78.json`) are all among them; that slice's id list was positions
in another list, so the subset is matched by KEY.

**Staging and solve.** Each leg is solved in node as the page's solver producer asks its arrival:
- the p4h dump;
- the sphere's items and slots from the page rows in FEWER-HITS' `sphere-items.jsonl` (the game's own slot order,
  e.g. `[0,1,3,2]`);
- `ANYTIME_PASSES` under the page budget and window, with a 150 s cap (none tripped).

**Selections:**
- **wand:** the seam's `primary` set to the Wand's slot;
- **default:** the route's slot 0.

**Arms:** every arm has `SPEAR_PRESS_GATE_WAIT` + the W74 key + `WAND_CHASER_WINDOW` ON.

| arm | adds |
|---|---|
| base | nothing |
| new | `PRESS_WAIT_HIT_REFUSED` |
| ss | `STRIKE_SLOT` |
| both | `STRIKE_SLOT` + `PRESS_GLIDE_FOLLOW` |
| newboth | all three |

**Wand selected (219):**

| arm | solved / refused | plans pressing X with the Wand up (presses) | WandShot on a chaser | spear-press plans | hit plans |
|---|---|---|---|---|---|
| base | 180 / 26 | 41 (474) | 2 | 0 | **0** |
| new | 180 / 26 | 41 (474) | 2 | 0 | **0** |
| ss | 186 / 20 | 37 (458) | 0 | 2 | 1 |
| both | 186 / 20 | 37 (458) | 0 | 2 | 1 |
| newboth | 186 / 20 | 37 (458) | 0 | 2 | 1 |

All five arms also have 4 skipped, 7 with no Wand slot (Ghost Sword / Fire Wand Fusion spheres), 1 unresolved and
1 with no solver goal.

**Route default (219):** every arm has 204 solved and 9 refused, 0 WandShots on a chaser, 3 spear-press plans and
**0 hit plans**. `STRIKE_SLOT` drops presses (354 → 301) but moves no plan.

**The 78-key subset, Wand selected:**

| arm | solved / refused | plans pressing X with the Wand up (presses) | WandShot on a chaser | spear-press plans | hit plans |
|---|---|---|---|---|---|
| base | 55 / 19 | 9 (89) | 2 | 0 | 0 |
| new | 55 / 19 | identical | | | |
| ss | 63 / 11 | 7 (77) | 0 | 2 | 1 |
| newboth | 63 / 11 | | | | 1 |

**Moved by this slice's switch:** **0 legs**, in either selection, alone or on top of ss/both (`MOVED base→new: 0`,
`both→newboth: 0`). It can only move a plan with a hit billed inside a spear press's ticks, and at seed 1 no plan has
one. The spear-press plans are:
- default: `level_98 <- in_L93_112_80 -> exit:out_stairsup_112_112`, `level_98 <- in_L99_112_112 -> exit:out_stairsup_112_112`
  and `level_101__r4c2 <- in_L102_64_96 -> location:L101 flag 0: lightpole@144,64 cleared`;
- ss/wand: the two L101 lightpole legs.

All of them are hitless.

**Moved by `STRIKE_SLOT`** (an existing switch, for the planner's flip ledger). These are 12 legs, Wand selected only:
- **refused → solved (9):** `level_77__r18c6 <- in_L78_256_0 -> exit:out_teleporter_96_304`;
  `level_98 <- in_L99_112_112 -> exit:out_teleporter_112_192`; `level_98 <- in_L93_112_80 -> location:Level 098 - Chest`;
  `level_98 <- in_L99_112_112 -> location:Level 098 - Chest` (**1 hit**, `blast:iceturret@104,24#2.0` at t59, not a press
  wait); the two `level_101__r4c2 … L101 flag 0` legs; `level_105 <- in_L104_0_16 -> exit:out_teleporter_80_144`;
  `level_80__r6c5 <- in_L71_224_304 ~> level_80__r0c2 -> location:Level 080 - Chest`.
- **ticks only (2):** L104 349→339 and L105 381→388, both hitless.
- **solved → refused (2):** the two L112 walks (§3a).

**The base arm's 26 Wand-selected refusals:**

| family | legs |
|---|---|
| `levelRun:` WandShot model refusals (5 IceTurret + WandShot, 3 Enemy-typed bodies, 3 shot reaches an enemy) | 11 |
| the anytime deadline at the `walk` site | 4 |
| a breakable rock the run cannot break | 4 |
| `STANCE_REENTRY` | 2 |
| the danger map forbids a waypoint | 2 |
| ladder EXHAUSTED | 1 |
| an apitem dwell hit by a lavarunner | 1 |
| arrival inside solid | 1 |

None of these comes from a press wait.

## 8. What the brief got wrong (measured)

- **"Wand-fired hit" / "the shove step waits until the chaser's window closes → 1 hit."** The window does not cause the
  hit; it delays it. With the walk's WandShot removed the same stand is hit at t162, six ticks earlier. With
  `STRIKE_SLOT` (no shot) the hit is t162; with `WALK_BLADE_ARM` (the sword swings instead) it is t164. The defect is
  the press verb's uncertified idle ticks, whatever the chaser's state.
- **"Fix both behind ONE switch."** Both already have switches, landed OFF: `STRIKE_SLOT` for (a), and
  `PRESS_GLIDE_FOLLOW` for (b) on this witness, which turns the L63 solve hitless. Adding a second switch for either
  would duplicate them. This slice's one switch covers what neither does: a press wait that is hit anyway (a non-chain
  press, or a lean the fork declined) refuses instead of shipping.
- **"a swordDash planned with prefix presses."** The t130 press at (121.3,105.8) is the walk's strike policy, built off
  the inventory (`STRIKE_SLOT` OFF). `planSwordDash` and the strike policy are refused by the same `STRIKE_SLOT` gate,
  so the distinction does not change the fix.
- **"wand-chaser § 7's 78 legs."** Those ids are positions in a different list (wand-chaser's ids do not match this
  base's list or FEWER-HITS' 922 list). I matched the 78 by key from `census-wand-selected.jsonl` and censused all 219
  Wand-holding legs.

## 9. Residue / hand-overs

1. **The L112 walks rely on an unpriced WandShot (hammer).** These are `level_112__r0c7 <- in_L113_64_144 ->
   exit:out_teleporter_112_0` and `level_112__r2c2 <- in_L111_128_48 -> exit:out_teleporter_32_224`.
   - OFF, the walk's strike policy fires the selected wand at rows 0 and 2, and the 7–8 tick walk solves.
   - With `STRIKE_SLOT` ON they refuse (stalled at the first waypoint).
   - A flip of `STRIKE_SLOT` regresses them unless a verb plans that shot. What the shot clears was not measured here.
2. **`STRIKE_SLOT` exposes one 1-hit plan (hammer/fidelity).** `level_98 <- in_L99_112_112 -> location:Level 098 - Chest`
   goes from refused to solved with 1 hit (`blast:iceturret@104,24#2.0`, t59). This is the L98 IceTurret family, not a
   press wait.
3. **A flip recipe for the L63 class.** `PRESS_GLIDE_FOLLOW` + `STRIKE_SLOT` make the witness hitless (443 t).
   `PRESS_WAIT_HIT_REFUSED` keeps the no-hit rule where the lean does not apply. A wasm witness of the 443 t / 483 t
   plans is owed by whoever flips them.
4. **The shove (`runShove`) and break waits** are the same kind of uncertified idle ticks, outside this switch's scope.
   No seed-1 leg measured here hits in one, but they are not covered.
5. **Plan-level no-hit (planner/user, unchanged from wand-chaser §9.4):** `HIT_AWARE_ANSWER` still ships a 1-hit plan
   when it is the only one. This switch enforces the rule on one verb.
6. **Fidelity:** no hand-over. The model did not need to change.
7. **Cleanup:** I stopped the dev server I started on :8000 by PID. The p4h dump (548 KB) is not committed; regenerate
   it with `probe-seedling-divergence-sweep.mjs --mode=inv --page=seedling_bot_ap_p4h --dump=…` on any one leg.
