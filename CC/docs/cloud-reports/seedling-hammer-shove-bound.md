# Seedling hammer-phase: stop the shove's crashes and bound its work (`seedling-hammer-shove-bound`)

Slice `seedling-hammer-shove-bound`, an Opus cloud build slice. Planner: `seedling-hammer-phase-planning-33`.
Branch: `claude/seedling-shove-crashes-bounds-8rkbbb` (the harness's branch), reset to the brief's base `f52d8fb0aa`
(the tip of `seedling-hammer-l74-l75`). Evidence: `seedling-hammer-shove-bound-evidence/`.

## Answer

**Status: final.** Both switches stay ON. No route is lost and there is no new hit in anything I measured.

- **Lost routes: none.** A request that OFF solves now solves with my shove too, at every clock I ran. That covers
  108 L40 requests (the 12 of the last report's § 7, the chest at 25 clocks and the other legs at 9), the 8 L74 asks,
  97 L74 arrivals, the 97-arrival chain and both surveys.
  - Leg 367's two-room fixture solves on the OFF plan (955 t). The base crashes on it at all 9 clocks.
  - The chest from L39 at 5233 solves at 2560 in 1317 t with 0 hits, as OFF does. The base crashes on it.
- **New hits: none.** Every solve was replayed on a fresh run.
- **What the shove still earns:**
  - The 8 L74 asks: 7 solved with 0 hits, as with the base's shove. Four of them (204, 205, 210, 211) now solve at the
    held 2560 retry, not at 640.
  - Arrivals: A ds 25 of 32 and B ds 18 of 26 solved, as with the base's shove. An (no shield) 6 of 32, also as the base.
  - The whole chain L74 → L75 → L71: **35 of 97**, against the base's 37. The 2 lost are A ds k270 and An k270. Their
    L74 solve now comes from the 2560 retry. That retry plays the base's own 2560 plan (same plan hash), which reaches
    L75 24 ticks earlier. There the L75 leg hits its deadline. The shove is not asked in L75. § 3 has the detail.
  - Surveys: `--through=4.2` has 0 moved steps. `--through=end` moves only step 195 (L74 → L75): refused OFF, solved
    with mine in 403 t, 0 hits.
- **The bound I chose, and why:**
  - (a) is a check against walking away. A program whose push points away from the body is not previewed. Over the
    whole traced measurement (282 asks, 7,946 previews, 164 kept) it removes 54% of the previews and no kept one.
    Also, a stance whose approach was hit, died, crossed a door or found the body gone previews none of its programs.
  - (c) is a pool per request: 0.2 of the units left at the rung's first ask. All the asks in that request share it.
    The number comes from two measured edges: the costliest kept L74 ask needs 180 units, and the chest has 661
    spare. A pool stop says so in its refusal.
  - (b) "don't ask twice" is not built. The repeats I saw cost 0 or 1 unit once (a) and (c) were in. A sound memory
    key would need the full room state (`run.stateDigest()`), the pass's dash mode and the goal. § 2 has the numbers.
- **Train files:** the three left red (`hammerShovedLookahead`, `hammerChooserPair`, `hammerPitWest`) are green, with no
  expected value changed and no wrap. All 62 Seedling train files ran, one per process. One more went red from my
  step 1: `hammerWallFlyerGaps`. Its row studies the staged hunt's fork under a deadline, and the shove rung now meets
  that deadline first. I pinned the shove OFF in that row and added a row that pins the ON answer (§ 7). **The planner
  should look at that one wrap.**
- **Game witness:** two new L74 plans (A k117, 250 t; A k207, 119 t) were played on the p4h wasm game. Each had 0 hits,
  arrived at L75 (72,24), and the player matched the model on every tick.
- **Left to the planner:** the browser game through 74 and 75, the CI surveys and sweeps, a dispatched train-tier run,
  and the landing. Also the two k270 chain arrivals (§ 3), if 35 against 37 matters, and the one new OFF pin in
  `hammerWallFlyerGaps` (§ 7).

## Build

All commits are on the branch above, each pushed.

1. `811e8dda` — **the crashes** (`bulbShove.js`, the rung in `solverBot.js`).
   - The rung's `fork` asks `fineDeadlineReached('crusher-fork')` first, as the other fork callers do. A null fork ends
     `deriveHazardShove` with `{deadline: true}`, and the rung refuses the pass as a deadline named at the shove rung
     (`… the shove rung (shove-hazard): the deadline: a fork stopped after N preview(s) of <body>`).
   - A throw inside a stance's approach walk, `corridorFrom` or a preview refuses that program, and its text goes into
     the refusal. It is counted in `BULB_SHOVE_COUNTS.threw`. It is caught only while the pass's deadline has not
     tripped (`mayCatch`). After the deadline trips, the throw goes through.
   - Tests: `hammerShoveBound.train.test.js` (new, the two-room leg 367 fixture as it is) and new rows in
     `hammerBulbShove.test.js`.
   - Mutants, each shown red: catch removed (leg 367 refuses "no level 39"); null check removed (the unit row); the
     deadline refusal removed (the 30-unit row).
2. `3c651071` — **the bound** (§ 2).
   - (a) `pushesToward` and `BULB_SHOVE.towardOnly`; the approach check per stance; the approach fork reused for the
     stance's first program.
   - (c) `BULB_SHOVE.share` = 0.2, `bulbShovePool`, and the rung's pool `shovePoolOf`. The pool is keyed on the
     request's work clock (`shouldStop.workClock`, now set by `withUnitsLeft` in `jsRuntimeSolver.js`), so the passes
     of one request share it. `withShoveShare` counts the units an ask uses. When the pool runs out it stops the ask
     with "the shove's share of the pass ran out: …". `shareStops` counts these.
   - Mutants, each shown red: no pool (the chest row and the 5233 control go to 1368 t); a pool per pass (5233 → 1368);
     rule (a) off; no approach check; no fork reuse (unit rows).
3. `32ce9f55` — `solverBot.test.js`'s L6 ladder row now names the shove's refused rung, as it names the dash. It was
   red at the base: the switch flip added a rung to the ladder. No expected value of another row moved.
4. `b7f2b2a5` — build-log entry, `seedling-bot.md`, and the regenerated reference. The solver-surface census was
   rewritten in step 2.
5. `003bc20f` — two docblocks. The pool is per request, not per pass. The share's docblock now says what 0.2 trades
   (§ 3).
6. `41eb744f` — `hammerWallFlyerGaps.train`: the hunt's row pins the shove OFF, and a new row pins the shove's
   deadline ON (§ 7).

`SEEDLING_BULB_SHOVE=0` reaches none of this. The acceptance md5 OFF equals the base's OFF (§ 5).

## 0. The gate (base `f52d8fb0`, reproduced exactly)

| Check | Brief | Got |
|---|---|---|
| Chest 5233, defaults | refused at 640 and 2560 (`ledger` of null) | 640 and 2560: "Cannot read properties of null (reading 'ledger')" |
| Chest 5233, `SEEDLING_BULB_SHOVE=0` | solved, 1317 t | 640 refused (deadline), 2560: 1317 t, 0 hits, work 1899 |
| Leg 367, defaults | refused "no level 39" | "seedling atlas has no level 39 (it has 2 levels)" at 640 and 2560; OFF 955 t at 640 |
| 8 L74 asks at 2560 | 7 solved, 0 hits | 7 solved, 0 hits (130, 130, 225, 225, 110, 151, 151 t); 206 refused |

## 1. L40, wider than before

Arms: OFF (`SEEDLING_BULB_SHOVE=0`, the hug ON), the base's shove (a detached base worktree), my shove. Page order:
640, then a held 2560 retry. Hits come from a fresh replay. Clocks step by 3 around each request's own clock. Tools:
`tools/meas.mjs` (kind `fx:`), `tools/runq.sh`, `tools/sumw.mjs`. Rows: `data/l40-grid.jsonl.gz`.

Clocks: the chest 5209–5257 in steps of 2 (25, 5233 included). Each other leg: 9 clocks in steps of 3 from its own.
Legs 853 and 855 refuse OFF at their own clock, so I ran only that clock (nothing to lose). Nothing else was dropped.
108 requests in all. Full table: `data/l40-grid-summary.txt`.

| Request | Clocks | OFF solved | Base's shove solved | Mine solved | Lost, base | **Lost, mine** |
|---|---|---|---|---|---|---|
| chest from L39 | 25 | 25 | 24 | 25 | 1 (5233, crash) | **0** |
| leg 356 | 9 | 9 | 9 | 9 | 0 | **0** |
| leg 367 | 9 | 9 | 0 (crash) | 9 | 9 | **0** |
| leg 377 | 9 | 9 | 9 | 9 | 0 | **0** |
| leg 387 | 9 | 9 | 0 (crash) | 9 | 9 | **0** |
| leg 388 | 9 | 9 | 0 (crash) | 9 | 9 | **0** |
| leg 403 | 9 | 9 | 9 | 9 | 0 | **0** |
| leg 853 | 1 | 0 | 0 | 0 | — | — |
| leg 855 | 1 | 0 | 0 | 0 | — | — |
| leg 857 | 9 | 9 | 9 | 9 | 0 | **0** |
| leg 871 | 9 | 9 | 9 | 9 | 0 | **0** |
| leg 872 | 9 | 9 | 9 | 9 | 0 | **0** |
| **Total** | **108** | **106** | **78** | **106** | **28** | **0** |

- **New hits: 0.** The only hit in the grid is leg 872 at 5211 (1749 t, 1 hit), which is the same in all three arms.
- **Plans:** mine plays the OFF plan in 105 of 106. The one exception is leg 871 at 5210: 1415 t against OFF's 1338,
  hitless, and the same as the base's shove.
- **The chest:** mine equals OFF at all 25 clocks, ticks for ticks. The base's shove is longer at 10 clocks (+44 to
  +102 t) and crashes at 5233.
- **Base's longer plans that mine brings back to OFF:** leg 871 at 5213 (1437 → 1346 t) and leg 872 at 5199
  (1197 → 1112 t).
- **Work, summed over every try (640 and 2560):**
  - The chest's 25 clocks: OFF 60,403 units, mine 66,225 (+10%), base 69,953.
  - The other legs: OFF 78,312, mine 80,174 (+2%).
  - Previews: mine 254 on the chest against the base's 748, and 282 on the other legs against 626.
  - Mine keeps no program anywhere in L40.
  - At the defaults no preview threw anywhere in L40: on legs 367, 387 and 388, (a) already skips the programs that
    walked through the door. The catch itself is pinned with (a) off (`hammerShoveBound` row 2).

## 2. Where the shove's work went, and the bound

### Measured before the bound (my step 1, no prunings, no pool; traced per ask)

`data/asks-traced-step1-uncapped.jsonl.gz` has one row per ask: body, stances (and how many failed their approach),
previews, kept, units, units left, and why each refused program refused.

| Room | Asks | Asks that kept a program | Units in kept asks (max one ask) | Units in asks that kept nothing (max) | Previews |
|---|---|---|---|---|---|
| L40 (12 requests, chest clocks 5221–5245) | 27 | 0 | 0 | 6,879 (1,232) | 447 |
| L74 (8 asks, A ds, A nods, B ds arrivals) | 255 | 99 | 26,232 (639) | 18,817 (568) | 7,499 |

- In L40 the shove never kept a program. Every refused preview was "took a hit at hold tick N" or "the body was
  neither dying nor gone after N held ticks". The bodies are bobs (`bob@736,752`, `bob@736,800`) next to killing terrain.
- The chest at 5233, 2560 retry: two asks spent 1,232 of 2,511 units left and then 1,198 of 1,197. That is the whole
  budget OFF solves within (work 1,899). Each ask replays a ~900-tick segment on a fresh fork, once per stance and once
  per program.

### (a) Don't ask what cannot work

`tools/rule.mjs` tests candidate rules over every traced preview of the measurement above. A rule "removes" a preview it
would not run, and it is safe only if it removes no kept program.

| Rule | Previews removed | Kept removed |
|---|---|---|
| push points away from the body (dot product ≤ 0: chosen) | 4,308 of 7,946 (54%) | **0 of 164** |
| the push is blocked by a wall right ahead | 24 | 0 |
| a raycast from the stance to the killing tile | not counted | **30: rejected** |

The smallest cosine of a kept program's push against the body's direction is 0.78. The approach check (a stance whose
walk to the stance was hit, died or crossed a door, or found the body already gone, previews none of its 8 programs) is
exact: it only skips previews whose outcome the approach has already fixed.

After (a), no pool (`data/asks-traced-pruned-noshare.jsonl.gz`):

| Room | Asks | Kept asks | Units in kept asks (max one ask) | Units in asks that kept nothing (max) | Previews |
|---|---|---|---|---|---|
| L40 | 28 | 0 | 0 | 2,062 (560) | 247 |
| L74 | 251 | 100 | 9,671 (180) | 7,928 (180) | 2,588 |

(a) alone does not save the chest: its first ask still costs 560 and its second ask more, so 5233 still loses at 2560.

### (b) Don't ask twice: not built

- Across one request the rung is asked again for the same body after a re-plan. With (a) and (c) in, those repeats cost
  0 units (the deadline was not fine) or 1 unit (the pool was spent).
- A sound memory would key on the whole room state (`run.stateDigest()`, as the crossing cache does), plus the pass's
  dash mode and the goal: the same body at another clock is a different question. That is new machinery for almost no
  saving, so I left it.
- Inside one ask, the approach check already does not preview twice what one stance has decided.

### (c) A share of the budget: the pool

- `pool = floor(0.2 × units left at the rung's first ask in the request)`. All the rung's asks in that request draw on
  it. The 640 try and the held 2560 retry are two requests, so each gets its own pool.
- A pool per pass was measured and rejected: the chest at 5233 paid 509 units in the dashless pass and 226 again in
  the full pass, then lost the full pass's 1317-t plan (1368 t).
- The share rests on two measured edges:
  - The costliest kept ask after (a) is 180 units. A 2560 request's pool (~500) holds it with room. A 640 try's pool
    (127) does not: a 640 try would need 0.28.
  - The chest at 5233 solves OFF in 1,899 of 2,560, so it has 661 spare (0.26 of 2,511). Its pool at 0.2 is 502.
  - So no share keeps both. 0.2 keeps the chest, and the L74 asks whose kept ask costs more than 127 solve at the 2560
    retry instead (§ 3).
- When the pool stops an ask, its refusal says so: "the shove's share of the pass ran out: X unit(s) left of its P (U
  asked)".

