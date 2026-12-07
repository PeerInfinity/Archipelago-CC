# seedling-hammer-l69-s2 — the S2-checkpoint browser check at L69 (WBA + LIGHTS ON)

Slice `seedling-hammer-l69-s2` (Opus, cloud), planner `seedling-hammer-phase-planning-23`. ⚖ Approved by the user on
2026-12-06 (*"Flip LIGHTS + WBA together (Recommended)"*, confirmed as *"WBA+LIGHTS flip prep"*). MEASURE ONLY. No planner
follow-up arrived during the slice.

## 1. SHAs

- Start: `origin/main` @ `aa20c96f70` (train 321, hammer-stack-off6).
- Branch: `claude/seedling-s2-checkpoint-browser-lqji7f`.
- Head: the commit carrying this report. Evidence commit `fb7ea9c9`. No code commit: nothing under `frontend/` or
  `scripts/` changed.

## 2. The answer

**No switch; no code change.** With the WBA group + `LIGHTS_ROLLOUT_SHARE` ON, the page **finished L69 3/3**, exactly
as OFF did 3/3. Every run reached `Level 069 - Lights` with **0 hits**, no death, no halt, no retry, no fallback, no
refusal and no backstop. The solve wall per request was **7.7–10.2 s ON against 26.5–45.3 s OFF**.

**Verdict for the flip:** in the page, WBA + LIGHTS ON finish L69 at least as reliably as OFF (3/3 vs 3/3, 0 hits
each), and faster. On every perTick seen in both envs (0 and 1), ON plays the same plan as OFF. Nothing here argues
against the flip.

**The one thing to know first:** one checkpoint resumes to the SAME request every time (the same staging digest
`00d761d3f006…`, the same request identity `1f353123a1b0…`, seam 5053). The plan still varies, 547 / 681 / 770 t,
with the 0–2 idle ticks (`perTick`) the page runs between the boot and the ask. That is the arrival-clock chaos
l69-lights measured, and it is not WBA's. At an equal `perTick` the two envs give the same plan.

A second thing, found on the way: **the S2 resume cannot resume this checkpoint by itself.** Its AP step publishes the
record's checks in SORTED order. Four chests (L12/L15/L46/L48) then arrive before the checks that make them
accessible, are rejected `not_accessible`, and the resume refuses at step `ap` (§3, §9). I worked around it in the
driver; the fix is a hand-over.

## 3. The reproduction (measured)

**Getting to L69.** Walking there was not an option: the whole-game walk takes ~85 min on CI and stops at L75
(whole-game-wasm-remeasure-15). So the arrival was **staged, then crossed for real, and the recorder took the
checkpoint**. Driver: `evidence/l69drive.mjs.txt`. The page was `http://localhost:8000/frontend/` (the ES modules) on
the JS runtime with the solver walk on, using the whole-game walk's preset `seedling_playthrough` seed 1
(`AP_14089154938208861744`). The box lock was held for every browser run.
1. **The AP state** = the route's `sphere_locations` through sphere `8.8` (64 locations, `evidence/checks.json`),
   checked in ROUTE order: 31 item locations through `user:locationCheck`, the game's own report path, so the items reach
   the page by the adapter's inventory queue, and 33 event locations through `glue.collectEvent`, both as the S2 resume
   does. The 64 items equal, as a multiset, the inventory the divergence sweep stages for leg
   `level_69 <- in_pit_L70_3_8 -> location:Level 069 - Lights` (`seedling-divergence-legs.mjs --presets=seedling_playthrough
   --carry-route-flags`; that leg stages no events). So this is the state whose sweep runs carried the 2-of-3 timeout risk.
2. **Into L70** by the Tools teleport (`glue.teleportTool({region:'level_70'})`: the AP move plus the arrival path).
3. **Across the pit for real.** `bot.walkToExit('level_70 -> level_69')`: the page solved `reach-pit` (105 t) and fell
   in. The glue's arrival boot was at level 69 (48, 128), `arrivedFrom {exit_id: in_pit_L70_3_8, source_region: level_70}`.
   That is the sweep's own arrival spot for the leg.
4. **The recorder** stored it as entry #2 (64/92 checks, sphere 9.1, clock 5053, `walking: true`). Its first request and
   first target (`Level 069 - Lights`) filled in when the bot was sent there. The record is
   `evidence/l69-checkpoint-record.json` (`cp.ctor` 69:(48,128), `time` 5053, `rngState` 92935448, staging digest
   `00d761d3f006ad1c5e48ce1960c1`).

