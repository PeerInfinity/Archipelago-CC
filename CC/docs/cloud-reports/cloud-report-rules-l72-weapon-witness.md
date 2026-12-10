# Cloud report: rules-l72-weapon-witness

Does L72, played from the real landing tile (11,1), need a weapon and NOT the Dark Suit, and which weapons work?

- Base: `origin/main` = `0b7a6631434be9c7243970f35f38aac9a95bdeaa` (holds `be25cb0930`, the arrival fix, and rule K + (b)).
- Game page: `WASM_PAGE = '../flashPanel/wasm/seedling_bot_ap_p4h/game.html'` (`watchWasm.js:162`), the default p4h build.
- Prior report read: `CC/docs/cloud-reports/cloud-report-rules-l73-spear-witness.md` in the history repo, read-only clone at `b563e57db5e31537e8a0606ce8424140d00f9114`
  (§2, §5); `cloud-report-rules-wand-lavarunner-witness.md` from the same clone.
- Evidence: `CC/docs/cloud-reports/rules-l72-weapon-witness-evidence/` (written `E/` below). The full machine table is `E/summary/table.md`
  (`table.jsonl` holds the same rows).
- This slice only reports. No rule, preset, atlas, table, solver or `CONTACT_FIDELITY` change was made. The patches under `E/route/` are
  unwired inputs to `reach.mjs` only.

## Answer

**Robert is right on both counts, from the landing tile:**
- **The Dark Suit is not needed** to reach r6c17 (and from there r5c4 and r11c11). Sword ×1, Ghost Spear and Shield ×2 each give a
  hitless line on two fresh pages, every one killing `lavarunner@136,88` before it could touch the player.
- **The Wand does not work.** It is GAME NO, with a source reason.

**One correction to "just a weapon":** r9c14 still needs the Dark Suit. Every arm kills both runners, but the only dry approach is
then walled off by the solid LavaChain at 240,152/224,144, so the row's current rule is right (§5.3).

### Answer table (primary rows; holdings carry NO Dark Suit unless marked)

`YES ticks` gives the YES line's length on each of the 2 fresh pages. Hits = 0 and contact ticks = 0 on every YES line listed.

| Row | Holding | GAME | YES line (run id under `E/rows/`) | YES ticks (page 1, 2) | Kill on the game | vs current rule | vs door-fix rule |
|---|---|---|---|---|---|---|---|
| r0c11→r6c17 | Sword ×1 | **GAME YES** | `L72.r0c11-r6c17.sword1.f.B11-1.E0.R0.P0.W0.o0.d30.p0-100` | 408, 408 | runner@136,88: chain 1.0 @t33, sword @t87, dead t87 | RULE STRICTER | RULE STRICTER |
| r0c11→r6c17 | Ghost Spear | **GAME YES** | `L72.r0c11-r6c17.ghostspear.f.B11-1.E0.R0.P1.W0.o0.d46.p0-30.p18-30` | 398, 398 | chain @t34, spear (2) @t70, dead t70 | RULE STRICTER | RULE STRICTER |
| r0c11→r6c17 | Shield ×2 | **GAME YES** | `L72.r0c11-r6c17.shield2.f.B11-1.E0.R0.P0.W0.o0.p0-30.p18-15` | 474, 474 | chain @t34, bumps @t79, t113, dead t113 (knockback + 0.5 bumps) | RULE STRICTER | RULE STRICTER |
| r0c11→r6c17 | Wand | **GAME NO** | — (6/6 L72 contacts with a runner, policy v2; plus 32 hand-authored duel lines, §4) | first contacts 100, 103, 206 | none | EQUAL | **RULE LOOSER** (the door rule accepts the Wand) |
| r0c11→r6c17 | no arm | **GAME NO** | — (8/8 lines, runner contact) | first contact 84 | — | EQUAL | EQUAL |
| r0c11→r6c17 | Dark Suit only (control, 2 lines) | **NO** on both lines (control) | `E/rows/L72.r0c11-r6c17/fight-naked+suit-ctl/` | runner contacts t129 @(14,3), t148 @(14,2) | — | (rule says YES: Dark Suit alone; see §5.2) | (the door rule says NO: EQUAL) |
| r0c11→r9c14 | Sword ×1 | **GAME NO (blocked)** | — (8/8 lines kill both reachable runners, then stop at (249,171) against chain@240,152) | — | — | EQUAL | EQUAL |
| r0c11→r9c14 | Ghost Spear | **GAME NO (blocked)** | — (4 lines stopped at (248,170); 4 with contact) | — | — | EQUAL | EQUAL |
| r0c11→r9c14 | Shield ×2 | **GAME NO (blocked)** | — (4 lines stopped at (248,171)) | — | — | EQUAL | EQUAL |
| r0c11→r9c14 | Wand | **GAME NO** | — (6/6 runner contacts) | first contacts 100, 103, 104, 206 | — | EQUAL | EQUAL |
| r0c11→r9c14 | no arm | **GAME NO** | — (8/8 runner contacts) | first contact 84 | — | EQUAL | EQUAL |

