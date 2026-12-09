# seedling-hammer-axe-hitplan — the AXE partial's hit plan

Slice `seedling-hammer-axe-hitplan` (planner `seedling-hammer-phase-planning-25`). ⚖ The user approved it on 2026-12-09:
*"(c) Axe hit plan (Recommended)"*. The brief: measure first, and land any change switch-guarded OFF.

## 1. Start SHA, head, branch

- **Base:** `hammer-stack-off7` @ `1fb6afad47`. The branch was cut from it and has not been rebased.
- **Branch:** `claude/seedling-hammer-axe-hitplan-sd6u2g`.
- **Commits:**
  - `affa07a0`: the fix and its rows;
  - `0e523e9e`: the evidence (`CC/docs/cloud-reports/seedling-hammer-axe-hitplan-evidence/`);
  - then this report.
- **Head:** this report's commit. The chat message names its SHA.
- **Planner follow-ups:** none arrived (`ReadNotifications` was empty).

## 2. The answer first

**No new switch.** The fix is inside `AXE_PARTIAL_STALL`, which is OFF. The defect is in that switch's own keep check, so
fixing it there is the smallest correct change (see §4).

**The one thing to know first:** in `previewWalk`, the stall (`stallHere`, `solverBot.js:7864`) pushes its standing samples
**without asking `stopWhen`**.
- So a stall preview that comes back `stopped` at a beam further on says nothing about the stall itself.
- `axePartialOf` read `stopped` as "the prefix is clean". It kept a 3-tick stall standing in the blade's sweep, and the
  plan took the hit at t397.
- The clean certificate re-probes the whole walk, so it never had this gap.
- The PHASE arm's own partial uses the same `stall` + `stopWhen` preview. Whether it has the same gap is not measured here
  (§9).

**Numbers.** These are phase sweeps d 0–179 under ON + WBA + `PARTIAL_DODGE_REPROBE`, base vs head:

| leg (key) | base | head |
|---|---|---|
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | 58 hitless, **2 with a hit** (d 9, 99), 6 refused at the axe, 114 at the beam | 58 hitless (identical), **0 with a hit**, **8** refused at the axe, 114 at the beam |
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | 90 hitless, 90 at the beam | identical, 180/180 rows |

- **The 2 hit plans become honest refusals,** not hitless solves.
- **No hitless solve is lost** on either leg.
- **d 15–17 (and 105–107) do not move.** They are a true axe wall, not this defect (§3).

## 3. The reproduction (measured)

**Setup.**
- The request is axe-next's `capture/req-rp-axe3.jsonl.gz`, the L102-arrival leg's `requests[0]`.
- The env is axe-next's `env-onwba-rp.txt` (the brief's set plus the re-probe).
- The tool is axe-next's `phase.mjs`, parameterised by tree as `tools/phase2.mjs`.

**Rows at base `1fb6afad47`** (`repro/repro-base.jsonl`):

| d | outcome |
|---|---|
| 9, 99 | ok, `9aa72f25243c`, 624 t, **1 hit**, L104; axe partial kept 1, driven 1 |
| 15, 16, 17 | refused at `spinningaxe@112,144`, work 2562; series partial kept 2, driven 2; axe partial kept 0 |

This is the axe-next report's result, reproduced at this base.

**Why the partial accepted a stall that its own axe enters** (`repro/d9-kept-stall.txt`, from a temporary
`console.error` that was not committed):
- **What was kept:** `{t 396, at 0, ticks 3}`, `door 0`, `hitAt 0`. The probe's hit was on the very next tick, so the
  doorstep fell back to sample 0, which is inside the reach.
- **The kept walk:** it has 54 samples and `stopped` at sample 53 (t450) on `beamtower@144,200`.
- **What the probe says about it:**
  - `probeSamples(walk.samples.slice(0, -1))`, the probe the clean certificate would have asked, returns **danger at
    t397**.
  - That is sample 0, the first stall sample, at (103.0, 154.5): `spinningaxe@112,144`, blade update 397.
- **What the probe checked:** `stopWhen` on the walking samples only. The stall's samples 0–2 were pushed by `stallHere`,
  which has no `stopWhen` call.
- **What the driven plan meets:** the same sample. The drive's ledger shows
  `{t 397, id spinningaxe@112,144, knockback dy +4.98}`.

**d 15–17 (the axe refusal).** A temporary per-reason counter was added inside `axePartialOf` (not committed;
`tools/why.mjs`):
- every candidate the AXE arm previewed either stopped at the axe itself (65–67) or never entered the axe's reach
  (29–31);
- no candidate reached the prefix check.

The partial has nothing to keep there, before or after the fix. After the two beam stalls the series partial drives,
the blade has no clean window from where the player stands.

At d 9 after the fix: 411 candidates stop at the axe, 6 stop in reach, and **259 are refused by the new prefix check**.
None is kept, and the ladder refuses at the axe (work 1990).

## 4. Design + change, OFF identity

