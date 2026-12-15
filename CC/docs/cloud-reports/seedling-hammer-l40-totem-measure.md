# Seedling hammer-phase: L40 Totem Part 64,144, the arrival-phase measure (`seedling-hammer-l40-totem-measure`)

A cloud slice. It measured and changed nothing: no solver, model, rules or test file was changed. The planner is
`seedling-hammer-phase-planning-28`. ⚖ the maintainer 2026-12-14 (answer record 6c2d3b1e): *"Measure it (Recommended)"*.
⚖ the maintainer 2026-12-15 (answer records 9434bc9b, 889cbac7): the inputs were pasted inline, and step 1 had to prove
them.

## 1. Trees

| | SHA |
|---|---|
| Start (= base, `origin/main`, train 415, WBA + WBA verb-hold default ON) | `594a3e4a0db897f00fd48ff083d0894be4a2cf6b` |
| Reproduction tree (a detached worktree, read only) | `origin/seedling-arrival-seam-fix` `40c5b5cf2cbfb95b47474f4d42bac9fa2a40d8f6` |
| Branch | `claude/l40-totem-arrival-measure-hsrgbk` (the harness's branch; the brief's `seedling-hammer-l40-totem-measure` was not created) |
| Head | this report's commit (the last one on the branch) |

Acceptance at the base: `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` =
**`391322d681b7aa0229d94b3f6906d024`** (377 lines, exit 0).

Evidence: `CC/docs/cloud-reports/seedling-hammer-l40-totem-measure-evidence/` holds the scripts, every scan cell as
jsonl, and the outputs. The decoded inputs are not committed; they stay under `/tmp`.

## 2. The answer

- **Which moments fail.** The decline is a phase problem in two separate places, and the hold puts both of them on a
  failing phase:
  - **The continuation after flag 7** (ask 50; flag 7 is earned at plan tick 1434, and the page asked 5 idle ticks
    later). It solves when asked 0–3 ticks after the flag. It declines at 4–31 ticks after the flag, and again at 34,
    35 and 40–48 (scan C). The recorded 5 lands in the failing band.
  - **The forced re-arrival** (asks 51/52, at (488,904)). It declines when asked 0–16 ticks after the boot, and also at
    21, 23, 25 and 43–61. It solves at 17–20, 22, 24 and 26–42, always hitless (1889–2175 t) (scan B). The page's 1–5
    tick latency without the hold is in the failing band too, so no re-arrival with a prompt ask can recover.
  - Without the hold, the arrival ask lands 2–6 ticks late and the chain solves (scan A: b = 2, 3, 4, 5, 6 solve). That
    matches "0 of 4 declined". With the hold the ask lands at b = 0, and b = 0 declines, which matches "3 of 3". A
    1-tick-late ask (b = 1) also declines.
- **WBA does not matter.** `SEEDLING_WALK_BLADE_ARM=0;SEEDLING_WALK_BLADE_ARM_VERB_HOLD=0` changes **none** of the 187
  cell pairs (same verdict, ticks, refusal kind and work in every cell).
- **The proposed fix, in one line:** `DECLINE_IDLE_REASK` (page, default OFF). After a room REFUSAL and before the
  forced re-arrival, stand still and re-ask at +8/+16/+24/+32 idle ticks. Ship only a hitless plan, and stop on an idle
  hit or at the W77 40-tick cap. On this capture it fixes both recorded failures: ask 50 ships at +32 (625 t, 0 hits)
  and ask 51 ships at +24 (1889 t, 0 hits).

## 3. Step 1: the proofs (all match; nothing is `blocked`)

Script: `prove.mjs` + `prove-live0.mjs`; output: `step1-proofs.txt`. The solves ran on the seam tree (WBA OFF there by
default, as on the page worker, which has no `process`). The level source matters:
- The committed atlas (`atlasLevelSource`) reproduces every verdict and number, but it spells the goal
  `collect (64,144) stance (ladder-routed …)`.
