# Cloud report: `seedling-hammer-p2-arrival-wait-measure`

**P2 (`ARRIVAL_PHASE_WAIT`) measured against the page (PAGE), DIR (`DECLINE_IDLE_REASK`, emulated) and P1.**
Planner: `seedling-hammer-phase-planning-29`. ⚖ the maintainer 2026-12-15 (answer record 35d7ac2a): *"P1 now, P2 measured
later (Recommended)"*. READ-ONLY slice: no solver, model, rules or test change. The P2 prototype is a throwaway wrapper
around `solveAnytime`, committed as evidence with every raw row in
`CC/docs/cloud-reports/seedling-hammer-p2-arrival-wait-measure-evidence/`.

Every claim is marked **[M]** (measured here) or **[I]** (inferred).

## 1. SHAs

| | |
|---|---|
| Start (base) | `origin/main` `55a0e5a9c2162ee8715dab58ce43bf82310b4975` (contains `55a0e5a9c2`, and P1 `6fd332e8`) |
| Branch | `claude/seedling-p2-arrival-wait-mmy2qd` (the harness's branch; the brief's `seedling-hammer-p2-arrival-wait-measure` was created locally at the base, never pushed, and deleted) |
| Head | this report's commit, the last on the branch. Evidence commits: `d348a570` (step 1), `a30776af` (step 2), `dbf0f52c` (step 3), `c51f5563` (steps 4–5) |
| Acceptance md5 at the base | `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null \| md5sum` → `391322d681b7aa0229d94b3f6906d024` **[M]** (the expected value; the branch adds only `CC/docs` files) |

## 2. The answer

- **At the page's caps, P2 clears nothing. That covers every L63 phase, every L40 moment and every captured request. [M]**
  - Its trigger is "the full pass refuses *combat ladder EXHAUSTED* on a hazard with a period". With P1 OFF it never
    fires: wherever a SpinningAxe is the cause, the widest pass is cut by the work budget before it can refuse.
  - At L63 the dashless pass eats the 640 ask and the 2560 retry, and the full pass gets 1 unit. On the captured L101
    and L103 axe legs the full pass is skipped (no sword) and the dashless pass is cut at `axe-dodge`.
  - With P1 ON, P2 fires at L63 k = 39–51, but the full pass's own refusal has already spent the retry. P2 gets 0
    tries.
- **Uncapped, P2 clears what DIR cannot [M]:**
  - L63 S1 37:8 at k = 39–51 (13 phases), each hitless. Each composed plan (waits, then the solved plan) replays as ONE
    plan, L63 → L65, with the rows equal to the plan's own.
  - One captured request: `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`, wait 12, 622 t, 0 hits.
  - DIR cannot clear these. Its rule 1 skips a budget-cut ending (at the page caps that is what these phases end in), and
    its cap leaves no offset at k ≥ 32.
  - Cost: **+288 to +24,153 work units** at stride 1, and **2–238 s** of node wall on top of a 65–75 s base solve.
    At k = 39 the whole ask took **311 s, over the page's 300 s `SOLVE_BACKSTOP_MS`**. With stride = period/6 (12 at
    rate 5) the cost is +288 to +1,969 units.
- **Does it ever make a room worse? Not measured anywhere [M]:**
  - The 93 solving captured requests give byte-identical answers, because P2 never reads them.
  - Every P2 plan is hitless, and every replay bills 0 hits and 0 deaths.
  - What it adds is 1–13 waiting ticks that are part of a model-validated plan (§7). Its extra solve time passes while
    the room is held.
- **Recommendation, in one line: PARK P2.** At the shipped budgets it cannot run. Where it would run (uncapped), P1 plus
  DIR's plan-tick case covers the L63 band at page cost. No page route I could find reaches the phases only P2 clears
  (§4.2).

## 3. Step 1: the proofs (all match; nothing is `blocked`) [M]

Probe: `p2lib.mjs` + `cell.mjs` (one process per cell), `prove-live.mjs`. Rows: `step1-proofs.jsonl` / `.txt`,
`step1-live-digests.txt`.