The first table line reads: the row's current rule is `Has(Dark Suit)`. The game reaches r6c17 without the suit, so the rule is
**STRICTER** than the game for a Sword/Spear/Shield×2 holder (allowed). It is also **LOOSER** for a Dark-Suit-only holder (see §5.2):
both Dark-Suit-only control lines were hit. That control has only 2 lines, short of the 4-line GAME NO bar, so it stands as a strong
signal, not a verdict.

### Answer table (the other r0c11 rows)

| Row | Current rule | Sword ×1 | Ghost Spear | Shield ×2 | Wand | no arm |
|---|---|---|---|---|---|---|
| r0c11→r2c10 | ARM | YES (110,110) | YES (54,54) | YES (66,66) | YES (65,65) | **YES (25,25)**: rule STRICTER (K too strict, as the prior report found) |
| r0c11→r5c4 | And(Dark Suit, ARM) | **YES** (229,229) | **YES** (207,207) | **YES** (254,254) | **GAME NO** (6/6 runner) | — |
| r0c11→r11c11 | And(Dark Suit, ARM) | **YES** (541,541) | **YES** (493,493) | **YES** (562,562) | **GAME NO** (6/6 runner) | — |
| r0c11→r9c10 | And(Dark Suit, ARM) | UNWITNESSED | UNWITNESSED | UNWITNESSED | **GAME NO** (6/6 runner) | — |
| r0c11→r9c12 | And(Dark Suit, ARM) | UNWITNESSED | UNWITNESSED | UNWITNESSED | **GAME NO** | — |
| r0c11→r10c8 | And(Dark Suit, ARM) | UNWITNESSED | UNWITNESSED | UNWITNESSED | **GAME NO** | — |
| r0c11→r11c6 | And(Dark Suit, ARM) | UNWITNESSED | UNWITNESSED | UNWITNESSED | **GAME NO** | — |
| r0c11→r16c0 | And(Dark Suit, ARM) | UNWITNESSED | UNWITNESSED | UNWITNESSED | UNWITNESSED (2 lines left by the L73 door) | — |
| r6c17→r0c11 | Dark Suit | **YES** (529,529) | **YES** (541,541) | UNWITNESSED (stops at (240,116), no source reason) | UNWITNESSED (stops at (240,116)) | — |
| r9c14→r0c11 | And(Dark Suit, ARM) | NO VALID START: the boot point sits inside chain@224,144's Solid box | same | same | same | — |

