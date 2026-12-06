# seedling-hammer-l69-lights — L69 Lights solve cost (measure first, switch OFF)

Slice `seedling-hammer-l69-lights` (Opus, cloud), planner `seedling-hammer-phase-planning-22`. ⚖ Approved by the user on
2026-12-05: *"Measure-first slice (Recommended)"*. No planner follow-up arrived during the slice.

## 1. SHAs

- Start: `origin/main` @ `f0a80964d8` (train 310).
- Branch: `claude/seedling-l69-lights-cost-u6rugx`.
- Head: the commit carrying this report (code head `d5d0c7b79b`; the switch is `78bd1689d7`).

## 2. The answer

**Switch: `LIGHTS_ROLLOUT_SHARE` (`SEEDLING_LIGHTS_ROLLOUT_SHARE=1`), OFF.** It does not change the answer at all: the
same plan, the same trace hash, the same work and hit verdict per pass, on every arrival clock measured (25 + 25 for
leg 570 in both envs, 41 for leg 569). The solve wall falls to **0.30–0.49×** (leg 570, node: sum over 25 clocks
1180 s → 414 s; worst clock 116 s → 41 s). Every page leg played, OFF and ON, ended `done` with 0 room hits.

**The one thing to know first:** WBA does not make L69's plan longer. WBA ON and OFF give **bit-identical** solves of the
leg-570 request at all 25 arrival clocks (answer and trace). L69's plan length, and its solve wall, are a function of
the arrival game clock (`staging.seam.time`): 532–779 t final (532–945 t per pass) and 24–118 s of node wall within 25
consecutive clocks. The CI row that timed out with WBA ON (760 t) is the clock 5591 draw (760 t in BOTH envs here). The
leg-570 risk is therefore not WBA's: OFF carries it too, at the same clocks. The switch removes most of it.

## 3. The reproduction (measured)

**Capture.** Leg list as the sweep builds it (`seedling-divergence-legs.mjs --presets=seedling_playthrough --blocks
--carry-route-flags`, `pickLegs` ids=570 → key `level_69 <- in_pit_L70_3_8 -> location:Level 069 - Lights`), then
`probe-seedling-divergence-sweep.mjs --mode=inv --page=seedling_bot_ap_p4h --page-legs=1 --capture-requests` in this
container (headless logic-only, 4 cores). One solve request per leg; `budgetWork` 640, `upgradeWindowWork` 85.

| run | seam.time | dashless | full | answer | solve | leg | hits |
|---|---|---|---|---|---|---|---|
| OFF group | 5582 | 687 t, 24 u, 14.8 s | 648 t, 44 u, 16.0 s | 648 t | 30.8 s | 54.5 s `done` | 0 |
| WBA group | 5576 | 559 t, 20 u, 9.1 s | 555 t, 41 u, 9.8 s | 555 t | 18.9 s | 39.3 s `done` | 0 |

`replay-seedling-solve-request.mjs` reproduces both answers exactly in node (OFF `f5c50e1d4f04`, 687 → 648 t; WBA
`b661e284c086`, 559 → 555 t), so the solve is a function of the request.

**Seam-time census** (`--seam-time-sweep=-12..12` on the 5582 request, 2 jobs per env, the two envs at once on 4 cores):
per pass 532..945 t, final 532..779 t (median 570), work 61..80 units, wall 24.2..116.3 s OFF. WBA vs OFF: 25/25 equal
answer AND trace. A selection (full table in §5):

| seam | passes (d/f) | final | work | OFF wall | WBA wall |
|---|---|---|---|---|---|
| 5576 | 559/555 | 555 | 61 | 24.8 s | 24.4 s |
| 5582 | 687/648 | 648 | 68 | 52.9 s | 52.7 s |
| 5591 | 779/760 | **760** | 74 | 72.6 s | 76.3 s |
| 5592 | 779/945 | 779 | 80 | **116.3 s** | **117.8 s** |