| Proof | Recorded | Here at 55a0e5a9c2 |
|---|---|---|
| S1 37:8, page caps, k = 0 | 497 t 0h, retry 2337 u, `948269aa1764`; 640 cut `2e192645c34b` | same, same, same |
| k = 18 | 690 ✓ `f915f76b89dd` (dashless on the 640 ask) | 690 t 0h, 643 u, `f915f76b89dd` |
| k = 42, 48, 54, 66 | ✗ `2e192645c34b` (dashless cut 2561–2563, full 1) | ✗ `2e192645c34b`, dashless 2561–2563 ✗/budget, full 1 |
| L40 C5 (ask 50) | refused HAMMER_PHASE_RUNG, work 204 | refused, HAMMER_PHASE_RUNG text, work 204 (dashless 102 + full 102) |
| L40 B0 (ask 51 → 52) | 642, then 2561, bomb-hold refusal | 641 + 1 cut, then dashless 919 ✗ (uncut) + full 1642 ✗/budget = 2561, bomb-hold text |
| DIR C5 at +32 | 625 t, 0 hits | 625 t 0h (C37: dashless 220 ✗, full 343 ✓) |
| DIR B0 at +24 | 1889 t, 0 hits | 1889 t 0h (B24: retry, dashless 961 ✓ + full 1047 ✓/window) |
| `live` digests | — | re-derived = captured for S1 37:8 k = 0, ask 50 (rebuilt as flag-7 cut + 5 idle) and ask 51 |
| Idle hit after flag 7 | tick 71 | C5 + 66 = flag + 71 (hit) |

No mismatch, so there was nothing to attribute to a main change. The solver files changed since 594a3e4a0d are P1
`6fd332e8` (OFF; byte-identical OFF by its own claim and by these rows) and the CRUSHERJAM merge `d7e96b69` (OFF).

## 4. L63: S1 37:8, every phase (`step2-l63-table.md`, `step2-l63-cells.jsonl.gz`) [M]

The scan is stride 1 everywhere: k = 0–103 for PAGE (P1 OFF and ON), k = 0–71 uncapped + P2, and k = 0–143 for the
widest pass alone. The brief's stride 2 is subsumed. Each cell is the request with k empty key sets appended and `live`
re-derived (`liveOf(replayTape(…))`). Standing still at (16,96) takes no hit or death within 200 ticks from any k.

### 4.1 The table, condensed (the full 72-row table is in the evidence)

`u` = work units. "cut" = the kept answer is a budget cut (a deadline). "U" and "P" are DIR's two cases (see the
bullets below the table).

| k | PAGE (P1 OFF) | DIR U (k unheld) | DIR P (k were plan ticks) | P2 @ page caps | uncapped, one ask | P2 uncapped (wait, +u, s) | PAGE P1 ON | DIR P1 ON (U / P) | P2 @ page, P1 ON |
|---|---|---|---|---|---|---|---|---|---|
| 0–13 | 497 t 0h (1971–2337 u) | — | — | = PAGE (gate: solved) | 497 t 0h | = | 497 t 0h | — | = |
| **14–16** | ✗ refused (dashless 1675–2140 ✗ uncut; full cut) | **+8 → 690 t 0h** | +8 → 690 t 0h | ✗ (gate: widest pass cut) | 516 t 0h (4804–5230 u) | = (gate: solved) | ✗ **cut** (full 2563 ✗/budget) | not asked (rule 1) | ✗ |
| 17–38 | 690 t 0h (643 u) | — | — | = | 497–690 t 0h | = | 690 t 0h | — | = |
| **39–51** | ✗ cut (dashless 2563, full 1) | not asked (rule 1); cap 39−k < 8 | not asked (rule 1) | ✗ (gate: widest pass cut) | ✗ ladder EXHAUSTED on `spinningaxe@128,80` (4971–5461 u) | **k + wait = 52 always: 39 → 13, +24,153 u, 238 s; 46 → 6, +9,172 u, 78 s; 51 → 1, +288 u, 2 s**; 510…498 t, 0h, replay ✓ | ✗ refused (full 1681–2352 ✗ uncut, dashless the rest) | U: +8 cap / P: **+8 or +16 → 497 t 0h** | ✗ (P2 fires, 0 tries: budget spent) |
| **52–67** | ✗ cut | not asked (rule 1) | not asked (rule 1) | ✗ | 497 t 0h (2916–3580 u) | = | **497 t 0h** (P1: full 288 first) | — | = |
| 68–71 | 497 t 0h | — | — | = | 497 t 0h | = | 497 t 0h | — | = |

