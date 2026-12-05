# Seedling hammer-phase — previewWalk cross-derivation cache (`seedling-hammer-preview-cache`)

Opus slice, cloud. Planner: `seedling-hammer-phase-planning-22`. ⚖ Approved by the user 2026-12-05: *"previewWalk
cross-cache"* (measure first, switch-guarded OFF). No planner follow-up arrived during the slice; only the brief was
followed.

## 1. SHAs

| | |
|---|---|
| start (base) | `2506a1fd9b` (`hammer-stack-off4` = main `176ef1c2ae`, train 308, + the five OFF hammer switches) |
| branch | `claude/seedling-previewwalk-cache-a799yb` |
| head | this report's commit. It holds the report and its evidence only. **No code change.** |

## 2. The answer

**STOPPED at the brief's step 4. No switch was added.** An exact cache (one whose key covers everything the walk
reads) would reuse about **1% of the preview states** on the L40 chest retry, which is about 1–2 s of a 115–129 s solve.
The other half of the walks do repeat, but those repeats are not equal by construction.

**The one thing to know first:** the repeated walks are not repeated *across derivations*. Within one anytime pass, no
`deriveStrike` walk is ever asked twice. Each walk is asked **exactly twice in the whole solve**: once in the `dashless`
pass and again, 1,654 walks later, in the `full` pass, on a different run object.

- The two walks of a pair differ in one input the walk reads: the strike policy's `allowDash` (`false` in the
  dashless pass, `true` in the full pass).
- Their outputs were byte-identical on every pair measured (4,975 pairs, 0 mismatches), but that agreement is
  empirical. On 19:2, 1,583 of the 1,637 dashless walks reach an `allowDash`-dependent decision whose input really does
  differ under `true`.
- So a cache that reused these walks would rely on measured agreement rather than on its key. Under the no-hit logic
  and the brief's rule that answers must not move, I did not build one.

A second, independent blocker: there is no sound run key for this cache.
- `run.stateDigest()` was certified for the *escape's* reach.
- Its `DIGEST_EXEMPT` list leaves out state that `previewWalk`'s forecasts read: `chaserStates`, `arrowTrapStates`,
  `spitStates`, `placedGrenadeStates`, `wallFlyerStates`, `drillStates`, `bombStates`
  (`levelRunStateDigest.test.js:227-250`).
- A preview-reach digest would be a `levelRun.js` change, which is outside this slice. See §9.

Solved and hitless counts are unchanged: there is no code change.

## 3. The reproduction (measured at `2506a1fd9b`, node 22, one process each unless noted)

**Acceptance md5 at base:** `391322d681b7aa0229d94b3f6906d024` (60 s), equal to the brief's value.

**19:2 with `SEEDLING_HAMMER_RUNG_STALL_SHARE=1`** (`evidence/replay1.mjs`, `--cpu-prof`):
- plan `313c073d8b95`, work 1968, trace `4cbcea83d06a`;
- 129.2 s profiled (113–123 s unprofiled across my probe runs, with 0–3 other processes on the box);
- RSS high-water 471 MB.

| inclusive | share | frame |
|---|---|---|
| 97.9 s | 75.6% | `execKillByPressOnce` |
| **78.3 s** | **60.5%** | **`previewWalk`** |
| 77.2 s | 59.6% | `deriveStrike` (nearly all of it is `walkTo → previewWalk`) |

This confirms the chest-speed report's "≈57%" (`evidence/prof/A1-19-2-stallshare-ON.summary.txt`).

**Where the repeated walks come from.** Every `deriveStrike` walk was censused through its own sink
(`STRIKE_WALK_TRACE.sink`).
- Key: `run.stateDigest()` + body + cell + armed.
- Result hash: `truncated` + every sample's (tick, x, y, held) + `unsafe` + `previewStrikes`.

A1 19:2 (`evidence/out/A1-19-2-repeats.txt`, `probe2.mjs`):
- 3,308 walks with 602,462 samples, which is 89% of the 675,102 metered states.
- 1,654 keys repeat. **Every repeat is exactly 1,654 walks after its first ask** (min = median = max).
- Each repeat is on the second of only two run objects. The first half of the walks is the `dashless` pass and the
  second half is the `full` pass (`ANYTIME_PASSES`; work 976 + 992).
- No key repeats within a pass.

