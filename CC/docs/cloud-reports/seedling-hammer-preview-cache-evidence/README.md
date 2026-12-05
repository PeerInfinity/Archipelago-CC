Evidence for `../seedling-hammer-preview-cache.md`. Measurement only; nothing here is imported by the app.

- `rows.txt` — the 14 captured requests (`<file> <leg id> <request i>`), from re-measure-14's `requests/*.jsonl.gz`
  (Archipelago-CC-history @22684f8, `…/seedling-whole-game-wasm-remeasure-14-evidence/requests/`).
- `probe2.mjs` — first census: repeat distance and run identity of every `deriveStrike` walk (via `STRIKE_WALK_TRACE.sink`).
- `probe3.mjs` — strict key (run digest + body + cell + armed + the policy's `allowDash`) against loose (no `allowDash`);
  needs the first hunk of `scratch-measure.patch` (it reads `globalThis.__PW_ARMED`).
- `probe4.mjs` — probe3 plus the `allowDash` counterfactual; needs the whole `scratch-measure.patch`.
- `replay1.mjs` — one plain replay (answer, work, trace, ms, RSS high-water).
- `out/` — every line quoted in the report; `prof/` — the CPU profile summary (the prof.mjs of the l40-chest-speed evidence).