## 3. What the shove earned: kept, against the base's shove

Tools: `tools/meas.mjs` (kind `cut:`), `tools/chain.mjs`, `tools/sumarr.mjs`, `tools/sumch.mjs`. Rows:
`data/l74-arrivals.jsonl.gz`, `data/chain.jsonl.gz`.

### The 8 L74 asks (page order)

| Ask | Base's shove | Mine |
|---|---|---|
| 204 | 153 t at 640 | 130 t at 2560 |
| 205 | 130 t at 640 | 130 t at 2560 |
| 206 | refused | refused |
| 207 | 225 t at 640 | 225 t at 640 |
| 208 | 225 t at 640 | 225 t at 640 |
| 209 | 126 t at 640 | 126 t at 640 |
| 210 | 197 t at 640 | 151 t at 2560 |
| 211 | 197 t at 640 | 151 t at 2560 |

7 of 8 solved, all 0 hits, in both. OFF solves 0. Four asks move to the 2560 retry: their kept ask costs more than a
640 pool. Each 2560 plan is as short or shorter.

### Built arrivals (prefix cuts of the recorded L74 tapes; as in the last report's § 1)

| Set | Valid | OFF | Base's shove | Mine | Lost vs base | New hits | Same plan as base |
|---|---|---|---|---|---|---|---|
| A ds | 32 | 3 | 25 (all at 640) | 25 (19 at 640) | 0 | 0 | 9 of 25 (11 longer, max +20 t; 5 shorter, max −24 t) |
| An (no shield) | 32 | 0 | 6 | 6 (3 at 640) | 0 | 0 | 3 of 6 |
| B ds | 26 | 4 (1 with an old hit) | 18 (1 old hit) | 18 (1 old hit) | 0 | 0 | 11 of 18 (7 longer, max +19 t) |
| B nods | 7 | 0 | 0 | 0 | 0 | 0 | — |

