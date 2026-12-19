# Seedling: "ask again after a short wait", measured (`seedling-hammer-reask-cuts-measure`)

Measure only. Nothing was switched on, landed or changed in a tracked solver, model, rules, test or fixture file.
**[M]** = measured here. **[I]** = inferred.

## The answer, in plain words

- **`DECLINE_IDLE_REASK` as built helps a little, harms nothing, and costs little on the 202 game asks.** It turns 5 of
  the 67 stuck asks into hitless plans. All 5 are one route: the L40 Totem Part (64,144). It changed no other outcome,
  no plan, and no hit count. **[M]**
- **Most stuck asks are refusals that waiting does not fix.** L20, L38, L43 and L58's exits, and the L40 item at
  (160,640), refuse at every offset. On the 202 asks those schedules are cheap: a median of 138 work units and 0.4 s per
  schedule. **[M]**
- **On+cuts (it also re-asks after a cut) wins on two more routes**, the L75 exit and the L40 Totem request
  L1-32-12. **At L75 it is a large gain:** 25 of the 25 open moments solve, against 19 with the switch off and 20 with
  it as built. **[M]**
- **On+cuts also has a high cost on one route.** The L40 item at (656,528) is cut at every offset. Each of its 6 asks
  (4 game asks and 2 recorded requests) spends 9 612 to 12 824 extra units and 132 to 300 s, and still ends stuck.
  **[M]**
- Neither arm made any ask worse, in any of the 376 cases. Every plan a re-ask shipped is hitless in the model and in
  my own replay of it. **[M]**

The choice is the maintainer's. This report gives only the numbers.

## Setup

- **Start:** `a544be0d` (main `70b36663` plus the inputs), on branch `claude/seedling-hammer-reask-cuts-gs7ny0`. The
  harness gave this branch. I reset it to that commit, as the brief says to do in that case. The evidence commits end at
  `4a764582`. The report is the commit after it.
- **Arms:** **off** = today's defaults. **on** = `DECLINE_IDLE_REASK` on. **on+cuts** = on, run in an untracked copy of
  `frontend/` and `scripts/`. In that copy, `roomRefusal` drops `!answer.deadline` (`run/on-cuts.diff`, one line).
  `run/case.mjs` refuses to run an arm on a tree whose `roomRefusal` does not match it. `HELD_RETRY_FULL_FIRST` stayed off.
- **The rig:** `run/case.mjs` is `earlier/b-run.mjs` and `earlier/l75page.mjs` in one script. It uses the page's own
  `createRuntimeSolver` and the real `solveAnytime` on the request's own budget and passes. Trailing empty key sets are
  idle. The keys before them are played through the solver as an earlier goal's plan, so the ask is a continuation.
  The game asks use the rig's level source (`lib.levelSource`). The recorded requests choose their rooms as `b-run.mjs`
  did. Nothing is scripted.
- **The rule for which arms to run:** I ran **every arm on every case** (376 cases × 3 = 1 128 runs, no rule needed).
  Step 5 ran off and on only, as the brief asks.
- **Own replay:** for every solved run in every arm (100 + 416 + 309 plans), `case.mjs` replays the asked prefix plus
  the plan from a fresh `replayTape` and counts hits and deaths itself. **All 825 agree with the model's count and end
  where the plan says.** **[M]**
- **Seconds:** 4 processes at once on a 4-core container (load average 5 to 7). Seconds are solve time inside the
  process and depend on the machine.
- **Live digests:** the 202 game asks all match their recorded live digest at k = 0. Of the 114 recorded requests,
  107 match, 5 do not (the same 5 as the earlier measure) and 2 carry no digest (the totem asks). **[M]**

## Step 1: the gate

Same as the brief, exactly (`run/gate.txt`). **[M]**
- off and on: [640 → 643, cut], [2560 → 2564, cut], no schedule.
- on+cuts: two cut re-asks at +8 (3 207 units), then +16 solves with 640 → 642 units, **431 t, 0 hits**. My own replay
  also counts 0 hits.

