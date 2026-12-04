# seedling-hammer-l40-totem — L40 TOTEM 32:12 (deadline refusal)

Slice `seedling-hammer-l40-totem` (Opus, cloud). Planner `seedling-hammer-phase-planning-21`.
⚖ Approved by the user on 2026-12-04: *"L40 totem 32:12 deadline"*.
No follow-up from the planner arrived during the slice.

## 1. SHAs

| | |
|---|---|
| start (base) | `edcc82d8f5`: `hammer-land-wba`, which is main dfcee4a2eb (train 298, W68) + the WBA group, all OFF |
| branch | `claude/seedling-l40-totem-32-12-f204ex` |
| code commits | `c498209b` (the switch, rows, fixture), `ce0f1747` (trigger narrowed after the census) |
| head | the commit that adds this report (the branch tip) |

## 2. The answer

**Switch `APITEM_START_WAIT` (`SEEDLING_APITEM_START_WAIT=1`, OFF by default).** It runs on the worker thread (the solve). No page main-thread mapper reads it.

- **L1 32:12 and A2+ 32:12 SOLVE hitless under it**, under the base env and under ALL+ alike:
  - answer `c24241860cb7`, 2153 ticks, model hits 0/0, fresh replay 0 hits / 0 deaths;
  - the dashless pass solves at 2023 work units, and the full pass is cut by its window with that plan in hand.
- **OFF they refuse:** `4af59f364225`, a deadline refusal at 2562 units.
- **OFF identity holds:** acceptance md5 is `391322d681b7aa0229d94b3f6906d024` at both base and head.

**The one thing to know first:** this is **not a budget refusal; it is (b), a missing strategy.**
- With no work limit both passes still refuse.
- What defeats the arrival is its **clock phase**: `seam.time` 81722 against the solving fixture's 80613. Persistence and the rng seed are irrelevant.
- An idle of 15–45 ticks at the arrival (every value but 23) makes the request solve hitless.
- Nothing idles at the start of an `apitem` goal. GOAL_START_WAIT covers only clear-tag goals.
- The budget never reaches the ladder's EXHAUSTED refusal at all: rung 6's forced-hit proof spends it first.

## 3. The reproduction (measured at the base)

Re-measure-14's request files were gunzipped and replayed with `replay-seedling-solve-request.mjs --n=1 --live`. Every row reproduces the page's answer:

| request | env | answer | work | ref. (re-measure-14) |
|---|---|---|---|---|
| L1 32:12 | ALL+ | refusal `4af59f364225` (dashless 2561 at `crusher-fork`, full 1 at `walk`) | 2562 | same |
| L1 32:12 | base | refusal `4af59f364225` | 2562 | same |
| A2+ 32:12 | base | refusal `4af59f364225` | 2562 | same |
| A5 32:11 | ALL+ | **solved** `eb1337adcf98`, 814 t, 0 hits | 314 | same |
| A5 32:11 | base | refusal `704da55057af` (kill spinner@192,128 by press: hammer-line corner) | 111 | same |
| the solving arrival (fixture `latched-hold-move/A1-32-12`) | base | **solved** `a404ddf42e41`, 1889 t, 0 hits | 1866 | same |

**The arrivals differ only in these fields** (`tools/diff2.py`, `repro/`):

| field | fixture (solves) | L1 32:12 | A2+ 32:12 |
|---|---|---|---|
| `staging.seam.time` | 80613 | **81722** | **80822** |
| `staging.rng.seed` | 1451537411 | 903185780 | 526169213 |
| `staging.persistence` | — | +26:0, +36:5, +36:6, −36:2 | the same as L1 |

Position (488,904), items, equips, the empty prefix and the live state are the same in all three.

**Which difference decides it** (`tools/probe.mjs`, one field transplanted from the fixture into L1 32:12):
- the fixture's persistence → still `4af59f364225`: **not it**;
- the fixture's rng seed → still `4af59f364225`: **not it**;
- the fixture's `seam.time` → **solves `a404ddf42e41`**, the fixture's own plan: **this is it**.