How to read the YES cells, against the current rule:
- r5c4 and r11c11: the suit half of the rule is RULE STRICTER for the three arms.
- r2c10: the Wand YES carries no information, because a holder with no arm also passes in 25 ticks. The runner has not engaged yet.
- Lower rows (UNWITNESSED): every non-Wand line got through the runners. The lines then died on dir-3 LavaChain arms at tiles (10,11),
  (10,12) and (12,12). That is a timing failure of the search (the chain's 2-second cycle), not a weapon fact (§3.4).

## 1. Rows at the base

Rows out of `level_72__r0c11` and into it, read from `frontend/presets/seedling_playthrough/AP_1/*_rules.json` and
`seedling_er/AP_1`. The same rows appear in `seedling_maze`, and the three files are identical for L72 (`E/census/`):

| Row | Rule |
|---|---|
| r0c11 → r6c17 | `Has(Dark Suit)` |
| r0c11 → r9c14 | `And(HasAnyCount(Shield×2, Ghost Spear, Sword, Wand), Has(Dark Suit))` |
| r0c11 → r10c8, r11c11, r11c6, r16c0, r5c4, r9c10, r9c12 | `And(ARM, Has(Dark Suit))`, with ARM the same HasAnyCount |
| r0c11 → r2c10 | ARM |
| r0c11 → level_73__r8c2 | True |
| r6c17 → r0c11 | `Has(Dark Suit)` |
| r9c14 → r0c11 | `And(ARM, Has(Dark Suit))` |
| r2c10 → r0c11 | ARM |

Reproduce: `E/census/rows-*.txt`; `E/tools/comps.mjs` prints the components and crossings.

## 2. Holdings and staging

The boot is the step-195 boot (`E/staging/survey-step-195-boot.json`, copied from the L73 spear slice). It keeps every non-arm item
and strips the arms and the Dark Suit. Each holding is then staged from the **fresh page's own slot array**
(`tapeFormat.inventorySlotsFor` on that page). That avoids the §3.2 slot trap: an equip index can only name the held arm.

The page lands at the game tile (11,1), arriving from L73 r8c2. Every line runs on a fresh page. A YES must come back from 2 fresh
pages; every listed YES line came back with an identical tick count on both pages.

## 3. The fight policy (`E/tools/fight.mjs`, driven by `E/tools/fightdrive.py`)

The policy is generic. It has no level literals; every number comes from class data or the weapon's source geometry.

1. **Threat.** The nearest live chaser within its `ENEMY_CLASSES[tag].aggro.range` (LavaRunner → Bob's `runRange 80`, `Bob.as:21`) plus
   a margin E ∈ {0, 24}. With P=1, a body still inside its `hitsTimer` window is ignored.
2. **Reach per weapon**, taken from the press geometry:

   | Weapon | Range (px) | Perpendicular tolerance (px) | Cadence (ticks) | Source |
   |---|---|---|---|---|
   | Sword | 22 | 14 | 14 | slash rect 16 ahead × 32 wide, `Player.as:892-951` |
   | Spear | 38 | 8 | 12 | |
   | Wand | 8–60 (≤ 3 tiles, `WandShot.as:23-29`) | 7 | 9 | aim leads by `WAND_WINDOW.fireTick` = 7 |
   | Shield | 18 | 7 | — | steps INTO the threat: `shieldBump` only bumps while moving, `Player.as:1691-1709` |

3. **Moves.**
   - Face first, and turn only if a 1.5 px step that way is legal (box-corner check).
   - Align on the minor axis.
   - Press on the cadence when in reach.
   - Retreat R steps while the threat closes (R ∈ {0, 24, 40}).
   - Wand only: back off when the runner is nearer than dmin.
   - Resume the route once the body is dead or outside `runRange`.
   - Teleporter and stairs tiles are dropped from the lane.
4. **Timing repair.** L72's LavaChains extend 48 px every `worldFrame(FPS,2)` and hit both Player and Enemy (`LavaChain.as`, `reach()`:
   force 5, damage 1). A line that dies on a chain gets up to 3 repair rounds. Each round inserts a wait of 15–120 ticks before the
   contact waypoint or the one before it. The suffix `.p<waypoint>-<wait>` in a run id records that. The repair is honest search, not
   level data, but its depth of 3 is why the lower rows stay UNWITNESSED: the composite path to r9c10/r9c12/r10c8/r11c6/r16c0 passes
   three to five chain arms.
5. **Logging.**
   - `E/tools/gamekills.py`: per line, the ticks, hits, contact ticks, end point, and each LavaRunner's hits and death tick. Bodies are
     identified by position continuity.
   - `E/tools/contactbody.py`: the body at first contact (a LavaRunner within 14 px, else chain/lava/other).
   - `E/tools/table.py`: applies the bar.
     - An exit counts only through the destination component's own door.
     - GAME NO needs ≥4 lines whose first contact is on L72 with a LavaRunner within 14 px.
     - "blocked" needs ≥4 contact-free lines ending within 3 px of one point where the player box meets a LavaChain Solid box.

Batches:
- `E/tools/batchP.sh`: the primary rows × {Sword, Spear, Shield×2, Wand, no arm}.
- `E/tools/batchS.sh`: the other rows and the reverse rows × 4 arms.
- `E/tools/batchW.sh`: Wand policy v2 (`--stand=1`), plus r2c10 × all.

Logs are `E/summary/batch{P,S,W}.log`; the gzipped game runs are under `E/rows/L72.*`.

**A caveat on every kill.** In most lines the up-extending chain hits `lavarunner@136,88` at t33–34 for 1.0, half its `hitsMax 2`. The
runner's spawn point is under a chain. So the arm finishes a runner already at half health:
- the Sword needs one landed slash (dmg 1);
- the Spear one (2);
- Shield ×2 two to three 0.5 bumps.

This chain hit is part of the game from this landing (it is deterministic from the level's start), so it is a fair part of the witness.
It also means these YES verdicts say nothing about a full-health LavaRunner. The model knocks the runner back at this hit but records
no damage (h0): a fidelity observation, not acted on.

## 4. The Wand: GAME NO, with the source reason

Three families were run. None landed a kill, and every line that met a runner on L72 was hit.

1. **Policy v1 and v2** (batches S, W). The runner contacts come at t100–104 near (11,2), with a later line at t206. On r6c17 v2 gave
   6/6 runner contacts; on r9c14, r5c4, r11c11, r9c10, r9c12, r10c8 and r11c6, 6/6 each. The v1 r6c17 lines retreated through the L73
   door. That made them invalid, so that cell is UNWITNESSED and v2 is the witness.
2. **Hand-authored duel family**, `E/rows/L72.wand-duel/` (32 lines, `lines.json`):
   - stances at (11,1) or (11,2), facing down or left;
   - cadence 9 or 15 ticks, start delay 0 or 40;
   - plain fire or a turn-and-fire pattern.

   Result: **0 of 32 survived; 24 first contacts are the LavaRunner** (the rest are the chain). The (11,2)-facing-down lines are the
   best. They land one shot (0.5 at t67–71). The runner then walks into the player inside its 30-tick harmless window and sits on it:
   runner at (183.6,51), player at (184,51.5). Every later shot spawns 16 px ahead, past the runner. The contact at t98–101 falls
   exactly at the landed tick + 30.
3. **The prior slice** (`rules-wand-lavarunner-witness`, history repo at b563e57) searched Wand-only LavaRunner kills: 0 clean of more
   than 19,000 model lines and 39 game lines, the best landing 3 of 4.

**Why the Wand fails, from `vendor/seedling/src`:**

| Step | Fact | Source |
|---|---|---|
| Damage per shot | `WandShot` damage **0.5**, force **3**, life 3 tiles | `WandShot.as:23-29` |
| Runner health | `hitsMax = 2`, so **4 landed shots** at full health (3 after the chain's 1.0) | `LavaRunner.as:16-18` |
| Invulnerability | `Enemy.hit` returns early while `hitsTimer > 0`; `hitsTimerMax = 30` | `Enemy.as:24,141-181` |
| The harmless window | `Enemy.hitPlayer` only fires while `hitsTimer <= 0` | `Enemy.as:211-221` |
| Closing speed | runner `normalSpeed 1.5`; player walk 0.8 (lava 0.45) | `LavaRunner.as:36`, `Player.as:73,78` |
| Knockback | force 3, friction 0.25 per tick, so ≈ 3+2.75+…≈ 18 px of push. At 1.5 px/t net closing the runner is back in ~12 ticks, well inside the 30-tick window, and it touches the player harmlessly | `Enemy.as:247-255`, `Mobile.as:14` |
| Spawn offset | the shot is created 16 px ahead of the player | `Player.as:994-1001` |
| Shot collision | `solids.push("Enemy")`, 3×3 box: a shot born beyond a runner that is already on the player never meets it | `WandShot.as:62,69,112-124` |
| Kill explosion | even a kill by Wand would explode on the player | `Enemy.as:204-205` |

**The mechanism.** The first landed shot starts the runner's 30-tick i-frame window. The knockback cannot keep it away for 30 ticks: it
returns at 1.5 px/t while the player can retreat only at 0.8. During the window the runner overlaps the player harmlessly. That puts it
inside the 16 px spawn offset, where no shot can reach it. When the window ends at landed tick + 30, `hitPlayer` fires.

Four (or three) landings, each 30 ticks apart, are needed. The runner outpaces the player and closes inside the offset after the first.
The sword's 32-wide rect and the spear's damage 2 both reach a body that is on the player. The Wand cannot. That is the source reason,
and it meets the GAME NO bar (≥4 distinct contact lines plus the reason) on every r0c11 row the runner guards.

## 5. Why the rules want the Dark Suit

### 5.1 The producer's crossings

The atlas searches each crossing only **through crossing material**, never through another component (`regionAtlasAnalyzer.js:1-19,
262-350`). So the direct row r0c11→r6c17 is priced only by its own direct crossing. That crossing is the all-lava strip
(12,0),(13,0),(14,0),(15,0),(15,1)…(15,6) (`E/geo/L72.txt`, `L72-components.txt`), hence `Has(Dark Suit)`, with no arm term because
the strip passes no runner cut.

r0c11→r9c14 and the lower rows take the west lava crossing, which passes the K cut on (12,1) (`lavarunner@136,88`): hence
`And(Dark Suit, ARM)`. The K-gate on (12,1) is `[Dark Suit & ARM]` because that cell is both lava and a cut of runner@136,88
(`E/geo/L72-kguards.txt`: the cuts of runner@136,88 are (11,2), (4,4), (13,7), (12,1); those of runner@216,240 include (17,11), (15,10);
the third guard is runner@80,216).

Seen as a graph, the rule for each row is the cheapest **direct** crossing. AP composes the cheaper routes through other components,
since every component on the no-suit lane is its own region.

### 5.2 The game route without the suit, tile by tile

It uses no lava:

```
11,1 r0c11 (landing) > 11,2 [K: ARM, runner@136,88] > 10,2 … 5,4 r2c10 > 4,4 [K] > 4,5 … 12,7 r5c4
  > 13,7 [K] > 14,7 … 17,10 r6c17 > 17,11 [K: runner@216,240] > 17,12 … 15,11 r11c11 > 15,10 [K] > 15,9 r9c14*
```

Each line's waypoints are in its tape under `E/rows/`. The first K cut, (11,2), is where every YES line meets and kills runner@136,88
(kill ticks 70–161). The rule set already holds the matching composite: r0c11→r2c10 ARM, r2c10→r5c4 `Any(suit, ARM)`, r5c4→r6c17 ARM,
r6c17→r11c11 ARM. **So a no-suit arm holder already reaches r6c17 in the logic, through r2c10.** The direct row `Has(Dark Suit)` is
redundant for that holder; it does not block anything. The reach numbers confirm this (§7).

What the direct row does get wrong is the other way: **Dark Suit alone** satisfies `r0c11→r6c17` in the rules. In the game, the 2
Dark-Suit-only control lines (and the 8 lines of the previous report) were hit by runner@136,88 at (14,3)/(14,2), inside the lava strip.
The runner swims at `swimSpeed 1`, `dieInLava=false` (`LavaRunner.as:38,41`), so the lava strip is not a refuge. The producer misses this
because the strip crosses no K cut of runner@136,88: the K cuts are computed on the dry lane, and the runner follows through lava.

With 2 lines here and 8 in the prior report, this is a strong RULE LOOSER signal for a suit-only holder. The door-fix rule's
`And(Dark Suit, Or(arms))` closes it.

### 5.3 r9c14: the suit is structurally needed (the "just a weapon" exception)

Every arm line kills runner@136,88 and runner@216,240 (where reached) and then stops at (248–249, 170–171). That point is the
player's box against the Solid box of `LavaChain@240,152`: LavaChain is type `"Solid"`, `setHitbox(16,16,8,8)` around `(_x+8,_y+8)`
(`LavaChain.as`), and `Mobile` treats "Solid" as a wall (`Mobile.as:17`). `LavaChain@224,144` fills (14,9). The dry approach (15,10)→(15,9)
is blocked by the two chain bodies, so r9c14 is enterable only over lava, (15,8) or (16,9). Hence:

- r0c11→r9c14 `And(ARM, Dark Suit)`: **EQUAL** (GAME NO blocked without the suit, for all arms).
- r9c14→r0c11: every boot the tooling can make for r9c14 lands inside chain@224,144's Solid box, so NO VALID START. Not graded further.
- **Census note (not witnessed here):** the atlas grid treats the chain tiles as open floor, so the ARM-only rows r11c11↔r9c14 are
  likely RULE LOOSER. A LavaChain's Solid box belongs in the grid as a wall (§6).

### 5.4 r6c17→r0c11

Sword and Spear give YES (529/541 ticks; the runner dies at t237/t231 on the way back). Shield ×2 and Wand lines stop at (240,116), with
2 runner contacts on Shield ×2. The table tool's earlier "blocked" label for this point was withdrawn: (240,116) does not touch a chain
box, and no source reason was found. Both cells stay **UNWITNESSED**.

## 6. Verdicts and a general fix sketch

### 6.1 Verdict summary

| Row | Holding | vs current rule | vs door-fix rule `And(Dark Suit, Or(Sword, Ghost Spear, Wand, Shield×2))` |
|---|---|---|---|
| r0c11→r6c17 | Sword / Spear / Shield ×2 | RULE STRICTER | RULE STRICTER |
| r0c11→r6c17 | Wand (no suit) | EQUAL (rule says NO) | EQUAL |
| r0c11→r6c17 | Wand + Dark Suit | not run as a holding. The runner is the threat and the suit gives no protection from it (§5.2), so the Wand-only NO carries over | **RULE LOOSER** (accepts it) |
| r0c11→r6c17 | Dark Suit only | **RULE LOOSER** signal (2 lines; 8 in the prior report) | EQUAL (rejects it) |
| r0c11→r9c14 | any arm, no suit | EQUAL | EQUAL |
| r0c11→r9c14 | Wand + Dark Suit | (the rule accepts it) Wand cannot pass runner@136,88 at (11,2)/(12,1): LOOSER signal by the same reason | same |
| r0c11→r5c4, r11c11 | Sword / Spear / Shield ×2 | RULE STRICTER | RULE STRICTER |
| r0c11→{r5c4, r11c11, r9c10, r9c12, r10c8, r11c6} | Wand | EQUAL (no suit) / LOOSER with suit | LOOSER with suit |
| r0c11→r2c10 | no arm | RULE STRICTER | RULE STRICTER |
| others | | UNWITNESSED | UNWITNESSED |

**For Robert's decision:**
- The door-fix rule is acceptable in the suit direction (stricter).
- It is **looser on the Wand**: wherever runner@136,88 guards the route, the Wand should leave the ARM set.
- Removing the suit requirement on r6c17/r5c4/r11c11 would be the game-equal rule for Sword/Spear/Shield ×2, but it changes no sphere
  (§7). The stricter rule is therefore harmless and allowed.

### 6.2 General fix (sketched, NOT wired)

**(a) A per-class weapon-effect table, derived from the source.** For each chaser class C and arm A, compute:
- deliveries = ⌈C.hitsMax / A.damage⌉ (LavaRunner: Sword 2, dark/ghost sword 1, Spear 1, Dark Shield 4, Wand 4);
- the closing time after a landing: knockback distance Σ force·(1−0.25)^k over C's net closing speed `C.speed − player.walk`;
- whether A can strike a body that is on the player. A.spawnOffset < C.box/2 + player.box: the sword rect, spear and shield bump can;
  `WandShot`'s 16 px spawn offset cannot.

A can clear C iff deliveries = 1, **or** (the closing time exceeds `hitsTimerMax` = 30), **or** A strikes on-body. For LavaRunner and the
Wand:
- deliveries 4;
- closing time ≈ 12 < 30;
- no on-body strike;

so the Wand cannot clear it. That drops the Wand from every LavaRunner K-gate ARM, the same way ARM′'s pinch term already drops it on
pinch rows (`seedlingChaserPursuitGuard.js:56-100,237-249`). All the inputs come from class fields already read for `ENEMY_CLASSES`
plus `WandShot.as`/`Player.as`. There is no level literal.

**(b) A chaser in lava.** Where `C.dieInLava == false` and C has a `swimSpeed > 0`, a lava crossing that the chaser can follow should
carry the chaser's guard too. In K's terms, compute the cuts on lane ∪ lava rather than on the dry lane. That closes the Dark-Suit-only
looseness on r0c11→r6c17 (§5.2).

**(c) LavaChain bodies as walls.** A `LavaChain` entity's Solid box (16×16 at `(_x+8, _y+8)`) should be a wall cell in the atlas grid.
That makes r9c14 lava-only in the grid (matching §5.3) and likely tightens r11c11↔r9c14.

### 6.3 Census: which levels (a) would move

From `E/tools/classcensus.mjs` (`E/census/`):
- LavaRunner guards: L72 (3), L73 (1), L74 (2), L75 (2), L77 (2), L78 (5), L80 (4), L99 (3).
- **288** internal rows name the Wand on those levels.
- (a) would remove the Wand from the LavaRunner-guarded ones. The prior slice's L74 r2c2 Wand GAME YES (corner pinning) is the known
  counterexample class: there the closing time exceeds 30 because the runner is pinned, and (a)'s closing-time term needs the geometry
  to grant it. Until (a) models pinning, it would be STRICTER there, which is allowed.

## 7. Route impact

**Survey.** The seed-1 `--derive-only` survey (`E/route/derive-only-end.log`): L72 appears only on leg 11.5,
r16c0 > r11c6 > r11c11 > r6c17 > r5c4 > r2c10 > r0c11 → L73. The holding there is Sword, Ghost Spear, Wand, Shield ×1, Fire, and no
Dark Suit (the suit comes at 12.1).

**Reach.** `E/tools/reach.mjs` on the three arms (playthrough, er, maze AP_1) with three unwired patches (`E/route/patch-*.json`,
produced by `E/tools/mkpatch.py`):

| Patch | Contents | Location sphere moves | Region sphere moves | Locations | Regions |
|---|---|---|---|---|---|
| `door` | r6c17/r9c14 rows → `And(Dark Suit, Or(arms))` | 0 | 0 | 92 → 92 | 318 → 318 |
| `L72-game` | no-suit on r5c4/r6c17/r11c11 and r6c17>r0c11; Wand out of every L72 ARM; r9c14 keeps the suit | 0 | 0 | 92 → 92 | 318 → 318 |
| `nowand-lavarunner-levels` | Wand out of the 283 LavaRunner-guarded ARM rows on L72–75, 77, 78, 80, 99 | 0 | 0 | 92 → 92 | 318 → 318 |

The result is the same on all three arms. The closures without arms never reach L72, which is why nothing moves.

**Local closures** from `level_72__r0c11` (`--local`, `E/route/reach-*.txt`):

| Holding | Base | `door` patch | `L72-game` patch |
|---|---|---|---|
| Dark Suit alone | 3 | 1 (loses r6c17, r9c14) | 1 |
| Sword / Spear / Shield ×2 | 11 | 11 | 11 |
| Wand | 11 | 11 | 1 |
| Dark Suit + Wand | 11 | 11 | 2 |

## Limits

- **Lower rows unwitnessed.** r9c10, r9c12, r10c8, r11c6 and r16c0 with the three working arms are UNWITNESSED: chain timing, three repair
  rounds (§3.4).
- **Half-health runner.** The YES lines meet runner@136,88 at half health because the chain hits it first (§3). They do not show a
  full-health kill.
- **Dark-Suit-only control.** It is 2 lines (as the brief asked). It is not in `table.py`'s output; its runs are in
  `E/rows/L72.r0c11-r6c17/fight-naked+suit-ctl/`.
- **Wand + Dark Suit.** It was not played as a holding. Its verdict rests on the Wand-vs-runner mechanism (§4), which the suit does not
  change.
- **Mid-run edits.** The batch S/P Wand lines ran under the policy as edited mid-run (v1). v2 (`-v2` rows) is the version the table's
  Wand verdicts quote where both exist.
- **Lines left by another door.** Lines that left L72 by another door (r16c0 Wand, through the L73 door) are not counted as reaching.

## Reproduce

```
# dev server on :8000, session bootstrapped with --seedling
E=CC/docs/cloud-reports/rules-l72-weapon-witness-evidence
bash $E/tools/batchP.sh; bash $E/tools/batchS.sh; bash $E/tools/batchW.sh
python3 $E/tools/table.py --md > $E/summary/table.md
node $E/tools/reach.mjs frontend/presets/seedling_playthrough/AP_1/<rules>.json $E/route/<arm>/patch-door.json \
     --local=level_72__r0c11 --holds='Dark Suit;Wand;Progressive Sword'   # argv[2]=rules, argv[3]=patch (see E/route/)
node $E/tools/classcensus.mjs
```
