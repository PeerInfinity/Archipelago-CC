# seedling-hammer-conch-flake — the L54 conch flake in `probe-seedling-lethal-landings.mjs`

Slice `probe-seedling-lethal-landings`, planner `seedling-hammer-phase-planning-26`. ⚖ the maintainer 2026-12-13
(answer 72387b92: "Measure rate + fix").

## 1. SHAs

- Start: `56fea0c176` (origin/main, "train: nes-rom-s5 fb30aacfba").
- Fix commit: `81ada73500`. Head: this report's commit, which sits on a draft-report commit on top of the fix.
- Follow-ups followed: one scheduled trigger, this session's own B1-window reminder (dispatch the CI runs, within
  the brief). Its dispatches were refused (§5). Nothing arrived from the planner.
- Branch: `claude/l54-conch-flake-probe-fdi0ss`.

## 2. The answer

- **No switch.** This is a probe-side (instrument) fix. Solver and runtime are untouched. Acceptance md5 is
  `391322d681b7aa0229d94b3f6906d024` at the base and at the fix.
- **Cause: the page reused across tapes races the tape's boot.** `runTapes` ran all six tapes of a row on one
  page. On that page `botStart`'s boot of the next tape is sometimes **applied late** (its fade lands at tick 3–5,
  past the probe's `tick > 2` cut-off, so it is counted as a restart). Sometimes it is **not applied at all**:
  the tape plays on from the previous tape's end position until the first death restarts it at the checkpoint.
  The flaky 3rd episode of the L54 (128,448) conch control is that late boot fade.
- **Fix:** one fresh page per tape. A tape whose tick 0 is not at `spawnFromBoot(boot)` is refused as "the boot
  did not land" (a `the wasm runs` FAIL), so it is never measured. The check is not loosened.
- **Rate:**
  - CI history: 3 red of 7 first attempts.
  - Local at main: 4 red of 8 runs.
  - Local with the fix: 0 red of 20 runs, and the ROW output was byte-identical across all 20.
  - CI dispatches in the B1 window: **refused (HTTP 403)** for this session's token, so there are no CI
    proof runs. See §5. The CI ×10 proof is still owed by someone who can dispatch.
- **The one thing to know first:** the conch control at L54 (128,448) is *not* "no restart". It dies **twice in
  180 ticks on every run, fixed or not**. The game kills it with a **spinning axe** (`spinningaxe` at (128,432),
  `rate -2`, next to the landing). The conch does save it from drowning. The check passes only through its
  `restarts * 2 < idleRestarts` arm (2·2 < 5). That is a game-side finding, reported here (§9), not fixed.

## 3. The reproduction (measured)

**Before the fix (`origin/main` probe, `--only=54`):**
- Local: 4 of 8 runs FAIL with `3 episode(s)`. The rest PASS with 2 (`main-1`…`main-8`). A 9th run was cut off by a
  container restart and is discarded.
- CI history: every `lethal-landings` job since the current check landed (2026-11-29, `3c67efd5`):

| run | job | attempt | result | L54 (128,448) control episodes | idle/up/down/left/right episodes |
|---|---|---|---|---|---|
| 49083980620 | 150985153246 | 1 | **red** | 3 | 5,6,1,5,6 |
| 49083980620 | 151002516557 | 2 | green | 2 | 5,5,0,5,5 |
| 49004055067 | 150727604739 | 1 | green | 2 | 5,5,0,5,5 |
| 48848832259 | 150209594717 | 1 | **red** | 3 | 5,6,1,5,6 |
| 48848065467 | 150206353945 | 1 | green | 2 | 5,5,0,5,5 |
| 48780220003 | 149968300948 | 1 | green | 2 | 5,6,1,5,6 |
| 48780136021 | 149966850773 | 1 | **red** | 3 | 5,6,1,5,5 |
| 48780136021 | 150019793535 | 2 | green | 2 | 5,5,0,5,5 |
| 48762520707 | 149906267892 | 1 | green | 2 | 5,5,0,5,5 |

The rate is 3 red of 7 first attempts. The 6s in the other tapes of the row (the drowning rate is one per 31 ticks,
5 in 180) are the same race: a late boot fade counted as a restart.

