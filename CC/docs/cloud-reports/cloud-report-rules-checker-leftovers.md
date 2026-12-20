# Cloud report: rules-checker-leftovers

Slice `rules-checker-leftovers` (⚖ the maintainer 2026-12-20, "Explain the checker's leftovers"). REPORT ONLY: no rule,
preset, atlas, table, solver or certifier file changed. `git diff --stat origin/main` touches only `CC/docs/cloud-reports/`.
Base: `origin/main` = **1d342997d8** (contains e0f37502be). Evidence: `CC/docs/cloud-reports/rules-checker-leftovers-evidence/`
(its README lists every file).

## Answer table

Every leftover row, in one line each. "Stricter" means the maze world needs more than the AP rule (derived false, atlas
true). "Game" is which side the game agrees with at the excused points. The deciding source line is in §2.

| # | Row (entries) | Direction | Cause | Game | Verdict |
|---|---|---|---|---|---|
| 1 | L39 r25c9 → r0c9 (1: by flag 8) | maze STRICTER at points without `L39 flag 8` | Projection: r25c9's arrival (9,38) is below the wandlock (9,37). The AP entry `L38 r0c9 → r25c9` already needs flag 8, so the in-world pair omits it | Maze (the lock is solid until its persistence flag is set, `Lock.as:42-49`) | KEEP |
| 2 | L39 r25c9 → r2c11 (1: by flag 8) | same | same | same | KEEP |
| 3 | L57 @ Tentacled Beast (1: by Swim) | maze STRICTER at points without Swim | Projection: every L57 cell is Swim water (gate 0). The AP location rule omits Swim because every entry needs it | Maze (water without `canSwim` drowns the player, `Player.as:1456-1458` and `:1464-1481`) | KEEP |
| 4 | L82 @ King of Fire (1: by Dark Suit) | maze STRICTER at points without Dark Suit | Projection: the boss at (7,3) is reached only over Dark Suit cells (lava). The AP rule omits the Dark Suit because every entry needs it | Maze (lava without the Dark Suit hits, `Player.as:1460-1468`) | KEEP |
| 5 | L63 r6c9 → r6c15 (3: Spear, Swim, fresh) | maze STRICTER at points without `L63 flag 7` and without GSF+Spear+Sword | Projection limit: rows are priced from r6c9's FRESH arrival, the pocket (8,18) sealed by pole 112,272 at (8,17). A Spear cannot light it from below (spear `struck_from` lacks `8,18`) | Unwitnessed for the pocket. No AP state stands in it without flag 7 or GSF+Spear+Sword (`L65 r0c8 → r6c9`) | KEEP |
| 6 | L63 r6c9 → r10c2 (2: Swim, fresh) | same | same | same | KEEP |
| 7 | L63 r6c9 @ L63 flag 7 (2: Swim, fresh) | same | same | same | KEEP |
| 8 | L63 r6c15 @ Chest, from r6c9 (3: Spear, Swim, fresh) | same | same (an internal-only member priced from r6c9's arrival) | same | KEEP |
| P | **Problem** L63 r6c9 → r0c1 at [Ghost Spear, flag 7] | maze LOOSER | Certifier framing: a pair counts as reached at ANY cell its target owns. With the spear block parked on (5,6), the maze reaches exactly one r0c1 cell, (6,6), and nothing else of r0c1 (measured, §3) | The AP rule (Spear ∧ flag 1) is the safe side. Game unwitnessed | Written reason still RIGHT; FIX THE PROJECTION (certifier, §5 F2) |
| 9 | ON: L72 r0c11 → r2c10 | maze STRICTER (needs a weapon or Shield×2); AP True_ ON | Deliberate setting: the D* term drops Rule K's arm on the row (`seedling-rule-k-dstar-on-expected.json`), while the tiles keep the cell arm | The ruling "chasers need a weapon in logic" sides with the maze. One of the three known weaponless L72 routes | KEEP the excuse; RULE QUESTION (already parked) |
| 10 | ON: L72 r0c11 → r5c4 | same, via r0c11→r2c10→r5c4 | same (the second known route) | same | KEEP; RULE QUESTION (parked) |
| 11 | ON: L72 r0c11 → r6c17 | same, via …→r5c4→r6c17 | same (the third known route) | same | KEEP; RULE QUESTION (parked) |
| 12 | ON: L73 r8c2 → r2c3 | maze STRICTER at [Dark Suit(, Shield)] | D* row `level_73 r4c4->r5c7` ON | same | KEEP; RULE QUESTION |
| 13 | ON: L73 r8c2 → r4c4 | same | same | same | KEEP; RULE QUESTION |
| 14 | ON: L75 r13c3 → r11c3 | maze STRICTER at weaponless points | D* row `level_75 r11c3->r13c3` ON | same | KEEP; RULE QUESTION |

**Most important finding (Q4).** Fifteen planted wrong rules were run against the three excuse kinds that are live
today: the implied item, the unadmitted fresh arrival, and the silent "impossible event" skip. None of these excuses hid
a planted mistake that changes what AP logic allows. Each mistake they swallowed is unreachable under the AP graph (no AP
state stands where it applies). The fourth kind, the `permissive` excuse, **does** hide a real mistake (plant p13: the
King of Fire with no weapon goes green by name). It is **dormant**: the producer's list is empty (`PERMISSIVE: 0` in
every run). One structural gap is real but **empty at L63 today** (§4.3). A rooted member's own locations and cross-world
exits are priced only from its fresh arrival, never from a walk-in from a sibling member.

