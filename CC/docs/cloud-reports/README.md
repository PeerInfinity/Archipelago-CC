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
a clone of the history repo. `scripts/test/noHistoryInMain.test.js` fails if any file other than this README is tracked
here, or if a `cloud-report-*.md` is tracked at the root.

## Evidence that code reads lives in fixtures

A witness, oracle or capture that code reads at run time is a FIXTURE, not evidence: it goes to the reader's
`fixtures/` directory (for Seedling, `frontend/modules/seedlingDemo/fixtures/<topic>-witness/`), and the report that
describes it still goes to the history repo.

The 43 such files that used to stay tracked here moved byte-identical into `frontend/modules/seedlingDemo/fixtures/`
on 2026-12-02; their history-repo copies stay at the old paths. `frontend/modules/seedlingDemo/movedEvidenceFixtures.test.js`
pins each file's blob against its history path.

| Was under `CC/docs/cloud-reports/` | Now under `frontend/modules/seedlingDemo/fixtures/` |
|---|---|
| `seedling-fidelity-axe-evidence/` | `axe-evidence/` |
| `seedling-fidelity-buttonroomclear-evidence/` | `buttonroomclear-evidence/` |
| `seedling-fidelity-chestcover-evidence/` | `chestcover-evidence/` |
| `seedling-fidelity-deadframe-evidence/` | `deadframe-evidence/` |
| `seedling-fidelity-l32arena-evidence/` | `l32arena-evidence/` |
| `seedling-fidelity-ladder2-evidence/` | `ladder2-evidence/` |
| `seedling-fidelity-lapsecost-evidence/` | `lapsecost-evidence/` |
| `seedling-fidelity-p4h-witness-evidence/` | `p4h-witness-evidence/` |
| `seedling-fidelity-presserloop-evidence/` | `presserloop-evidence/` |
| `seedling-fidelity-readerorder-evidence/` | `readerorder-evidence/` |
| `seedling-fidelity-responderorder-evidence/` | `responderorder-evidence/` |
| `seedling-hammer-d1-evidence/` | `hammer-d1/` |
| `seedling-js-l107-evidence/` | `js-l107-evidence/` |
| `seedling-whole-game-wasm-remeasure-10-evidence/` | `whole-game-wasm-remeasure-10-evidence/` |