**Why it is the same state as a walked arrival, as far as L69 reads it:** the AP checked set and the item flags are the
route's at that sphere. The arrival is a real pit crossing into the door's own spawn. L69's persistence is untouched
(nothing in L69 was played before). What differs from a walked game is the clock (5053 here) and other levels'
persistence flags, which L69 does not read. The sweep's staging differs from a walked game in the same way.

**The resume's refusal** (`evidence/js-OFF-noprestage.*`, and the first OFF attempt before the workaround): a fresh page,
`resumeSeedlingCheckpoint(panel, record)` → `{ok:false, step:'ap', reason: "the AP state did not settle: Level 012 -
Chest, Level 015 - Chest, Level 046 - Chest, Level 048 - Chest still unchecked …"}`. The state manager logged
`checkLocation … rejected: not_accessible` for each. Cause: `makeCheckpointRecord` sorts `ap.checked`, and
`resumeSeedlingCheckpoint` step 2 publishes the missing checks in that order, so a check is published before the event
or key that makes it accessible.

**The workaround (measurement only):** before calling the resume, the driver checks the SAME 64 locations in route order
on the fresh page. The resume's AP step then has 0 missing, and its `refuse` / `items` / `arrival` / `events` / `report`
steps run unchanged. Its own refusal ("already holds checks the checkpoint does not") cannot fire, because the set is
the record's exactly.

## 4. Design + change, OFF identity

No design, no change, no switch (MEASURE ONLY). Acceptance md5 at the base `aa20c96f` =
**`391322d681b7aa0229d94b3f6906d024`**. Head equals base in every tracked code file, so the head value is the same
`391322d681b7aa0229d94b3f6906d024`. Both equal main's since train 112.

## 5. Rows + bounded vitest runs

No code, so no rows were added and no vitest was run (nothing touched for vitest to check). The page runs are the
measurement:

