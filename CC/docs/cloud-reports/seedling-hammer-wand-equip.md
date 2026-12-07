# seedling-hammer-wand-equip — the wand-window rung's equip arm (`SEEDLING_WAND_WINDOW_EQUIP`, OFF)

Slice `seedling-hammer-wand-equip`. Planner: `seedling-hammer-phase-planning-23`. Approved ⚖ 2026-12-06, *"Wand equip arm
(Recommended)"*. Landing still needs the user's own SHA-bound OK, which the planner asks for. No planner follow-up arrived during
the slice.

## 1. Start SHA, head, branch

| | |
|---|---|
| Branch | `claude/seedling-wand-equip-arm-wq409s` |
| Start | `hammer-stack-off7` @ `23865d97a0d011dbb13f05e2002512b58222e167`. I branched from it and did not rebase. |
| Code commit | `82871b21`: the arm (OFF), the env name, and the surface census regeneration |
| Rows commit | `6510581a`: `hammerWandWindowEquip.test.js`, `fixtures/wandequip-witness/`, and the census evidence |
| Head | the report commit on top of `6510581a` (this file) |

## 2. The answer first

- **The switch:** `SEEDLING_WAND_WINDOW_EQUIP` (`WAND_WINDOW_EQUIP`, `withWandWindowEquip(enabled, fn)`), default OFF.
  - It works only inside the `wand-window` rung, so it needs `SEEDLING_WAND_CHASER_WINDOW=1` and the model key
    `SEEDLING_WAND_SHOT_CHASER_HIT=1`.
  - **Thread:** the solve worker and node. No main-thread mapper reads it.
  - **Page wiring:** `?seedlingSolverEnv=SEEDLING_WAND_SHOT_CHASER_HIT=1;SEEDLING_WAND_CHASER_WINDOW=1;SEEDLING_WAND_WINDOW_EQUIP=1`.
- **What it does:** suppose the run holds the plain Wand in a slot but has another weapon selected. Each candidate fork then
  selects the Wand's slot on the press tick, presses, plays the wind-up, and selects the slot it arrived with again once the
  shot has left. After that comes the rung's own `finish` walk. The rung's three checks are unchanged:
  - no hit and no death;
  - this press's shot landed on a target;
  - the walk reached the aim.

  The live drive replays the kept keys and applies the selections through the segment's own `equip`, which records them in
  `solverEquips` and from there in the plan's `equipsAt`.