**Strict key against loose key** (`probe3.mjs`; strict adds the walk's `strikeFor().strike.allowDash`):

| request | deriveStrike walks | samples | strict hits (samples) | loose hits (samples) | mismatches |
|---|---|---|---|---|---|
| A1 19:2 `Level 040 - Chest` | 3,308 | 602,462 | **17 (6,787 = 1.1%)** | 1,654 (301,231 = 50%) | 0 / 0 |
| M1 19:2 `Level 040 - Chest` | 3,312 | 602,572 | 17 (6,787) | 1,656 (301,286) | 0 / 0 |
| A5 19:2 `Level 040 - Chest` | 3,330 | 607,130 | 17 (6,787) | 1,665 (303,565) | 0 / 0 |
| A5 18:8 `Level 039 - Totem Part 72,40` | 86 (unarmed) | 4,124 | 8 (606) | 8 (606) | 0 / 0 |
| A2p 32:12 `Level 040 - Totem Part 64,144` | 50 | 1,372 | 0 | 0 | — |
| 9 others (below) | 0 | 0 | — | — | — |

- The 17 strict hits are the unarmed walks: 34 per request, half repeated across passes.
- The 9 requests whose solves never call `deriveStrike`'s walk:
  - A2p 32:9 and 32:7;
  - A5 24:14 `Level 089 - Feather`;
  - A5 37:5 and 37:7 `Level 068 - Health`;
  - A5 38:4 and 38:13 `Level 071 - Chest`;
  - A5 39:1 `Level 074 - Darkshield`;
  - P1 34:6 `Level 043 - Wand`.
- Answers, work and traces on all 14 requests match the captured re-measure-14 replays (`evidence/out/census-14.txt`).

**Is the loose reuse exact by construction?** No. I ran a scratch counterfactual (`scratch-measure.patch`, since
reverted; `probe4.mjs`) at the policy's only `allowDash` read that a walk without a `dashPlan` can reach
(`strikePolicy.js`'s `const forecast = (slash && allowDash) ? slashPressForecast(…) : null`). In each dashless walk it
computed the forecast `allowDash: true` would have taken and compared the inputs of the decision.

The decision inputs compared were:
- a `gated` / `swallowed` early return;
- the swing scale handed to `strikeCandidates`;
- `wouldDash` with a body chosen.

On A1 19:2 (`evidence/out/A1-19-2-allowdash-counterfactual.txt`):
- Of 1,637 dashless armed walks, **1,635 reach the read with a live slash**.
- **1,583 have a differing decision input.**
- Only 54 walks (8,531 samples, 1.4%) are `allowDash`-independent by this test.

The full pass's walks still came out byte-identical. In this room the differing input never changed the keys held
(for example, `STRIKE_NONE` either way), and that is a fact about this room, not about the key.

## 4. Design, change, OFF identity

**No change was made**, so there was no switch and no OFF/ON pair to compare. Acceptance md5 at base and at head is
`391322d681b7aa0229d94b3f6906d024` (head = base + docs only).

**The exact design**, as far as it was taken before the stop:
- **The re-charge is not the obstacle.** A hit can re-charge the meter identically:
  - `meterPreviewStates(samples.length)` with the stored length;
  - the same `progressHeartbeat('preview-sample')` count;
  - `progressPreview(run, samples)`.
- **The key is the obstacle.** It needs both:
  - a run key that covers the forecasts' state (§2);
  - the strike policy's construction (`allowDash` among it).
- With both in the key, the reuse is the strict column above: **≤ 1.1% of 19:2's preview samples, 0 on 11 of the 14
  requests.**
- Adding a policy-side "`allowDash` not consulted" witness would recover only another 1.4%, and it would put a new
  branch in `strikePolicy.decide`'s hot path.
- A ceiling of about 2.5% of `previewWalk`'s 60% is about 1.5% of wall. That is not worth a new switch, a new
  key-soundness obligation, or a hot-path hook.

## 5. Rows and bounded vitest

- None. No code changed, so no row is owed.
- No vitest was run: no file under test changed, and ruling 52 forbids the unfiltered run.
- No regeneration was owed: the solver surface is unchanged, and no docs under `docs/json/developer/procgen/` changed.
- The measurements above are the rows: 14 captured requests, every answer, work and trace equal to re-measure-14's.

## 6. Page play / game witness

None. The brief asked for none, and nothing changed.

## 7. Census: which seed-1 divergence-sweep legs can it move

**None.** There is no code change.

If the pass-level lever in §9 is taken later, the legs whose solve runs the press kill's `deriveStrike` in both anytime
passes are the ones it could speed up. Here those are the L40 chest legs:
- `level_40__r26c13 <- in_L39_144_0 -> location:Level 040 - Chest`
- `level_40__r26c13 <- in_L43_176_464 -> location:Level 040 - Chest`

As in the chest-speed report, I have not established which sweep leg's request equals the walk's 19:2 retry.

## 8. What the brief got wrong (measured)

- *"Its per-cell walk cache is per-derivation only. A cross-derivation cache…"* and *"same start state/target/budget
  across derivations?"*
  - **No.** Within one pass, no derivation repeats a walk (0 within-pass repeats on 19:2, ×3 requests).
  - The whole repetition is **cross-pass**: the `full` pass re-derives every strike the `dashless` pass derived, on its
    own run, with a strike policy built with `allowDash: true` instead of `false`.
- *"keyed on everything the walk reads (run state digest, …)"*
  - The only run digest there is, `stateDigest`, is the escape's. It excludes the chaser, arrow, spit, grenade,
    wallflyer, drill and bomb state that the preview's forecasts read.
  - Measured agreement under it (0 mismatches) is not a proof.
- *"answer, trace, work units identical ON vs OFF on 19:2, M1, and ≥10 more requests"*
  - 9 of the 12 other captured requests make no `deriveStrike` walk at all, so a cache there could only ever be idle.
  - `previewWalk`'s states on those requests come from other callers (`walkTo`'s probe and the detours), which this
    census did not key.

## 9. Residue / hand-overs

1. **The real lever is pass-level, not walk-level (js / anytime-pass owner, report only).**
   - On the L40 chest retry the `full` pass replays the `dashless` pass's press kill walk for walk.
   - That is half of `previewWalk`'s 60%: about 30% of the solve's wall, ≈35–39 s of 115–129 s in node.
   - Reusing it soundly is a question about the passes: when may the full pass adopt a dashless segment whose plan
     pressed no dash and whose policy never let `allowDash` decide?
   - That question changes what work units count, so it is a budget and answer question for the planner and the user,
     not a cache.
2. **A preview-reach run digest (levelRun / fidelity owner).**
   - Any future cross-run preview cache needs `stateDigest` extended to the per-visit maps the forecasts read (the
     seven named in §2), or a sibling `previewDigest` with its own census row in `levelRunStateDigest.test.js`.
   - Not done here: `levelRun.js` is outside this slice's boundaries.
3. **Nothing to land.** The branch holds this report and its evidence only
   (`CC/docs/cloud-reports/seedling-hammer-preview-cache-evidence/`, see its `README.md`):
   - the probes;
   - the scratch patch that was used and reverted;
   - every output line quoted above;
   - the profile summary.