**Profile** (`profile-seedling-solve-wall.mjs`, seam 5582, OFF, solo: wall 47.6 s, work 68):
- 99.6 % of the wall is TWO gaps between deadline-site asks, both `walk → walk`, one per pass (24.8 s, 22.7 s): the
  `lights` verb runs inside one `walk` stretch, so the work clock (68 units over 47 s) never sees it.
- The top three consumers (inclusive, of 42 061 1-ms samples):
  1. **The Lights portfolio's forecast** — `execLights` → `rolloutLightsFight` (94.1 %, 39.5 s) → `planLightsSortie`
     (93.4 %) → `forecastPlan` (91.2 %) → `forecastTick` (88.1 %). Each pass rolls the WHOLE fight out once per tie order
     (`LIGHTS_VERB.tieOrders`, two), and every decision forecasts up to 31 waits × 4 directions × 10 legs × 2 (back) candidates
     from scratch.
  2. **The player's physics inside those forecasts** — `levelRun` `step` (`previewStepper`) 43.1 %: `playerPhysicsV2.step`
     40.8 %, `resolveTerrainState` 13.2 %, `nearestTileScan(Indexed)` 12.6 % (self 4.7 s), `assertNormalizedLiveOpts`
     (self 2.1 s).
  3. **The fight's entities inside those forecasts** — `stepLightBossShot` (self 2.8 s), `stepLightBossFlier` (1.5 s),
     `moveAxis` (1.6 s), `lightsShieldBump`/`shieldBumpTouches` (2.7 s), `flyPattern` (0.9 s), musl trig (~2.9 s); plus
     `forecastTick`'s own allocations (self 4.9 s) and GC (2.4 s).
- **The dash scan is not the cost.** The full pass's dash work is 23 previews / 660 states (the dashless pass: 1 / 40). The
  full pass costs what the dashless one does because it reaches the fight at another tick and forecasts it all again.
  The page's "Now looking for sword-dash shortcuts" stretch is the full pass re-forecasting the Lights fight.

## 4. Design + change, OFF identity

`frontend/modules/seedlingDemo/lightsRolloutShare.js` (the switch, `withLightsRolloutShare`, a counter instrument) and
three new functions in `lightsVerb.js` with ONE call site (the portfolio in `execLights`). Two exact shares:

1. **The tie orders share a trunk** (`rolloutLightsFightShared`). The orders differ only in which of a tied `back` /
   `!back` sortie they keep. `planLightsSortieOrders` forecasts every candidate ONCE and applies each order's own update
   sequence to the same results, so entry k equals `planLightsSortie(s, {...env, tieOrder: orders[k]})`. The rollouts run
   as one until their picks differ, then fork (a clone per distinct pick). Both witnessed portfolio solves fork once.
2. **The legs share a prefix.** For one (wait, direction), candidate leg n opens with n ticks of the same held direction,
   with no pending test and no press (the `tests.length` / `slashTimer` guards) — so it lands and kills nothing. It is
   stepped once; each candidate's remainder is forecast from a clone (`forecastPlanFrom`). A hit in the prefix ends every
   longer leg, as each would have been hit there.

No search bound, candidate, order or tie-break changes; nothing is metered differently (no budget sees a different
count). ⛓ Thread: read only inside `solveSegment` (the worker and node); no main-thread mapper reads it, so
`?seedlingSolverEnv=SEEDLING_LIGHTS_ROLLOUT_SHARE=1` is the whole page wiring. ⚖ No single-game constant: the code reads
the verb's own bounds and the fight clone only.