## Step 2: level 75, 60 arrival moments

The level 75 ask after k = 0 to 59 extra idle ticks, asked through the page's path. **[M]** (`run/l75.jsonl.gz`,
table in `run/summary.md`)

| k | moments | off solved | on solved | on+cuts solved |
|---|---|---|---|---|
| 0–24 | 25 | 19 | 20 | **25** |
| 25–59 | 35 | 12 | 12 | 12 |
| all | 60 | 31 (52 %) | 32 (53 %) | 37 (62 %) |

- **Why the split:** the room has already stood 7 + k idle ticks when the first ask is made (`unheld`). An offset d is
  open only when 7 + k + d < 40. The smallest offset is 8, so for k ≥ 25 no offset is open. All 23 schedules that would
  open there (8 refusals, 15 cuts) closed with "no later moment is open". **[M]** The reason is the cap rule
  (`reaskOffsets`). **[I]**
- **off's 29 stuck moments:** 20 cuts, 9 room refusals. The page's path gives the same solve / cut / refusal class as
  the direct 2560 asks in `inputs/wait-*.txt` at all 60 k. **[M]**
- **on** gains only k = 6 (a room refusal; +8, 433 t, 0 h). The other 8 refusals are at k = 52–59, where the cap
  closes the schedule. **[M]**
- **on+cuts** gains k = 0, 1, 2, 3 and 8 (cuts) and k = 6. Every solve is at +8, except k = 0, which solves at +16.
  Plans are 431 to 438 t, 0 hits. In k = 0–24 every schedule that opened shipped a plan. The 60 moments cost 7 059 extra
  units in total: 642 per gain at +8, and 3 849 for k = 0. **[M]**
- No moment got worse in either arm. **[M]**

## Step 3: the 202 game asks

(`run/asks.jsonl.gz`, per-route table in `run/summary.md`) **[M]**

| | off | on | on+cuts |
|---|---|---|---|
| solved of 202 | 135 | **140** | **141** |

### 1. Gains
- **on: 5 asks, 1 route** (L40 collect-placement (64,144), the Totem Part). 4 of the 5 asks stand at unheld 7, 15, 23 and
  31. They solve at +32, +24, +16 and +8, which is the same tick of the game every time (478 t, 0 h). So they are **one
  stand** recorded four times. The fifth (unheld 1) solves at +8 with 767 t, 0 h. **[M]** That these are re-asks the game
  itself recorded is **[I]**, from the 8-tick steps in `unheld`.
- **on+cuts: 6 asks, 2 routes.** The same 5, plus the L75 exit (the gate case, +16, 431 t, 0 h). **[M]**

### 2. Harm
- **None in either arm.** No lost solve, no added hit, no longer or changed plan, and no changed outcome among the stuck
  asks. **[M]** A schedule that ships nothing ends in the same outcome as off. That it ends with the same words is
  **[I]**, from `endReask`, which returns the first refusal's own outcome.
- One cost is not an outcome: a failed schedule makes the player stand up to 32 more ticks before the forced
  re-arrival. A re-arrival then boots at a later clock. This rig stops at the first outcome, so whether the later clock
  helps or hurts that re-arrival was not measured. **[I]**

### 3. The cost when it does not help
| | schedules that shipped nothing | work units per schedule | idle ticks per schedule | solve s per schedule |
|---|---|---|---|---|
| on | 47 | median 138, worst 1 232, total 9 958 | median 24, worst 32, total 1 000 | median 0.4, worst 11.6, total 62 |
| on+cuts | 51 | median 212, worst **9 612**, total 48 406 | median 24, worst 32, total 1 096 | median 0.3, worst **163.5**, total 631 |

- Total extra work over the 202, compared with off: **on +14 424 units (+5.6 %)**, on+cuts +56 721 (+22 %). Off used
  258 161 units. **[M]**