**Which episode is the extra one** (dump of the `dead_frames` series per poll and the drained ticks, run `dbg2`, the
control tape of L54 (128,448), 6th tape on its page):
- Ticks 0–3: the player stands at (145.5,456). That is the *previous* tape's (`right`) end position, not the boot's
  spawn (136,456). `botStatus` at tick 1 still shows the old world: `hits: 1`, `hits_timer: 17`,
  `checkpoint_at_load: null`.
- Tick 4: `dead_frames` 0→20 (the boot's fade), the player is re-placed at (136,456), and
  `checkpoint_at_load = {tick: 4, …}`. This is episode 1, counted because 4 > 2.
- Ticks 45–53: knocked left to (114.5,456). Ticks 72–80: knocked up to (110.8,440.9). Frozen until tick 91, then
  restart at tick 92 (fade 20→40). This is episode 2, the axe.
- Tick 180: the same sequence again, restart (40→60). This is episode 3.

In a green run the boot fade is at tick 0 (not counted) and the axe kills at 88 and 176. That gives 2 episodes.
So the extra episode is **the boot fade counted late**: an instrument race, not a game restart.

**How common the race is:** in one `--only=54` run, 5 of 12 tapes started off their boot's spawn. Row (144,16):
`left` started at (152,64.3), where `down` ended; `right` started at (130.4,24), where `left` ended; the control
started at (161.5,24). Row (128,448): `right` started at (126.5,456); the control started at (145.5,456). Two of
those five never booted at all before their first death.

## 4. Design + change; OFF identity

`scripts/procgen/probe-seedling-lethal-landings.mjs` (one commit, `81ada73500`):
- **`runTapes` is called once per tape.** Each tape gets its own `browser.newPage()` → runtime ready → `#btn-start`
  → `assertLogicOnlyChannel`. The row loop's one call site becomes
  `for (const tape of tapes) streams.push(...(await runTapes([tape])))`. The `--cross` tape was already alone on its
  page.
- **`bootLanded(tape, ticks)`** runs after `botDrain`. If tick 0's level or x/y is not the boot's (`spawnFromBoot`,
  the same function the crossing check uses), it throws `<tape>: the boot did not land — tick 0 at …`. The row's
  existing catch turns that into `FAIL: L… : the wasm runs`. It is a refusal, never a retry.
- **`restartsOf`** returns the start tick of each episode, and `deadFrames` carries them as `episodes`
  (additive ROW field). The count, the `tick > 2` rule and the conch check are unchanged.
- The docblock states the fresh-page rule and why. The stale comment "the boot's own fade is one episode on a
  reused page" is replaced.

The check itself is unchanged: `control.restarts <= 1 || control.restarts * 2 < idleRestarts`. No tolerance was
added, nothing is retried, no row was dropped. If the conch stopped saving the player, the control would drown
every ~31 ticks (5 episodes), and 5·2 < 5 is false, so the row still FAILs.

OFF identity: there is no switch, and nothing under `frontend/` changed. Acceptance
`node scripts/procgen/batch-seedling-acceptance.mjs 2>/dev/null | md5sum` = `391322d681b7aa0229d94b3f6906d024` at
`56fea0c176` and again at `81ada73500`.

Cost: the full probe (26 landings + the crossing) took **29 m 30 s** locally with the fix, against 27–28 min for CI
jobs at main. A page boot is small next to the tapes. `--only=54` takes about 4 min locally.

## 5. Rows + bounded vitest

- `npx vitest run scripts/procgen/seedlingLethalLandings.test.js`: 1 file, **9/9 passed**.
- `node scripts/procgen/check-procgen-help.mjs`: ALL PASS (571 instruments answer `--help`; the import door is
  intact).
- Regenerated: `census-seedling-solver-surface.mjs --write` (382 rows), `generate-procgen-reference.mjs` and
  `generate-docs-index.mjs`. None of them changed a tracked file.

**Full probe with the fix (local, one run): ALL CHECKS PASSED.** Rows, compared with CI main green
(job 151002516557) and CI main red (job 150985153246):

| landing | fix: game / control / episodes | main (green job) | note |
|---|---|---|---|
| L0 (240,16) | up:left@8 · ctl alive 0 · 5,0,5,5,5 | up:left@12 · ctl **dies 1** · 5,0,5,6,6 | main's control "dies" was the late boot fade |
| L3 (16,64) | ctl alive 0 · 5,5,5,5,4 | ctl dies 1 · 5,5,6,6,4 | |
| L5 (16,32) | up:left@8 · alive 0 · 5,0,5,5,5 | up:left@12 · alive 0 · 5,0,5,5,5 | (red run: ctl dies 1) |
| L48 (16,112) | left:left@8 · alive 0 · 5,5,5,0,5 | left@14 · alive 0 · 5,5,6,1,5 | |
| L49 (32,112) | down:left@7 · alive 0 · 5,5,0,5,5 | down@8 · dies 1 · 5,5,1,5,6 | |
| L50 (32,16) | alive 0 · 5,0,5,5,5 | dies 1 · 5,1,5,6,6 | |
| L50 (48,288) | alive 0 · 5,5,0,5,5 | dies 1 · 5,6,1,5,6 | |
| L51 (144,16) | alive 0 · 5,0,5,5,5 | dies 1 · 5,1,5,5,6 | |
| L51 (240,256) | alive 0 · 5,5,5,5,0 | alive 0 · 5,5,6,6,1 | |
| L52 (112,16) | alive 0 · 5,0,5,5,5 | dies 1 · 5,1,5,5,6 | |
| L52 (16,48) | alive 0 · 5,5,5,0,5 | dies 1 · 5,6,5,1,5 | |
| L52 (16,112) | alive 0 · 5,5,5,0,5 | dies 1 · 5,6,5,1,5 | |
| L52 (208,112) | alive 0 · 5,5,5,5,0 | alive 0 · 5,6,6,6,1 | |
| L54 (144,16) | **left:alive** · alive 0 · 5,0,2,0,5 | left:dies · dies 1 · 5,0,2,3,5 | `left` now walks off: §9 |
| L54 (128,448) | ctl **dies 2** · 5,5,0,5,5 | dies 2 (red: 3) | the axe: §9 |
| L55 (64,48) | alive 0 · 5,5,5,5,0 | alive 0 · 5,5,6,6,1 | |
| L56 (16,112) | alive 0 · 5,5,5,0,5 | alive 0 · 5,6,6,1,5 | |
| L57 (96,160) | alive 0 · 5,5,5,5,5 | dies 1 · 5,5,5,5,6 | |
| L57 (96,64) | alive 0 · 5,5,5,5,5 | dies 1 · 5,5,5,6,6 | |
| L58 (48,96) | **left:alive** · alive 0 · 5,5,0,0,5 | left:dies · dies 1 · 5,5,1,2,5 | `left` now walks off: §9 |
| L82 (144,16) | down:alive · alive 0 · 1,3,0,1,1 | down:alive · dies 1 (red: **down:dies**) | main flipped this verdict between runs |
| L89 (160,288) | alive 0 · 5,5,0,5,5 | dies 1 · 5,5,1,5,5 | |
| L91 (16,128) | alive 0 · 5,5,0,5,5 | dies 1 · 5,6,1,5,6 | |
| L93 (112,96) | alive 0 · 5,0,4,5,5 | dies 1 · 5,1,4,5,6 | |
| L115 (64,128) | alive 0 · 5,5,0,5,5 | dies 1 · 5,6,1,5,6 | |
| L115 (80,128) | alive 0 · 5,5,0,5,5 | alive 0 (red: dies 1) | |
| crossing L53→L48 | lands (24,120), respawns 220 | same | |

**The brief asked for "the other rows unchanged (same verdicts and episode counts)". That cannot be the standard,
because main is not stable against itself.** Main's green and red jobs differ on 24 of 26 rows: the `left->` ticks,
the 5-vs-6 counts, the control's dies/alive, and L82's `down` verdict. Every check verdict (PASS/FAIL) is the same
under the fix, except the flaky conch row, which is now always PASS. Every `idle` verdict (what LETHAL is decided
on) is the same: `idle:dies` on all 26, idle restarts 5 everywhere except L82 (1). What did change is
evidence that main was measuring off-spawn:
- Every exit is now at tick 7–8. Main had 7–21, which is a late boot plus a walk from the wrong place.
- Every drowning tape is exactly 5 episodes at 31,62,93,124,155.
- 25 of 26 controls read `alive 0`.

Stability of the fix, `--only=54` × 20 local runs (`fix-1`…`fix-20`): **20/20 ALL CHECKS PASSED, the conch row is
2 episodes every time, and the two ROW lines are byte-identical in all 20 runs.** Episode ticks:
(144,16) `[31…155] [] [76,151] [] [31…155]`; (128,448) `[31…155] ×2, [], [31…155] ×2`. In the debug runs the
control (128,448) episodes were at 88 and 176.

**CI dispatches: none ran, so no run ids.** At 20:03 PT (inside B1) all 12 planned dispatches were refused:
`POST repos/PeerInfinity/Archipelago-CC/actions/workflows/seedling-probe.yml/dispatches` returned **HTTP 403
"Resource not accessible by integration"** (2 at `ref=main`, 10 at this branch). This cloud session's token cannot
create workflow-dispatch events. The proof therefore rests on the brief's alternative, the local loop of ≥20
(above: 20/20 green), plus the CI history (3/7 first attempts red at main). Whoever can dispatch: the same
command, `gh workflow run seedling-probe.yml -R PeerInfinity/Archipelago-CC --ref claude/l54-conch-flake-probe-fdi0ss
-f probes=probe-seedling-lethal-landings.mjs -f args='--only=54'`, ×10 in a B1 window, expecting 0 red.

## 6. Page play / game witness

No page play and no whole-game walk. The witness is the probe's own wasm runs on the bare game (`new Game(level,
x, y)`, logic-only channel proved per page). The axe finding comes from the drained tick stream plus `botStatus`
(`hits`, `hits_timer`) and the map's entity list (`seedling-map.json`, level 54: `spinningaxe` at (128,432),
`rate -2`).

## 7. Census: divergence-sweep legs

**None can move.** The change is a probe script in `scripts/procgen/`. It is not imported by the solver, the
runtime, the acceptance batch or the divergence sweep (acceptance md5 unchanged, §4). No seed-1 divergence-sweep
leg, by any key, reads it.

## 8. What the brief got wrong (measured)

1. **"in the `standard` probe battery that gates every landing"**: it is not.
   `scripts/procgen/seedling-probe-batteries.json`'s `standard` has no lethal-landings entry. The probe is in the
   workflow's **`DEFAULT_PROBES`** (`seedling-probe.yml`: `probe-seedling-lethal-landings.mjs,
   probe-seedling-tentacle-mouth.mjs`), the list a dispatch with no `battery` runs. All 9 CI jobs above are
   `workflow_dispatch` runs of that default list.
2. **"green runs see 2"** is true, but those 2 are not "the boot's fade + nothing". They are **two real axe
   deaths**; the boot fade is at tick 0 and is not counted. The docblock's "With the conch the same boot has no
   episode past the boot's" is false for L54 (128,448). The check holds only through its ratio arm.
3. **Suspects:** the "boot-fade race" and "page reuse" are the same cause, confirmed. It is worse than the
   docblock said: the boot is not only delayed, it is sometimes skipped. "A real game-side restart with the conch"
   is real (the axe), but it is **not** the extra episode. It was there in every green run too.

## 9. Residue / hand-overs

- **Game-side finding (logic, not fixed here): L54 (128,448) with the conch is still lethal, by the spinning
  axe.** Idle, it is hit (`hits: 1`, knockback twice: t45–53 left, t72–80 up), freezes and restarts about every
  88 ticks. The landing's edge `level_52__r0c7 -> level_54__r27c8` charges only Progressive Swim. Whether the rules
  or the model should know that an idle arrival there dies to the axe is for the rules/fidelity owners. This
  slice only reports it. Rows: the ROW `controlRestarts: 2`; the knockback is visible in the drained ticks of
  `land-L54-idle-conch` for that landing.
- **Held-direction evidence changed:** with a correct boot, `left` from L54 (144,16) and from L58 (48,96) stays
  `alive` (main said `dies`). Both enter `walksOff` (evidence only, no check reads it). The docblock's "the
  2026-10-06 run: no landing's does in the game" was measured on a reused page. For the rules owner.
- **Runtime hand-over (`flashPanel`/wasm, not editable here):** on a page reused across tapes, `botLoadTape` +
  `botStart` does not reliably apply the tape's boot at tick 0. It is late by 3–5 ticks or skipped until the first
  death. `botStatus.checkpoint_at_load` shows it (null at tick 0–3, then `{tick: 4}`). Every other probe that runs
  several tapes on one page is exposed to the same race. Not surveyed here.
- **CI proof owed:** the ×10 B1-window dispatch at this branch (§5). This session's token gets HTTP 403 on
  workflow dispatch.
- Local scratch (debug copy of the probe, `zz-*.mjs`) was created and deleted. The working tree is clean apart
  from this report.