The one hit in B ds is the old B k81 hit, which OFF has too.

### The whole chain (L74 at page order → L75 at page order → L71)

| Set | Valid | Base: L74 / L75 / through hitless | Mine: L74 / L75 / through hitless | OFF through |
|---|---|---|---|---|
| A ds | 32 | 25 / 24 / **24** | 25 / 23 / **23** | 3 |
| An | 32 | 6 / 6 / **6** | 6 / 5 / **5** | 0 |
| B ds | 26 | 18 / 8 / **7** | 18 / 8 / **7** | 3 |
| B nods | 7 | 0 / 0 / 0 | 0 / 0 / 0 | 0 |
| **Total** | **97** | **37** | **35** | 6 |

The base reproduces the last report's 37 of 97. Mine loses 2 and gains none.

- **A ds k270 and An k270:**
  - At 640 the base's shove keeps a program after 72 previews (work 641). It solves L74 in 129 t (An: 125 t) and
    reaches L75 at clock 399/395. L75 then solves at 640 in 394 t.
  - With mine, the 640 pool (127) stops that ask, and L74 refuses at 640 ("no corridor"). The 2560 retry solves L74
    in 105 t (An: 106 t).
  - That 2560 plan is the base's own 2560 plan: I solved the base at 2560 alone, and the plan hashes match
    (`529b02c0`, `2f6d8741`). It reaches L75 at clock 375/376. There the L75 leg ends at its deadline at 640 and
    at 2560, with the shove never asked and the hug not kept.
  - The last report saw this too: "2 deadline (A k270, both shields)" among the L75 legs from 2560 plans.
  - So the loss is not in L74. The 640 pool sends these two arrivals down the 2560 plan, and L75 refuses that plan at
    its clock.