- The cut schedules that fail are all at L40 (656,528). That is 4 asks, each with 3 re-asks of 3 204 units, and
  132–163 s. Offset 32 is closed by the cap (unheld 11 or 13). **[M]**
- The refusal schedules are cheap because those refusals are fast: L20 at 2 units per re-ask, L38 at 11, L58 at 110,
  L43 at 106. The L40 item (160,640) costs 136 units per re-ask. The one expensive refusal is L74's exit: 1 232 units,
  4 re-asks, 11 s. **[M]**

### 4. How often it can act
Of the 67 asks stuck under off: **[M]**
- **62 end in a room refusal.** 52 have an offset open. 10 are closed by the cap: they had already stood 32 to 39 ticks.
- **5 end in a cut.** Under on, none opens a schedule. Under on+cuts, all 5 have an offset open.
- **The hit stop never closed an offset.** In every schedule row of every arm, `hitAt` is null.
- Of the 57 open schedules (on+cuts), 6 shipped a plan.

## Step 4: the 114 recorded requests of the earlier measure

(`run/fix.jsonl.gz`) **[M]**

| | off | on | on+cuts |
|---|---|---|---|
| solved of 114 | 100 | 104 | 105 |

- **Gains, on: 4 asks, 2 routes.** The L103 exit (304,144) at hammer-l103-axe/l103-leg: +16, 606 t, 0 h. The L40 Totem
  (64,144) three times: S1 L0/requests/10 at +8 (643 t), the totem continuation at +32 (625 t), and the totem
  re-arrival at +24 (1 889 t, 9 609 units, 146 s). All are hitless. These are the same 4 requests, offsets and plan
  lengths as the earlier measure. The re-arrival now costs 9 609 units, down from 12 259.
- **Gains, on+cuts: 5 asks, 2 routes.** The same 4, plus apitem-start-wait/L1-32-12 (L40 Totem (64,144)): a cut at
  +0, then solved at +8, 2 305 t, 0 h, 3 203 units, 70 s.
- **Harm: none in either arm.**
- **Cost when it does not help:** **[M]**
  - **on:** 7 schedules, median 9 651 units, worst 12 824, median 29 s, worst 40 s. These requests are slow refusals:
    the L101/L103 legs end with the ladder exhausted, and leg910/911 with the L53 lock. Their re-asks also run into the
    budget.
  - **on+cuts:** 9 schedules. It adds the two L40 (656,528) cuts (leg853, leg860): 12 824 units each, 274 s and 300 s.
- **Of the 14 stuck under off:** 11 end in a room refusal and all 11 have an offset open. 3 end in a cut and all 3 have
  an offset open under on+cuts.

**What moved in off since the earlier measure** (its `b-neither.jsonl`): **18 of 114.** **[M]**
- **2 stuck → solved:** hammer-axe-l75/a1-40-2 (the L75 axe) and A5 39:4.
- **2 changed how they fail:** both l102 arrival legs went from "failed" (a budget cut) to "declined" (a room refusal,
  ladder exhausted). Because of that, the switch as built now opens a schedule for them. Each schedule ships nothing,
  at 9 651 and 10 383 units.
- **14 shorter plans**, all still 0 h. Examples: leg152 451 → 281 t, l67bk4 cap898 801 → 638 t, S1 L2/0 428 → 282 t.
  None got longer.
- **Why:** these are the solver switches that landed in between. **[I]**

## Step 5: the L40 totem, 20 clocks × 5 and 6 idle ticks (off, on)

`earlier/a3-run.mjs`, unchanged. Its table is in `run/a3-summary.md`, made by `earlier/a3-summary.py`. **[M]**

| | first stay | after one re-arrival | not within those two |
|---|---|---|---|
| on | 39 / 40 | 1 / 40 | 0 / 40 |
| off | 29 / 40 | 6 / 40 | 5 / 40 |

