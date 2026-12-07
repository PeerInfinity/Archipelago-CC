# seedling-hammer-l12-door: the L12 wrong-door dash crossing

Slice `seedling-hammer-l12-door` of the hammer-phase planner (`seedling-hammer-phase-planning-22`); cloud, Opus.
⚖ The user, 2026-12-06: *"L12 wrong-door dash crossing"*. The work measured first. The change is switch-guarded and
ships OFF. Landing needs the user's own SHA-bound OK.

## 1. Start, head, branch

| | |
|---|---|
| Start SHA | `d98002615e` (`hammer-stack-off6` = main `5f60cde84c` + eight OFF hammer switches) |
| Head | the commit that carries this report. Before it: `aa559d9489` (switch), `c47c3f2d43` (rows), `411470b33f` (at-defaults row, fixture, docs) |
| Branch | `claude/seedling-l12-door-crossing-w5gcin` (the harness's name) |
| Planner follow-ups | none arrived during the session |

## 2. The answer first

**Switch: `DASH_DOOR_CHECK` (`SEEDLING_DASH_DOOR_CHECK=1`, `withDashDoorCheck`), OFF.** Worker thread (the solver,
`planSwordDash`; node the same).

**The one thing to know first:** the defect is real, and it is the dash scan's, not the drive's. A dash window whose
walk crosses ANOTHER door is certified, because the check compares only crossed against not-crossed. At base defaults
the dash-only window usually cuts the scan before it reaches that window, which is why it shows up mostly under
`DASH_WINDOW_REFILL`. But one leg hits it at the defaults: there the full pass already refuses OFF.

| request (sweep `46139991641`, by key) | OFF | ON (door) | REFILL | REFILL + DOOR | hits |
|---|---|---|---|---|---|
| `level_12__r0c19 <- in_L95_624_64 -> exit:out_teleporter_0_80` | 451 (full refuses, dashless ships) | **317** | 451 | **281** | 0 |
| `level_12__r0c19 <- in_L88_96_304 -> exit:out_teleporter_0_80` | 239 | 239 | 239 (refill refuses) | **183** | 0 |
| `level_12__r0c19 <- in_L36_32_128 -> exit:out_teleporter_0_80` | 371 | 371 | 371 (refill refuses) | **316** | 0 |
| `level_12__r0c19 <- in_L95_624_80 -> exit:out_teleporter_0_80` | 416 | 416 | 416 (refill refuses) | **294** | 0 |

ON (door alone) moves 1 request at the defaults (−134 t). With refill ON as well it moves 4 (−505 t against REFILL
alone). None gets longer and every plan is hitless. No other request of the 932 sweep requests or the 81 re-measure-15
requests sees a wrong-door candidate.

## 3. The reproduction (measured)

Node replay of the leg-130 fixture (`fixtures/hammer-l12-dash/leg130-l12-request.json.gz`), key
`level_12__r0c19 <- in_L36_32_128 -> exit:out_teleporter_0_80`:
- **OFF (base defaults):** dashless 544/34, full 371/115 (`window@sword-dash`). Ships 371 t.
- **DASH_WINDOW_REFILL ON:** the `dash-refill` pass refuses at 152 u. Ships 371 t. The refusal:
  *"solverBot(wasm-exit-12) reach-exit (0,80)->L0: the re-planned corridor failed too — … waypoint 1 (8,88): not reached
  within 400 ticks; stalled at (18.2,60.5) … in level 35"*.
- **The window that crosses.** Scan trace (scratch hook, never committed): at **walk-offset 251** (scan start tick +
  251), prefix `[0,2,8,14]`, the dashed walk is **270 t against the 356 t in hand** and certifies. Its `truncated` reads
  `{kind: 'crossed', why: 'the preview crossed to level 35; …'}`. The undashed walk's reads `kind: 'crossed'`,
  *"crossed to level 0"*. The door: the walk crosses **teleporter index 3 (to 35)**, the undashed walk **teleporter
  index 0 (to 0)**. `Boolean(walk.truncated?.kind === 'crossed') !== crossed` is false (both crossed), so the window
  is accepted. The drive then arrives in level 35, and the corridor to (0,80) re-plans there and stalls.
- **Window = budget (640), the unwindowed full pass:** OFF the full pass refuses at 152 u and the dashless 544 t
  ships. This is the same scan as the refill pass.

## 4. Design + change, OFF identity

- **Where the door lives.** In `previewWalk`'s three `kind: 'crossed'` branches (the transit, the walk and the dwell),
  the truncation object is passed through `withCrossedDoor(truncated, st.transition)`. That records
  `{kind, to: to_level, index}` (the teleporter's index; a fall has none) in a module WeakMap keyed by the truncation
  object. **`truncated` is not renamed, retyped or extended**, so its ~86 readers and every trace byte are untouched.
  `crossedDoorOf(walk)` reads it back.
- **The check.** In `planSwordDash`'s `evaluateAt`, `wrongDoor = crossed && crossedDifferentDoor(base, walk)`. ON, it is
  a new branch right after the existing crossed/not-crossed branch: row kind `wrong-door`, that window is rejected and
  the scan steps on as for any rejected start tick. The door is compared with **the undashed walk's**, not the goal's
  coordinates. The undashed walk is the certified corridor to the goal, so its door is the goal's door, and the
  comparison needs no goal plumbing and works for every goal kind that ends by crossing. It holds no level id,
  coordinate or Seedling constant.
- **Counters** (`DASH_DOOR_CHECK_COUNTS`, module-wide, monotone, both arms): `seen` (wrong-door candidates),
  `rejected` (ON), `acceptedWrong` (a window accepted whose walk left through another door; OFF's defect, 0 ON). They
  decide nothing.
- **Hunks:** `solverBot.js`: the switch block and helpers after `dashWindowAcceptCount` (new), three
  `withCrossedDoor(` wraps, two lines plus one branch in `evaluateAt`, one count line in the accept branch.
  `solverEnvChannel.js`: the name, sorted. No reformatting, no renames, no fidelity, driver or flashPanel files.
- **OFF identity:** acceptance md5 **`391322d681b7aa0229d94b3f6906d024`** at base `d98002615e` (measured here) and at
  `aa559d9489` / `411470b33f`: identical. With the switch ON it is also `391322d6…`: no acceptance tape meets a
  wrong-door window.

## 5. Rows + bounded vitest

`frontend/modules/seedlingDemo/hammerDashDoorCheck.test.js` (7 tests):
- the switch ships OFF and toggles; the env channel carries the name once;
- **witness, unwindowed** (leg 130, window = budget): OFF full refuses (152 u), dashless 544 ships, counts
  `{seen 1, rejected 0, acceptedWrong 1}`; ON full **316 t / 168 u**, hits 0, `{6, 6, 0}`;
- **leg 130, refill ON at its own window:** OFF refill refuses, 371 ships; ON `dash-refill` 316/168, hits 0, the same
  keys as the unwindowed ON full pass;
- **leg 130 at the defaults:** ON = OFF (371 t, no wrong-door candidate; the window cut lands first);
- **at the defaults, `level_12__r0c19 <- in_L95_624_64 -> exit:out_teleporter_0_80`** (new fixture
  `fixtures/hammer-l12-door/leg152-l12-request.json.gz`, the sweep capture with the atlas cut to levels 0/12/35/95;
  the cut replays identically to the full capture): OFF full refuses (137 u, `window@sword-dash`), dashless 451 ships;
  ON full **317 t / 111 u**, hits 0;
- **control** `level_12__r0c19 <- in_L0_304_176 -> exit:out_teleporter_168_368` (refill ON): no wrong-door
  candidate, ON = OFF (328 t).

Bounded vitest at `411470b33f`: `hammerDashDoorCheck`, `hammerDashWindowRefill`, `solverEnvChannel`,
`dashOnlyWindow`, `hammerDashWindow`: **5 files, 52 passed**. `frontend/modules/procgenDocs/`: **8 files, 498
passed**. Solver-surface census `--write` / `--check`: GREEN, 376 rows, unchanged. `generate-procgen-reference.mjs`
and `generate-docs-index.mjs` regenerated (README, docsIndex). The suite number is CI's at the pushed SHA (ruling 52)
and is not quoted here.

## 6. Page play / game witness

None run. The rows are node replays of the wasm page's own captured requests; the census's OFF arm gives the page's
answers (the l12-dash slice measured 186/190 OFF replays = page on this sweep). An ON page walk (JS or wasm) through
the env channel is listed in § 9.

## 7. Census: which seed-1 divergence-sweep legs the change can move, and why

Data: divergence sweep `46139991641` (all seed-1 legs, wasm page capture at base defaults): **932 requests on 886
legs**, each replayed in node OFF and with `DASH_WINDOW_REFILL` ON; plus the re-measure-15 evidence captures
(A1/S1 under set A, P1 under set P, L1 at base; **81 requests**), each under its own env, OFF and REFILL. 0 replays
threw. Then OFF / DOOR / REFILL / REFILL+DOOR on every request with `seen > 0`.

- **Wrong-door candidates (`seen > 0`) occur on exactly four requests**, all `-> exit:out_teleporter_0_80` in L12 (the
  table in § 2). In each one OFF (or REFILL) accepts one wrong-door window (`acceptedWrong` 1, 2 on
  `in_L95_624_64` under REFILL). **Today:** the pass that accepted it refuses (the drive arrives in level 35 and the
  re-planned corridor stalls), and the plan in hand ships. At the defaults that is the full pass on
  `in_L95_624_64` (dashless 451 ships). For the other three, the window-cut full pass never reaches the window; only
  the refill (or an unwindowed) scan does, and that scan refuses.
- **The other `-> exit:out_teleporter_0_80` L12 legs:** `in_L33_32_64` (sweep id 108) ships the dashless 515 t in
  both arms at the window; **unwindowed** (window 640) it also meets the defect: OFF full refuses (285 u), ON full
  **347 t**, hits 0. `in_L0_304_176` (5 t) and `in_L35_32_64` (55 t) are short corridors with no wrong-door candidate.
- **Mid-corridor crossings of any door** (the dashed walk crosses where the undashed one does not, or the reverse):
  already rejected today as `crossing` rows, and the switch does not touch them. Seen on
  `level_40__r26c13 <- in_L43_176_464 -> exit:out_pit_4_21` (REFILL, 2 rows), `level_16__r1c9 <- in_L15_144_16 ~>
  level_16__r1c1 -> exit:out_pit_8_2` (3), `level_16__r1c9 <- in_L17_32_48 ~> level_16__r3c7 -> exit:out_pit_7_3` (2),
  `level_100__r4c10 <- in_L99_48_96 ~> level_100__r2c3 -> exit:out_teleporter_288_96` (1–2), and both requests of
  `level_32 <- in_L30_224_160 -> exit:out_pit_15_5` (1 each). All of them ship a plan. (This count comes from a
  scratch hook that covered the sweep and the re-measure-15 A1/S1 replays; the P1/L1 replays ran after it was removed
  and count wrong-door rows only.)
- **Why only these legs:** in these four, a dashed approach to L12's (0,80) door carries the player through the L35
  door (teleporter index 3) first. Measured: no other request in either census produced a wrong-door candidate. The
  room geometry behind that was not surveyed.

## 8. What the brief got wrong (measured)

- **"Sweep ids 108/130/141/152/163."** All five carry the defect, but not the same way. 130/141/163 meet it only under
  the refill (or an unwindowed) scan. 152 meets it **at the base defaults**: OFF's full pass refuses, so the switch
  alone moves it 451 → 317. 108 (`in_L33_32_64`) meets it only unwindowed; the refill does not reach it (the l12-dash
  report's residue 2, "first certificate too deep").
- **"Leg 108" is two different legs** in the l12 evidence. The fixture `hammer-dashwin/leg108-l12-request.json.gz` is
  `… in_L0_304_176 -> exit:out_teleporter_432_352` (an older sweep), while sweep `46139991641`'s id 108 is
  `… in_L33_32_64 -> exit:out_teleporter_0_80`. Name them by key.
- **"Compare the crossed door/level with the goal's."** Compared with the undashed walk's door instead, which is the
  goal's door by construction and needs no goal plumbing (§ 4). Not a behaviour difference on any measured request.

## 9. Residue / hand-overs

1. **Not run:** an ON page walk (JS or wasm) through the env channel; CI's unfiltered suite at the head. Landing needs the
   user's SHA-bound OK; the switch stays OFF until then.
2. **With DASH_WINDOW_REFILL:** the two switches compose (the refill pass's scan gains the check). A joint flip would
   move the four requests above; DOOR alone moves one.
3. **`in_L33_32_64`'s first certificate** is still too deep for the window and for the refill (l12-dash residue 2). The
   door check fixes only what that scan finds once it gets there (unwindowed 515 → 347).
4. Scratch tools (`rp.mjs`, `census.mjs`, `one.mjs`, the `__XC` trace hook patch) lived in the session scratchpad and are
   not committed.