**Where.** The fix is inside `AXE_PARTIAL_STALL`, not behind a new switch:
- The defect is the switch's own keep predicate. It trusted a property (`stopped` ⇒ the prefix was probed) that
  `previewWalk` does not give.
- The switch is OFF. A separate switch would leave a known-wrong ON mode in the tree for the next sweep to trip over.

**The change.**
- `axePartialOf` takes `prefixDanger()`, a thunk for the probe's own predicate over the samples before the stop.
- It asks the thunk **last**, after the cheap tests.
- A dangerous prefix refuses, and so does a missing thunk (it fails closed). Each refusal is counted as
  `AXE_PARTIAL_STALL_COUNTS.prefixRefused`.
- The one call site (`solverBot.js`, inside the AXE arm's `certified`) passes
  `() => probeSamples(walk.samples.slice(0, -1), dangerExcept)`. That is one added line; no other `solverBot.js` hunk.

**Not changed.**
- `previewWalk`'s stall. Making `stallHere` ask `stopWhen` would change every caller that previews with a stall and a stop
  (the spit/corridor dodge, the PHASE arm and the axe search itself), switched or not.
- No drive-time hit check was added. The phase sweeps show the prefix probe is enough: no partial was kept with a hit at
  head.

**Thread:** the solve worker and node (`solveSegment`'s ladder). No main-thread mapper reads this switch.

**OFF identity.** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`:
- base `1fb6afad47`: `391322d681b7aa0229d94b3f6906d024`;
- head: `391322d681b7aa0229d94b3f6906d024`.

The OFF phase sweeps (`AXE_PARTIAL_STALL` removed from the set) are **180/180 identical** base vs head on both legs.

**Regeneration:** `census-seedling-solver-surface.mjs --write`, then `--check` (GREEN, 382 rows);
`generate-procgen-reference.mjs` (all match); `generate-docs-index.mjs` (current). No file changed, and no docs under
`docs/json/developer/procgen/` were edited.

## 5. Rows + bounded vitest runs

**New and changed rows (default tier):**
- **`axePartialStall.test.js`** (11 tests):
  - the existing clause tests now pass `prefixDanger: CLEAN`;
  - the reset row includes `prefixRefused`;
  - new: a dangerous prefix refuses and is counted;
  - new: a missing thunk refuses;
  - new: the thunk is asked last (not called when an earlier clause refuses).
- **`hammerAxePartialHitPlan.test.js`** (3 tests), the leg witness:
  - **The fixture** is `fixtures/hammer-l103-axe/l102-arrival-leg-request.json.gz`: the captured `requests[1]` (budget
    2560, otherwise identical to `requests[0]`). The row shifts the seam by +9 itself.
  - **The switches:** only `partialDodgeReprobe` and `AXE_PARTIAL_STALL`.
  - **OFF:** refused at the axe, `161e00b1e451`.
  - **ON:** the same answer, with `prefixRefused` 259, `kept` 0 and `driven` 0.
  - **At base, ON:** kept 2, driven 2, refused elsewhere (`e95a1321089c`). This is written in the row's header.

**Bounded runs (`npx vitest run <paths>`):**
- the three files above (`axePartialStall`, `hammerAxePartialHitPlan`, `hammerAxePartialStall`): 18/18;
- the three other rows that run `AXE_PARTIAL_STALL` ON (`hammerBeamWallLane`, `hammerPhaseSeriesPartial`,
  `hammerPhaseDodgeAskPerPreview`): 12/12, their pinned answers unchanged.

The L104-leg row still solves `df31727fa1d2`, keeping its partial at 137/12.

**CI at `affa07a0`** (quoted, `ci-vitest-summary.mjs`):
- suite: vitest (unfiltered) **34024 passed, 0 failed**;
- slow 522/522;
- `unittests` success.

**Train tier:** not run. The dispatch (`unittests_frontend.yml`, `train_only=true`) was refused with
`Resource not accessible by integration` (HTTP 403). See §9.

## 6. Page play / game witness

**Page sweep** (`page/`): the 7 legs whose corridor enters an axe reach (`page/reach-legs.txt`).
- **How it ran:** `probe-seedling-divergence-sweep.mjs --page=seedling_bot_ap_p4h`, mode bare, the re-probe set, under the
  box lock.
- **The trees:** head on `serve-nocache.py 8000`; base from a worktree on 8001, with its submodule dirs symlinked to the
  primary's (same gitlinks).
- **Result:** every leg is `done` with 0 room hits in both trees, except the two L103 legs at base. That difference is
  the **arrival phase**, not the fix: page arrivals land at different `seamTime`s per run.
- **Each L103 page arrival, mapped onto the phase sweeps** (period 90):

| arrival | page outcome | d | that row at base | that row at head |
|---|---|---|---|---|
| L102 leg, head run | done | 98 | ok, `3e82219af2d3` | ok, `3e82219af2d3` |
| L102 leg, base run | failed | 127 | beam refusal | beam refusal |
| L104 leg, head run | done | 72 | ok, `7804d2b9dcbe` | ok, `7804d2b9dcbe` |
| L104 leg, base run | failed | 171 | beam refusal | beam refusal |

**No wasm game witness:** the fix produces no newly hitless arrival. The 2 changed phases became refusals, and every
solved row is byte-identical to base.

Both servers were stopped by PID.

## 7. Census: which seed-1 divergence-sweep legs the change can move, and why

The change can move a leg only when `AXE_PARTIAL_STALL` and the re-probe are ON, the AXE arm is asked, and a stopped
candidate passes every other clause while its prefix probes dangerous. That last case is the only one it refuses.

**Over the 87 axe-room legs** (axe-next's list; its static census, `leg-census.txt`):
- **42 `clear`:** the corridor never enters a reach. The AXE arm is never asked.
- **22 `loc` and 16 `noplan`:** no static corridor. Their page outcomes are identical in all 4 of axe-next's arms.
- **2 `reach-only`** (`level_61__r0c7 <- in_L60_160_80 -> exit:out_teleporter_112_0`,
  `level_61__r0c7 <- in_L62_48_304 -> exit:out_teleporter_0_160`): there is no non-axe danger to stop at, so
  `axePartialOf` never reaches the prefix check. Page: done, 0 hits, at both base and head.
- **5 `REACH+after`**, the upper bound:

| leg (key) | measured |
|---|---|
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | **moved:** d 9 and 99, hit plan → refusal at the axe; the other 178 phases identical |
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | not moved: 180/180 identical; the partial is kept at all 180 and its prefix is clean |
| `level_101__r4c2 <- in_L100_288_96 -> exit:out_stairsup_48_96` | not moved: head ON 180/180 solved hitless, 318 t, axe partial kept 0 (`phase/l101-on-head.jsonl`) |
| `level_71__r0c6 <- in_L75_64_224 -> exit:out_teleporter_224_304` | page: done, 0 hits, at base and head; done 415 t in all 4 of axe-next's arms |
| `level_71__r0c6 <- in_L80_32_0 -> exit:out_teleporter_96_0` | page: done, 0 hits, at base and head; done 414 t in all 4 arms |

- **The 4-arm sweep's movers** were the L101 leg and the two L103 legs. Of those, this change moves only the L102-arrival
  leg, and only its 2 hit phases.
- **With the fix, `AXE_PARTIAL_STALL` is a no-op on that leg.** Head ON equals head OFF row-for-row (180/180): the
  switch's only effect there was the hit plan.
- **On the L104-arrival leg it still lifts 22 → 90 hitless solves** (OFF vs ON).

## 8. What the brief got wrong (measured)

- **"Measure whether the 2 hit plans become hitless solves":** they cannot.
  - There is no axe-clean stall to keep at d 9/99. All 259 stopped candidates that pass the other clauses have a
    dangerous prefix.
  - So the honest result is a refusal at the axe, like d 15–17.
  - L102-arrival refusals at the axe go from 6 to 8 of 180.
- **"The partial must not keep a stall whose driven ticks meet its own axe":** the driven ticks match the preview
  exactly. The preview was never asked about them.
  - The gap is in what `stopped` certifies (the stall is skipped by `stopWhen`). It is not drive-vs-preview fidelity.
  - So the fix is a probe of the prefix, not a drive check, and no fidelity hand-over is owed.
- **"Whether d 15–17 move":** they do not, and nothing about this defect could move them: the axe partial is asked there
  but finds no candidate (§3).

## 9. Residue / hand-overs

- **For the planner: the train tier.** This slice touches `solverBot.js`.
  - `train_only` could not be dispatched from this session (HTTP 403).
  - Owed: `gh workflow run unittests_frontend.yml -R PeerInfinity/Archipelago-CC --ref claude/seedling-hammer-axe-hitplan-sd6u2g -f train_only=true`.
  - The code is identical at `affa07a0`, `0e523e9e` and the head.
- **For the planner: the same gap may sit under other partials.**
  - `previewWalk`'s `stallHere` never asks `stopWhen`.
  - Any keep that reads `truncated.kind === 'stopped'` as "the prefix is clean", without re-probing, has this hole.
    Candidates are the PHASE arm's `partial` (fidelity SPINNINGAXE D2) and `PHASE_SERIES_PARTIAL`.
  - Not measured here, because the brief keeps this slice off the PHASE arm.
  - The witness pattern is §3's: probe `walk.samples.slice(0, -1)` of a kept partial.
- **d 15–17 / 105–107 on the L102-arrival leg** stay an axe wall after the series partial's two beam stalls. The axe
  partial has no candidate there, so a new rung would be needed (for example, the series partial pricing the axe it walks
  into). That is not this slice's.
- **Cleanup:** the base worktree (in the scratchpad, symlinks unlinked first) was removed with `git worktree remove` and
  pruned. Scratch files stay in the scratchpad. Nothing else was created outside it except the committed files.
- No whole-game walk, no pytest, no unfiltered local vitest, no `standing-values --write`.