- These are the same counts as the earlier measure, in every row of its count table. The per-case outcomes are the
  same too. The arrival ask is still the same at all 20 clocks: 1 449 t, flag 7 at 1 434.
- 3 shipped plans carry 1 model hit: 86424 at 5 and at 6 idle, and 86451 at 6. All three are first-ask plans, which the
  page ships with the switch off too. Every re-ask plan is hitless.
- Small changes from the earlier run: 86462 at 5 idle now ships 507 t (518 t before). Some work totals differ: the
  86420 re-arrival is 4 624 units (3 929 before), and 86426 is 642 (401 before).
- on+cuts was not run here (the brief asks for off and on).

## 5. Level 75: the share of moments that solve
off **52 %** (31/60), on **53 %** (32/60), on+cuts **62 %** (37/60). Within the 25 moments where a re-ask is possible:
off 76 %, on 80 %, on+cuts **100 %**. **[M]**

## 6. What the numbers do not show

- **One seed, seven games.** The 202 asks come from seven browser games of one seed. Many asks are the same route
  recorded again at a later tick: for example, L58's 12 asks are two stands at unheld 4/5, 12/13, 20/21, 28/29 and
  36/37. Per-ask counts overstate the evidence. The honest count is per route: on gains 1 route of 34, on+cuts 2.
  **[M]** for the counts; that the repeats are recorded re-asks is **[I]**.
- **Wins are concentrated.** Every gain of on across steps 2–5 is the L40 Totem (64,144), except the L103 leg and one
  L75 moment (k = 6). Every
  extra gain of on+cuts is the L75 exit or L1-32-12. Every expensive failure of on+cuts is L40 (656,528).
- **The first outcome only.** After a forced re-arrival or a decline, the page goes on (a re-arrival, walker retries).
  The rig stops at the first outcome. Step 5 is the only place one re-arrival was followed.
- **Not the browser.** These are node runs of the page's solver. The real page answers from a worker. Wall time,
  rendering and a live player were not measured.
- **The cap is fixed.** All results assume today's offsets (8, 16, 24, 32) and the 40-tick cap (⚖ the maintainer,
  answer record 93248ef7).
- **Seconds** come from a 4-core container running 4 processes at once.

## What was not run
- No browser runs, CI dispatches, sweeps or surveys.
- `HELD_RETRY_FULL_FIRST` was not measured.
- Step 5 was run with off and on only, not on+cuts.
- On+cuts was not followed past its first outcome. Neither was any other arm.

## What the brief got wrong
- **"The 202 distinct live asks"** are distinct as requests, but many are the same stand re-asked every 8 ticks (§6).
  They are not 202 independent moments. **[I]**
- **`earlier/b-run.mjs` reads `./results/b-set.json`,** but the committed file is `earlier/b-set.json`. As committed,
  the script does not find its set. `run/case.mjs` reads the right path. **[M]**
- **`earlier/a3-summary.py` reads `results/a3.jsonl` next to itself.** I ran it from a scratch copy. **[M]**
- **"Cuts cost the most, up to about 3200 units per re-ask"** is right per re-ask (3 204 to 3 207 units). But a
  schedule makes up to 4 re-asks, so on the recorded requests one schedule cost 12 824 units, under on as well as
  on+cuts: under on, a re-ask that is cut still goes on to the next offset. **[M]**
- Everything else held. The gate numbers were exact, and so was the k ≥ 25 cap reasoning.

## Files
`CC/docs/cloud-reports/seedling-hammer-reask-cuts-measure-evidence/run/`:
- `case.mjs`, `drive.mjs`: the rig and its queue.
- `on-cuts.diff`: the measuring variant, never built.
- `gate.txt`: the step 1 result.
- `l75.jsonl.gz`, `asks.jsonl.gz`, `fix.jsonl.gz`, `a3.jsonl.gz`: one row per case and arm.
- `summary.py`, `summary.md`: every table above. Rebuild with `python3 summary.py .` from `run/`.
- `a3-summary.md`, `compact.py`.
