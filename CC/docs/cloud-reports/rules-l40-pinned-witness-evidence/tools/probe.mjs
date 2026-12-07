// model probe: boot (tile x,y) with a holding, run a key script, print player + nearby chasers every k ticks.
//   node probe.mjs <hold> <tx> <ty> '<script json: [[keys],n],…>' [every=5] [radius=100]
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const W = await import('./l40w.mjs');
const { createRunForStaging } = await import(join(R, 'frontend/modules/seedlingDemo/tapeRunner.js'));
const { l25Sets } = await import(join(R, 'frontend/modules/seedlingDemo/fidelityL25ApItem.js'));
const [hold, tx, ty, scr, every = '5', rad = '100'] = process.argv.slice(2);
const run = createRunForStaging(W.stagingFor(hold, { level: 40, x: +tx * 16, y: +ty * 16 }), l25Sets(R).deliveredSource);
let t = 0; let hits = 0;
const show = (k) => { const cs = (run.entities('chasers') ?? []).filter((c) => !c.destroy && Math.hypot(c.x - run.state.x, c.y - run.state.y) < +rad);
  console.log(`${t} L${run.level} P(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) ${cs.map((c) => `${c.tag}@${c.id ?? ''}(${c.x.toFixed(1)},${c.y.toFixed(1)})`).join(' ')} ${k}${run.playerHits.length > hits ? ' HIT ' + run.playerHits.at(-1).source + ':' + (run.playerHits.at(-1).id ?? '') : ''}`); hits = run.playerHits.length; };
show('start');
for (const [k, n] of JSON.parse(scr)) for (let i = 0; i < n; i++) { run.advance(new Set(k)); t++; if (t % +every === 0 || run.playerHits.length > hits) show(k.join('+')); }