- No L74 solve is lost and no new hit appears. I did not tune the share for these two: a share that kept them (≥ 0.28)
  would lose the chest at 5233 (§ 2).

## 4. Rooms with a killing tile near a chaser, and the surveys

`tools/rooms.mjs` reads the map: rooms where a chaser the shield's bump moves stands, at its spawn, within 2 tiles of
terrain that kills its class. They are **L4, L5, L6, L16, L40, L65, L74, L77**. L81 could not be booted this way.

- The fixtures have requests only in L40 and L74 (§§ 1, 3).
- The surveys have steps in all 8: L4 (step 4), L5 (5), L6 (6), L16 (24, 26), L40 (69, 99, 137, 139, 152, 169, 176),
  L65 (160, 185), L74 (195), L77 (199, 203).
- **No request: L81.**

Surveys, OFF (`SEEDLING_BULB_SHOVE=0` in a worktree at my tip) against mine. Compared by verdict, ticks, hits, deaths,
end level and per-pass ticks (`tools/svcmp.mjs`):

| Survey | OFF | Mine | Moved steps |
|---|---|---|---|
| `--through=4.2` | 42 / 42 | 42 / 42 | none |
| `--through=end` | 232 / 254 | 233 / 254 | step 195, L74 → L75: refused (darkshield pickup, no corridor) → **solved 403 t, 0 hits, into L75** |