- **DIR is the planner's 2026-12-15 definition** (§10). Its cap is 39 − e, where e counts ticks since the later of
  the boot and the last plan tick.
  - **Case U, the main column:** the k ticks were unheld room time since the boot, so e = k. No offset is allowed at
    k ≥ 32.
  - **Case P:** the k ticks were a plan's own ticks, ending at the ask, so e = 0 and offsets up to +32 are allowed.
  - In both cases the 13 phases at 39–51 and the 16 at 52–67 end in a budget cut with P1 OFF, so rule 1 never asks
    there.
  - **Counterfactual DIR-loose** (rule 1 widened to a cut ending; not the definition): U is capped at 39–67, and P
    ships at 39–67 by +8 … +32 → 497 t 0h.
  - With P1 ON, 39–51 end in the full pass's uncut EXHAUSTED refusal, so DIR P ships there (+8 or +16).
- **P1 makes k = 14–16 WORSE for DIR [M].** OFF, the kept answer is the dashless pass's uncut refusal, which DIR
  re-asks and ships +8 → 690 t. ON, the reversed retry spends 2563 on the full pass's cut, so the kept answer is a
  deadline. Rule 1 then never asks.
- **P2 at stride 1 vs other strides** (from the widest-pass-only rows; k = 39 and 42 at stride 12 also run as real P2
  asks, `step5-timing.jsonl`):

  | stride | waits used over k = 39–51 | P2's extra units |
  |---|---|---|
  | 1 | 13 … 1 (reaches phase 52 exactly) | 24,153 … 288 |
  | 6 (period/12) | 18, 12, 6 | 3,962 … 288 |
  | **12 (period/6)** | 24 at k = 39, else 12 | **1,969 at k = 39, else 288** (measured: k = 42 → wait 12, 288 u, 1.6 s; k = 39 → wait 24, 1,969 u, 16 s) |
  | ≥ 18 | the stride itself | 288 (the first try solves), but the waits are 18–36 ticks |

  A refused try costs 1,200–2,400 units, a solving one 288, so the stride is a cost-versus-wait trade. Every one of
  those numbers is far above what the page has left after its own passes.

### 4.2 Can a real page run reach k = 39–67 at L63? No route shown [I]

- The axe's phase is set by ticks spent in the visit (`axeVisitClock`; L63 report §4.3), so what matters is the ticks
  the room runs at the boot before the ask.
- **JS page.** No arrival hold. The ask lands 1–6 ticks after the boot (the L40 report's latency), at k ≤ ~6, where
  PAGE solves (k = 0–13 all solve).
- **wasm page.** It holds an arrival (`wasmPlayback.arrivalHoldBlocker`, `wasmPlayback.js:930`), so k ≈ 0. S1's L63
  request is a fresh arrival (perTick 0); its leg-37 list holds no earlier L63 goal, so this route has no L63
  continuation.
- **The walker's decline-retry** (`jsRuntimeWalker.js:482-492`) walks between asks: the phase moves, but the player
  does not stand at the boot, so the state differs.
- **DIR itself.** From an arrival at k ≤ 6 its offsets reach k + 32 ≤ 38, and the PAGE ask at k ≤ 13 never refuses
  anyway.
- **What remains:** a page paused by a person at the boot (the walker drives nothing while paused,
  `jsRuntimeWalker.js:463`, and the room steps idle), or an unmodelled delay. I could not show a bot-driven route to
  k ≥ 14 at the boot.
- **The browser's own failing request** (the L63 report's inference, k ≈ 3–4 with WBA OFF) solves at the defaults.

