# Seedling hammer-phase: idle re-ask replays (`seedling-hammer-reask-replay-measure`)

A cloud slice that only measured. It changed no solver, model, rules, test or fixture file, and it switched nothing on.
The planner is `seedling-hammer-phase-planning-30`. ⚖ the maintainer 2026-12-15 (answer record f1f98c86): *"Replay the
totem in CI at about 20 different arrival times, and replay the recorded refusals with the idle re-ask, with the other
parked retry setting (P1), with both and with neither. … Nothing is switched on."*

Every number here comes from the page's own solver (`createRuntimeSolver`), run in node with the real `solveAnytime` on
each request's own budget and passes, as `declineIdleReask.train.test.js` drives it. No ask was scripted. Each claim is
marked **[M]** (measured here) or **[I]** (inferred).

## 1. The answer

**(a) L40 Totem Part 64,144, with the room hold and the idle re-ask ON**, at 20 arrival clocks × 5 and 6 idle ticks
after flag 7 (40 cases; 38 of them constructed, see §4):

| | first stay | after one forced re-arrival | not within those two |
|---|---|---|---|
| **re-ask ON** | **39 / 40** | **1 / 40** | **0 / 40** |
| re-ask OFF (for comparison) | 29 / 40 | 6 / 40 | 5 / 40 |

- Per clock: with the re-ask ON, 19 of the 20 clocks get the totem on the first stay at both idle counts. The other is
  R1's own clock (86420): there the first stay works at 5 idle ticks, and at 6 the game needs the one re-arrival. That
  re-arrival then solves at its first ask. **[M]**
- Hits: 37 of the 40 shipped plans are hitless. Three carry 1 model hit: 86424 at 5 and at 6 idle, and 86451 at 6. All
  three are the first ask's own plan, which the page ships today with or without the switch. Every re-ask plan was
  hitless, as the rule requires. **[M]**
- **Is the first stay dependable?** At this rate (39/40 cases, 19/20 clocks), mostly yes, but not always. **Is the first
  stay plus one re-arrival dependable?** It was in every case measured (40/40, 20/20 clocks). The limits of this
  measure are in §5 and §10. **[M]**

**(b) The recorded requests** (114: the 112 distinct fixture requests plus the totem fixture's two asks), each switch
against "neither". **[M]**

| | got better | got worse |
|---|---|---|
| **re-ask alone** | 4 stuck → solved, all hitless: L40 ask 51 (totem re-arrival, +24), the R1 totem continuation (+32), the l103 leg (+16), S1 L0/requests/10 (+8) | **nothing** |
| **P1 alone** | 2 stuck → solved: L1-32-12, L40 ask 51. 5 shorter: leg398 −23 t, L101-flag0 −428 t, L71 exit (rm11-p1-39-1) −293 t, S1 L0/6 −423 t, S1 L0/8 −34 t | 2 solved → stuck: leg873, the L71 chest (rm11-p1-38-6). 1 hits added: A1-32-12 (0 → 2). 1 longer: leg874 +219 t |
| **both** | everything either switch gains on this set: 5 stuck → solved and the same 5 shorter | exactly P1's four losses |

- **The interaction on the 114:** "both" loses nothing that either switch gains alone and gains nothing new. It keeps
  every one of P1's losses. On L40 ask 51 it takes P1's answer (1747 t at the first ask, 3203 work units) instead of the
  re-ask's (1889 t at +24, 12 259 units). **[M]**
- **At L63's exit it is different.** With idle ticks in front of the ask, P1 cancels the re-ask at k = 14–16: the re-ask
  alone solves there, both switches together do not. At k = 42 and 48 the reverse happens, but only under the reading
  of the cap that counts the idle ticks as plan ticks (§7). **[M]**

**The one thing to know first:** the clock decides this totem, and it repeats every 45 ticks, because the five L40
spinners swing their hammers at `(Game.time % 45)/45 · 2π`. So the 20 clocks cover the whole cycle, not a sample of a
drift. **[M]**

## 2. Trees

| | |
|---|---|
| Start (= base, `origin/main`, contains `99aa0641ba`) | `99aa0641ba31bb32fa3241809a2ba0c28c3b5943` |
| Branch | `claude/seedling-idle-reask-replay-u64wv4`: the harness's branch, where every commit was pushed. The brief's `seedling-hammer-reask-replay-measure` was created locally and is not pushed. |
| Head | this report's commit (the last one on the branch) |
| Acceptance md5 at the base | `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null \| md5sum` = **`391322d681b7aa0229d94b3f6906d024`** (the expected value) |

Nothing outside `CC/docs/cloud-reports/` changed, so the acceptance output at the head is the base's. **[I]**

The evidence is in `CC/docs/cloud-reports/seedling-hammer-reask-replay-measure-evidence/`:
- scripts: `lib.mjs` (the rig), `a1-gate.mjs`, `a3-run.mjs`, `enumerate.mjs`, `b-scan.mjs`, `b-run.mjs`, and the
  summaries `a3-summary.py`, `b-summary.py`, `l63-summary.py`;
- `a2-clocks.json`, committed before any A3 run (commit `95cba7dc`);
- `results/*.jsonl`, one line per case, plus the summaries `a3-summary.md`, `b-summary.md`, `l63-summary.md` and the set
  `b-set.json`.

Seconds were measured with four processes on four cores, so they compare only with each other. Work units are exact.

## 3. The gate (A1), and why the clock matters

**The rig.** `lib.pageRig` is `declineIdleReaskRig.totemRig` with the final goal made a parameter, because the arrival
ask's goal is a clear-tag event, not the totem placement. On R1's continuation with the re-ask ON, it gives the
shipped `totemRig` result exactly: every ask's tick, budget, work, plan ticks and hits (`a1-gate rig-proof`,
`equal: true`). **[M]**