**OFF identity:** acceptance md5 at base `391322d681b7aa0229d94b3f6906d024`; at the switch commit
`391322d681b7aa0229d94b3f6906d024` (equal; = main's since train 112). `solverBot.js` is not touched.

## 5. Rows + bounded vitest

**Node census, leg 570 (request at 5582, clocks 5570..5594): OFF vs ON in each env.** Identity = same answer sha,
same trace sha, same `passes` (ticks, work, kind, model hits). 2 jobs per arm, two arms at once.

| env | identical | wall sum | worst clock | ON/OFF per clock |
|---|---|---|---|---|
| OFF group | 25/25 | 1179.6 s → 414.0 s | 116.3 s → 41.3 s | 0.30..0.49 |
| WBA group | 25/25 | 1189.4 s → 406.6 s | 117.8 s → 42.1 s | — |

| seam | d/f ticks | final | OFF | ON | WBA | WBA+ON |
|---|---|---|---|---|---|---|
| 5570 | 704/551 | 551 | 51.8 s | 19.2 s | 57.0 s | 21.3 s |
| 5571 | 559/689 | 559 | 49.0 s | 24.1 s | 47.6 s | 23.0 s |
| 5572 | 665/532 | 532 | 33.4 s | 11.9 s | 32.4 s | 11.4 s |
| 5573 | 572/548 | 548 | 24.2 s | 10.1 s | 27.7 s | 9.9 s |
| 5574 | 571/549 | 549 | 26.0 s | 8.7 s | 26.4 s | 8.8 s |
| 5575 | 558/692 | 558 | 38.6 s | 13.6 s | 35.7 s | 13.4 s |
| 5576 | 559/555 | 555 | 24.8 s | 9.7 s | 24.4 s | 8.4 s |
| 5577 | 570/552 | 552 | 25.0 s | 9.7 s | 26.7 s | 9.1 s |
| 5578 | 570/802 | 570 | 47.6 s | 21.0 s | 50.3 s | 16.7 s |
| 5579 | 570/806 | 570 | 70.5 s | 26.5 s | 73.2 s | 26.1 s |
| 5580 | 688/682 | 682 | 57.6 s | 19.7 s | 54.2 s | 19.3 s |
| 5581 | 687/643 | 643 | 48.7 s | 15.7 s | 49.1 s | 14.4 s |
| 5582 | 687/648 | 648 | 52.9 s | 15.7 s | 52.7 s | 15.4 s |
| 5583 | 775/648 | 648 | 59.3 s | 19.0 s | 58.9 s | 19.4 s |
| 5584 | 693/648 | 648 | 46.5 s | 14.8 s | 44.6 s | 14.5 s |
| 5585 | 587/556 | 556 | 28.0 s | 8.7 s | 28.4 s | 9.4 s |
| 5586 | 676/545 | 545 | 35.3 s | 11.2 s | 35.2 s | 11.5 s |
| 5587 | 594/648 | 594 | 45.7 s | 14.2 s | 41.9 s | 12.4 s |
| 5588 | 647/680 | 647 | 50.4 s | 16.9 s | 51.3 s | 15.9 s |
| 5589 | 641/692 | 641 | 37.0 s | 11.5 s | 35.3 s | 12.6 s |
| 5590 | 630/691 | 630 | 36.6 s | 11.0 s | 39.4 s | 11.4 s |
| 5591 | 779/760 | 760 | 72.6 s | 24.8 s | 76.3 s | 24.2 s |
| 5592 | 779/945 | 779 | 116.3 s | 41.3 s | 117.8 s | 42.1 s |
| 5593 | 780/681 | 681 | 56.0 s | 21.3 s | 56.9 s | 21.0 s |
| 5594 | 771/567 | 567 | 45.7 s | 13.7 s | 46.2 s | 15.0 s |

**Node census, leg 569** (`level_69 <- in_pit_L70_3_8 -> exit:out_lightbosscontroller_72_72`; its first request,
captured at 5594, replayed at 5552..5592; OFF group env; 2 jobs per arm, both arms at once): **41/41 identical** (answer,
trace, passes). Wall sum 2042.8 s → 674.1 s; worst clock 5554 (797/1162 t) **166.7 s → 47.3 s**. Final plans 481..798 t
where both passes answer. Three clocks hold refusals in BOTH arms (pre-existing, §9): 5558 (no plan: the dashless pass
spends the 640-unit budget at `crusher-fork`, work 641), 5572 (full pass refused, work 270; the dashless 678 t stands),
5589/5590 (full pass 490 units for a 719/718 t plan the dashless pass beats).

**Page rows** (wasm p4h, headless, `--page-legs=1`, legs 569 + 570 per run, 4 arms × 3, in that order per round). Each
run lands at its own arrival clock, so the per-arm means mix clocks; the same-clock pairs are the clean comparison.
`solve` = the leg's fight-solve passes (dashless + full, the worker's ms); every row `end: done`, `roomHits.max` 0.