## 5. L40 (`step3-l40-summary.txt`, `step3-l40-cells.jsonl.gz`)

**At the recorded moments, P2 does not fire [M]:**
- ask 50 (C5) — gate *widest pass refusal is not ladder EXHAUSTED* (HAMMER_PHASE_RUNG);
- ask 51 (B0) — gate *widest pass cut (deadline)*, in the 640 ask and the 2560 retry alike.

Because the planner asked what P2 adds over DIR's new cap, I also ran the other moments: C k = 0–48 and B k = 0–61, at
page caps, with C also uncapped. **The brief's P2 fires on none of them [M]:**
- Every C refusal is either HAMMER_PHASE_RUNG / no-cell, or (C34, 35, 40–46) **ladder EXHAUSTED on a Spinner's
  hammer** (`spinner:spinner@192,144 (a live Spinner's HAMMER …)`). That names a body, not a `hazard:` with a period.
- At B the widest pass is always budget-cut. B21, 23 and 43–61 are also EXHAUSTED on `spinner@192,128`, but the cut
  comes first.

**DIR under the new definition [M]:**
- C ships at **15** moments: 4, 5, 7, 8, 12, 13, 15, 16, 20, 21, 23, 24, 28, 29 and 31. That matches the planner's
  "15 of 36". The other C declines are hit-only plans, or capped (34, 35, 40–48: +8 > 39 − k).
- B ships at **20** moments: 0–16, 21, 23 and 25. B43–61 are capped.

**A labelled VARIANT, not the brief's P2 (`P2_PROBE_SPINNER=1`, `step3-l40-p2spinner-variant.jsonl`) [M].**
- The variant reads a Spinner's hammer as the periodic hazard, with period `SPINNER.hammerPeriod` = 45 (the class's own
  `Game.timePerFrame`). The Spinner's body is a billiard ball, so the room itself is not periodic.
- **Uncapped** it clears 7 C moments DIR cannot (all hitless, replayed as one plan):

  | C moment | wait | plan | extra units | extra time |
  |---|---|---|---|---|
  | 34 | 2 | 628 t | +567 | 31 s |
  | 35 | 1 | 627 t | +343 | 18 s |
  | 40 | 10 | 823 t | +3,315 | 143 s |
  | 41 | 9 | 822 t | +3,033 | 127 s |
  | 42 | 8 | 821 t | +2,751 | 79 s |
  | 45 | 5 | 818 t | +1,905 | 54 s |
  | 46 | 4 | 817 t | +1,623 | 47 s |

  C43 and C44 name a different body, so the variant does not fire there.
- **At page caps it clears none.** C's 640 ask ends uncut at 415–444 units, so there is no held retry. The variant's
  one try is cut with ~200 units left.

**Side finding (not P2) [M].**
- B21, 23, 43, 47, 51, 55 and 61 all solve hitless **uncapped**: 1747–1775 t, the full pass needing 2211–2612 units.
  Those B declines are a work cap, not a phase.
- **P1 ON clears B21, B43 and B51** (1747 t 0h; the full pass first, at 2247–2318 units). It does not clear B55 (the
  full pass needs 2612 > 2560). See `step3-l40b-p1.jsonl`; this is input for P1's review.

## 6. How often it would matter: the captured requests (`step4-*`) [M]

`enumerate.mjs` walks every `.json`, `.json.gz`, `.jsonl` and `.jsonl.gz` under `frontend/modules/seedlingDemo/fixtures/`
and finds requests by shape (`staging` + `perTick` + `solverGoal`). It de-duplicates by
(staging, perTick, goal, live digest, equips, persistence, capabilities): **112 distinct** requests. That is one more
than the P1 scan's 111, probably a difference in identity (§9).

