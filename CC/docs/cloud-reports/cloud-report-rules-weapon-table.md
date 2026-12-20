# Cloud report: rules-weapon-table

The slice corrects the weapon-effect table's formula (`scripts/procgen/seedlingWeaponEffect.js`). It moves no rule, preset,
atlas, derived table or maze payload.

- **Base:** `origin/main` = `1d342997d8c62032d73d8d18fc90dccb699a39c2` (has e0f37502be as an ancestor).
- **Last code commit (the one to land):** `b7fd9f453b375cfe2e4d2755ff9c6e9b2cfc54bb`. This report and its evidence are the
  commit after it.
- **Wasm page:** `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'`. No game witness was run, because the brief
  needed none. Every GAME verdict below is quoted from the history repo at `4e83d7b06b`.

## Answer table

| Class × arm | Game (witness) | Table before | Table after | Status |
|---|---|---|---|---|
| LavaRunner × Sword | GAME YES (L72) | YES | **YES** | agrees (on-body) |
| LavaRunner × Ghost Spear | GAME YES (L72) | YES | **YES** | agrees (one delivery) |
| LavaRunner × Shield ×2 | GAME YES (L72) | YES | **YES** | agrees (on-body) |
| LavaRunner × Wand | **GAME NO** (L72) | no | **NO** | agrees. Hard condition met: the cadence closes on dry land after 2 of 4 deliveries |
| Puncher × Ghost Spear | GAME YES (L40) | no | **YES** | **moved**, now agrees |
| Jellyfish × Wand | GAME YES (L54 ×2, L98) | no | **YES** | **moved**, now agrees |
| Puncher × Wand | GAME YES (L40, only with retreat) | no | **NO** | stricter than the game, named in `STRICTER_THAN_GAME` |
| Bulb × Wand | UNWITNESSED | no | YES | moved; a prediction only |

The honest formula gives LavaRunner × Wand NO together with the two YES verdicts. No constant was tuned.

`WITNESSED` is unchanged: it holds the LavaRunner only. K's guard site therefore reads the same verdicts it read before, and
every generator wrote byte-identical output (Gates).

## 1. What changed in the formula

A clears C iff **one delivery** OR **on-body** OR **the cadence**. The first two terms are unchanged. The old third term was
"the closing time from the nearest landing, after knockback, is longer than the i-frames". It is replaced by the following
terms, each read from the JS model:

1. **Knockback only where the class takes it** (`chasers.chaserKnocksBack`). The Puncher's `knockback()` is an empty
   override (`Puncher.as:167-170`).
2. **The landing band `[near, far]`** (`landingBand`). These are the centre distances at which the arm lands off-body, on the
   line the body homes along (`CHASERS[tag].targetOffset`). The Wand's spawn box is carried over `WAND_SHOT_CULL.travel`
   (= `tilesMove · Tile.w` = 48), so its far edge is 69–71 px, not 10. A body walking in is first hit at `far`.
3. **The cadence** (`cadence`). A standing player faces a body that walks in from `far + 1` on `chaserStep`.
   - Each delivery lands when the body is inside the band and its i-frames are over, which is one per `ENEMY_IFRAMES` (30).
   - Knockback per (1) is applied after each landing.
   - The body is stepped between deliveries.
   - The term must hold at **every** speed the class chases at (`speedByTerrain` walk and swim). That is the strict side.
