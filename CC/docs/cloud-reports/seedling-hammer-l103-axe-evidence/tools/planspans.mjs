// MEASURE-ONLY (l103): the ON plan replayed in the model; its standing spans (no key held) and where the axe/beam are met.
import { readFileSync } from 'node:fs';
import { load } from './lib.mjs';
const { make } = load();
const keys = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const run = make();
let span = null; const spans = [];
keys.forEach((k, i) => {
  const before = { x: run.state.x, y: run.state.y };
  run.advance(new Set(k));
  const still = run.state.x === before.x && run.state.y === before.y;
  if (still && !span) span = { from: i, at: [+before.x.toFixed(1), +before.y.toFixed(1)] };
  if (!still && span) { spans.push({ ...span, ticks: i - span.from }); span = null; }
  if ([100, 137, 149, 160, 200, 250, 300, 330, 400, 500, 600].includes(i)) console.log('t', i + 1, 'at', run.state.x.toFixed(1), run.state.y.toFixed(1), 'level', run.level);
});
console.log('standing spans ≥ 3 ticks', JSON.stringify(spans.filter((s) => s.ticks >= 3)));
console.log('hits', run.playerHits.length, 'level', run.level);