Each request is asked fresh (640, then the held retry; the captured budget and passes are dropped). Room records come
from `source.records` (92), sibling `records` over the committed atlas (13), sibling `levels` or the committed atlas
(7). **All 112 were run.**

| | count |
|---|---|
| (a) refuse under PAGE | **19**; 5 of them are shadow divergences (`contact-witness/308`, `309`, `589`; `lapsecost-evidence/d2/leg-773` ×2) that this probe cannot measure (the replay of the capture does not reproduce its `live`), so **14 measurable** |
| (b) of the 14, name a hazard with a period (a SpinningAxe) | **2**: `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96` (`spinningaxe@80,224`, rate −5, period 72) and `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` (`spinningaxe@112,144`, rate 5, period 72) |
| …and name a phase hazard with NO derivable period (not P2's) | 3: `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` (`beamtower@208,248`, two fixture copies) and re-measure-14 A5 39:4 `wasm-exit-72` (`lavachain@128,160`) |
| (c) P2 at page caps clears | **0** (both axe legs: the dashless pass is cut at `axe-dodge` and the full pass is skipped, no sword) |
| (c) P2 uncapped clears | **1**: L103 axe, wait 12, 622 t 0h, +15,026 u (12 tries), 72 s; replay 0 hits. On L101 it fired and **cleared nothing** after all 71 phases (+58,225 u, 107 s): that refusal does not depend on phase |
| (c) DIR clears | **1**: S1 37:10 (`wasm-continue-location-40`, the L40 totem continuation), +8, hitless. That request is not a periodic-hazard case. DIR is eligible on 7 of the 14 and asks every allowed offset on the rest without a hitless plan |

**DIR at the fixture level** (the planner's rules 1 and 4) [M + I]:
- Each captured request is one refused ask with one schedule.
- The cap's e is taken as the trailing no-input ticks in the captured perTick. The tape cannot tell an idle plan tick
  from an unheld one, so this is the stricter reading [I].

**"P2 never reads a request that solves", confirmed on all 93, not just 5 [M]:** every solving request returns the same
answer hash with P2 ON and OFF. The P2 gate reports `solved` before anything else runs.

## 7. Safety: does P2 ever leave a lethal room unheld?

**Two kinds of time [M], for every case P2 clears:**

| case | waiting ticks inside the validated plan | unheld ticks before the ask (k) | k + wait at the first moving input | extra solve vs PAGE |
|---|---|---|---|---|
| L63 k = 39–51, stride 1 | 13 … 1 | 39–51 | 52 | +288 … +24,153 u; 2 … 238 s |
| L63 k = 39 / 42, stride 12 | 24 / 12 | 39 / 42 | 63 / 54 | +1,969 / +288 u; 16 / 1.6 s |
| L103 axe leg (captured, perTick 0) | 12 | 0 | 12 | +15,026 u; 72 s |
| (variant) L40 C34–46 | 1 … 10 | 34–46 after the last plan tick | 36–50 | +343 … +3,315 u; 18 … 143 s |

**The waiting ticks [M].**
- They are plan ticks: empty key sets the model plays tick by tick, then validates. The idle hit check stops the
  schedule at a hit, death or level change, and the replay bills them as one plan (0 hits, 0 deaths in every case).
- They are not unheld time: the page plays them as the plan's first ticks.
- The W77 lesson is about room time nobody validated: 40 or more unheld ticks before the first input at L54 (128,448).
  P2's waits are validated, so a lethal wait would show as a model hit and be refused. The residual risk is model
  infidelity over a long idle [I].
- P2 also makes the total time since the last real input longer: up to 52 at L63, 50 in the C variant. A rule that
  counts plan idle ticks toward W77 would refuse those plans.

**The extra solve time [M, from code].** The JS page **holds the room while the worker solves**:
- `jsRuntimeCore.js:1138-1143`: *"a solve is in flight: the room is HELD (the run does not step …)"*, set by
  `jsRuntimeWalker.js:496-499` (`solverHolding = true` while `keysFor` answers `solving`).
- `jsRuntimeSolver.js:1985-1990`: the answer is refused as stale if the session ticked.

So P2's extra seconds are **not room time** on the JS page. The page does NOT hold the room between the arrival and the
ask (the 1–6-tick latency above). P2 does not change that: it acts only after the ask.

**Which rooms the extra solve time could hurt [M + I]:**
- In game state, none: the room is held on the JS page, and on the wasm page too (it holds arrivals and solves).
- On the wall clock, the backstop. `SOLVE_BACKSTOP_MS` = 300 s (`jsRuntimeSolver.js:246`) fails the goal by name. The
  uncapped L63 k = 39 ask took **311 s** here, so an uncapped P2 would turn some refusals into backstop failures.
- At page caps P2 cannot spend that, because it never fires.
- L54 (128,448), the W77 room, solves under PAGE, so P2 never reads it [I: by the gate; the W77 room itself was not
  re-run here].

## 8. Recommendation: **park P2**

**Why [M]:**
1. At the shipped budgets (640 → 2560) P2's trigger never fires (P1 OFF), or fires with 0 units left (P1 ON).
   Measured over 72 L63 phases, 111 L40 moments and 112 captured requests.
2. To clear anything it needs work the page does not give it: +288 u at the cheapest, up to 24k u at stride 1, and in
   one case over the 300 s backstop.
3. What it clears uncapped is already covered at page cost:
   - L63 k = 52–67 by P1, and k = 39–51 by P1 + DIR when those ticks were plan ticks.
   - The unheld-arrival case at k = 39–51 has no page route I could show (§4.2).
4. One captured leg (L103 axe) is the only real request P2 alone clears, and only uncapped. L101's similar axe
   refusal is phase-blind (71 phases, nothing).

**If it is ever built, the narrower form the numbers support** (not recommended now):
- A switch `SEEDLING_ARRIVAL_PHASE_WAIT=1`, default OFF.
- It is read only on a refusal whose widest pass that RAN refused EXHAUSTED, **uncut**, naming a SpinningAxe. The
  period is `axePeriod(rate)`.
- The stride is period/6. It is a search bound, like `HIT_AVOID_MAX_DELAY`; its provenance is §4.1, the cheapest
  stride that is one try on 12 of the 13 L63 phases.
- It runs only the widest pass, on what is left of the SAME ask's budget, hitless plans only. Its row carries `cut`,
  never `limit`, so it never triggers a held retry (as `hitAvoidPass` does).
- **Legs it could move, by key:**
  - `level_63__r6c9 -> level_65__r0c8` (only at an unheld k ≥ 39);
  - `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`.
  - Both only with a budget the page does not have, so the build would be inert until the budget question is ruled on.
- **Rows that would pin it:**
  - L63 S1 37:8 + 42 idle, uncapped: ON, wait 12 → 509 t 0h, +288 u; OFF, refused EXHAUSTED `ddccaee87eef` (the same hash the L63 report recorded).
  - The same at page caps: ON = OFF, byte-identical (the gate reports the widest pass cut).
  - The L103 axe request, uncapped: ON at stride 12 should ship wait 12, 622 t 0h. That is inferred from the stride-1
    row, where k = 12 was the first hitless try.
  - The L101 axe request, uncapped: ON refuses after the period (the no-gain row).
  - Any solving request: ON = OFF.
- **With DIR also ON.**
  - P2 acts first: it is inside the solve. DIR acts after the page's answer.
  - They can stack past the 40-tick cap. P2's waits are plan ticks, so under DIR's rule 2 ("since the last plan
    tick") they reset e, and a DIR offset after a P2 decline counts from the ask, not from the boot.
  - Concretely, at L63 an arrival at k = 30 could see DIR +8 (e = 38) and then a P2 plan whose 14 idle ticks put the
    first moving input at 52 since the boot [I].
  - **A build should count P2's idle plan ticks as "no input" in DIR's cap**: "maze rules stricter".

**What a planner may want instead [I]:** the L63 band 39–51 and the L40 B band are a work-budget question, and P1 already
addresses it (§4.1, §5: P1 clears L63 52–67 and L40 B21/43/51). P1's 14–16 regression against DIR (§4.1) is the more
urgent finding for P1's review.

## 9. What the brief got wrong (measured)

1. **"k = 42, 48 are a search gap; 54–66 a work cap"** (the L63 report's 6-tick grid). At stride 1:
   - the refusing phases at page caps are **14–16 and 39–67**;
   - uncapped they are **39–51** (`spinningaxe@128,80`);
   - k = 14–16 (missed by the grid) refuse at page caps but solve uncapped (516 t).
2. **"P2 would clear k = 42/48 by waiting for a solvable phase."** True only uncapped. At page caps the refusal is a
   budget cut in the dashless pass, never the full pass's EXHAUSTED, so P2's trigger does not fire.
3. **"Their refusals are mostly not ladder EXHAUSTED"** (L40). Many are: C34, 35, 40–46 and B21, 23, 43–61. But they
   name a **Spinner's hammer** (a body), not a hazard with a period. B's late declines are a work cap: they solve
   uncapped and three solve under P1.
4. **P2 is not new mechanism.** The solver already waits at a goal's start:
   - `GOAL_START_WAIT` (ON since 2026-11-25; clear-tag goals only; fixed waits 50 … 800);
   - `APITEM_START_WAIT` (OFF);
   - and it composes delayed plans in `hitAvoidPass` (`delayedPlan`, ≤ 16; hit plans only).

   P2 is that wait for a reach-exit goal with a period-derived schedule. The prototype reuses `delayedPlan`.
5. **"On main the JS page does NOT hold an arrived room."** It holds none at the arrival. But it HOLDS the room for every
   solve in flight (§7), so "room time that passes while the solver is still thinking" is zero on the JS page.
6. **"The P1 as-built scan found 111 distinct requests."** By shape and identity I find 112. The difference is
   unresolved, probably in what counts as an identity.
7. **"P2 at the page's caps" as a column** equals PAGE in every L63 row, by P2's own trigger.

## 10. Residue and hand-overs

**Planner follow-up (received in this session).** The DIR definition changed to the 4-departure form:
1. A room refusal = the kept answer is a refusal with no deadline.
2. The cap runs from the later of the boot and the last plan tick.
3. An idle hit is foreseen.
4. At most two schedules per goal.

Every DIR cell in this report uses it. **No cell was scored with the old definition** (the DIR columns were computed
after the message). Step 1's two DIR rows survive it (C5 +32 within the cap 34; B0 +24 within 39).

**Not reached.** A reply to the planner from this cloud session was refused: messaging a session on the owner's computer
needs a trust grant I did not request. This report is the reply.

**For hammer (solver).**
- The P2 prototype is `p2lib.mjs`'s `solveOnce`, a wrapper. It reads `widestPass`, `delayedPlan` and `planTakesHit`.
- The spinner variant is behind `P2_PROBE_SPINNER=1`, in the probe only.

**For js (page / P1).**
- P1 ON turns L63 k = 14–16 from a DIR-shippable refusal into a budget-cut failure (§4.1).
- P1 clears L40 B21/43/51 but not B55 (§5).

**For fidelity.** The 5 captured requests whose replay does not reproduce `live` (§6) were not measured:
- `contact-witness/308.json`, `309.json`, `589.json`;
- `lapsecost-evidence/d2/leg-773-requests.jsonl.gz` requests 0 and 1.

They may need their own switch stamps or records.

**Not done, by the boundaries.** No browser, no whole-game walk, no CI dispatch, no `standing-values --write`, no
`pytest`, no vitest. No solver, model, rules or test file was changed.

**Scratch.**
- The decoded L40 inputs stayed in the session scratchpad (not committed).
- Cell output is under the gitignored `.cache/p2/`.
- The local branch `seedling-hammer-p2-arrival-wait-measure` (created at the base, never pushed) was deleted.