The enemies' phase at the arrival is what fails the search. Under no limit, the dashless ladder ends **EXHAUSTED**:
- the contact corridor crosses `bomb:bombpusher@112,128#13` at (168.4,139.6), beside the `buttonroom@160,128` stance;
- BOMB_PHASE_WAIT's still wait is hit at tick 3, and every pacing touches the button;
- BAIT, KILL, NARROW and DETOUR refuse.

The full pass dies to the same lobber while press-killing `spinner@192,144` (PRESS_KILL_REBOOT_GUARD, `8ad09f103bca`).

## 4. Budget, strategy or model? — (b)

**(a) Budget: no.** With `budgetWork: 0` (no limit) both passes refuse: dashless `615c89222184` EXHAUSTED, full `8ad09f103bca` (`repro/L1-nl-*.txt`). No budget solves this arrival.

**(b) A missing strategy: yes.** The same request with K idle ticks prepended to its prefix (live digest recomputed; the idle itself takes no hit), dashless pass, no limit (`idle-sweep/`):

| K | 13 | 15–21 | 23 | 25–45 | 47–75 | 90 |
|---|---|---|---|---|---|---|
| | refused (hold MOVING_WAIT) | **solved, 0 hits** | refused (EXHAUSTED, spinner) | **solved, 0 hits** (1889–2128 t) | refused (EXHAUSTED) | refused |

At the 2560 budget with both passes, K=25 solves `2ed542e0e1e9` (2128 t, 0 hits, work 1942). K of 100 and more refuses on the ice turret.

**Where the budget goes.** Stack sampling of the `crusher-fork` points in the dashless pass:
- ~1467 of ~2097 are in `proveForcedHit` / `hitlessWitness`, under `climbLadderUnder`: rung 6, FORCED HIT;
- the rest are in `approachKillForCorpse`.

With rung 6 disabled (`disable: ['rung:forced-hit']`), **the dashless ladder EXHAUSTS at 1094 units.** So the proof spends the budget before the ladder can say EXHAUSTED, and an idle tried after EXHAUSTED would never run at 2560.

**(c) Model gap: none found.** The bomb, the turret and the spinners refuse by the model's own rules. Every idle that solves is hitless in the model and on a fresh replay. Nothing for fidelity.

**A5 32:11 (which ALL+ switch solves it)**, base + switches (`bisect-32-11/`):
- No single switch solves it. PKSW, PKRB, PKSB and RSB each change the refusal; the other 11 leave `704da55057af`.
- ALL+ minus one: only **minus PRESS_KILL_REFUGE_BOMBS** refuses (`78d8e2820f75`); minus PKSW, PKSB or RSB all solve `eb1337adcf98`.
- Pairs: **PKRB+PKSB** and **PKRB+RSB** solve `eb1337adcf98` (0 hits). PKRB alone, PKSW+PKRB, PKSW+PKSB, PKSW+RSB and PKSB+RSB refuse.
- ⇒ 32:11 needs **PRESS_KILL_REFUGE_BOMBS with PRESS_KILL_STRIKE_BOMBS or REFUSAL_STAND_BOMBS**.
- That set does **not** solve 32:12: ALL+ includes it, and 32:12 under ALL+ is `4af59f364225`.
- APITEM_START_WAIT does not touch 32:11: base+ON is still `704da55057af` (a press-kill corner; no deferral, no EXHAUSTED), and ALL++ON is still `eb1337adcf98`.

## 5. Design and change