## 1. The rows (measured)

| Run | Vanilla | ER | Pin |
|---|---|---|---|
| OFF | **1 / 14 / 0** | **1 / 14 / 0** | ER: `PASS: … seedling-er-whole-game-certify-expected.json (1 / 14 / 0)` |
| ON (`SEEDLING_RULE_K_DSTAR=on` after the nightly's ON regen) | **1 / 20 / 0** | **1 / 20 / 0** | ER: PASS against `.rule-k-dstar-on.json` |

These are the counts the brief quotes. The ER and vanilla arms list the same rows, entry for entry, in both settings
(`diff` of the PROBLEM/ACCEPTED lines is empty). OFF: 14 entries make 8 distinct rows (table rows 1-8). Three rows carry
three entries each and two carry two:

- **L63 r6c9 → r6c15** and **L63 r6c15 @ Chest (from r6c9)**: by Ghost Spear, by Progressive Swim, and by "no AP crossing
  into level_63__r6c9 from outside its world admits this arrival".
- **L63 r6c9 → r10c2** and **L63 r6c9 @ L63 flag 7**: by Progressive Swim and by the fresh-arrival excuse.

The certifier takes the FIRST excuse per point (`certifyPlaythroughMaze.js:327`), so one row lists every excuse that
covered at least one of its points. `off/rowpoints-vanilla.txt` lists each point with every excuse that would cover it.
At every L63 point the fresh-arrival excuse is also true. For example, L63 r6c9 → r6c15 at [Dark Suit] is covered by
"Spear + Swim" and by fresh.

ON adds 6 entries, one per row (table rows 9-14), each by Ghost Spear. The problem row is the same in all four runs.

Setup notes. `scripts/cloud/session_bootstrap.sh --seedling` reached READY ("seedling wasm builds: OK (6 dirs)"). Its pip
step FAILED (`ModuleUpdate.py` asked for input and got EOF). As a result, `update_host_settings.py minimal-spoilers` could
not write `host.yaml`. Nothing here needs it: every measurement is a node probe. **No game tape was played**, so no
WASM_PAGE is quoted (§2.4 explains why none was needed).

## 2. Each row

How the excuses work (`certifyPlaythroughMaze.js`). Only a STRICTER mismatch can be excused. On a looser one the
expression `derived ? null : …` at :327 yields no excuse, so the row stays a problem. The kinds:

- **implied item** (:293-300, :327): the point lacks an item without which `apReach` from the start never reaches the
  source.
- **permissive** (:343-348): the producer's by-name list.
- **unadmitted fresh** (:464-475, applied at :770-771, :546-547, :451): no AP crossing into the member from outside its
  world admits the point.
- A fourth kind is SILENT and never counted: `impossible` (:286-289). It drops a point that holds an event whose own
  rule the point fails.

### 2.1 L39 r25c9 → r0c9 and → r2c11 (OFF; by `L39 flag 8: wandlock@144,592 cleared`)

- **Claim.** From r25c9's arrival, the bottom corridor of L39, the maze needs the flag-8 press in addition to the AP
  rule: `Or(Sword, Spear, Fire)` to r2c11, and `Fire` to r0c9 through r2c11. The AP rule does not ask for flag 8.
- **Direction.** Stricter, only at points without flag 8 (all 32 points compared; every mismatch lacks flag 8).
- **Cause.** The member's fresh arrival is the L38 landing (9,38), directly below the press target, the wandlock at
  (9,37) (`maps/level_39__r25c9.txt`). Its event is produced by a press in L38's button room
  (`level_38__r0c9 @ L39 flag 8 … presser L38 buttonroom`). The only AP entries into r25c9 are `L38 r0c9 → r25c9 : L39
  flag 8` and r2c11, which is entered only from r25c9. So flag 8 is implied, and the producer omits it from the
  in-world row.
- **Game.** The maze is right. A `Lock` with a tag is removed only when its persistence flag is set
  (`vendor/seedling/src/Puzzlements/Lock.as:42-49`; `WandLock extends Lock`). Until the press, (9,37) is solid. Moot for
  logic: no AP state lacks flag 8 there.
- **Verdict: KEEP.** Plants p4 and p5 (§4) show that the excuse does not hide a wrong in-world rule or a wrong entry rule.

### 2.2 L57 @ Level 057 - Tentacled Beast (OFF; by Progressive Swim)

- **Claim.** From L57's arrival, killing the beast needs Swim plus a weapon. The AP rule is the weapon alone.
- **Direction.** Stricter, at weaponed points without Swim.
- **Cause.** Every L57 cell is gate 0, Progressive Swim: the room is water (`maps/level_57.txt`). Every entry needs Swim
  (`L56 → L57: And(Blue Key, weapon, Swim)`; both L58 entries: `And(weapon, Swim)`), so the location rule omits it. The
  certifier header already names this landing, "L56's pit drops into L57's Swim water" (:32).
- **Game.** The maze is right. In water without `canSwim` the drown timer runs out and the player drowns
  (`Player.as:1456-1458`, `:1464-1481`).
- **Verdict: KEEP.**

### 2.3 L82 @ Level 082 - King of Fire (OFF; by Dark Suit)

- **Claim.** From L82's arrival (10,17), reaching the King at (7,3) needs the Dark Suit plus a weapon. The AP rule is
  `Or(Sword, Spear)`.
- **Direction.** Stricter, at weaponed points without the Dark Suit.
- **Cause.** The arena floor (rows 9-13) is plain. Every cell around and north of the boss is gate 0, Dark Suit
  (`maps/level_82.txt`). The atlas location has no Dark Suit term, but every route into L82 needs the suit:
  `L96 → L82: And(Dark Suit, weapon)`, and `L71 r14c12 → L82: True_` is reachable only with it, which is why the
  implied-item excuse names it.
- **Game.** The maze is right. Lava without the Dark Suit is a hit and then drowns the player too (`Player.as:1460-1481`:
  `eff == 17 && !hasDarkSuit` → `hit(…)`); logic never expects a hit. L82 is `Dungeon7/Boss.oel` with the `lavaboss` at (112,48) = tile (7,3) (`seedling-map.json`).
- **Verdict: KEEP.** The rule is correct only because of the implication. If an L82 entry ever stops needing the suit,
  the row goes red (plant p3 is caught by the same mechanism).

### 2.4 L63 r6c9's four rows (OFF; by Spear / Swim / fresh)

Rows: r6c9 → r6c15, r6c9 → r10c2 (a transitive pair: AP null, compared with the in-world closure), r6c9 @ L63 flag 7,
and r6c15 @ Chest priced from r6c9.

- **Claim.** From r6c9's fresh arrival, each needs `L63 flag 7` or `Ghost Spear ∧ Ghost Sword Fusion ∧ Progressive
  Sword` on top of the AP rule. Examples: r6c15 = `Or(DS∧flag7, DS∧Spear∧GSF∧Sword)` against `Dark Suit`; pole 7 =
  `Spear∧GSF∧Sword` against `Ghost Spear`. Counts: 432 of 768 points compared on the pairs; pole 7 compares 240 of
  768, with 192 skipped as own-event.
- **Direction.** Stricter, at points with neither flag 7 nor GSF+Spear+Sword.
- **Cause.** A projection limit, made deliberate by ⚖ 2026-10-29 "World doors + framing" (`:455-463`). r6c9's fresh
  arrival is the L65 landing (8,18), a pocket sealed by pole 112,272 at (8,17). The spear cannot light that pole from
  (8,18): its `struck_from.spear` is `7,15,S 7,16,E/N/W/S 8,16,W`, and only the ghost-sword arm has `8,18,N`
  (`maps/level_63__r6c9.txt`). So the pocket is left only with flag 7 or GSF+Spear+Sword. That is exactly what the one
  AP crossing into the pocket asks: `L65 r0c8 → r6c9 : And(Or(flag7, And(GSF, Spear, Sword)), Or(L65f0, Spear))`. Every
  mismatching point is one that crossing refuses. The rest of r6c9 is walked into from r0c1 (`Ghost Spear`), and those
  walk-ins are covered by r0c1's pairs (r0c1 → r6c15 and r0c1 → r10c2 agree).
- **Game.** Unwitnessed for the pocket: whether a Spear thrust from directly below lights the pole. No tape was played,
  because the answer changes no verdict. If the game says yes, the AP crossing rule is STRICTER than the game, which the
  rulings allow, and these rows still have no AP state at their mismatching points. Every AP state in r6c9 holds the
  Ghost Spear (it is implied for r6c9, as the "by Ghost Spear" entries show), and each row's own AP rule is met there.
- **Verdict: KEEP** for all four. The tightest excuse would be the fresh one alone (see F3). The Swim and Spear entries
  are true but coincidental, because L63 sits behind both.

### 2.5 ON-only rows (each by Ghost Spear)

- **L72 r0c11 → r2c10 / r5c4 / r6c17.** ON, the D* term makes `r0c11↔r2c10`, `r2c10↔r5c4` and `r5c4↔r6c17` `True_`
  (OFF: `Or(Sword, Spear, Shield×2)`, plus `Dark Suit` as an alternative on r2c10↔r5c4). The maze world keeps Rule K's
  per-cell arm, so it derives `Or(Ghost Spear, Sword, Shield×2)` for all three. Direction: maze STRICTER at weaponless
  points (24 of 24 compared). The three rows **are** the three known weaponless L72 routes (r0c11→r2c10, r2c10→r5c4,
  r5c4→r6c17), which the maintainer did not choose for this round.
- **L73 r8c2 → r2c3 / r4c4.** The closure runs r8c2 → r5c7 (`Or(…, Dark Suit)`) → r4c4, which is `True_` ON (D* row
  `level_73 r4c4->r5c7`). The maze needs a weapon. The mismatch is at [Dark Suit] and [Dark Suit, Shield].
- **L75 r13c3 → r11c3.** `True_` ON (D* row `level_75 r11c3->r13c3`); the maze needs a weapon.
- **Cause.** A deliberate setting. The term is a ROW term, while the tiles keep the cell arm
  (`seedling-rule-k-dstar-on-expected.json` `rows`; the same story as the tile-k-dstar-loosen re-record in the ER pin's
  `$comment`).
- **Game.** The binding ruling, "Enemies that chase the player need a WEAPON in logic, even where running past works",
  sides with the maze (and with OFF). Whether running past works in the game is not needed for the verdict, so it is
  unwitnessed.
- **Verdict.** KEEP the excuse: every route into L72-L75 needs the Ghost Spear, in both arms. The rows themselves are a
  RULE QUESTION (parked by the maintainer for the three L72 routes; the L73 and L75 rows are the same kind). Note: while
  the Spear is implied, the ON loosening is **inert in logic and invisible to this certifier**. Plant p11 (the OFF rule
  replaced by ON's `True_`) is accepted by Ghost Spear. The ON nightly therefore cannot catch a wrong D* row through the
  certifier.

## 3. The one problem row: L63 r6c9 → r0c1 at [Ghost Spear, L63 flag 7]

- **Written reason** (`probe-seedling-derived-rules.mjs` `EXPLAINED_PROBLEMS`): "block-state framing: r0c1's foothold
  groups (6,6), which the Spear reaches, with (5,5), which needs L63 flag 1 once the spear block is parked on (5,6)".
  **Still right, and now measured** (`tools/l63foothold.mjs`, `off/l63foothold.txt`):
  - The pair's minimal sets are `[[Spear, flag7], [Spear, GSF, Sword]]`. Both witnesses end the same way: the plan
    `…TURN_W,USE:spear,S,S,W,W,N,N,TURN_W,USE:spear,W` ends **on (6,6)**, owned by r0c1, **with the spear block on
    (5,6)**.
  - A full breadth-first search over the real `step` (every block position), from those end states and from r6c9's fresh
    arrival, holding [Spear, flag 7], reaches **one** r0c1 cell, (6,6). It reaches none of r0c1's 4 exit cells, not its
    location cell (2,4), and not its entrance (1,3).
  - The same search holding [Spear, flag 7, **flag 1**] reaches all 26 r0c1 cells, its entrance, all 4 exits and (2,4).
- **So the AP rule `And(Ghost Spear, L63 flag 1)` is right** for "being in r0c1" in the sense the AP region graph
  means: its exits and location are open. The maze is LOOSER only because a pair counts as reached at the first
  owned cell (`deriveLevelWorldLogic.js:369-391`, `owned`). A one-cell foothold that leads nowhere counts.
- **Game.** Unwitnessed, and not needed: the AP side is the stricter one.
- **What would make the certifier agree:** F2 below, a foothold rule for pairs. No rule changes.

## 4. Can an excuse hide a mistake? (15 plants)

Each plant replaces one AP rule in a scratch copy of the compiled document (`plants/*.json`). The run certifies 13 levels
(L38, 39, 56, 57, 58, 61, 62, 63, 65, 71, 72, 82, 96). Baseline over those: 1 / 14 / 0 (`plants/out/p0-baseline.txt`).
Before calling any rule wrong I checked the live preset rules (the dumps in §2 come from the compiled document the probe
builds from the committed presets).

| Plant | Kind it tests | What it plants | Result | Harmful in logic? |
|---|---|---|---|---|
| p1 | fresh (1-member world) | L57 beast: `True_` (no weapon) | **swallowed**, by "no AP crossing into level_57 … admits" | No: all 3 entries into L57 need a weapon |
| p2 | implied (entry side) | L56 → L57 without the weapon | RED: `level_56 → level_57 (landing 1,7) [Blue Key, Swim]` | — |
| p3 | implied | L82 King: `True_` | RED: `[Dark Suit] derived false, atlas true` | — |
| p4 | implied | L39 r25c9 → r2c11: `True_` | RED: `[L39 flag 8]` | — |
| p5 | implied (premise) | L38 r0c9 → L39 r25c9: `True_` (drop the press) | RED: both r25c9 rows `[Fire]` | — |
| p6 | implied + fresh | L63 pole 7: `True_` | **swallowed**, by Ghost Spear | No: every AP state in r6c9 holds the Spear |
| p7 | implied + fresh | L63 r6c9 → L65 r0c8: `True_` | **swallowed**, by Ghost Spear | No: same |
| p8 | fresh | L63 r6c9 → r6c15: `True_` (no Dark Suit) | RED ×3: r6c9, r0c1 and r10c2 → r6c15 | — |
| p9 | inbound + fresh | L63 Chest: `Ghost Spear` (no Dark Suit) | **no row moves red** | No: r6c15 is entered only with the Dark Suit |
| p10 | silent `impossible` skip | L63 pole 7 rule: `Fire` | RED: the pole row `[Spear, GSF, Sword]` | — |
| p11 | implied (ON shape) | L72 r0c11 → r2c10: `True_` in OFF | **swallowed**, by Ghost Spear (2 rows) | No: every route into L72 needs the Spear |
| p12 | fresh premise (stricter entry) | L65 r0c8 → r6c9: + `Fire` | RED: `level_65__r0c8 → level_63__r6c9` (looser rows are never excused) | — |
| p13 | **permissive** | p3 + `--permissive='level_82/Level 082 - King of Fire'` | **swallowed by name** | **Yes**: L82 is entered from L71 on `True_`; a weaponless boss breaks the weapon ruling |
| p14 | walk-in (§4.3) | L63 r0c1 → r6c9: `True_` | RED ×3 (the r0c1 pair and its consequences) | — |

### 4.1 Why the implied and fresh excuses held

Both premises are computed from the same AP rules document: `apReach`, and the AP crossings into a member. Suppose a
planted mistake would make a premise false, so that an AP state really could stand there. Then the plant either loosens
a rule (and the AP graph moves the premise with it), or makes an entry stricter. A stricter entry is a LOOSER row on its
own source, which no excuse covers (p12, p2). So each of these excuses hides only mistakes that no AP state can use
(p1, p6, p7, p9, p11). That holds while every source row of the premise is itself certified, and every source in
`rules.regions['1']` that feeds these levels is a maze region. `apReach` is optimistic (an unknown kind passes; events
count as held), so it can only under-state an implication, never invent one.

### 4.2 Permissive: the one excuse that hides a real mistake

p13 shows it: a by-name entry excuses every stricter point of that location, whatever the cause. It is dormant: the
producer's list is empty (`PERMISSIVE: 0 —` in all four runs). Any future entry is unguarded. See F1.

### 4.3 The walk-in gap (present, empty today)

A ROOTED member (one entered from outside its world) prices its own locations and cross-world exits only from its fresh
arrival or landings (`priceFrom`). The excused points of those rows may be real AP states reached by WALKING IN from a
sibling member, and no row prices them: pairs price reach to a member, not its locations or cross-world exits. At L63
the walk-in from r0c1 needs the Ghost Spear, which is also implied for r6c9 and is all r6c9's own rules need, so nothing
can hide there. p6 and p7 are swallowed only harmlessly, and p14, the walk-in rule itself, goes red at the pair. In
another level, a walk-in carrying LESS than the fresh crossing's admission would be priced nowhere. See F3.

## 5. Proposals (none built), most valuable first

| # | Proposal | Counts expected | Files | Rule stricter/looser? |
|---|---|---|---|---|
| F1 | **Fence the permissive excuse.** Each entry records the derived rule it expects at that location (or the exact points). The excuse applies only while the measured derived rule equals it; any other mismatch at a permissive location stays a problem. A pin keeps the list and its reasons. | unchanged: 1/14/0 OFF, 1/20/0 ON (the list is empty) | `certifyPlaythroughMaze.js` (`permissiveWhy`, `compareRow`), `make-seedling-playthrough-maze.mjs` (`playthroughPermissiveLocations`), one unit row | No: certifier only |
| F2 | **Foothold rule for in-world pairs.** A pair A → B counts as reached only at a cell from which, in the same search state (blocks, cuts, facing), B's member entrance is reachable inside B; a dead one-cell foothold does not count. Derived from the world, with no level literal. Closes the L63 problem; retires its `EXPLAINED_PROBLEMS` entry and both pins' `$why`. | 0/14/0 OFF, 0/20/0 ON, if no other pair rests on a dead foothold (unmeasured; it might turn an agreeing pair into an accepted or problem STRICTER row, which the re-record would name) | `deriveLevelWorldLogic.js` (`owned`, the pair search), `certifyPlaythroughMaze.js` header, `probe-seedling-derived-rules.mjs`, the four expected JSONs | No: maze-derived rules only; no AP rule changes |
| F3 | **Price a rooted member's own rows from each sibling walk-in too**, as `certifyFromInbound` already does for internal-only members, so the fresh excuse is never the only judge of a real state. | L63: unchanged expected (the walk-ins carry the Spear, p6/p7); +agreeing rows. Unmeasured elsewhere | `certifyPlaythroughMaze.js` (`priceFrom` / `certifyFromInbound`) | No |
| F4 | **Name every excuse per point** in the `accepted` output (as `tools/rowpoints.mjs` does) and count the silent `impossible` points like the `skipped` ones. An auditor then sees that L63's Swim/Spear entries are coincidental and that the fresh excuse is the real one. | accepted rows unchanged; entries may regroup | `certifyPlaythroughMaze.js`, `probe-seedling-whole-game-certify.mjs` (`mergeArm`) | No |
| F5 | **ON nightly: say that the D* rows are inert.** While every route into L72-L75 needs the Ghost Spear, the D* loosening changes no reachable state, and the certifier accepts it by Ghost Spear (p11). Either report that in the nightly summary, or (maintainer's call) settle the parked weaponless-route question for L72 and the same-kind L73 r4c4↔r5c7 and L75 r11c3↔r13c3 rows. | unchanged unless the ruling changes ON rules | `probe-rule-k-dstar-on.mjs`, `seedling-rule-k-dstar-on-expected.json` | **Yes, if acted on**: reverting a D* row makes the ON rule STRICTER and needs the maintainer's word |

## Commands and runs

- `node scripts/procgen/probe-seedling-whole-game-certify.mjs --arms=new [--source=er] --out=<evidence>/off` (OFF;
  about 60 s per arm on 4 vCPU).
- ON: `git worktree add --detach <scratch> HEAD`, then `node scripts/procgen/regen-seedling.mjs --write --rule-k-dstar
  --only=rules,partition,maze,er` (every step OK, 155.7 s), then the same probe with `SEEDLING_RULE_K_DSTAR=on`. The
  worktree was thrown away; nothing from it is committed.
- `tools/rowpoints.mjs`, `tools/mapprint.mjs`, `tools/l63foothold.mjs`: see the evidence README.
- `npx vitest run --maxWorkers=3 scripts/test/no*References.test.js`: 2 passed. `node --check` passed on all three tools.
- No CI dispatch, no game tape, no box lock. The personal-info hook is not installed in this container and was not
  overridden.
