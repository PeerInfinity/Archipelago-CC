// Replays a tape on the MODEL and prints, every N ticks, the player tile and the Bulb (and how/when it died).
// node trace.mjs <tape> [every=10]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { parseTape, heldKeysAt } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const t = parseTape(readFileSync(process.argv[2], 'utf8'));
const every = Number(process.argv[3] ?? 10);
const run = createRunForStaging(stagingFromTape(t), SOURCE);
const eq = new Map((t.equips ?? []).map((e) => [e.t, e.slot]));
let prev = 'alive'; const out = [];
for (let i = 0; i < t.tick_count; i++) {
    if (eq.has(i)) run.equipNow(eq.get(i));
    const k = heldKeysAt(t, i);
    run.advance(k);
    const b = (run.entities('chasers') ?? []).find((c) => c.tag === 'bulb');
    const st = !b ? 'removed' : b.destroy ? 'destroy' : (b.dying || b.hits >= 1) ? 'dying' : 'alive';
    const tileOf = (x, y) => `${Math.floor(x / 16)},${Math.floor(y / 16)}`;
    if (st !== prev || i % every === 0) out.push(`t${i} L${run.level} P(${tileOf(run.state.x, run.state.y)}) ${[...k].join('+') || '-'} bulb ${b ? `(${Math.round(b.x)},${Math.round(b.y)}) tile ${tileOf(b.x, b.y)} ${st}` : st}${st !== prev ? '  <<' : ''}`);
    prev = st;
}
console.log(out.join('\n'));
console.log('hits', run.playerHits.length, run.playerHits.map((h) => `t${h.t} ${h.source} ${h.id}`).join(' '));
