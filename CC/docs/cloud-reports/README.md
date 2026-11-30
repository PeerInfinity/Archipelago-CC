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
