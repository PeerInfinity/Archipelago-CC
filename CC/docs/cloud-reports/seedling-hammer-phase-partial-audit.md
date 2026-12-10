# seedling-hammer-phase-partial-audit — the PHASE partials' unprobed stall

Slice `seedling-hammer-phase-partial-audit` (planner `seedling-hammer-phase-planning-25`). ⚖ The user approved it on
2026-12-10: *"(b) PHASE partial audit (Recommended)"*. The brief: measure first; any change switch-guarded OFF.

## 1. Start SHA, head, branch

- **Base:** `hammer-stack-off8` @ `baf927e3f3`. The branch was cut from it and has not been rebased.
- **Branch:** `claude/seedling-hammer-phase-audit-t0nkbg`. The brief's `claude/<your-slug>` became this name, which the
  session was assigned.
- **Commits** (evidence only; no code):
  - `38c9ab51`: step 1, the audit (`…-evidence/audit.md`), plus the tools, envs, leg list and phase-room page sweep;
  - `d89bf2f3`: step 2, the leg replays and the single-leg phase screen;
  - `e16c70a0`: step 3, the L102/L104 180-phase sweeps, the series-partial check and the head md5;
  - then this report.
- **Head:** this report's commit. The chat message names its SHA.
- **Planner follow-ups:** none arrived (`ReadNotifications` was empty at the end).

## 2. The answer first

**No new switch, no code.** The audit found one keep that trusts `stopped` without probing the stall: the PHASE arm's own
`partial` (`solverBot.js:34309`–`34317`). An OFF switch that closes it already exists: **`PHASE_PARTIAL_PREFIX`**, from
the L72 lavachain slice. It is the same predicate as the axe-hitplan fix: keep only when
`probe(walk.samples.slice(0, -1))` is clean. It is already in the brief's env set. So under that env the hole is
closed, and a second switch would duplicate it. Per the brief's step 4, this slice stops with the counts.

**The one thing to know first:** in the default path (`PHASE_PARTIAL_PREFIX` OFF) the hole is real, and it fires often.
It does **not** ship hit plans. It turns would-be solves into refusals:
- On `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`, without the switch, the PHASE partial drives a stall that
  stands the player in `flyer@192,144`'s path at **108 of 180** arrival phases.
- Each of those 108 drives takes the hit inside the stall's own samples. The next walk's gate then refuses
  (`the danger map forbids (200.4, 229.8–237.8)`).