**Resume runs: one checkpoint, a fresh page each, `?seedlingSolverEnv=` per env** (ON =
`SEEDLING_AXE_TIMING_SWORD_SWAP=1;SEEDLING_PRESS_GLIDE_FOLLOW=1;SEEDLING_SPEAR_PRESS_GATE_WAIT=1;SEEDLING_WALK_BLADE_ARM=1;SEEDLING_LIGHTS_ROLLOUT_SHARE=1`;
the ON pages' solve worker URL carries all five, see `js-ON-1.console.log`). Order: OFF-1, ON-1, OFF-2, ON-2, OFF-3,
ON-3, on a 4-core container, one page at a time.

- *solve wall* = from the request (`solving …`) to `solved …`, the page's wall.
- *worker ms* = the `solve N ms` the solved line carries.
- *leg* = from `walkToLocation` to the Lights check.
- *seam* = the request's `staging.seam.time`.
- *perTick* = the idle ticks between the boot and the ask.

| env | run | resume | seam / perTick | Lights reached | solve wall | worker ms | plan (final pass) | leg wall | hits | backstop / retry / refusal |
|---|---|---|---|---|---|---|---|---|---|---|
| OFF | record (not a resume) | — | 5053 / 3 | yes | — | 16381 | 567 t (full) | 50.8 s | 0 | none |
| OFF | 1 | ok, staging ✓ | 5053 / 0 | yes | 32.6 s | 14652 | 681 t (full) | 55.3 s | 0 | none |
| OFF | 2 | ok, staging ✓ | 5053 / 2 | yes | 45.3 s | 14735 | 770 t (dashless) | 71.0 s | 0 | none |
| OFF | 3 | ok, staging ✓ | 5053 / 1 | yes | 26.5 s | 5907 | 547 t (dashless) | 46.0 s | 0 | none |
| ON | 1 | ok, staging ✓ | 5053 / 0 | yes | 10.2 s | 4314 | 681 t (full) | 33.0 s | 0 | none |
| ON | 2 | ok, staging ✓ | 5053 / 1 | yes | 7.7 s | 2003 | 547 t (dashless) | 27.2 s | 0 | none |
| ON | 3 | ok, staging ✓ | 5053 / 0 | yes | 9.8 s | 4159 | 681 t (full) | 32.5 s | 0 | none |

- One request per run (`clear-tag`, budget 640, attempt 0), identity `1f353123a1b0d9127e62e658fc0d` in all seven.
  That is the recorder's `firstRequestDigest` input (`solveRequestIdentity` leaves out `perTick`/`live`).
- Every resume took all six steps. The resume's digest and the page's `arrivalStagingDigest()` both equal the recorded
  `00d761d3f006ad1c5e48ce1960c1`.
- **Same-perTick pairs:** perTick 0 → OFF 681 t / ON 681 t ×2 (solve wall 32.6 s → 10.2 / 9.8 s). perTick 1 → OFF
  547 t / ON 547 t (26.5 s → 7.7 s). perTick 2 was drawn only OFF (770 t, 45.3 s).
- Means: OFF solve wall 34.8 s, ON 9.2 s; OFF leg 57.4 s, ON 30.9 s.
- No run came near the 300 s backstop. The worst page solve was 45.3 s (OFF, 770 t).

**Wasm (step 3): cannot.** The S3 Checkpoints section and S2's `resumeContextRefusal` are JS-only by ruling (*"JS now,
wasm later"*). On the wasm transport the resume refuses by name ("…a checkpoint resumes on the JS runtime only"), and
the in-app row `seedling-wasm-runtime-checkpoints-js-only` pins that (*Resume is refused by name: "JS runtime only"*). No
wasm run was made. The wasm page evidence for these legs is l69-lights' §5 (24 legs, all `done`, 0 hits).

## 6. Page play / game witness

The six resume runs and the record run (§5) are the play: seven fights on the JS runtime page, each ending in the
game's own `persistence cleared — level 69 tag 0` and the AP check `Level 069 - Lights`, with `run.damage.hits` 0
throughout (polled every 100 ms). No new plan needs a witness, because nothing changed.

## 7. Census: which seed-1 divergence-sweep legs the change can move

None. There is no change. The legs this check speaks for are the two that start at this arrival:
`level_69 <- in_pit_L70_3_8 -> location:Level 069 - Lights` (measured here) and
`level_69 <- in_pit_L70_3_8 -> exit:out_lightbosscontroller_72_72` (same arrival and fight, not played here). The flip's
CI legs (×3, WBA + LIGHTS ON) are the planner's.

## 8. What the brief got wrong (measured)

1. **"Resume it on a fresh page" does not work as-is at this checkpoint.** `resumeSeedlingCheckpoint` refuses at its
   `ap` step on a fresh page: 4 checks rejected `not_accessible`, because its sorted publish order is not an accessible
   order (§3). Measured twice (`js-OFF-noprestage`, and the first OFF-1 attempt). The runs above pre-stage in route
   order first.
2. **"Record per run … the seam tick at arrival"**: on a resume the seam is the CHECKPOINT's (5053 in every run). The
   run-to-run variation the brief is after comes from `perTick` (0–2 idle ticks before the ask), not from the arrival
   seam. Both are tabled.
3. **"3. If the wasm runtime can resume the same checkpoint"**: it cannot, by ruling (§5).

## 9. Residue / hand-overs

- **HAND-OVER (flashPanel, checkpoints owner): the resume's AP step must publish in an accessible order.**
  `seedlingCheckpointResume.js` step 2 publishes `record.ap.checked`, which `makeCheckpointRecord` sorts. Any checkpoint
  deep enough that some check needs an event or key that sorts later refuses on a fresh page. Today's rows only resume
  a 1-check record, so they cannot see it. Rows for a fix:
  - (a) this record (`evidence/l69-checkpoint-record.json`) resumed on a fresh `seedling_playthrough` page must take
    all six steps;
  - (b) a node test: a record whose sorted order puts an item check before its gating event must settle.

  Two candidate fixes: publish in sphere/route order, or retry the rejected checks until a pass makes no progress. Not
  this slice's to touch (`flashPanel/*`).
- **The recorder's entry numbering.** On a teleported game, the L70 arrival was entry #1 and the pit arrival #2. The
  teleport's no-door arrival was recorded as a checkpoint. That is information, not a defect claim: the brief's rule
  ("a different `arrivedFrom`") allows it.
- **Plan chaos by perTick** (547–770 t from one checkpoint) is l69-lights' residue ("the sortie greedy's chaos"),
  untouched. A checkpoint makes it reproducible per perTick, which may help whoever owns it.
- The dev server this slice started on :8000 was stopped by PID at the end.
