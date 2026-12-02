# Cloud reports: moved to the history repo

The reports, evidence and tools that used to live here are now in
**<https://github.com/PeerInfinity/Archipelago-CC-history/tree/main/CC/docs/cloud-reports>**, together with the two
root `cloud-report-rules-*.md` files and `fuzz_output/` (moved by slice `h-ap1-history-repo`, from main 1e1d62594e).

The files keep the same relative paths there, so a citation such as `CC/docs/cloud-reports/<slice>.md` resolves in the
history repo unchanged. New citations are written `Archipelago-CC-history:CC/docs/cloud-reports/<slice>.md`. This
repo's `git log` still holds every file up to the move.

**Writing a report.** A cloud session still commits `CC/docs/cloud-reports/<slice>.md` (and `<slice>-evidence/`) on its
own `claude/*` branch. At harvest, the planner copies that directory into the history repo at the same path, commits
and pushes it there, and `git rm`s it from the slice before the slice lands on main. Local sessions write straight into
a clone of the history repo. `scripts/test/noHistoryInMain.test.js` fails if any file other than this README and the
files listed below is tracked here, or if a `cloud-report-*.md` is tracked at the root.

## The 43 files that stay

Code reads these at run time, so they stay tracked at their old paths, byte-identical to the history repo's copies
(which stay there too). 42 are inputs of vitest files and one is a probe's default capture. Each one's readers are
named in `STAYS_FOR_READERS` in `scripts/test/noHistoryInMain.test.js`. When a reader moves its input into its own
fixtures, retire the entry and remove the file here.

| File | Read by |
|---|---|
| `seedling-fidelity-axe-evidence/axe-phase-oracle.json` | `fidelityAxe.test.js` |
| `seedling-fidelity-buttonroomclear-evidence/d3/witness-p4g.json` | `fidelityPublishedButtonRoom.test.js` |
| `seedling-fidelity-chestcover-evidence/d3/witness-p4g.json` | `fidelityChestCover.test.js` |
| `seedling-fidelity-chestcover-evidence/w60/witness-vanilla.json` | `fidelityChestCover.test.js` |
| `seedling-fidelity-deadframe-evidence/d1/census-off.json` | `fidelityDeadFrame.test.js` |
| `seedling-fidelity-deadframe-evidence/d2/witness-all.json` | `fidelityDeadFrame.test.js` |
| `seedling-fidelity-deadframe-evidence/d2/witness-edges.json` | `fidelityDeadFrame.test.js` |
| `seedling-fidelity-l32arena-evidence/legs-349-350-requests.jsonl.gz` | `fidelityL32ArenaPrefix.slow.test.js` |
| `seedling-fidelity-ladder2-evidence/ladder2-l75-chain-game.json` | `fidelityLadder2.test.js` |
| `seedling-fidelity-ladder2-evidence/ladder2-l75-chain-tape.json` | `fidelityLadder2.test.js` |
| `seedling-fidelity-ladder2-evidence/ladder2-phase-oracle.json` | `fidelityLadder2.test.js` |
| `seedling-fidelity-lapsecost-evidence/d1/leg-265-requests.jsonl.gz` | `fidelityLapseCost.test.js` |
| `seedling-fidelity-lapsecost-evidence/d1/leg-403-requests.jsonl.gz` | `fidelityLapseCost.test.js`, `fidelityForcedHitXc.test.js` |
| `seedling-fidelity-lapsecost-evidence/d2/leg-773-requests.jsonl.gz` | `fidelityLapseCost.test.js` |
| `seedling-fidelity-lapsecost-evidence/d2/tape-773-on.json` | `fidelityLapseCost.test.js` |
| `seedling-fidelity-p4h-witness-evidence/owl/owl-exit-p4h.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/owl/owl-judge-p4h.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-death-s3.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-enter-cleared.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-door.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-door-p4h.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-pit.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-pit-p4h.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-s2.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-hitless-s2-p4h.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-idle-s1.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-policy-s2.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/tb-solve-s2.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-p4h-witness-evidence/tb-recordings/whirlpool-drown-s15.json` | `fidelityP4hWitness.test.js` |
| `seedling-fidelity-presserloop-evidence/d3/witness-p4g.json` | `fidelityPresserHang.test.js` |
| `seedling-fidelity-readerorder-evidence/d3/witness-p4g-b1r124.json` | `fidelityResponderOrder.test.js`, `fidelityDeadFrame.test.js` |
| `seedling-fidelity-readerorder-evidence/d3/witness-p4g.json` | `fidelityResponderOrder.test.js`, `fidelityDeadFrame.test.js` |
| `seedling-fidelity-responderorder-evidence/d2/witness-corpsebump2.json` | `fidelityResponderOrder.test.js` |
| `seedling-fidelity-responderorder-evidence/d2/witness-horizon.json` | `fidelityResponderOrder.test.js` |
| `seedling-fidelity-responderorder-evidence/d2/witness-l40button.json` | `fidelityResponderOrder.test.js` |
| `seedling-fidelity-responderorder-evidence/d2/witness-l40spinner.json` | `fidelityResponderOrder.test.js` |
| `seedling-fidelity-responderorder-evidence/d2/witness-leave.json` | `fidelityResponderOrder.test.js` |
| `seedling-fidelity-responderorder-evidence/d2/witness-order.json` | `fidelityResponderOrder.test.js`, `fidelityDeadFrame.test.js` |
| `seedling-hammer-d1-evidence/l18-hammer-escape-kill.jsonl` | `solveProgressTap.test.js`, `flashPanel/seedlingSolveProgress.test.js` |
| `seedling-hammer-d1-evidence/l3-plain-walk.jsonl` | `solveProgressTap.test.js`, `flashPanel/seedlingSolveProgress.test.js` |
| `seedling-hammer-d1-evidence/l40-climb-kill-chaser.jsonl` | `solveProgressTap.test.js`, `flashPanel/seedlingSolveProgress.test.js` |
| `seedling-js-l107-evidence/d2/cap785.jsonl.gz` | `scripts/procgen/probe-seedling-l107-lane.mjs` (its default `--capture`) |
| `seedling-whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz` | `fidelityWandTrapBodies.test.js`, `fidelityWandTrapBodies.slow.test.js` |

The test files are under `frontend/modules/seedlingDemo/` unless the row says otherwise.
