// MEASURE-ONLY: boot request 40:2's staging in the model and drive a scripted key program; print in-reach time and hits.
import { readFileSync } from 'node:fs';
const R = '/home/user/Archipelago-CC/';
const M = (p) => import(R + 'frontend/modules/seedlingDemo/' + p);
const { restoreRequest } = await import(R + 'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await M('atlasSource.js');
const { createRunForStaging } = await M('tapeRunner.js');
const { axeCanReach } = await M('spinningAxe.js');
const { playerBoxAt } = await M('playerPhysicsV2.js');
export function load(file = process.env.CAP ?? '/tmp/claude-0/s/558417204513/scratchpad/cap/A1-40.jsonl', id = 40, i = 2) {
  const row = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(JSON.parse).find((r) => r.id === id);
  const req = restoreRequest(row.requests[i].request);
  const levelSource = levelSourceFromAtlas(req.source.records);
  return { req, levelSource, make: (st = req.staging) => createRunForStaging(st, levelSource, { capabilities: req.capabilities ?? null }) };
}
export const AXE = { cx: 88, cy: 152, rate: -6 };
// program: array of [keysString, ticks]; keys space-separated
export function drive(run, program, { log = false } = {}) {
  const out = []; let inReach = 0, firstIn = null, lastIn = null;
  for (const [keys, n] of program) {
    for (let k = 0; k < n; k++) {
      const held = new Set(keys ? keys.split(' ') : []);
      const h0 = run.playerHits.length;
      run.advance(held);
      const s = run.state; const t = run.ticksCompleted;
      const r = run.level === 75 && axeCanReach(AXE, playerBoxAt(s.x, s.y));
      if (r) { inReach++; firstIn ??= t; lastIn = t; }
      const hit = run.playerHits.length > h0 ? run.playerHits.at(-1) : null;
      out.push({ t, L: run.level, x: +s.x.toFixed(2), y: +s.y.toFixed(2), r, hit: hit ? (hit.source ?? hit.id ?? JSON.stringify(hit).slice(0, 80)) : null });
      if (log) console.log(JSON.stringify(out.at(-1)));
      if (run.level !== 75) return { out, inReach, firstIn, lastIn, hits: run.playerHits.length, deaths: run.playerDeaths.length, level: run.level };
    }
  }
  return { out, inReach, firstIn, lastIn, hits: run.playerHits.length, deaths: run.playerDeaths.length, level: run.level };
}
if (process.argv[1]?.endsWith("walk.mjs") && process.argv[2]) {
  const { make } = load();
  const run = make();
  const prog = JSON.parse(process.argv[2]);
  const r = drive(run, prog, { log: !!process.env.LOG });
  console.log('END', JSON.stringify({ ...r, out: undefined, last: r.out.at(-1), hitsList: run.playerHits.map((h) => JSON.stringify(h).slice(0, 160)) }));
}
