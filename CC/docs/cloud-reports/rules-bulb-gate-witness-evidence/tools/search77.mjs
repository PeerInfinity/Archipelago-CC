// Searches simple hand lines on the MODEL for the L77 Bulb passage southward (r2c0: the L76 arrival (1,2) -> (7,10)),
// per arm, without the Dark Suit: walk to a STAND cell, wait W ticks (the lure), optionally swing when the Bulb is within
// reach, then walk a ROUTE to (7,10). Prints every 0-hit line; writes the shortest per arm to author/<name>.tape.json.
//   node search77.mjs [--arm=bare-ds,…]
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
process.argv.push('--noop=1');
const HERE = new URL('../', import.meta.url).pathname;
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { createRunForStaging } = await M('tapeRunner.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const { stagingFor } = await import('./bulb.mjs');
const SOURCE = l25Sets(R).deliveredSource;
const C = (t) => t * 16 + 8;
const arms = (process.argv.find((a) => a.startsWith('--arm='))?.slice(6) ?? 'bare-ds,none-ds,shield2-ds,spear-ds,sword-ds,sword1-ds,wand-ds').split(',');
const STANDS = [[3, 2], [4, 2], [5, 2], [2, 2], [1, 2], [3, 3], [3, 4], [3, 5], [5, 3], [6, 3]];
const WAITS = [0, 20, 40, 60, 90, 120, 160, 200, 260, 320];
const ROUTES = {
    east: [[5, 2], [5, 3, 'y'], [6, 3], [6, 4, 'y'], [7, 4], [7, 10, 'y']],
    west: [[5, 2], [5, 4, 'y'], [7, 4], [7, 10, 'y']],
    diag: [[5, 2], [5, 3, 'y'], [6, 3], [6, 4, 'y'], [7, 4], [7, 5, 'y'], [7, 10, 'y']],
};
mkdirSync(join(HERE, 'author'), { recursive: true });
for (const arm of arms) {
    let best = null; let tried = 0; let clean = 0;
    for (const stand of STANDS) for (const wait of WAITS) for (const [rname, route] of Object.entries(ROUTES)) for (const swing of [false, true]) {
        tried += 1;
        const staging = stagingFor(arm, { level: 77, x: 16, y: 32 });
        const run = createRunForStaging(staging, SOURCE);
        const keys = [];
        const bulb = () => (run.entities('chasers') ?? []).find((b) => b.tag === 'bulb');
        const alive = () => { const b = bulb(); return !!b && !b.destroy && !b.dying && b.hits < 1; };
        const tick = (k) => { keys.push(k); run.advance(new Set(k)); };
        const go = (axis, target) => {
            for (let i = 0; i < 400; i++) {
                if (run.playerHits.length || run.level !== 77) return false;
                const v = axis === 'x' ? run.state.x : run.state.y;
                if (Math.abs(v - target) <= 0.75) return true;
                const d = axis === 'x' ? (v < target ? 'right' : 'left') : (v < target ? 'down' : 'up');
                const b = bulb();
                const near = b && alive() && Math.hypot(b.x - run.state.x, b.y - run.state.y) < 22;
                tick(swing && near && keys.length % 12 === 0 ? [d, 'primary'] : [d]);
            }
            return false;
        };
        const walk = (cells) => { for (const [tx, ty, first] of cells) { const o = first === 'y' ? [['y', C(ty)], ['x', C(tx)]] : [['x', C(tx)], ['y', C(ty)]]; for (const [a, v] of o) if (!go(a, v)) return false; } return true; };
        // to the stand: along row 2, then down the (3,*) column or the room's top row
        const toStand = stand[0] === 3 && stand[1] > 2 ? [[3, 2], [3, stand[1], 'y']] : stand[1] === 3 ? [[5, 2], [stand[0], 3, 'y']] : [[stand[0], 2]];
        let ok;
        try {
        ok = walk(toStand);
        for (let i = 0; ok && i < wait; i++) { const b = bulb(); tick(swing && b && alive() && keys.length % 12 === 0 && Math.hypot(b.x - run.state.x, b.y - run.state.y) < 22 ? ['primary'] : []); if (run.playerHits.length) ok = false; }
        if (ok && stand[0] === 3 && stand[1] > 2) ok = walk([[3, 2, 'y']]);
        if (ok) ok = walk(route);
        for (let i = 0; ok && i < 20; i++) tick([]);
        } catch { ok = false; }
        if (ok && run.playerHits.length === 0 && run.level === 77 && Math.floor(run.state.y / 16) >= 9) {
            clean += 1;
            const b = bulb();
            const row = { arm, stand, wait, route: rname, swing, ticks: keys.length, bulb: b ? (b.destroy ? 'drowned/removed' : alive() ? `alive@${Math.round(b.x)},${Math.round(b.y)}` : 'killed') : 'removed', end: [Math.round(run.state.x), Math.round(run.state.y)] };
            if (!best || row.ticks < best.row.ticks) best = { row, keys: keys.slice(), staging };
        }
    }
    console.log('ARM', arm, 'tried', tried, 'clean', clean, best ? JSON.stringify(best.row) : 'NONE');
    if (best) {
        const name = `l77-s.${arm.replace('-', 'M').replace('+', 'P')}`;
        writeFileSync(join(HERE, 'author', `${name}.tape.json`), JSON.stringify(buildStagedTape({ staging: best.staging, perTick: best.keys.map((k) => new Set(k)), name })));
    }
}