**The rule.**
- `GOAL_START_WAIT`'s rule, applied to the `apitem` verb's contact walk: when the walk's ladder EXHAUSTS, rewind to the walk's first tick, idle there (no keys), and ask again.
- The waits are **25, 50, 100, 200, 400, 800**: GOAL_START_WAIT's schedule with its half first.
- **Rung 6 (FORCED HIT) is deferred behind the idles.** A hitless idle is tried before a proven hit is billed, and the proof's forks no longer spend the budget the idles need.
- If every idle refuses (or one is hit, dies or crosses), the walk is asked once more from the rewound first tick with rung 6 allowed. That is exactly the OFF ask, and its answer is the answer.
- A first refusal that is neither EXHAUSTED nor shaped by a fired deferral was OFF's own ask: it is re-thrown unchanged. This narrowing is commit 2, from the census (§7).
- The waits are not deferred to the full pass (FLIPBLOCK): the deferral already saves the budget the proof spent.
- No level, coordinate, enemy class or Seedling constant is read.

**Code (`solverBot.js`, three local hunks; no reformatting or renames):**
1. A new block after `isLadderExhausted`: the switch, `_DEFAULT`, `_COUNTS`, `withApitemStartWait`, `apitemStartWaitDefersForcedHit` and the pure schedule `apitemStartWaitSchedule`.
2. Rung 6's entry condition gains `&& !apitemStartWaitDefersForcedHit()`. OFF, that is always `false`.
3. A segment closure `execApitemContactWaiting` beside `execClearTagWaiting`, reusing the same rewind and per-goal cut-back. The single call site is the `apitem` branch's `walkTo`: `if (APITEM_START_WAIT.enabled) execApitemContactWaiting(contactWalk); else contactWalk();`

`solverEnvChannel.js` gains `SEEDLING_APITEM_START_WAIT` in `SOLVER_ENV_NAMES`. `seedling-solver-surface.json` was regenerated (`--write`, then `--check` GREEN). The procgen reference and the docs index `--check`s are clean, and no doc changed.

