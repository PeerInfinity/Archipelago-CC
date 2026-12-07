import { load } from './lib.mjs';
const { req, make } = load();
console.log('staging keys', Object.keys(req.staging), 'perTick', req.perTick?.length, 'budget', req.budgetWork, 'goal', JSON.stringify(req.goal ?? req.target ?? null)?.slice(0,300));
const rec = new Map(req.source.records).get(101);
console.log('rec keys', Object.keys(rec));
for (const e of rec.entities) console.log(JSON.stringify(e).slice(0, 200));
const run = make();
for (const k of req.perTick ?? []) run.advance(new Set(k));
console.log('after prefix t', run.ticksCompleted, 'level', run.level, 'state', JSON.stringify(run.state).slice(0, 300));
const w = run.world;
console.log('world keys', Object.keys(w));
if (w.grid || w.tiles) { const g = w.grid ?? w.tiles; console.log(typeof g, g.length); }