**The arrival ask was rebuilt, not read.** It is not in the fixture. Its page goal is the atlas event
`L40 flag 7: wandlock@208,128 cleared` (`atlasEventGoal` → `{kind: 'clear-tag', tag: {40,7}, at: (208,128), obstacle:
'wandlock@208,128'}`).
- Its held-retry request's identity (`solveRequestIdentity`) is `0de513f8324ed3141f4075c6769c`, the recorded ask 49's
  digest from the L40 report's step 1. **[M]**
- It solves at 1449 t with 0 hits. Flag 7 falls at plan tick 1434. Its first 1434 keys and its equips `[[593,1],[843,0]]`
  equal R1's. **[M]**

| Case (all on the page's solver) | Measured | Brief / record | |
|---|---|---|---|
| R1 continuation, 5 idle, re-ask ON | 204 refused (corner); +8 208, +16 208, +24 204 refused; **+32 625 t, 0 h, work 563** | the same | MATCH |
| R2 continuation, 6 idle, re-ask ON (R1 + the three staging changes) | 204; +8, +16, +24 refused at **208 each**; **+32 479 t, 0 h, work 407** | the same | MATCH |
| R1 re-arrival (fixture staging), re-ask ON | 640 cut **642**, 2560 refused **2561** (bomb-hold); +8 and +16 the same (642 + 2561 each); **+24 1889 t, 0 h, work 642 + 2008** | the same | MATCH |
| Arrival ask at R1 / R2 staging | 640 cut 642, then 2560 **1449 t, 0 h, work 2066**; flag 7 at 1434 | 1449 t, flag 7 at 1434 | MATCH |
| R1's re-arrival staging, derived from R1's continuation run (re-ask OFF) | `seam.time` 87880, `rng.seed` 285449257, persistence + `{40,7}`: **byte-equal** to the fixture's re-arrival staging | 86420 → 87880, 570898514 → 285449257 | MATCH |

The gate passed, so (a) ran.

**The re-arrival rule (from page code, checked on R1).** A forced re-arrival is `jsRuntimeCore.boot` →
`composeBootStaging` (`jsRuntimeCore.js:524`). From the room as it really ran, it takes:
- **the clock:** `carriedClockOf(session)` (`:1486`) = `savedClock(run)` (`:1477`) = the run's `gameTime`. That is the
  boot clock + the room's ticks + 21. The 21 is `BOOT_PRESWAP_FRAMES` (1) plus `LOAD_FADE_FRAMES` (20):
  86420 + 1439 + 21 = 87880. **[M]**
- **the rng:** `gameplayRng.state` (`:888`), which stepped once at the previous boot (`:895`): one `SeedlingRng.next()`
  past the seed that boot declared;
- **the clears:** the run's clears, banked (`bankClears`, `:789`) after the carried ones.

`lib.reArrivalStaging` applies exactly this. The re-ask's idle ticks are room ticks, so they move the clock too.

**The clock decides the cell.** Each of R2's changes was applied alone to R1, at 6 idle ticks, re-ask ON, all five asks
(`a1-gate v-*`). **[M]**

| Change applied alone to R1 | +0 … +24 | +32 |
|---|---|---|
| clock only (86460) | 204 / 208 / 208 / 208 | **479 t, 0 h (= R2)** |
| seed only | 204 / 208 / 208 / 208 | 794 t, **1 h** (= R1's staging at 6 idle) |
| persistence only | 204 / 208 / 208 / 208 | 794 t, **1 h** |

At 6 idle ticks the first four asks are the same in all three, so R2's other four asks do not separate the changes. The
+32 cell is the one that does, and only the clock moves it.

**Why: the spinner hammer.**
- The model swings each spinner's hammer line at `angle = (gameTime % SPINNER.hammerPeriod) / hammerPeriod · 2π`
  (`spinner.js:545-546`), with `hammerPeriod: 45` (`spinner.js:159`).
- Every live tick tests it against the player at the run's own clock (`levelRun.js:12699`, `stepSpinnerContactsNow` →
  `hammerHitsPlayer(sp, clockNow, …)`, `:12754`).
- The solver's rung for this refusal, `HAMMER_PHASE_RUNG`, has `horizon: SPINNER.hammerPeriod`
  (`solverBot.js:28778-28783`).
- L40 holds five spinners. Three of them, `spinner@192,128/144/160`, stand on the totem approach; the recorded refusal
  is *"kill (spinner@192,128) by press: every key set … lands the player box on a body's 7x7 rect or on the 13 px hammer
  line"*.

**It repeats with a period of 45.** R1's continuation with `seam.time` +45 and +90 equals R1 to the work unit on all
five asks, at 5 idle ticks. +45 at 6 idle equals R1's staging at 6 idle. +1 differs at both idle counts: at 5 idle,
208 / 212 / 208 / 297 / **+32 551 t**; at 6 idle, +32 624 t. **[M]**

Other clock readers do exist in the model: the shake jiggle (`finalBossRng.shakeJiggle`, period 4093), beam towers,
lava chains and lights. None of them changed a cell across +45 and +90. **[M]** for this window.

## 4. The clocks (A2)

Rule (`a2-clocks.json`, committed in `95cba7dc` before A3 ran): one hammer period starting at R1's clock,
**clock_j = 86420 + ⌊j · 45 / 20⌋, j = 0 … 19**. That gives 86420, 86422, 86424, 86426, 86429, 86431, 86433, 86435,
86438, 86440, 86442, 86444, 86447, 86449, 86451, 86453, 86456, 86458, **86460**, 86462.
- These are 20 distinct phases mod 45, at most 3 apart. 25 of the 45 phases were not run.
- Every clock uses R1's staging with only `seam.time` changed. At 86460 that is `v-clock`, which equals R2 on all five
  continuation asks.
- **Constructed:** 18 of the 20 clocks. Of the 40 (clock, idle) cases, only **(86420, 5) = R1** and **(86460, 6) = R2**
  are recorded games; the other **38 are constructed**. Every rate in §1 and §5 counts constructed cases.

## 5. The totem table (A3)

The steps for each case:
1. **Arrival ask** at tick 0, goal clear-tag {40,7}, re-ask ON. It solved at every one of the 20 clocks the same way:
   640 cut (642), then 2560 **1449 t, 0 h, work 2066**, flag 7 at 1434, equips `[[593,1],[843,0]]`, 39–55 s. **[M]**
   The arrival ask is blind to the clock here; the continuation is not.
2. **The continuation** at 5 or 6 idle ticks, re-ask ON.
3. If it fails, **one forced re-arrival**: staging by §3's rule, re-ask ON.

OFF is the continuation's own page sequence. When OFF fails, its re-arrival boots from the room after only the room's
own ticks, so it runs at a different clock from ON's re-arrival; it was run separately with the re-ask OFF.

Rows in **bold** are the recorded games; every other row is constructed. "t" = plan ticks, "h" = model hits, "+d" = the
idle offset that shipped.

| clock (phase) | idle | ON outcome | what shipped | ON work | ON s | OFF outcome |
|---|---|---|---|---|---|---|
| **86420 (20) R1** | **5** | **first stay** | **+32, 625 t, 0 h** | 1387 | 62.1 | not within one re-arrival |
| 86420 (20) | 6 | after one re-arrival | re-arrival +0, 1889 t, 0 h (clock 87913) | 3929 | 89.3 | not within one re-arrival |
| 86422 (22) | 5 / 6 | first stay | +0, 743 / 742 t, 0 h | 1024 | 26 | first stay |
| 86424 (24) | 5 / 6 | first stay | +0, 743 / 742 t, **1 h** | 494 | 10 | first stay |
| 86426 (26) | 5 / 6 | first stay | +0, 902 / 899 t, 0 h | 401 / 398 | 11 | first stay |
| 86429 (29) | 5 / 6 | first stay | +0, 848 / 847 t, 0 h | 499 | 11 | first stay |
| 86431 (31) | 5 / 6 | first stay | +0, 607 / 606 t, 0 h | 1061 | 18 | first stay |
| 86433 (33) | 5 / 6 | first stay | +0, 590 / 589 t, 0 h | 884 | 18 / 23 | first stay |
| 86435 (35) | 5 / 6 | first stay | +0, 618 / 617 t, 0 h | 427 / 391 | 12 | first stay |
| 86438 (38) | 5 | first stay | +0, 823 t, 0 h | 277 | 8 | first stay |
| 86438 (38) | 6 | first stay | **+16**, 636 t, 0 h | 915 | 26 | after one re-arrival |
| 86440 (40) | 5 / 6 | first stay | +0, 799 / 901 t, 0 h | 641 / 594 | 27 | first stay |
| 86442 (42) | 5 / 6 | first stay | **+32**, 543 / 542 t, 0 h | 1304 | 24 / 23 | after one re-arrival |
| 86444 (44) | 5 / 6 | first stay | +0, 616 / 615 t, 0 h | 424 | 11 | first stay |
| 86447 (2) | 5 / 6 | first stay | +0, 698 / 701 t, 0 h | 378 | 9 / 7 | first stay |
| 86449 (4) | 5 / 6 | first stay | +0, 672 / 671 t, 0 h | 420 | 12 | first stay |
| 86451 (6) | 5 | first stay | +0, 880 t, 0 h | 390 | 15 | first stay |
| 86451 (6) | 6 | first stay | +0, 797 t, **1 h** | 504 | 18 | first stay |
| 86453 (8) | 5 / 6 | first stay | +0, 575 / 574 t, 0 h | 357 | 11 | first stay |
| 86456 (11) | 5 / 6 | first stay | +0, 724 / 734 t, 0 h | 376 | 9 | first stay |
| 86458 (13) | 5 / 6 | first stay | **+32**, 480 / 479 t, 0 h | 1235 | 47 / 50 | after one re-arrival |
| 86460 (15) | 5 | first stay | **+32**, 480 t, 0 h | 1235 | 38 | after one re-arrival |
| **86460 (15) R2** | **6** | **first stay** | **+32, 479 t, 0 h** | 1235 | 41 | not within one re-arrival |
| 86462 (17) | 5 | first stay | **+24**, 518 t, 0 h | 982 | 23 | not within one re-arrival |
| 86462 (17) | 6 | first stay | **+32**, 772 t, 0 h | 1410 | 40 | not within one re-arrival |

Counts **[M]**:

| | ON: first stay | ON: after one re-arrival | ON: not within | OFF: first stay | OFF: after one | OFF: not within |
|---|---|---|---|---|---|---|
| 40 cases | **39** | **1** | **0** | 29 | 6 | 5 |
| 38 constructed cases | 37 | 1 | 0 | 29 | 6 | 3 |
| idle 5 (20 clocks) | 20 | 0 | 0 | 15 | 3 | 2 |
| idle 6 (20 clocks) | 19 | 1 | 0 | 14 | 3 | 3 |

- **Per clock.** The 5 and 6 cases of one clock share the arrival and differ by one idle tick, so they are not
  independent. With the re-ask ON, 19 of 20 clocks are "first stay" at both idle counts, and 1 (86420) is "first stay /
  after one re-arrival". With it OFF: 14 clocks are first stay at both, 2 are after a re-arrival at both, 2 are not
  within at both, and the other 2 split.
- **Re-asks made on the continuation (ON).** 0 in 29 cases, 2 in 1, 3 in 1, 4 in 9. A first stay cost at most 1410
  work units (86462 at 6 idle) and at most 62 s (86420 at 5 idle).
- **What the page does past one re-arrival** (no case reached it with ON; not run). The re-arrival's ask is a fresh ask,
  and the goal's one fallback is spent (`fallback`, `jsRuntimeSolver.js:1935-1936`: `fallbacks >= 1`).
  - A room refusal there opens the "fresh" re-ask schedule. If that ships nothing, it `decline`s
    (`jsRuntimeSolver.js:2125-2130`). The walker then walks with the reason in the status, and asks the solver again
    after `SOLVER_RETRY_AFTER_TICKS` = 90 walked ticks, a death or a crossing, at most `SOLVER_RETRY_MAX` = 3 times
    (`jsRuntimeWalker.js:482-492, 542-549`; `jsRuntimeSolver.js:111-112`). The totem is a location goal, not an event,
    so the walker does not fail it at once (`jsRuntimeWalker.js:535`).
  - A second budget cut fails the goal by name (`expiryFailure`, `jsRuntimeSolver.js:2118-2120`).

  **[I]** from the code.

## 6. The four arms (b)

**The set.** `b-scan.mjs` (the brief's `enumerate.mjs`, unchanged in logic) over every `.json`, `.json.gz`, `.jsonl`
and `.jsonl.gz` under `fixtures/` (1235 files) finds 121 requests, 112 distinct. Add the totem fixture's two asks, which
use `keys`, not `perTick`, so the scan cannot see them: **114**. **[M]**

**Room sources.** **[M]**

| Source | Requests |
|---|---|
| The request's own `source.records` | 92 |
| The file's own `records` or `levels` over the committed map (`seedling-map.json`), as those fixtures' tests read them (`hammerLatchedHoldMoveRows.js:40-43`) | 18 |
| The committed map alone | 2 |
| The seed-1 delivered set (`l25Sets`, the totem rig's) | 2 (the totem asks) |

**How each request runs.**
- The session is built from the request's staging and its `perTick` prefix. The trailing empty key sets are idle: the
  cap counts them. Everything before them is played as an earlier goal's plan through the solver, so the ask is a
  continuation, as on the page.
- The page's first ask is always 640, whatever budget the capture had.
- The rig's own goal is a placeholder. Every ask is answered for the captured `solverGoal` and `name`, which is why the
  failure texts say "placeholder".

**The arm rule** (`b-summary.py`'s docstring). An arm not run equals the arm it cannot differ from.
- **P1** ran on the 30 requests where neither's first attempt had its first pass cut by the budget and a held retry
  followed. Elsewhere `heldRetryPasses` returns the same list.
- **re-ask** ran on the 16 that neither left without a plan. The schedule opens only on a room refusal.
- **both** ran on the 13 where P1's answer was not a plan, or where the re-ask arm's schedule asked a re-ask whose
  first pass was budget-cut. Wherever P1 changed a retry's answer to a refusal, "both" was run from it, not copied.

| Request | neither | P1 | re-ask | both |
|---|---|---|---|---|
| L40 ask 51 (totem re-arrival, R1) | stuck: bomb-hold | **1747 t, 0 h** | **1889 t, 0 h (+24)**, 3 re-asks, 12 259 w, 209 s | 1747 t, 0 h (no re-ask) |
| L40 totem continuation (R1) | stuck → re-arrival | = neither | **625 t, 0 h (+32)** | 625 t (+32) |
| hammer-l103-axe/l103-leg | stuck: ladder exhausted | stuck | **606 t, 0 h (+16)** | 606 t (+16) |
| S1 L0/requests/10 (L40 continuation, wasm page) | stuck → re-arrival | = neither | **643 t, 0 h (+8)** | 643 t (+8) |
| apitem-start-wait/L1-32-12 | stuck: deadline | **2264 t, 0 h** | stuck (a budget cut: no schedule) | 2264 t |
| leg873 (l39→l40 bk2) | 4491 t, 0 h | **stuck: deadline** | = neither | stuck |
| rm11-p1-38-6 (L71 chest) | 1081 t, 0 h | **stuck: deadline** | = neither | stuck |
| latched-hold-move/A1-32-12 | 1889 t, 0 h | **1788 t, 2 h** | = neither | 1788 t, 2 h |
| leg874 (l43→l40 bk2) | 4308 t | **4527 t** (+219) | = neither | 4527 t |
| leg398, L101-flag0, rm11-p1-39-1 (L71 exit), S1 L0/6, S1 L0/8 | 718 / 709 / 808 / 2460 / 1449 t | **695 / 281 / 515 / 2037 / 1415 t**, all 0 h | = neither | = P1 |
| A5 39:4 | stuck: ladder exhausted | stuck: deadline | stuck (4 re-asks) | stuck: deadline |
| a1-40-2 (L75), l101-leg, leg910, leg911 | stuck | stuck | stuck (4 re-asks each) | stuck (no re-ask) |
| leg855 (L40 totem from L41), press-kill-start-wait/P1-32-10 | stuck | = neither | stuck (4 re-asks) | = re-ask |
| l102 arrival leg (×2 fixtures), leg853, spin-witness leg860 | stuck: budget cut | stuck | stuck (no schedule) | stuck |

Every other request (89, all solved under neither) is the same plan in every arm. The full table, work and re-ask counts are in
`results/b-summary.md`. **[M]**

**The known results check out, every one, at this base** **[M]**:
- P1 loses leg873 and the L71 chest, gives A1-32-12 two hits, makes leg874 219 t longer, and gains L1-32-12 and L40
  ask 51.
- The re-ask solves L40 ask 51 at +24, the l103 leg at +16 and S1 L0/requests/10 at +8.

P1 also does things the brief's list does not name: five shorter plans (leg398, L101-flag0, the L71 exit, S1 L0/6, S1
L0/8), and on A5 39:4 it changes the kind of failure (ladder exhausted → deadline; stuck either way). Whether the
earlier measure saw them is not known here. **[I]** They are probably outside the list it was asked to give, since none
of them changes a verdict or a hit count.

**The interaction.** On the 114, "both" is exactly the union of the two switches' gains, and it carries every loss of
P1's. **[M]**
- Where both switches fix the same request (L40 ask 51), "both" ships P1's first-ask plan and makes no re-ask. That is
  shorter (1747 against 1889 t) and about a quarter of the work (3203 against 12 259 units).
- Where only the re-ask helps, P1 never changes the refusal the re-ask needs on this set (l103: P1 leaves it a room
  refusal), so "both" keeps the re-ask's fix.
- L63 (§7) is the case where that fails.

## 7. L63's exit (S1.stop L2/requests/7), k idle ticks in front

Cap reading "unheld": the k ticks are unheld, so only offsets d with k + d < 40 are asked. Cap reading "plan": the k
ticks are played as an earlier plan's ticks. Then the schedule starts at unheld 0, and the ask is a continuation, so a
refusal's outcome is a re-arrival, not a decline. The two readings differ only for the re-ask and "both" arms, and not at
k = 0. **[M]** (`results/l63-summary.md`)

| k | neither | P1 | re-ask, unheld | re-ask, plan | both, unheld | both, plan |
|---|---|---|---|---|---|---|
| 0 | 497 t, 0 h (640 cut, retry) | = | = | = | = | = |
| 14, 15, 16 | stuck: retry refuses (ladder exhausted) | stuck: **retry cut (deadline)** | **690 t, 0 h at +8** | **690 t, 0 h at +8** | **stuck** (a cut: no schedule) | **stuck** (re-arrival) |
| 42, 48 | stuck: retry cut | stuck: retry refuses (ladder exhausted) | stuck (no schedule) | stuck (re-arrival) | stuck (k ≥ 40: the cap closes every offset) | **497 t, 0 h at +16 (k = 42) / +8 (k = 48)** |
| 54, 60, 66 | stuck: retry cut | **497 t, 0 h** | stuck | stuck | 497 t | 497 t |

- **Confirmed: P1 turns k = 14–16 from a refusal the re-ask fixes into a budget cut the re-ask skips.** "Both" loses
  them under either reading of the cap.
- The reverse also happens. At k = 42 and 48, P1 turns a budget cut into a room refusal. The re-ask can then act only if
  the idle ticks count as plan ticks, and there it solves.
- P1 alone solves k = 54–66, as its own measure found.

## 8. What was not run

- **Not run:**
  - any re-ask spacing of 2 or 4, a fifth offset, or a longer cap (out of scope, ⚖ answer record 93248ef7);
  - browser runs and CI dispatches;
  - the 25 phases mod 45 that A2's rule did not pick;
  - idle counts other than 5 and 6 in A3;
  - rng or persistence variations in A3, where only the clock moved;
  - the page's steps past one re-arrival (§5, from the code);
  - `restoreCheckpoint`;
  - the local unfiltered vitest. Only the bounded plans-path guard ran
    (`npx vitest run scripts/test/no*References.test.js`: 1 file, 2 tests, pass).
- **Arms not run, by the rule in §6:** P1 on 84 requests, the re-ask on 98, "both" on 101. Each equals the arm it cannot
  differ from.
- **A3 OFF re-arrivals discarded:** `a3-run.mjs` decided OFF's continuation verdict from the 640 attempt alone. At
  86422, 86431 and 86433, where the held retry solves, it therefore ran an OFF re-arrival the page would not make.
  `a3-summary.py` uses the OFF run's own recorded continuation end instead, and ignores those three re-arrivals. Nothing
  else depends on them.
- **No follow-up from the planner arrived in this session.**

## 9. What the brief got wrong (measured)

- **The set count.** Over `.json` and `.json.gz` only, as the brief words it, the scan finds 72 distinct requests. With
  `.jsonl` and `.jsonl.gz` it finds 112, not 111, and 114 with the totem asks. Which request was added since the earlier
  scan was not identified.
- **"5 no longer replay".** Every one of the 114 runs. Five do not reproduce their capture's live state: the captured
  `live.digest` differs from today's replay (contact-witness 308, 309 and 589, and lapsecost leg-773's two requests).
  They are solved in every arm, and no arm changes them. Separately, four fixtures that carry their rooms beside the
  request (`levels`) fail on the committed map alone with a `LevelWorldError` and replay only with those rooms:
  L1-32-12, A1-29-11, A1-32-12 and P1-32-10. "Requests without room records used the committed vanilla map" is true only
  for requests whose file has no rooms of its own.
- **The arrival ask is blind to the clock.** "Don't assume [1449 t] elsewhere" was right to ask, and the answer is that
  it holds everywhere: all 20 clocks give the same 1449 t, flag 7 at 1434, and work 2066.
- **The seed-only and persistence-only cells "= R1".** They equal R1's staging at 6 idle ticks (794 t, 1 h). The
  recorded R1, at 5 idle ticks, ships 625 t, 0 h.

## 10. Residue and next questions

- **Next questions** (not asked; listed only):
  - a re-ask spacing other than 8;
  - the other 25 phases;
  - whether the 45-tick phase decides other spinner rooms the same way;
  - the L63 interaction: P1 and the re-ask each fix moments the other breaks or cannot reach. It shows when the held
    retry's refusal kind decides whether the schedule opens at all;
  - the cap's reading for idle ticks before an arrival ask (§7);
  - the five requests that no longer reproduce their capture.
- **A3 is one room, one seed and one persistence.** The 97.5 % first-stay rate is the rate over one 45-tick cycle of
  this totem, not of the game.
- **For the maintainer's decision:** the numbers show the re-ask made nothing worse on the 114, and P1 made four things
  worse. Together they behave like P1 plus the re-ask's gains on the 114, but at L63 they cancel each other at
  k = 14–16. The decision on full browser games and on any switch is the maintainer's.
- **Guards at the head:**
  - `scripts/test/no*References.test.js` passes.
  - `scripts/test/noHistoryInMain.test.js` fails by design on this branch, because it tracks this report and its
    evidence. **[I]** This is the L40 report's precedent; the test itself was not run here. The planner moves them to
    the history repo at harvest.