- Step 152 (L40) refuses in both arms. Mine's text gains one line: "shove-hazard: no tile within 2 of bob@272,112's tile
  (14,8) is terrain that kills its class". The last report saw the same line.
- Steps 56 and 196, which moved in the last report, are the hug's. The hug is ON in both arms here, so they do not move.

## 5. Acceptance md5

`node scripts/procgen/batch-seedling-acceptance.mjs | md5sum`, at `b7f2b2a5`:

| Arm | md5 |
|---|---|
| OFF (`SEEDLING_BULB_SHOVE=0`) | `391322d681b7aa0229d94b3f6906d024`, the same as the base's OFF |
| Mine (defaults) | `9163af91ef3d07a1070acf77d7f12ac3`, the same as the base's defaults |

Only one row moves between them: post-shield seed 2's two-process digest goes `72725b5b…` → `86c8c96d…`. It is still
certified YES, 232 → 192 t, with the same requirements. The base with only the hug OFF also prints `9163af91…`, so this
row is the shove's, and the base had it too.

`003bc20f` changes two comments only.

## 6. Game witness (p4h wasm, Playwright, dev server, in this session)

Of the plans the last report witnessed (§ 5 there), A k45, A k225 and B k54 are the same plan with my shove. A k117 is
not. I played two new L74 plans with the last report's `witness2.mjs`. Rows: `witness/`.