| arm | leg 570 runs (seam: ticks, passes wall, leg wall) | leg 569 runs (seam: ticks, passes wall, leg wall) |
|---|---|---|
| OFF | 5569: 545 t, 26.9 s, 46.9 s ¹ · 5573: 548 t, 19.0 s, 39.3 s · 5593: 681 t, 36.6 s, 61.4 s | 5532: 594 t, 41.4 s, 63.3 s ¹ · 5574: 559 t, 16.7 s, 38.2 s · 5569: 551 t, 22.0 s, 42.8 s |
| ON | 5577: 552 t, 6.3 s, 29.3 s · 5576: 555 t, 5.7 s, 27.9 s · 5583: 648 t, 12.5 s, 38.4 s | 5554: 797 t, 43.9 s, 74.8 s ² · 5579: 582 t, 14.4 s, 35.6 s · 5582: 658 t, 10.2 s, 37.1 s |
| WBA | 5531: 580 t, 27.4 s, 50.5 s · 5582: 648 t, 35.3 s, 58.7 s · 5569: 545 t, 20.4 s, 40.0 s | 5578: 582 t, 38.1 s, 59.8 s · 5573: 558 t, 19.7 s, 40.6 s · 5582: 658 t, 32.1 s, 57.6 s |
| WBA+ON | 5578: 570 t, 10.3 s, 33.9 s · 5585: 556 t, 6.1 s, 28.1 s · 5593: 681 t, 10.5 s, 37.3 s | 5565: 707 t, 20.9 s, 47.0 s · 5579: 582 t, 13.3 s, 35.2 s · 5587: 602 t, 6.8 s, 30.8 s |

¹ OFF round 1 overlapped a 90-file vitest run on the same 4 cores (its walls are inflated). ² §5's leg-569 census covers
this clock.

Same-clock pairs: leg 570 @5593 OFF 36.6 s → WBA+ON 10.5 s (both 681 t); leg 570 @5582 WBA 35.3 s (648 t) ↔ ON @5583
12.5 s (648 t); leg 569 @5582 WBA 32.1 s → ON 10.2 s (both 658 t). Means over the three runs (mixed clocks): leg 570
solve OFF 27.5 s, ON 8.2 s, WBA 27.7 s, WBA+ON 9.0 s; leg wall OFF 49.2 s, ON 31.9 s, WBA 49.7 s, WBA+ON 33.1 s.

**Bounded vitest** (paths only):
- `lightsRolloutShare.test.js` — 2/2 (the switch; `planLightsSortieOrders` equals `planLightsSortie` per order, field for
  field, at every 40th fight tick of the witnessed `lights-solve-sword` tape — real sorties compared, not only nulls).
- `lightsRolloutShare.slow.test.js` (slow config) — 2/2: ON, the witnessed `lights-solve-sword` (507 | 507) and
  `lights-solve-spear-portfolio` (421 | 239) solves keep their recorded tapes key for key and their portfolio ledgers;
  each portfolio forks exactly once (both trunk and branches pinned).
- `fidelityLights.test.js` + `solverEnvChannel.test.js` — 34/34.
- Every non-slow test file that reads `seedling-solver-surface.json` or `SOLVER_ENV_NAMES` (90 files) — 1060/1060.
- `census-seedling-solver-surface.mjs --write` then `--check` GREEN (375 rows; `lightsRolloutShare.js` joins the family);
  `generate-procgen-reference.mjs --check` and `generate-docs-index.mjs --check` already current (no docs edited).