- With the switch ON (the brief's env), those 108 phases refuse the dangerous stalls: 2,736 refused candidates, every
  first danger `flyer@192,144` inside the stall. **42** become hitless solves and the rest refuse at the beam or the
  axe. No hitless solve is lost.

**Numbers** (phase sweeps d 0–179, the brief's env = axe-hitplan's `env-onwba-rp.txt`):

| leg (key) | brief's env (`PHASE_PARTIAL_PREFIX` ON) | the same without `PHASE_PARTIAL_PREFIX` |
|---|---|---|
| `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` | **58 hitless, 0 hit plans**, 8 refused at `spinningaxe@112,144`, 114 at `beamtower@208,248`. PHASE partial driven at 64 phases, **0 with a hit** | **16 hitless, 0 hit plans**, **108 gate refusals** (each after a kept stall took `flyer@192,144`), 54 at the beam, 2 at the axe |
| `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144` | 90 hitless, 90 at the beam; the PHASE partial's prefix check never asked | identical, 180/180 |

**Plans that ship with a model-known hit traceable to an unprobed stall: 0, in every arm and on every leg measured.**
The ON column equals axe-hitplan's head row for row in its counts (58 / 0 / 8 / 114).

## 3. The reproduction (measured)

### Witness at d 0

`level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`, axe-next's captured `requests[0]`, without
`PHASE_PARTIAL_PREFIX`. The record comes from a temporary drive instrument (§4); nothing of it is committed but its diff.

- **The partial kept:** `phaseStall` keeps `{at 32, ticks 80}` at t160. Its walk stops at sample 303.
- **The keep's only probe:** `next`, the stop sample.
- **The drive:** `upto = 112` samples. The run bills **`flyer@192,144` at t222**, which is sample 61, inside the stall
  (samples 32–111).
- **The result:** the ladder refuses with `the danger map forbids (200.4, 237.8)` (work 1378).
- **With the switch ON:** `phasePartialPrefixClean` refuses this very candidate. Its row is
  `{t 160, at 32, ticks 80, stop 303, met: {tick 222, ids [flyer@192,144]}}`. The search goes on, and d 0 solves hitless.

**Why the stall is unprobed:** `stallHere` (`solverBot.js:7886`) never asks `stopWhen` (`:7993` asks the transit
samples only). An 80-tick stand lets the flyer chase the standing player. The keep's own tests do not see it: the stop
sample is not a phase source, and it lies past `lastReach`.

### The full sweeps

Files: `…-evidence/phase/l102-{on,nopre}.jsonl.gz` and `l102-summary.txt`.
- **The OFF gate refusals are the hole, exactly.** The 108 OFF gate-refusal phases are exactly the 108 phases where the
  OFF drive of a kept PHASE partial took a hit inside its stall. They are also exactly the 108 phases where the ON arm's
  prefix check refused.
- **The hit's source:** every one of the 108 hits is `flyer@192,144`.
- **The most common kept stalls:** `{32, 80}` hit at sample 61 (18 phases), `{32, 81}` (14), and `{98, 73}` hit at
  sample 146 (12).
- **Every solve on this leg drives a PHASE partial:** 16 of 16 OFF solves and 58 of 58 ON solves. The partial is the
  leg's progress rule, not a side path.

**The L104-arrival leg** was swept in the primary tree without the drive instrument
(`tools/phase3.mjs`, `phase/run3.sh`). The prefix check was never asked in the ON arm (`ppAsked` 0 at all 180 phases),
and both arms are identical on every row.

### The series partial (`PHASE_SERIES_PARTIAL`)

Brief's env, d 0–170 step 10, with the instrument also recording series drives (`phase/series-l10{2,4}.jsonl.gz`):
- **40 series partials driven** (28 on L102, 12 on L104), **0 with a hit**.
- This agrees with the structure: the keep probes `walk.samples.slice(0, keep.upto)` (`:34324`), and
  `upto = gap + 1 ≥ at + ticks` (`phaseSeriesPartial.js:90`–`102`). So the stall lies inside what is probed, and nothing
  past `upto` is driven (`:34564`).

## 4. Design + change, OFF identity

**No change to code.** The audit table (`…-evidence/audit.md`) lists all 10 callers that preview a stall with a
`stopWhen`, with file:line:
- **Probe the whole walk before keeping:** the spit/corridor DODGE, the AXE and PHASE clean keeps, `AXE_TIMING`,
  `AXE_TIMING_SWORD_SWAP` and `AXE_HUB_HUG`.
- **Probe exactly what they drive:** `AXE_PARTIAL_STALL` (axe-hitplan's fix) and `PHASE_SERIES_PARTIAL`.
- **Probes the stall only behind a switch:** the PHASE arm's own `partial`, under `PHASE_PARTIAL_PREFIX`.

The brief's step 3 asks for a new OFF switch when the hole is in an always-on path. Here the always-on path already has
one: `PHASE_PARTIAL_PREFIX` (`phasePartialPrefix.js`, in `SOLVER_ENV_NAMES`, OFF), and its predicate is the fix. The
smallest correct change is none.

**Thread:** `PHASE_PARTIAL_PREFIX` is read inside `solveSegment`, i.e. the solve worker and node. No main-thread mapper
reads it.

**The temporary instrument** (`tools/audit-temp-instrument.diff`, 4 lines marked `AUDIT-TEMP`):
- **Where it ran:** only in a scratch `git worktree`, now removed. Its submodule dirs were symlinked to the primary's and
  unlinked before the removal.
- **What it records:** at the PHASE arm's drive, each driven partial (`at`, `ticks`, `series`, `upto`) with the run's
  `playerHits` taken during the drive.
- **Effect:** inert unless `globalThis.__PPA` is set. It was never in the primary tree.

**OFF identity.** `node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum`:
- base `baf927e3f3`: `391322d681b7aa0229d94b3f6906d024`;
- head `d89bf2f3`: `391322d681b7aa0229d94b3f6906d024`. Only docs changed since, so the md5 holds at this report's head.

**Regeneration:**
- `census-seedling-solver-surface.mjs --write`, then `--check`: GREEN, 382 rows;
- `generate-procgen-reference.mjs`: 32 documents;
- `generate-docs-index.mjs`: 205 docs.

No tracked file changed. No docs under `docs/json/developer/procgen/` were edited, so no procgenDocs pins are owed.

## 5. Rows + bounded vitest runs

**None.** There is no fix, so the brief owes no rows and no mutant.
- `PHASE_PARTIAL_PREFIX` already has its rows: `phasePartialPrefix.test.js` and `phasePartialPrefix.train.test.js`.
- No vitest was run: no code changed.
- The L102 witness above is a ready second witness for that switch, if the planner wants one pinned (§9).

## 6. Page play / game witness

**Page sweep, brief's env** (`page/sw-phase-on.jsonl.gz`):
- **The legs:** the 34 seed-1 legs whose level holds a `lavachain` or `beamtower` (`tools/phaselegs.mjs` over
  `seedling-divergence-legs.mjs --presets=seedling_playthrough`, which now lists 920 legs).
- **How it ran:** `probe-seedling-divergence-sweep.mjs --page=seedling_bot_ap_p4h`, mode bare, under the box lock, with
  `--capture-requests`.
- **Result:** 26 done, 7 failed, 1 crossed.

**Leg replays** (`legs/`): every captured request (36), solved as captured in both arms, with the instrument:
- **27 solved in each arm, with identical answers. Hit plans: 0 / 0.**
- **A PHASE partial was kept at 2 requests:**
  - `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64` (`requests[1]`): `{94, 16}`, a clean prefix;
  - `level_104 <- in_L103_0_64 -> exit:out_teleporter_0_16` (`requests[1]`): `{103, 1}`, a clean prefix. That leg
    refuses later anyway: the ladder is exhausted.

So at the page's own arrivals, the switch does not move any phase-room leg.

**No wasm game witness:** there is no change.

## 7. Census: which seed-1 divergence-sweep legs the change can move, and why

There is no change, so this section maps where the hole fires, i.e. where `PHASE_PARTIAL_PREFIX` can move a leg.
- **Where it can act:** only when the PHASE arm is asked, it keeps a stopped stall, and that stall's own samples bill a
  danger.
- **The static corridor census** (`page/leg-census-phase.txt`) over the 34 phase-room legs:
  - 21 `clear` and 2 `loc` (no phase reach on the corridor);
  - 2 `series`: the two L103 legs above;
  - 9 `single`.
- **The 9 single legs, screened in both arms** (d 0–170 step 10, `screen/`): **all 162 rows are identical between the
  arms.**
  - The only leg that keeps a PHASE partial is `level_104 <- in_L103_0_64 -> exit:out_teleporter_0_16`: kept at all 18
    phases, every prefix clean, refused later at all 18 in both arms.
  - `level_105 <- in_L106_256_0 -> exit:out_teleporter_224_64` ships **2 hit plans in both arms** (d 40, 130:
    `jellyfish@120,72` at t225). No partial of any kind was kept or driven there (own 0, series 0, axe 0), so they are
    not this hole (§9).
- **Mover:** `level_103 <- in_L102_0_96 -> exit:out_teleporter_0_64`. Phase sweep: 16 → 58 hitless with the switch ON,
  0 lost, 0 hit plans either way. Page arrival: not moved.
- **Not moved:** `level_103 <- in_L104_144_128 -> exit:out_teleporter_304_144`, 180/180 identical.
- **Outside the sweep:** the L72 lavachain leg that motivated the switch (`wasm-exit-72`, whole-game walk) is not a
  phase-sweep leg here. Its page arrivals (`level_72__r0c11 …`, `level_72__r16c0 …`) are statically `clear` and done.

## 8. What the brief got wrong (measured)

- **"If the hole is in an always-on path (the PHASE arm's own partial), put the fix behind a NEW OFF switch":** the fix
  already exists behind an OFF switch, `PHASE_PARTIAL_PREFIX`. It is in the brief's own env set (the axe-hitplan
  `env-onwba-rp.txt` starts with it).
  - So "measure with the axe-next / axe-hitplan env" measures the hole already closed: 0 unprobed keeps by construction,
    and the sweeps confirm 0.
  - The hole is visible only with that one switch removed (the `nopre` arm).
- **"`PHASE_SERIES_PARTIAL`" as a candidate:** it has no hole. Its keep probes exactly the prefix it drives (40 drives,
  0 hits).
- **"Count plans that ship with a model-known hit":** 0 in every arm. In the PHASE arm the hole's failure is not a hit
  plan but a **refusal**. The drive takes the hit inside `solveSegment`, and the next walk's gate refuses where the
  knocked-back player stands. That is the same shape the L72 report measured. The AXE partial's hole differed: it
  shipped 2 hit plans (axe-hitplan, d 9 and 99).

## 9. Residue / hand-overs

- **For the planner: `PHASE_PARTIAL_PREFIX` is the switch for this.**
  - The L102-arrival leg's phase sweep is a second measured case for it, after L72: 108 → 0 stall hits, 16 → 58
    hitless, none lost.
  - If a pinned witness is wanted, axe-next's `requests[0]` at d 0 is the smallest: OFF refuses at the gate after
    `{at 32, ticks 80}`; ON solves hitless.
  - Both arms carry the brief's full set. Whether the witness still holds with fewer switches (for example without
    `PARTIAL_DODGE_REPROBE` or `PHASE_SERIES_PARTIAL`) was not isolated here.
- **A model-known hit plan not traceable to any partial** (for the hit-plan owner, not this slice): on
  `level_105 <- in_L106_256_0 -> exit:out_teleporter_224_64` at d 40 and 130 (the period is 90), 391 t, 1 hit by
  `jellyfish@120,72` at t225, the same in both arms. Request: `page/sw-phase-on`'s capture of that leg, `requests[0]`.
  The full capture is not committed (3 MB); `page/req-phase-on-kept2.jsonl.gz` holds only the two keep legs.
- **The audit's structural point stays:** `stallHere` never asks `stopWhen`. Every keep that reads `stopped` must
  re-probe what it drives. After this audit, all 10 do, given `PHASE_PARTIAL_PREFIX` ON. A new caller of
  `previewWalk({stall, stopWhen})` inherits the trap.
- **Train tier:** not owed, because no solver code changed.
- **Cleanup:**
  - the scratch worktree was removed and pruned, its symlinks unlinked first;
  - the dev server I started (`serve-nocache.py 8000`) was stopped by PID;
  - scratch files stay in the scratchpad.

  Nothing else was created outside it except the committed files.
- No whole-game walk, no pytest, no vitest, no `standing-values --write`.