| Witness | Plan | Shove driven | Ticks compared | Hits | Arrival | First player diff |
|---|---|---|---|---|---|---|
| A k117 | 250 t at 640 (was 231) | 1 | 366 | 0 | L75 (72,24) | none |
| A k207 | 119 t at 2560 (was 138 at 640) | 2 | 326 | 0 | L75 (72,24) | none |

The clock offset at the start is 175 ticks, the staging trap of the last report. L74 has no clock-driven hazard, so the
player matches to the tick. The L75 plans that follow (§ 3) are not new kinds of plans: the shove is not asked in L75.

## 7. Tests

- **The three train files left red: green, with no expected value changed and no new OFF wrap.**
  - `hammerShovedLookahead`: 3 rows, including the 5233 control at 1317 t.
  - `hammerChooserPair`: 6 rows.
  - `hammerPitWest`: 8 rows.
- **New train file:** `hammerShoveBound.train.test.js`, 4 rows (cost row 60 s, measured here, not on CI).
- **All Seedling train files, one file per process:** 62 files at `003bc20f`, 2 at a time. 61 green, 1 red:
  `hammerWallFlyerGaps`. It is green at the base.
  - Its row trips every `crusher-fork` ask and expects the STAGED HUNT's own deadline text. The shove rung stands
    before the hunt in that ladder. Since step 1 it asks the deadline before its fork and ends the pass as a deadline,
    as the brief asks. So the solve now ends at the shove rung, still a `SolverRefusal` named a deadline. At the base
    the old shove refused a null fork as a plain stance refusal, and the ladder walked on to the hunt.
  - `41eb744f`: that row pins `BULB_SHOVE` OFF, because its subject is the hunt. Its expected values are unchanged.
    A new row pins the ON answer: a deadline at the shove rung ("a fork stopped after 0 preview(s) of bob@736,752",
    first at `crusher-fork`), and the hunt is never asked. Both rows are green. Cost row 35 → 56 s (local).
  - This is a new OFF wrap, in a file outside the three. I chose it over changing the row's expected text, because the
    row exists to test the hunt.
- **Default tier:** every file that reads either switch, or names the axe, the bulbs, the lava chain or `unitsLeft`
  (161 files), run bounded with `--maxWorkers=3`. All green except two:
  - the `nesRom` files: their engine submodule is not checked out here, so this is the environment;
  - the L6 row: red at the base too, fixed in `32ce9f55`.
- **Guards:** `no*References`, `procgenDocs/generated`, `seedlingSolverSurface`, `trainShardPlan`: green.

## What I could not check

- The browser game on the page through 74 and 75, the CI surveys and sweeps, and a dispatched train run. These are
  the planner's, and dispatches are refused from cloud.
- L81 has no request in any fixture or survey, and `rooms.mjs` could not boot it.
- The rule (a) proof covers the asks of my measurement. A kept program that walks away from its body elsewhere would
  now be missed. None of 164 kept programs did.
- The train cost rows (60 s and 56 s) are local measurements.
- The container restarted once during the work. That stopped the L40 grid and the train pass. I resumed both and
  re-ran every job that had no complete row.

## What the brief got wrong

- "the 32 A-ds and 30 B-ds arrivals": B ds has 30 cuts, but 4 of them do not start in L74 hitless. The last report
  counted 26 valid, and so do I. The 18 solved are out of 26.
- "Acceptance md5, OFF and ON": the last report said OFF = ON = `391322…`. At this base I get OFF `391322…` and
  defaults `9163af91…`. That report also saw `9163af91…` once, in a detached base worktree, and did not chase it. I do
  not know why its ON arm printed `391322…`. The row that moves is the shove's (§ 5).
- "A share of the pass's remaining budget": a pool per pass makes a two-pass solve pay twice and loses the chest. The
  share has to be per request (§ 2).
- (c) cannot be tuned to keep everything: the 640 try's kept asks and the chest pull the share in opposite directions.
  The brief's order put (c) last, but (c) is what decides the chest.
- The brief named three red files. A fourth was red at the base too: the L6 ladder row of `solverBot.test.js`
  (default tier), red since the switch flip.