- **Solved and hitless (fidelity's staging, not a sweep leg):** L74 r2c2 → L75 with **Fire selected**.
  - OFF: refused at the weapon gate.
  - ON: **104 ticks, 0 model hits**. The tape's equips are Wand at t30 and Fire again at t37.
  - **GAME YES on 4/4 fresh p4h pages** (2 tapes × 2 pages): 0 hits, 0 contact ticks, the WandShot at t38, the Bulb's window
    t39–t67.
- **Route census (78 legs, the route's own selection, the sword):** the arm is asked on **2 legs** and **moves 0**.
  - The two legs are the L74 Darkshield link legs.
  - Across 3 asks it tried 144 forks and kept 0. On every fork a chaser catches the player after its 30-tick window closes.
  - The sword already solves both legs, with identical plans OFF and ON.
- **OFF identity:** acceptance md5 `391322d681b7aa0229d94b3f6906d024` in three arms: base, head OFF, and head with all three
  keys ON.
- **The one thing to know first:** the equip was never the blocker on the route. The arm turns the weapon-gate refusal into
  real forks, but on the only route legs where the rung is asked, **one window is too short for the walk past the chaser**.
  - **888 (Bulb):** the Bulb re-catches at t66–t70.
  - **888 and 889 (LavaRunner):** the LavaRunners re-catch.
  - A second shot on either target would be a **kill** (Bulb `hits_max` 1 after two 0.5 shots; LavaRunner hitsMax 2). That
    is a second-window or kill question, which the brief says to name and stop on (§9).

## 3. The reproduction (measured)

**The base, without the arm** (census arm B as the wand-chaser report ran it, at this base, model key ON, rung ON):
- **888** `level_74__r2c2 <- in_L75_64_0 ~> level_74__r8c1 -> location:Level 074 - Darkshield`:
  - the rung is asked 2× and refused both times at the gate, `the selected weapon is sword, not the wand (this rung plans no
    equip)`, with 0 forks;
  - the leg solves in 254 t, `['bait','kill','walk']`.
- **889** `level_74__r2c2 <- in_L73_64_0 ~> level_74__r8c18 -> location:Level 074 - Darkshield`:
  - the rung is asked 1×, with the same refusal;
  - the leg solves in 284 t, `['kill','walk']`.
- **The other legs:** the rung is not asked on any other of the 78. The row `hammerWandWindowEquip.test.js` → route legs pins
  this (OFF arm).

**The fidelity staging with another weapon selected:**
- the fixture is `l74-wand-noshield-x72` with slot 0 selected, and slot 0 holds **Fire** (slots `[1,2]`);
- the result is a refusal: `wand-window: the selected weapon is fire, not the wand (this rung plans no equip)`.

**Step 1 — the equip path the solver already has, and its cost:**
- **The live run:** `run.equipNow(slot)` (`levelRun.js:6736`) writes the tick's equip into `equipsByTick` and `equipsFired`.
  It refuses a second write on the same tick by name.
- **The segment:** `solveSegmentUnder`'s `equip(slot)` (`solverBot.js`, `const solverEquips = []`) wraps that call and
  records `{t, slot}` in `solverEquips`.
  - `replayOntoFork` re-makes those selections on every later fork.
  - The play loop's `equipsAt` (solution index → slot) carries them into the tape's `equips`.
- **The kill arms' precedent:** they select on a fork with `f.equipNow` and collect `{i, slot}` at key indices
  (`playWallFlyerKill`). The live replay then applies them with `equip` before key `i`. The arm reuses that shape.
- **Game cost: 0 world ticks.**
  - The game's own way to change slots is the inventory screen, and `Inventory.set open` freezes the world
    (`Inventory.as:199-217`, dead frames).
  - The Bot therefore writes `Main.primary` as the tape's R4 `equips` directive (`Bot.as:366-395`, "one write to
    `Main.primary` at observation tick `t`").
  - The X press is `useItem(Main.primary)` (`Player.as:1561-1563`). Item 2 sets `wanding` (`:1575-1602`).
  - The shot leaves reading `wanding` and the facing (`Player.as:994-1002`), never `Main.primary`. Selecting the old slot
    after the shot has left therefore does not affect it.
- **Not this arm's:** the Fire Wand (item 5: `wanding` and `firing` on one press) is refused by `levelRun.weaponForPress`.

## 4. Design + change, OFF identity

All of the arm's code is in `frontend/modules/seedlingDemo/wandChaserWindow.js`:

- **New exports:**
  - `WAND_WINDOW_EQUIP {enabled}` and `WAND_WINDOW_EQUIP_DEFAULT = false`;
  - `withWandWindowEquip`;
  - the counts instrument `WAND_WINDOW_EQUIP_COUNTS {armed, noSlot, forks, kept, driven}`;
  - `wandWindowEquipSlot(inventorySlots)`, which returns the index of `INVENTORY_ITEM_IDS.wand` in the slots, or -1. The id
    is imported through the `solverView.js` door.
- **`deriveWandWindowPass`** takes two optional inputs, `inventorySlots` and `primary`.
  - When the weapon is not the wand and the arm is ON, it finds the slot. It refuses by name if there is none ("the equip arm
    finds no plain wand slot to select (slots […])").
  - On each fork it selects the Wand immediately before the press and selects the prior slot after the wind-up's last tick.
  - A kept plan carries `equips: [{i, slot}]` and `equippedFrom`.
  - **OFF** the gate text and the code path are the rung's own, unchanged.
- **`driveWandWindowPass(run, perTick, derived, fail, equip = null)`** applies `equips` with the caller's `equip` before key
  `i`. If the plan has selections and the caller passed no `equip`, it refuses by name.
- **`solverBot.js`:** +2 lines, −1, at the one existing call site, which is otherwise unchanged:
  - the two extra inputs to `deriveWandWindowPass`;
  - `equip` passed to `driveWandWindowPass`.
- **`solverEnvChannel.js`:** `SEEDLING_WAND_WINDOW_EQUIP` in `SOLVER_ENV_NAMES`, sorted.
- **`scripts/procgen/seedling-solver-surface.json`:** regenerated with `--write` and then `--check`: GREEN, 382 rows. Two rows
  drifted:
  - `import:tapeFormat.js#INVENTORY_ITEM_IDS` gains `wandChaserWindow.js`;
  - `run:progress` gains `primary` and `inventorySlots` reads in `solverBot.js`.
- **Doc generators:** `generate-procgen-reference.mjs` and `generate-docs-index.mjs` ran, with no diff, and both `--check`
  passed. No doc under `docs/json/developer/procgen/` was edited.
- **No single-game constants:** the arm reads the run's slot array and the item id table. The existing row that bans
  enemy-class and level names in the family file still holds.

**OFF identity** (`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`):

| arm | md5 |
|---|---|
| base `23865d97a0` | `391322d681b7aa0229d94b3f6906d024` |
| head, all OFF | `391322d681b7aa0229d94b3f6906d024` |
| head, `SEEDLING_WAND_CHASER_WINDOW=1 SEEDLING_WAND_SHOT_CHASER_HIT=1 SEEDLING_WAND_WINDOW_EQUIP=1` | `391322d681b7aa0229d94b3f6906d024` |

## 5. Rows + bounded vitest runs

**`frontend/modules/seedlingDemo/hammerWandWindowEquip.test.js`** (default tier): **10/10 green**, ~12 s.

| row | pins |
|---|---|
| the switch | in `SOLVER_ENV_NAMES`; default false; the wrapper restores, including after a throw |
| call site | exactly one `deriveWandWindowPass(`; it hands over `inventorySlots` and `primary`, and the drive gets `equip` |
| slot | the plain wand's index; the Fire Wand → -1; null → -1 |
| no slot | ON with slots `[0,1,5]`: refused by name before any fork; `noSlot` 1 |
| L74, Fire, OFF | refused: `wand-window: the selected weapon is fire, not the wand (this rung plans no equip)`; `armed` 0 |
| L74, arm alone | arm ON with the rung OFF: `EXHAUSTED`; the rung is not asked; `armed` 0 |
| L74 x72 / x66, ON | for each fixture: 104 t; `['wand-window']`; `modelHits {0,0}`; `equipsAt` `[[29,1],[36,0]]`; kept `{branch 29, centre, down, pressAt 29, landedAt 38, equippedFrom fire}`; `armed/kept/driven` 1; the per-tick keys **equal the committed tape's inputs**; the tape's equips `[{0,0},{30,1},{37,0}]`; the committed game rows show 2× GAME YES, 0 hits, 0 contact ticks, L75 (72,24), WandShot at t38 |
| route 888 / 889 | OFF: sword selected; the rung is asked 2 / 1× and refused at the gate; solved in 254 / 284 t. ON: the same per-tick keys, verbs and 0 hits; `armed` = asks, `forks` = 48 × asks, `kept` 0; the last ask's tally names `hit after the press … chaser:lavarunner@` |

**Witness fixtures:** `frontend/modules/seedlingDemo/fixtures/wandequip-witness/` (16 KB):
- the two tapes;
- `game-rows.json`;
- `route-legs-l74-darkshield.json`: the two sweep legs and the dump's goal entry. The dump's `deliveredSet` equals
  `l25Sets(root).delivered`, so the row needs no CI artifact.

**Bounded runs (path-scoped):** `npx vitest run` on these 14 files: **14 files, 623 tests, all passed.**
- `hammerWandWindowEquip.test.js`
- `hammerWandChaserWindow.test.js`
- `solverEnvChannel.test.js`
- `entityBlocks.test.js`
- `fidelityWandChaserHit.test.js`
- `scripts/procgen/seedlingSolverSurface.test.js`
- `frontend/modules/procgenDocs/`

The suite number is CI's at the pushed SHA, per ruling 52. I did not run the unfiltered suite.

## 6. Page play / game witness

- **Tapes:** built from the ON solutions.
  - The builder is `tools/build.mjs`: the fixture tape's staging, the solve's keys, and `equipsAt` mapped to tape ticks
    (i + 1).
  - Each tape's key spans equal the committed `wandwindow-witness/l74-wand-noshield-x72` tape's spans. Only the `equips`
    differ.
- **Node replay** (`tools/nodereplay.mjs`), both tapes:
  - end L75 (72,24), 0 hits, 0 deaths;
  - `wandChaserHits` `[{t38, bulb@48,112, landed}]`;
  - `equipsFired` `[{0,0},{30,1},{37,0}]`, and the weapon at the end is Fire.
- **Game:** fresh `seedling_bot_ap_p4h` pages (wasm, probe sampler, logic-only channel), under the box lock. I started the
  dev server on :8000 for this and stopped it afterwards by PID.

| tape | page | finished | end | hits | contact ticks | slots | first WandShot | Bulb window (samples) | Bulb hits seen |
|---|---|---|---|---|---|---|---|---|---|
| l74-wand-noshield-x72-equip | 1 | yes | L75 (72,24) | 0 | 0 | [1,2] | t38 | t39–t67 | 0, 0.5 |
| l74-wand-noshield-x72-equip | 2 | yes | L75 (72,24) | 0 | 0 | [1,2] | t38 | t39–t67 | 0, 0.5 |
| l74-wand-noshield-x66-equip | 1 | yes | L75 (72,24) | 0 | 0 | [1,2] | t38 | t39–t67 | 0, 0.5 |
| l74-wand-noshield-x66-equip | 2 | yes | L75 (72,24) | 0 | 0 | [1,2] | t38 | t39–t67 | 0, 0.5 |

The X press at t30 fired a WandShot with Fire selected at t0. That shows the game used the t30 `Main.primary` write.

## 7. Census

**Inputs:**
- **Legs:** `seedling-divergence-legs.mjs --presets=seedling_playthrough --blocks` at this base (896 legs). These are the 78
  fidelity legs, the same id set the wand-chaser census used: `102,113,124,135,146,157,168,180,182,573–594,599–602,606–608,
  707–721,730–741,879,882–893`.
- **Dump:** `delivered-set.json` from sweep run 47755785484 (`hammer-stack-off6`, artifact `divergence-merged`).
- **Tool:** `…-evidence/tools/census.mjs`. It is the wand-chaser census, plus the arm switch and its counts.
- **Arms:** arm B (the route's own selection); model key ON; rung ON in both; **equip OFF vs ON**; 90 s deadline, which none
  tripped.
- **Rows:** `…-evidence/census-route-selection-equip.jsonl`.

| bucket | legs |
|---|---|
| solved OFF and ON, identical (ticks, verbs, model hits) | 70 |
| refused OFF and ON, identical text | 6: 182, 580 (arrival-inside-solid); 730, 733 (EXHAUSTED on hazards); 738 (no corridor past a beamtower); 879 (see §9) |
| no Wand slot (Fire Wand Fusion holds the Wand's slot) | 2: 892, 893 |
| **arm asked** | **2**: 888, 889 |
| **moved** | **0** |

**The asks, by key:**

1. **888** `level_74__r2c2 <- in_L75_64_0 ~> level_74__r8c1 -> location:Level 074 - Darkshield`: armed 2×, 96 forks, kept 0.
   - **Ask 1 (t1, target `bulb@48,112`):** 2142 candidates, 48 tried. The tally is mostly "hit after the press (t66–t70 by
     chaser:bulb@48,112)", plus a few "hit or crossed on the press / in the wind-up". The window opens, but the walk to the
     Darkshield is still inside the Bulb's reach when the window closes.
   - **Ask 2 (t82, target `lavarunner@24,56`):** 2176 candidates, 48 tried. All are "hit after the press (t207–t226 by
     chaser:lavarunner@24,56)".
   - **The leg:** solved by the sword in 254 t (`bait, kill, walk`), the same plan ON as OFF. Solve time is 1.0 s OFF and
     4.1 s ON.
2. **889** `level_74__r2c2 <- in_L73_64_0 ~> level_74__r8c18 -> location:Level 074 - Darkshield`: armed 1×, 48 forks, kept 0.
   - **The ask (t1, target `lavarunner@208,96`):** 1632 candidates, 48 tried. All are "hit after the press (t72, t87, t90, …,
     t130 by chaser:lavarunner@208,96)".
   - **The leg:** solved by the sword in 284 t (`kill, walk`), the same plan ON as OFF. Solve time is 1.8 s OFF and 4.3 s ON.

**Why nothing moves:**
- On this route the rung is asked only where the sword's kill rung already carries the leg. The rung sits before bait, so it
  is asked first, but it keeps nothing.
- If the arm had kept a plan on 888 or 889, it would have **displaced** a sword plan that already solves. That makes the
  question "is a pass better than the kill", which is not this slice's question.

**The keyed page sweep, for the planner:**

```
node scripts/procgen/probe-seedling-divergence-sweep.mjs --mode=inv \
  --keys='level_74__r2c2 <- in_L75_64_0 ~> level_74__r8c1 -> location:Level 074 - Darkshield|level_74__r2c2 <- in_L73_64_0 ~> level_74__r8c18 -> location:Level 074 - Darkshield' \
  --solver-env='SEEDLING_WAND_SHOT_CHASER_HIT=1;SEEDLING_WAND_CHASER_WINDOW=1;SEEDLING_WAND_WINDOW_EQUIP=1'
```

The node census predicts that it moves nothing. The 78-key form of the same command is the full check.

## 8. What the brief got wrong (measured)

- **"So it can act on real route legs":** it now acts on them. It is asked, it forks, and the fork checks run. But on the only
  route legs where the rung is asked (888 and 889), the blocker is the **window length against the walk**, not the selected
  weapon. Step 4's "solved ON" therefore has no route-leg witness. Following the brief's fallback, the census above is the
  "why", and the solved and hitless witness is fidelity's L74 staging with Fire selected.
- **"Re-equip the previous weapon" costs nothing:** an equip is 0 world ticks (§3). The only constraint is the run's
  one-equip-per-tick rule, and the arm's two selections are 7 ticks apart.
- **Residue 2 understated the Bulb half:** on 888 the first ask targets the **Bulb**, not a LavaRunner, and the Bulb
  re-catches too (t66–t70). A Bulb takes 0.5 per shot against hits_max 1, so a second window on it is a kill. The Bulb wand
  kill is a different model case from the non-Bulb kill the brief names: fidelity's `bulb-kill-*` fixtures exist. I did not
  try it (§9).

## 9. Residue / hand-overs

1. **Second window / kill (hammer; partly fidelity):**
   - **What it would take:** on 888 and 889 a pass needs a second shot per target. For a LavaRunner that is a kill, which
     waits on fidelity's W71 `wandShotKill` (not in this base). For the Bulb it is a Bulb wand kill.
   - **Where I stopped, as the brief says:** a re-arm extension (press again when `hitsTimer` nears 0) would be a new
     candidate shape in the same rung.
   - **Note:** on these legs it would compete with a sword plan that already solves hitless.
2. **879 drift (planner, FYI):** `level_63__r6c15 <- in_L65_128_0 ~> level_63__r6c9 -> location:Level 063 - Chest`.
   - **What I measured:** it refuses OFF and ON alike at this base, on `STANCE_REENTRY`: the chest stance (232,98) is blocked
     by chest@224,80 at tick 99.
   - **The earlier result:** the wand-chaser census at `bb3824b0` had it solved, 231 t.
   - **Not this switch:** the cause is either the base (off7's merges) or the dump I used (an off6 sweep run's). I did not
     bisect it.
3. **Cost ON:** each fruitless ask costs 48 forks, about 1.5 s in node. 888 goes from 1.0 to 4.1 s, and 889 from 1.8 to
   4.3 s.
4. **Fidelity:** no hand-over. The arm uses the shipped `wandShotChaserHit` model and `equipNow` as they are.
5. **Cleanup:** I stopped the dev server by PID. Scratch work lives only in the session scratchpad. The tools are copied under
   `seedling-hammer-wand-equip-evidence/tools/` (`census.mjs`, `l74eq.mjs`, `build.mjs`, `nodereplay.mjs`, `play.mjs`), and
   the page rows are in `play-rows.txt`.