## 6. Page play / game witness

The answer is identical ON, so no new plan needs a game witness. The page rows (§5) are the play: 24 wasm legs (OFF,
ON, WBA, WBA+ON × 3 × legs 569/570), all `done`, the game's own `roomHits.max` 0 in every one.

## 7. Census — which seed-1 legs the switch can move

Only a solve that runs the `lights` verb's portfolio reaches the new code: `execLights` is its only caller, and it is
registered only for `solid:lightbosscontroller` (the {69,0} clear-tag) while `lightsBossFight` is ON. Of the 896 legs of
the seed-1 sweep list (`--carry-route-flags`), two are in `level_69`:

- `level_69 <- in_pit_L70_3_8 -> location:Level 069 - Lights`
- `level_69 <- in_pit_L70_3_8 -> exit:out_lightbosscontroller_72_72`

Both run the fight first. ON moves only their solve WALL; their answers are identical (§5). No other leg can move.

## 8. What the brief got wrong (measured)

1. **"Why WBA ON makes the plan longer (760 vs ~560–600 t)"** — it does not. WBA ON and OFF are bit-identical on the
   leg-570 request at 25/25 arrival clocks. The 760 t plan is the clock-5591 answer in both envs. The plan length is
   chaotic in the arrival clock (the Lights fight's sortie greedy, already noted in `contactFidelity.lightsSortiePortfolio`'s
   doc): 532–779 t final over 25 consecutive clocks. The WBA arm's 2/3 timeouts are a draw of that clock, not WBA.
2. **"~100 s dashless, then ~40 s on sword-dash shortcuts"** — the dash scan is not where the second stretch goes: the full
   pass's dash work is 23 previews / 660 states. Both passes cost about the same because each re-forecasts the whole
   fight, under two tie orders, from its own arrival (node: 14.8 s / 16.0 s on the page, 22.8 s / 24.8 s profiled).
3. The brief implies the cost is search the budget meters; it is not. The fight is one `walk → walk` gap: 68 work
   units over 47 s. A smaller budget would not have cut it; only a cheaper forecast does.

## 9. Residue / hand-overs

- **The WBA flip's leg-570 risk.** Not WBA's (§8.1); ON closes most of it here (worst clock 116 → 41 s node; page leg
  walls ≤ 38.4 s ON for 570). It is closed for the flip only if `LIGHTS_ROLLOUT_SHARE` is ON when WBA flips (or first).
  Owed before a flip: a CI divergence sweep on legs 569/570, ×3, `solver_env` = WBA group + `SEEDLING_LIGHTS_ROLLOUT_SHARE=1`
  (and the S2-checkpoint browser check the brief names), at this branch's head.
- **The remaining wall is real forecast work** (§3 consumers 2 and 3): a cheaper player step inside the forecast
  (`previewStepper` → `playerPhysicsV2.step`, `nearestTileScanIndexed`) would cut further but is the model's code —
  not this slice's to touch.
- **Unmetered.** The fight still runs inside one `walk` stretch; a slow machine can still near the 300 s backstop at a
  bad clock (OFF worst here 116 s on 4 shared cores; ON 41 s). Metering the forecast would change which answers a budget
  cuts — a separate decision.
- **Leg 569 at clock 5558 has no plan, in both arms**: the dashless pass trips the 640-unit budget at the `crusher-fork`
  site (work 641) on the way to the fight, and the full pass is left one unit. Not this slice's subject (nothing here
  changes a metered count); a hand-over for whoever owns the crusher fork's cost. Reproduce:
  `replay-seedling-solve-request.mjs --requests=<leg-569 capture> --i=0 --seam-time-sweep=-36..-36` (capture at 5594).
- **Plan quality** (532–779 t by clock) is the sortie greedy's chaos, untouched here (answers identical by design).
- No overlap with `seedling-hammer-l12-dash`: this slice touches `lightsVerb.js`, a new family file and one
  `SOLVER_ENV_NAMES` entry; `solverBot.js` is untouched.
