// The solver's tile planner's view of L74 at a staging (`isWalkableTile` with `solverPlanOpts(run, [])` on the 16 px
// lattice): '#' = refused node, '.' = walkable, with the obstacle kind per refused tile, and the flood components.
// node plannergrid.mjs [arm] [--after=<tape>]   (--after: the grid after replaying that tape's ticks on the run)
// node plannergrid.mjs [arm]   (arm per l74.mjs ARMS; default: the survey's own step-195 staging, 'route')
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { createRunForStaging } = await M('tapeRunner.js');
const { isWalkableTile, plannerObstacleAt } = await M('botDriverV2.js');
const { solverPlanOpts } = await M('solverBot.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
process.argv.push('--noop=1');
const { stagingFor } = await import('./l74.mjs');
const arm = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'route';
const run = createRunForStaging(stagingFor(arm), l25Sets(R).deliveredSource);
const after = process.argv.find((a) => a.startsWith('--after='))?.slice(8);
if (after) {
    const { readFileSync } = await import('node:fs');
    const { parseTape, heldKeysAt } = await M('tapeFormat.js');
    const t = parseTape(readFileSync(after, 'utf8'));
    // --until-bulb-lava: stop at the first tick the Bulb's tile has become lava (its `drop` ended: Bulb.as endAnim)
    const untilBulb = process.argv.includes('--until-bulb-lava');
    const bulbGone = () => { const b = (run.entities('chasers') ?? []).find((c) => c.tag === 'bulb'); return !b || b.destroy || b.dying; };
    let i = 0;
    for (; i < t.tick_count; i++) { run.advance(heldKeysAt(t, i)); if (untilBulb && bulbGone()) { for (let k = 0; k < 60; k++) run.advance(new Set()); break; } }
    if (untilBulb) console.log(`stopped at tick ${i} (+60 idle): the Bulb is ${bulbGone() ? 'gone/dying' : 'alive'}`);
    console.log(`after ${untilBulb ? i + 1 + 60 : t.tick_count} ticks of ${after.split('/').pop()}: player (${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) hits ${run.playerHits.length}`);
}
const opts = solverPlanOpts(run, new Set(), { lattice: 16, nodeMargin: 0 });
const W = 20, H = 10; const ok = []; const kinds = {};
for (let ty = 0; ty < H; ty++) { ok.push([]); for (let tx = 0; tx < W; tx++) {
    const w = isWalkableTile(run.world, tx, ty, null, opts); ok[ty].push(w);
    if (!w) { const o = plannerObstacleAt(run.world, tx * 16 + 8, ty * 16 + 8, null, opts); const k = o?.kind ?? '?'; kinds[k] = (kinds[k] ?? 0) + 1; ok[ty][tx] = k[0]; }
} }
const comp = ok.map((r) => r.map(() => 0)); let n = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ok[y][x] === true && !comp[y][x]) {
    n++; const q = [[x, y]]; comp[y][x] = n;
    while (q.length) { const [a, b] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = a + dx, d = b + dy; if (ok[d]?.[c] === true && !comp[d][c]) { comp[d][c] = n; q.push([c, d]); } } }
}
console.log(`arm=${arm} DarkSuit=${run.progress('inventory').hasDarkSuit} — refused-tile kinds ${JSON.stringify(kinds)}; components ${n}`);
console.log('    ' + [...Array(W).keys()].map((i) => String(i % 10)).join(''));
for (let y = 0; y < H; y++) console.log(String(y).padStart(2) + '  ' + ok[y].map((v, x) => (v === true ? String.fromCharCode(64 + comp[y][x]) : v)).join(''));
// --aim=x,y : call planWaypoints from the player to that point with the solver's own opts, print the answer.
const aim = process.argv.find((a) => a.startsWith('--aim='))?.slice(6);
if (aim) {
    const { planWaypoints } = await M('botDriverV2.js');
    const [ax, ay] = aim.split(',').map(Number);
    try { const p = planWaypoints(run.world, run.state, { x: ax, y: ay }, null, solverPlanOpts(run, new Set())); console.log('PLAN ok', JSON.stringify(p.map((w) => [Math.round(w.x), Math.round(w.y)]))); }
    catch (e) { console.log('PLAN refused:', String(e.message).slice(0, 200)); }
    // the same grid with the solver's default node margin (what planWaypoints tries first)
    for (const mob of (run.world.mobiles ?? [])) void mob;
    const ents = []; for (const fam of ['enemies', 'chasers', 'mobiles']) { try { for (const [id, b] of run.entities(fam) ?? []) ents.push(`${fam}:${id}@(${Math.round(b.rect?.x ?? b.x)},${Math.round(b.rect?.y ?? b.y)})${b.removed ? 'X' : ''}`); } catch { /* not a family */ } }
    console.log('entities', ents.join(' '));
}