4. **The threat is the class's own:**
   - A class with a timed attack (`chaserHasAttack`, the Puncher) is judged by `chaserAttackDecision` (range 10) plus the
     wind-up (`stepSpriteAnim` to `endAnim`, 11 updates). The punch lands only if `hitsTimer <= 0` and `puncherPunchRect`
     holds the player. It is not judged by body overlap: its mover stops against the player (`Puncher.as:48`), and the free
     move here would let it overlap.
   - Every other class is judged by the earliest of three threats:
     - body overlap while `hitsTimer <= 0` (`chaserContactHits`);
     - the drop point (`dropPointCovered`, for a class with a `drop`);
     - a numeric census `reach.px` (the BobSoldier's sword line, 16).

**Left out on purpose:**
- **Room terms:** retreat space and pin walls.
- **The shot's flight time:** the band assumes the player times the press so the shot meets the body there. The Wand's
  press cadence (`WAND_PRESS_CADENCE` 8) is below the i-frames, so it never binds.
- **The kill explosion** (`Enemy.as:204-205`).
- **The leash:** the body always chases (`runRange` 1e9, as before).

Each of these can make the table disagree with the game. The one that is witnessed to matter is retreat room, which decides
Puncher × Wand, and there the table is on the stricter side.

## 2. Before and after, every class × arm

Full output, with landing ticks and distances per terrain: `rules-weapon-table-evidence/summary/table.txt`. It is produced by
`node CC/docs/cloud-reports/rules-weapon-table-evidence/tools/table.mjs`. "Before" is a byte copy of main's module with its
imports re-rooted (`tools/seedlingWeaponEffect.before.mjs`).

The cadence column gives `t<tick>@<px>` per landing.

| class | arm | before | after | after: why, and the cadence (walk; swim) |
|---|---|---|---|---|
| bob | Sword | YES | YES | cadence + on-body; t4@19 t68@19 t132@19 |
| bob | Spear | YES | YES | cadence; t4@36 t131@36 |
| bob | Shield | YES | YES | cadence + on-body |
| bob | Wand | YES | YES | cadence; 6 landings 69→59 |
| jellyfish | Sword | YES | YES | cadence + on-body; t2@21 t32@17 t62@12 |
| jellyfish | Spear | YES | YES | cadence; t2@38 t46@37 |
| jellyfish | Shield | YES | YES | on-body (the cadence alone is hit at t32) |
| **jellyfish** | **Wand** | no | **YES** | cadence; t2@71 t32@59 t62@47 t92@35 t122@23 t152@11 |
| lavarunner | Sword | YES | YES | on-body (the walk cadence is hit at t31; the swim cadence clears) |
| lavarunner | Spear | YES | YES | one delivery |
| lavarunner | Shield | YES | YES | on-body (both cadences hit at t31/t32) |
| lavarunner | Wand | no | **no** | none. Walk: t1@71 t31@37, then contact t61, with 2 of 4 delivered. Swim (1.0): clears. Strict over terrains → NO |
| puncher | Sword | YES | YES | on-body (the cadence is punched at t39) |
| **puncher** | **Spear** | no | **YES** | cadence; t2@38 t32@15 |
| puncher | Shield | YES | YES | on-body (the cadence is punched at t38) |
| puncher | Wand | no | **no** | none; t2@71 t32@48 t62@26, punched at t94 with 3 of 6 delivered |
| bobsoldier | Sword | YES | YES | on-body (in sword reach 16 at t30) |
| bobsoldier | Spear | YES | YES | cadence; t2@36 t46@35 |
| bobsoldier | Shield | YES | YES | on-body |
| bobsoldier | Wand | no | no | none; 5 of 6 landings, then in sword reach at t140 |
| bulb | Sword / Spear | YES | YES | one delivery |
| bulb | Shield | YES | YES | cadence + on-body |
| **bulb** | **Wand** | no | **YES** | cadence; t3@71 t33@64 (2 deliveries) |
| flyer | Sword | YES | YES | on-body |
| flyer | Spear | no | no | none: no off-body landing on its homing line (10 px above the player's) |
| flyer | Shield | YES | YES | on-body |
| flyer | Wand | no | no | as for the Spear |

### Why each verdict moves

- **Puncher × Ghost Spear (GAME YES):**
  - **Before:** it landed at the nearest point (8 px), knocked the Puncher back, which the Puncher ignores in the game, and
    closed in 28 < 30 → NO.
  - **After:** the first stab lands at the spear's far edge (38 px). There is no knockback. The second landing comes 30
    ticks later at 15 px, before the Puncher reaches its attack range plus its wind-up. Two deliveries → dead.
  - The witness has the same shape: a stab at 36–37 px, then one at 12 px, 36 ticks apart (enemy-weapon-witness §3).
- **Jellyfish × Wand (GAME YES):**
  - **Before:** nearest landing 10 px, closing 12 → NO.
  - **After:** the first shot meets the jelly at 71 px. Each landing knocks it back (force 3). Six landings at 71, 59, 47,
    35, 23 and 11 px kill it before body contact.
  - This matches the witness report's corrected simulation (71 … 19) to within the starting offset.
  - The game's YES lines pinned the jelly against a wall. That room term is not needed here.
- **Bulb × Wand (UNWITNESSED, a prediction):** the Bulb has 1 hit, so 2 Wand deliveries. The first lands at 71 px with
  knockback and the second at 64 px. No witness covers it, and no rule reads it, because the Bulb is not in `WITNESSED`.

### Verdicts that do not move but whose terms changed

- **LavaRunner × Wand (GAME NO, the hard condition):**
  - **Before:** NO from a 5-tick closing.
  - **After:** NO from the cadence. On dry land the runner (1.5 px/t) eats the 71 px band and the Wand's knockback. The
    second shot lands at 37 px, and the body reaches the player at t61, with 2 of the 4 needed deliveries landed.
  - This is the L72 report's §4 mechanism: the runner outpaces the player and closes inside the spawn offset.
  - At its swim speed (1.0) the cadence would clear. The term holds only if every terrain clears, so the verdict is NO.
- **Puncher × Wand (GAME YES, the table is STRICTER):**
  - A standing player lands 3 of 6 (71, 48, 26 px) and is punched at t94. The witness report's corrected simulation
    agrees: it was punched at t101 after 3 landings.
  - The game's YES needs the player to back off 14 px between shots. That is retreat room, a room term left out on purpose.
  - It is recorded as `STRICTER_THAN_GAME` and as `WITNESS_COUNTEREXAMPLES[1].table = false`.
- **Puncher, BobSoldier, Flyer × Sword and Shield:** these still clear on-body only. The cadence alone fails: punched for
  the Puncher, sword reach for the BobSoldier, drop point for the Flyer. Under the old formula the Puncher's cadence-like
  term was wrongly helped by a knockback it does not take.
- **BobSoldier × Wand, Flyer × Spear / Wand:** still NO. These are UNWITNESSED predictions, and the strict side. The
  Flyer's NO comes from the one-axis band: its homing line sits 10 px above the player's, out of a left-facing thrust or
  shot. A player facing up is not modelled.

## 3. The records

- **`WITNESSED`:** unchanged. It holds the LavaRunner only, with the verdicts Sword, Spear, Shield YES and Wand NO.
- **`WITNESS_COUNTEREXAMPLES`:** each row now carries `table`, the corrected formula's own verdict. That is true on 4 rows
  and false on L40 Puncher × Wand.
  - L98's r2c4 left the region list on 2026-12-20 (train 478). Its row stays as a record, and the docblock says so.
  - The atlas test already accepts a row whose endpoints were pruned.
- **`STRICTER_THAN_GAME`:** new. It holds one entry, Puncher × Wand, with its room-term reason.
- **Docblock:** the module's docblock is rewritten to the corrected formula and to what is still wrong. The sentence in
  `seedlingChaserPursuitGuard.js` that cites the counterexamples now names the Puncher × Wand as the table's remaining NO.

## 4. Tests: properties, witnessed verdicts, mutants

The file is `scripts/procgen/seedlingWeaponEffect.test.js`, with 13 tests (7 new). The new tests pin these:

- the LavaRunner row equals `WITNESSED`;
- the two moved rows are YES and Puncher × Wand is NO;
- the counterexample `table` field equals the formula's verdict, and the rows with `table: false` are exactly
  `STRICTER_THAN_GAME`;
- every class × arm gets a verdict, with no class special case;
- `knocksBack` equals `chaserKnocksBack` for every class;
- the first landing is at `band.far` for every class × arm, and the Wand's far edge lies past the Spear's;
- a clearing cadence lands exactly `deliveries` times, at least `ENEMY_IFRAMES` apart;
- only an attack class ends on a punch.

Mutants, each applied to the real module and run (`rules-weapon-table-evidence/summary/mutants.txt`):

| Mutant | Red tests (of 13) | What reds it |
|---|---|---|
| knockback applied to every class | 2 | The Puncher × Sword verdict no longer rests on on-body alone (its cadence clears), and the Wand's cadence gains a landing |
| the nearest landing restored | 4 | Puncher × Spear and Jellyfish × Wand go back to NO; the counterexample `table` fields |
| the cadence cut to one closing time | 9 | LavaRunner × Wand flips to YES; the witness check throws `disagree on lavarunner x hasWand` |
| LavaRunner × Wand flipped to YES | 5 | `effectiveArmOf` refuses `disagree on lavarunner x hasWand` |
| (extra) a punch class also judged by body overlap | 1 | Puncher × Sword's cadence ends on contact, not a punch |

None of the mutants changes the witnessed rows' arms except the two that target the LavaRunner, so the narrowing at K's
guard is pinned against exactly those two.

## Gates

- **Regeneration:** `node scripts/procgen/regen-seedling.mjs --write`, the repo's producer chain. Its steps are rules →
  partition → world → template → host-settings → seed1 → maze → er → sphere-order → census.
  - Every step wrote. Its own `git status --short` showed only the untracked evidence dir.
  - So `frontend/presets` (seedling_playthrough AP_1 and seed-1, the maze and ER), the atlases (including
    `seedling-playthrough.json` and the partition), `worlds/seedling_playthrough` and every pin the chain writes are
    byte-identical. No `*-expected*.json` appears in the diff.
  - The first `--write` stopped at `seed1`: `Generate.py`'s `ModuleUpdate` prompted for `bsdiff4==1.2.6`, because the
    container venv had 1.4.4. That is an environment issue. I ran `pip install bsdiff4==1.2.6` and re-ran `--from=seed1`,
    and seed1 reported "byte-identical to before".
- **Source hashes:**
  - `engineMd5` is `7a9afdb9aeb63e8f83edc4e710ae0648` before and after, over 43 files from
    `--print-engine-closure`. The weapon module and the guard are not in that closure, so it **does not cover** this file.
  - `HAND_RULE_ENGINE_MD5` is the same value, also unmoved.
  - The derived-rule table's freshness test (`derivedRuleTableFresh.test.js`) is green.
  - I found no other source hash over `scripts/procgen/seedlingWeaponEffect.js`.
- **Bounded vitest:** `npx vitest run --maxWorkers=3` on `seedlingWeaponEffect.test.js`, `seedlingChaserPursuitGuard.test.js`,
  `seedlingTrapTongueGuard.test.js` and `derivedRuleTableFresh.test.js` gave **55/55 green**. The plans-path guard
  (`scripts/test/no*References.test.js`) gave 2/2.
  - The change enrols in no census: no new file under `scripts/procgen`, and no new `--flag`.
  - `node --check` is OK on the three touched code files and on the evidence tool.
- **No pointer moved:** `git diff --raw origin/main HEAD | grep 160000` is empty.
- **CI at `b7fd9f45`:** JavaScript Unit Tests run `50651401649`, **success**. All jobs are green: the headless procgen gates,
  the producer `--check`s and the browser gate shards. From `ci-vitest-summary.mjs`:
  - suite (vitest, unfiltered): **37477 passed, 7 skipped, 0 failed**, in 1866 files;
  - slow battery: **861 passed, 0 failed**.

  The `unittests` run `50651401645` is a success. The train tier was skipped, as it is on a slice push; this slice does not
  touch solverBot, the hammer, fidelity, a generator or `tileStep`.

## Notes

- This branch carries files under `CC/docs/cloud-reports/`. The history-in-main guard reds on them until the planner moves
  them at harvest, as the cloud-reports README describes. The code SHA `b7fd9f45` carries none of them.
- I did not use `PERSONAL_INFO_GUARD`. The hook is not installed in this container.