**OFF identity.** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`:
- base `edcc82d8f5` (in a scratch worktree): **`391322d681b7aa0229d94b3f6906d024`**;
- head: **`391322d681b7aa0229d94b3f6906d024`**, after both code commits.

## 6. Rows and bounded vitest runs

| file | tier | tests | result |
|---|---|---|---|
| `hammerApitemStartWait.test.js` | default | 9 (the switch and env name; the schedule over stub asks: kept first ask, wait order, OFF fallback, hit idle, deadline, non-refusal, the narrowed trigger) | 9/9 |
| `hammerApitemStartWait.train.test.js` | train | 2 (L1 32:12, `fixtures/apitem-start-wait/L1-32-12.request.json`; OFF `4af59f364225`, dashless 2561 at crusher-fork and full 1 at walk; ON `c24241860cb7`, 2153 t, 0/0, fresh replay 0 hits, first wait 25 ok) | 2/2 (79.6 s) |
| `hammerApitemStartWaitRows.js` | support | the L1 solve and fresh replay (`hammerLatchedHoldMoveRows`'s shape) | — |
| every default-tier test that reads `SOLVER_ENV_NAMES` or the surface census, plus the new file | default | 92 files | 1131/1131 |
| fidelityForcedHit, ForcedHitWitness, ForcedHitXc, goalStartWait, jsRuntimeForcedHit, pressKillStartWait | default | 6 files | 55/55 |

The fixture is the page worker's own request (re-measure-14 L1 32:12) with its source cut to the L40 record; the rest is the committed atlas. Its OFF answer equals the capture's.

## 7. Census: which seed-1 sweep legs (by key) the change can move

**Reach (structural).**
- The switch is read only in the `apitem` branch of a `collect-placement` goal. The deferral flag is set only inside its schedule.
- So only a leg whose goal resolves to an **apitem** can move, and only if, OFF, its contact walk EXHAUSTS or enters rung 6.
- The current list (`seedling-divergence-legs.mjs --presets=seedling_playthrough`, 896 legs, 210 location legs) has **75 apitem location legs** (`census/apitem-legs.txt`): the delivered seed-1 world holds 39 apitem entities, and legs were matched by level and look.

**Measured: every committed collect-placement page-request fixture**, OFF vs ON in node at the head code, at its own budget and passes (`census/`). Of 22:

| capture (key) | OFF | ON |
|---|---|---|
| L1 32:12 (whole-game walk; not a sweep leg) | refused `4af59f364225` | **solved** `c24241860cb7`, 2153 t, 0 hits |
| `level_40__r4c4 <- in_L41_0_160 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144` (leg855, `hammer-l41-puncher-ladder`) | refused `28f07ce9897a` (EXHAUSTED on `puncher@816,128`, 19 units) | **solved** `1fd3b343fbb5`, 1616 t, model 0/0, fresh 0 hits (idles 25–200 refuse, 400 solves) |
| rm11 P1 38:6, L71 chest (`hammer-step189-lavarunner`) | refused `e410e113fd01` (kill count) | first cut: refused on a deadline instead (waits 25 and 50). **Head: byte-identical to OFF** (the narrowing) |
| the other 19 (incl. `level_40__r4c4 <- in_L42_240_336 ~> … Totem Part 64,144` leg857, both L40 Boss Key 2 legs 873/874, `l40bk2-witness`, `cpair`, `bx-371`, `376-bomb`, `rockgone`, `spin-witness`, `kill880`, `l67bk4`, `hit-plan-retry`, `press-kill-start-wait`, the latched-hold A1 32:12) | — | **byte-identical** (answer and passes) |

- `l40bk2-witness` leg368 and `latched-hold-move` A1 32:12 are captures of old-list legs.
- leg853 and leg860 refuse OFF on a crusher-fork deadline. ON they are identical, with the deferral never fired: their budget goes elsewhere.
- **So the change moves one current seed-1 sweep leg by key**: `level_40__r4c4 <- in_L41_0_160 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144`, refused → solved hitless.
  - The same key is solved by KILL_HIT_BODY (OFF), which hunts the puncher.
  - The two switches reach it differently, and both stay OFF.
- The other 74 apitem legs have no committed capture at this base. They can move only where their contact walk EXHAUSTS or enters rung 6. A sweep run under the env would give the number; I did not run one (no page walk was asked).

## 8. What the brief got wrong (measured)

- **"Find whether the refusal is (a) budget":** the deadline is a symptom.
  - With no limit the request still refuses, so the deadline names the budget but not the cause.
  - The budget goes to rung 6's forced-hit proof, which proves nothing here: 2561 units with it, EXHAUSTED at 1094 without it.
- **"`seam.time` 80483 → 81722":**
  - The solving request I could run is the committed `latched-hold-move/A1-32-12` fixture, at `seam.time` **80613**. Its capture note names re-measure-8's A1; re-measure-14's `counts-rm13L1-32-12-D.txt` gives the same answer, `a404ddf42e41`.
  - The re-measure-13 capture itself is not in the history repo at 7d98b1d, so 80483 is not verified here.
  - Either way, the decisive field is `seam.time` alone.
- **"a different arrival":** right, but narrower than "staging" suggests. Position, items, enemies' records and prefix are identical. Only the clock (and the seed and a few other-level flags, which do not matter) differ.
- **"which ALL+ switch makes 32:11 solve":** no single one does; it takes PKRB with PKSB or RSB (§4).

## 9. Residue and hand-overs

- **No page play or game witness.** The ON plan is model-hitless and replays hitless on a fresh model run. It was not played on the wasm page (no walk was asked). The planner's re-measure would show it.
- **The schedule's first wait (25)** sits in the middle of the measured solving band (15–45) of this one arrival. leg855 needed 400. A failed wait costs about 950 units on 32:12, so at 2560 only the first wait fits there. A request whose band starts later spends the budget on the short waits first.
- **The fallback re-ask doubles the work** where every wait fails and the leg needed rung 6. No committed capture shows that case (no `fallbacks` > 0 in the census), but the sweep's 74 unmeasured apitem legs could.
- The scratch probes and census tools are in `seedling-hammer-l40-totem-evidence/tools/` (measurement only; they read re-measure-14's request files from a scratch path).
- No fidelity hand-over: no model or danger gap was found.
