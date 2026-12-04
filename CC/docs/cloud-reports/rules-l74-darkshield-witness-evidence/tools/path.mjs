// Replays a solve tape on the MODEL and prints the tile sequence (tile under the player's centre), its terrain, and hits.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { createRunForStaging, stagingFromTape, createTapeStepper } = await M('tapeRunner.js');
const { parseTape, heldKeysAt } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const OEL = readFileSync(join(R, 'vendor/seedling/assets/levels/Dungeon7/3.oel'), 'utf8');
const T = { 272: 'Dk', 288: 'Ig', 304: 'Lv', 608: 'cr' };
const grid = {}; for (const m of OEL.matchAll(/tx="(\d+)" ty="0" x="(\d+)" y="(\d+)"/g)) grid[`${m[2] / 16},${m[3] / 16}`] = T[m[1]];
for (const f of process.argv.slice(2)) {
    const t = parseTape(readFileSync(f, 'utf8'));
    const run = createRunForStaging(stagingFromTape(t), SOURCE);
    const eq = new Map((t.equips ?? []).map((e) => [e.t, e.slot]));
    const seq = [];
    for (let i = 0; i < t.tick_count; i++) {
        if (eq.has(i)) run.equipNow(eq.get(i));
        run.advance(heldKeysAt(t, i));
        const k = `${Math.floor(run.state.x / 16)},${Math.floor(run.state.y / 16)}`;
        if (seq.at(-1)?.k !== k) seq.push({ k, t: i, terr: grid[k] ?? '--' });
    }
    console.log(f.split('/').pop(), 'hits', run.playerHits.length, '\n  ', seq.map((s) => `${s.k}${s.terr}@${s.t}`).join(' '));
}
