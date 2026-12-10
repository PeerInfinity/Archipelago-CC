# Step 1 — the audit (file:line at base `baf927e3f3`, `frontend/modules/seedlingDemo/`)

**The hole:** `previewWalk`'s stall, `stallHere` (`solverBot.js:7886`), pushes its standing samples without asking
`stopWhen`. `stopWhen` is asked only of the transit samples (`solverBot.js:7993`). So when a preview with a stall comes
back `truncated.kind === 'stopped'`, that says nothing about the stall's own samples.

**What counts as safe:** a keep is safe when every sample it DRIVES is probed (`probeSamples`) before it is kept.

## Every caller that previews a walk containing a stall WITH a `stopWhen`

| # | caller (file:line) | what it keeps | trusts `stopped` as clean? | stall's own samples probed? |
|---|---|---|---|---|
| 1 | DODGE rung, corridor-body arm (`solverBot.js:33450`, `stopEarly`) | a stall whose walk is not truncated (or `crossed`) | no: a `stopped` walk is skipped (`:33456`) | **yes**: whole walk (`:33458`) |
| 2 | AXE arm `axeStall` → `certified`, the clean keep (`:33560`, `:33584`) | a clean stall | no: skipped (`:33596`) | **yes**: whole walk (`:33598`) |
| 3 | AXE arm, `AXE_PARTIAL_STALL` keep (`:33585`–`:33594`, `axePartialStall.js`) | a stopped stall as `partial` | yes, then re-probes | **yes**: `prefixDanger` = `probeSamples(walk.samples.slice(0, -1))` (`:33589`), the axe-hitplan fix (switch OFF) |
| 4 | `AXE_TIMING` → `certified` (`:33816`, `:33875`) | a crossing that stopped after leaving the reach | `stopped` is a reach-exit stop | **yes**: whole walk, the stop sample included (`:33881`) |
| 5 | `AXE_TIMING_SWORD_SWAP` `whole` (`:33890`) | the walk cut before its stop | yes, cuts at the stop | **yes**: the cut walk (`:33896`) |
| 6 | `AXE_HUB_HUG` `hubHugCrossing` (`axeHubHug.js:234`) | a crossing | `stopped` is a reach-exit stop | **yes**: `clean(walk.samples)` (`axeHubHug.js:244`, `solverBot.js:34046`) |
| 7 | PHASE arm `phaseStall` → `certified`, the clean keep (`:34253`, `:34308`) | a clean stall | no: skipped (`:34331`) | **yes**: whole walk (`:34333`) |
| **8** | **PHASE arm `phaseStall` → `certified`, its own `partial` (`:34309`–`:34317`)** | a stopped stall as `partial`, driven through `at + ticks` (`:34564`) | **yes** | **only the LAST sample** (`next`, `:34312`). The stall's samples are probed only with **`PHASE_PARTIAL_PREFIX`** ON (`:34314`, `phasePartialPrefix.js`; OFF by default) |
| 9 | PHASE arm, `PHASE_SERIES_PARTIAL` keep (`:34320`–`:34330`) | a stopped stall as a series partial, driven through `upto` | yes, then re-probes | **yes**: `probeSamples(walk.samples.slice(0, keep.upto))` (`:34324`), and `upto = gap + 1 ≥ at + ticks` (`phaseSeriesPartial.js:90`–`102`), so the stall is inside the probed prefix and nothing past `upto` is driven |
| 10 | PHASE arm, DETOUR `certify` (`:34521`–`:34534`) | calls `phaseStall`: rows 7–9 | — | as rows 7–9 |

## Stall previews WITHOUT a `stopWhen` (cannot have the hole: a probe of the whole walk sees the stall)

- Whirlpool arm, `:33507` (`stall: {at: 0}`), whole walk checked.
- The AXE and PHASE screens' rest previews (`:33634`, `:34363`): read for positions only, never kept.
- `BEAM_WALL_LANE`, `:34483`: whole walk probed (`:34493`).
- AXEPRICED members, `:36055`.
- `previewPressApproach`'s own stall (`:17401`) is not `previewWalk`'s.

## Verdict

**One unprobed keep is left: row 8, the PHASE arm's own `partial`.** It runs on an always-on path (no switch gates the
keep). An OFF switch already closes it: `PHASE_PARTIAL_PREFIX`, the L72 lavachain slice's fix, which keeps a partial
only when `probe(samples.slice(0, -1))` is clean. That is the same predicate as the axe-hitplan fix in row 3.

The brief's second candidate (row 9, `PHASE_SERIES_PARTIAL`) has no hole: its keep probes everything it drives.