- The **seed-1 playthrough delivered set** (`fidelityL25ApItem.l25Sets(root).deliveredSource`, i.e.
  `vanillaRecordSet` → `buildPlacementTable` → `rewriteRecordSet` over committed files) reproduces the console text
  **byte for byte** (`apitem (64,144) contact -> hold stance (wandlock@176,208) …`). It is the world the capture
  mounted, so every measure below uses it.

| Proof | Result |
|---|---|
| Ask 49 solves | MATCH: ok, **1449 t**, 0 hits, work 2066 |
| Ask 50 declines with the recorded text | MATCH: the whole 1151-char message is a substring of console line 0 (HAMMER_PHASE_RUNG corner at (217.11,159.76), t1546/t1565, press landed t1545, OPP_PRESS_FALLBACK rewound to t1534); work 204 |
| Ask 51 declines | MATCH: the 640 ask stops at the deadline (work 642), which is the console's "ran out of 640" |
| Ask 52 declines with the recorded text | MATCH: the whole 850-char message is a substring of console line 2 (the hold of 131 t at (167.881…,135.249…) inside bombpusher@112,128's reach, Explosion 44 t into the wait, MOVING_WAIT 256 tried); work 2561 |
| `firstRequestDigest` 189a6273dd5f320c55462f18519d | MATCH **ask 51**, not ask 49 (see §7). The record is run #140's checkpoint at clock 87880 = ask 51's `seamTime`; `stagingDigest` 04a37b1ef152ad0c235bb444bdbc = the record's `cp.digest` = asks 51/52's staging digest |
| Replay to flag 7 | MATCH. Ask 49's plan (from its own staging, perTick 0) equals ask 50's `perTick` for ticks 0..1433; flag 40:7 is earned at **t1434** (`by: buttonroom@272,208`); the page then ran **5 idle ticks** (perTick 1434..1438 empty, where the plan had `left+down …`). `replayTape(ask 50 perTick)` → `runDigest` is **identical** to ask 50's `live.digest`; the plan's equips [[593,1],[843,0]] = ask 50's `equips` |
| Arrival asks' live state | MATCH: a fresh run of each staging (asks 49, 51, 52; perTick 0) = its recorded `live.digest` |

The checkpoint route (`jsRuntimeCore.restoreCheckpoint`) was not driven. The staging-digest equality above covers the
same state.

## 4. The scan

**What was moved.** Only `perTick`: k empty key sets, i.e. the idle ticks the page runs between the arrival boot (or
the flag) and the ask. Without the hold, the page varies exactly that. `staging` (including `seam.time`) is unchanged,
as on the page. `live` is recomputed as `liveOf(replayTape(…))` (the page's own run); the solver rejects a stale `live`
as a shadow divergence. Each cell follows the page's protocol: the 640 ask, then on a deadline the 2560 held retry with
the two passes (asks 51→52).

- **A** = arrival ask (ask 49's form) at k → its plan is played to flag 7 → 5 idle ticks (as recorded) → the
  continuation (ask 50's form).
- **B** = forced re-arrival (ask 51's form) at k.
- **C** = the continuation k ticks after flag 7, from the proven play to t1434.

Ran on main `594a3e4a0d`, every cell under both arms. Cells: A 0..45, B 0..61, C 0..78 (k > 45 is the extension that
scores §5). Both arms gave the same result in every cell, so one column each:

`D corner` = HAMMER_PHASE_RUNG ("every key set … lands the player box …"). `D no-cell` = "no reachable cell … clear of
every live body's 7x7 rect …". `D bomb-hold` = the dashless hold inside bombpusher@112,128's reach (MOVING_WAIT).
`D ladder-exhausted` = "the combat ladder is EXHAUSTED …". `D other` = a refusal none of these names (in B at k ≥ 43:
also the ladder, at `breakablerock@160,144`). Plans are `ticks t hits h` (model hits). In A, the arrival solve is
1449 t, 0 hits, with flag 7 at plan tick 1434, in all 92 cells; the column is the continuation.

| k | A: arrival ask at k → continuation (+5) | B: forced re-arrival ask at k | C: continuation k ticks after flag 7 |
|---|---|---|---|
| 0 | D corner | D bomb-hold | **592t 0h** |
| 1 | D ladder-exhausted | D bomb-hold | **710t 0h** |
| 2 | **590t 0h** | D bomb-hold | **714t 0h** |
| 3 | **633t 0h** | D bomb-hold | **775t 0h** |
| 4 | **639t 0h** | D bomb-hold | D no-cell |
| 5 | **661t 0h** | D bomb-hold | D corner |
| 6 | **657t 0h** | D bomb-hold | D corner |
| 7 | D corner | D bomb-hold | D corner |
| 8 | D corner | D bomb-hold | D corner |
| 9 | **865t 0h** | D bomb-hold | D corner |
| 10 | **588t 0h** | D bomb-hold | D corner |
| 11 | D bomb-hold | D bomb-hold | D corner |
| 12 | **603t 0h** | D bomb-hold | D corner |
| 13 | D corner | D bomb-hold | D corner |
| 14 | D corner | D bomb-hold | D corner |
| 15 | D corner | D bomb-hold | D corner |
| 16 | D corner | D bomb-hold | D corner |
| 17 | **923t 0h** | **1889t 0h** | D corner |
| 18 | D corner | **1889t 0h** | D corner |
| 19 | D corner | **1889t 0h** | D corner |
| 20 | D corner | **1908t 0h** | D corner |
| 21 | **1027t 2h** | D no-cell | D corner |
| 22 | **716t 0h** | **1889t 0h** | D corner |
| 23 | **596t 0h** | D no-cell | D corner |
| 24 | D no-cell | **1889t 0h** | D corner |
| 25 | D corner | D bomb-hold | D corner |
| 26..45 | D at 26, 28, 30–32, 35, 40, 43; the rest solve (27, 29, 34, 38, 42 with hits) | **solved 26..42** (1889–2175 t, 0 h), D 43..45 | D 26..31, 34, 35, 40..45; **solved 32 (535t 0h), 33 (587t 1h), 36–39 (607–794 t; 38 has 1 hit)** |

The table above is cut at k = 25 for length. The full per-arm table, every row for k = 0..78, is `step2-table.md` in the
evidence directory, and the summary lists are in `step2-summary.txt`:
- **A** declines at k ∈ {0, 1, 7, 8, 11, 13–16, 18–20, 24–26, 28, 30–32, 35, 40, 43}, and solves with hits at
  {21, 27, 29, 34, 38, 42}.
- **B** declines at k ∈ {0–16, 21, 23, 25, 43–61}, and every B plan is hitless.
- **C** declines at k ∈ {4–31, 34, 35, 40–48, 50, 53, 57, 59, 61–78}, and solves with hits at {33, 38}.

Standing still is safe: at the re-arrival there is no model hit within 90 idle ticks, and at the continuation the first
hit is bombpusher@112,128's bomb at idle tick **71** (`idle-hits.txt`).

The k = 0 cells on main repeat the seam tree's recorded verdicts and work exactly: A0 = asks 49→50, with work 2066 →
204; B0 = asks 51/52, with work 642 + 2561. Main's 43 commits past the seam tree's base do not move this leg.

## 5. Candidate timing changes, measured

Standing still d more ticks and then asking is the same request as scan cell k + d: the same perTick, the same `live`.
So each candidate is scored from the table (`candidates.py` → `step3-candidates.txt`).

| Candidate | Measured | Verdict |
|---|---|---|
| **C1** A bounded idle b before the first input when the hold releases at tick 0 | The chain (A) solves for b ∈ {2–6, 9, 10, 12, 17, 21–23, 27, 29, 33, 34, 36–39, 41, 42, 44, 45}. The re-arrival (B) needs b ≥ 17. Only b ∈ {17, 22, 24, 26, 27, 29, 33, 34, 36–39, 41, 42} solve both A and B. | Rejected. Any b is a constant tuned on one leg (⚖ no single-game constants), and it would delay EVERY arrival by b. The W77 measure says the cost of that is not zero: at L54 (128,448), 40 unheld ticks leave no hitless exit. Not a general rule. |
| **C2** The continuation asked at the goal tick (the hold extended from arrivals to continuations) | C0 solves (592 t, 0 hits); C1–3 also solve; C4+ declines | Not a fix. It wins here by phase luck: a 4-tick-late ask already declines, and it does nothing for the re-arrival (B0 declines). Handed to js as information only. |
| **C3a** A longer `HIT_AVOID_MAX_DELAY`-style wait inside the solve (delays 1..N on the work clock) | The hit-avoid pass never runs here: every failure is a refusal, not a hit plan. As a refusal pass at stride 1, the first solving delay is +17 from B0 and +27 from C5. Each B try costs the whole 640 + 2560 (3203 work). | Rejected. 17 × 3203 work does not fit any budget, and the shipped passes' budget would be spent on retries. |
| **C3** A re-ask after a declined ask, standing still, on a stride, total idle < 40 | Fixed / failing moments, any plan counted (hitless-only is in the S = 8 detail): S = 4 → B 20/23, C 36/36, ≤ 5 / ≤ 8 re-asks. **S = 8 → B 20/23, C 32/36, ≤ 3 / ≤ 4 re-asks.** S = 12 → B 20/23, C 24/36. S = 16 → B 20/23, C 18/36. S = 20 → B 15/23, C 11/36. B 43–45 are not fixed at any stride: B declines at every k from 43 to 61. | **Kept, S = 8, hitless only.** Under the hitless-only rule, S = 8 fixes B 20/23 (all hitless, 1889–1908 t, after ≤ 2 failed re-asks of 3203 work each) and C 29/36. C stays unfixed at k = 6, 9, 10, 11, 14, 18 and 45: there the only solving re-asks bill a hit, or none solves. The two recorded failures: **ask 50 (C5) → +8 corner, +16 corner, +24 corner, +32 solved 625 t, 0 hits**; **ask 51 (B0) → +8 bomb-hold, +16 bomb-hold, +24 solved 1889 t, 0 hits**. |

**The seed-1 divergence-sweep L40 legs it could touch**, by key: the four sweep legs in the totem's two rooms (from
`seedling-divergence-legs.mjs --presets=seedling_playthrough`; the two `flag 1` legs are skipped by the sweep itself as
`goal-is-a-staged-event`):
- `level_40__r0c53 <- in_L41_0_160 -> location:L40 flag 7: wandlock@208,128 cleared`
- `level_40__r0c53 <- in_L42_240_336 -> location:L40 flag 7: wandlock@208,128 cleared`
- `level_40__r4c4 <- in_L41_0_160 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144`
- `level_40__r4c4 <- in_L42_240_336 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144`

The sweep's own leg staging comes from its browser lab's dump, so it cannot be built here (no browser). These were
measured **leg-shaped** instead (`legs.mjs`): the capture's L40 staging with the boot moved to the leg's arrival, the
leg's `stagedEvents` added, and the goal spelled as asks 49/51 spell theirs, at k = 0..45 (`legscan/`). All four are
**phase-blind**:
- The two flag-7 legs decline at every k: `'hold' ran … wandlock@208,128 is open — its group t=0 is LATCHED`. That is a
  staging artefact of this probe; see §8.
- `… r4c4 <- in_L41_0_160 … Totem` declines at every k on `puncher@816,128` beside its arrival.
- `… r4c4 <- in_L42_240_336 … Totem` solves at every k (1239 t, 0 hits at k = 0).

So C3 ON moves none of them. On the three that decline it adds ≤ 4 declined re-asks each, and it never reads the one
that solves. Every other L40 leg in the list (r35c20, r23c29, r32c36, r48c54, r51c46, r26c13) can be touched only if it
declines. The sweep's own run of the switch is the hand-over in §8.

## 6. The proposal (not built)

**Switch:** `DECLINE_IDLE_REASK` (`SEEDLING_DECLINE_IDLE_REASK=1`), **default OFF**. It lives on the JS runtime page's
goal service, where the forced re-arrival is decided (`jsRuntimeCore`, js's side), not in the solver. Each re-ask is a
fresh ask with its own budget: 640, then the 2560 held retry. Inside one solve's work clock it cannot fit (C3a).

**Rule (ON).** It acts when an ask ends in a room refusal: the answer is `kind: 'refusal'` after the held retry, and it
is not a deadline, a divergence, a stop by the player or a refused switch. Before the forced re-arrival:
1. The page keeps the player standing still (empty key sets), and the model checks every idle tick. A model hit or
   death on the standing player ends the schedule. This is the hit-avoid pass's idle rule (`hitAvoidPass`'s `break`):
   on this capture it would stop C45's schedule before idle tick 71.
2. It re-asks the same goal at **+8, +16, +24, +32** idle ticks after the declined ask's moment. The stride is a search
   bound, not a game value, like `HIT_AVOID_MAX_DELAY`. Its provenance is this report's §5: S = 4 to 16 all fix the
   same 20/23 re-arrival moments, and S = 8 is the widest stride that keeps the continuation near S = 4's share (32/36
   against 36/36) with half the re-asks (≤ 4 against ≤ 8).
3. **The W77 cap.** No re-ask may make the room run 40 or more live ticks since its arrival boot without input from a
   plan. The last offset allowed is `39 − (idle ticks the room has already run since the boot with no plan input)`. An
   offset past that is not asked. At an arrival, the re-ask's idle counts in full, because the room has seen no input.
   At a continuation the cap is moot, because the plan already gave input.
4. **Ship only a hitless plan.** A re-ask whose plan bills a model hit is not shipped, and the next offset is tried.
   This is STRICTER than the shipped ladder, which ranks a hit plan above a decline: a re-ask can only replace a decline
   with a hitless plan, never accept a hit to avoid one. The cause is a search phase, not logic; no rule is loosened.
5. If nothing ships, the forced re-arrival goes ahead as today.

OFF: never read, so behaviour is byte-identical.

**Why it cannot do W77's harm elsewhere.** It never runs on an ask that solves, and L54 (128,448)'s arrival is one of
those. Where it runs, the cap in step 3 keeps the unheld idle before the first input under 40 by construction. On this
capture the re-arrival's shipped offsets keep k + offset ≤ 33.

**Rows that would pin it** (node, over a fixture of the two captured requests; the rooms are rebuilt from committed
files with `fidelityL25ApItem.l25Sets(root).deliveredSource`, so no records are stored):
1. *Continuation (ask 50).* OFF: refused, HAMMER_PHASE_RUNG, work 204. ON: +8 / +16 / +24 corner, **+32 solved
   625 t, 0 hits**.
2. *Re-arrival (ask 51).* OFF: deadline at 642, then the 2560 retry refuses (bomb-hold). ON: +8 / +16 bomb-hold, **+24
   solved 1889 t, 0 hits**.
3. *The idle-hit stop.* C45's schedule: +8, +16 and +24 decline, and standing on toward +32 crosses idle tick 71
   after the flag (bombpusher@112,128's bomb). The stop ends the schedule there, and the +32 re-ask is never made.
4. *The hitless-only rule.* C6's schedule: +32 (C38) solves with 1 hit, so it is NOT shipped and the leg declines.
5. *The W77 cap.* The schedule function at an arrival with k idle ticks offers only offsets < 40 − k. On the L54
   (128,448) arrival the switch is never read, because the ask solves (a byte-identical ON/OFF row).
6. *OFF is byte-identical, and the acceptance md5 stays `391322d6…` with ON.* The batch never reaches a page decline.

## 7. What the brief got wrong (measured)

- **The ask-50 refusal text.** The brief quotes *"no reachable cell in level 40 is clear of every live body's 7x7 rect
  …"*. The recorded ask 50 (5 idle ticks after flag 7) says *"every key set — the plan's own and 5 alternative(s) —
  lands the player box on a body's 7x7 rect or on the 13 px hammer line …"* (HAMMER_PHASE_RUNG). The quoted text is the
  4-tick moment's refusal (scan C, k = 4).
- **The arrival's first ask is not ask 49.** The checkpoint's `firstRequestDigest` is **ask 51**, the forced re-arrival
  at clock 87880; run #140's entry is that re-arrival's boot. Ask 49 (clock 86420) is an earlier arrival's ask.
- **Ask 49 does not ask for the totem.** Its goal is `clear-tag {40,7}` (wandlock@208,128, the obstacle), and it is
  asked in the held-retry form (2560 + two passes). Asks 50–52 are the `collect-placement (64,144)` asks.
- **"Without the hold, 0 of 4 declined; asks landed 1–5 ticks late."** b = 2–6 solves, but **b = 1 declines** (scan A).
  A 1-tick-late ask would have declined too.
- **"PRESS_KILL_BOMBS ON fixed the survey step."** `PRESS_KILL_BOMBS` is already ON by default on main and on the seam
  tree (since the WBA split flip, 2026-12-08), so it is not a candidate here; the recorded refusals ran with it ON.
- **The failing leg is not a sweep leg.** The sweep's list has no leg from `in_L39_144_0` (480,896) to Totem 64,144:
  the totem's legs enter through r0c53 from L41/L42.
- **"A 40-tick delay made it hitless; `HIT_AVOID_MAX_DELAY` 16 is too short."** At the re-arrival, 17 idle ticks
  already solve hitless. The 40-tick lesson belongs to survey step 152's start, not to this moment.
- The decoded inputs were not affected: the gzip CRC holds over the block as given.

## 8. Residue and hand-overs

- **js (page/seam):**
  - The proposal (§6) lives on the page's goal service. js decides whether it lands, and builds rows 1–6.
  - C2 (holding a continuation's ask at the goal tick) is information only.
  - The sweep's own run of `DECLINE_IDLE_REASK=1` over the L40 legs (§5) needs the browser lab. This slice could not
    run it.
- **fidelity (model rows):**
  - The leg-shaped flag-7 probe (`level_40__r0c53 <- in_L4x … flag 7`) refuses at every k with *"wandlock@208,128 is
    open — its group t=0 is LATCHED in the live run"*. That is most likely the capture's persistence latching the
    button group at boot (staging artefact), but a model read that a latched-open lock still needs a hold is worth one
    look.
  - The continuation's idle bomb at tick 71 (bombpusher@112,128#5) is a model claim that no row pins.
- **The solver (no change proposed):** the HAMMER_PHASE_RUNG corner (C 5–31) forms 20 ticks after the press LANDS,
  where *"no forecast taken before it carries the rebound"*. The refusal names that limit itself, and only a start-phase
  change avoids it. A rung that re-phases the press is a bigger design question, left for a planner.
- **Not done:** `restoreCheckpoint` was not driven (the staging digests prove the same state); the sweep legs were not
  run with their own staging (no browser).
- **Follow-ups from the planner:** none arrived in this session.
- **Guards at the head:** `scripts/test/no*References.test.js` passes. `scripts/test/noHistoryInMain.test.js` fails BY
  DESIGN on this branch, because it tracks this report and its evidence. The planner moves them to the history repo at
  harvest (`CC/docs/cloud-reports/README.md`).
