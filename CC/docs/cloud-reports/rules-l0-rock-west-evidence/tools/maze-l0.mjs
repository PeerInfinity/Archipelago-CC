#!/usr/bin/env node
/**
 * maze-l0 — L0's room in the committed `seedling_playthrough_maze`, by the maze's own engine: the doorway as a picture, where a
 * player from L12 lands, and what is reached from there and from the room's side per weapon (moves + strikes, no sidecar edits).
 *   node maze-l0.mjs <repo root>
 */
/** @own-argv one positional: the repo root. */
import { join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
const root = resolve(process.argv[2] ?? '.');
const M = (p) => import(join(root, 'frontend/modules/mazeRoom', p));
const E = await M('mazeRoomEngine.js');
const F = await M('tileArrival.fixture.js');
const cross = F.CROSSINGS.find((c) => c.source === 'level_12__r0c19' && /level_0__/.test(c.target));
const w = F.WAREHOUSE.get(cross.target).world;
const land = F.landOf(cross);
const R = JSON.parse(readFileSync(join(root, 'frontend/presets/seedling_playthrough_maze/AP_1/AP_1_rules.json'), 'utf8')).regions['1'];
console.log(`crossing ${cross.exitName}: rule ${JSON.stringify(R[cross.source].exits.find((e) => e.name === cross.exitName).access_rule)}; lands (${land.x},${land.y}); obstacle there: ${E.getObstacle(w, land.x, land.y) ?? 'none'}`);
const pic = (x, y) => (E.getExitAt(w, x, y) ? 'E' : E.getObstacle(w, x, y) ? 'R' : land.x === x && land.y === y ? '@' : E.isFloor(w, x, y) ? '.' : '#');
console.log('   columns 12..19 (E exit, R obstacle, @ landing on open floor, # wall)');
for (let y = 9; y <= 13; y += 1) console.log(`${String(y).padStart(3)} ${[12, 13, 14, 15, 16, 17, 18, 19].map((x) => pic(x, y)).join('')}`);
const items = { none: [], sword: ['Progressive Sword'], spear: ['Ghost Spear'], fire: ['Fire'] };
function flood(from, inv) {
    const s0 = { ...E.createState(w), player_pos: { ...from }, inventory: new Set(inv) };
    const seen = new Map([[E.mazeVisitedKey(s0), s0]]);
    const cells = new Set([`${from.x},${from.y}`]);
    const q = [s0];
    while (q.length && seen.size < 6000) {
        const s = q.shift();
        for (const i of E.worldInputs(w)) {
            const n = E.step(w, s, i, new Set(inv));
            if (!n) continue;
            const k = E.mazeVisitedKey(n);
            if (seen.has(k)) continue;
            seen.set(k, n); cells.add(`${n.player_pos.x},${n.player_pos.y}`);
            if (!E.getExitAt(w, n.player_pos.x, n.player_pos.y)) q.push(n);
        }
    }
    return cells;
}
for (const [name, inv] of Object.entries(items)) {
    const door = flood(land, inv); const room = flood({ x: 15, y: 11 }, inv);
    console.log(`${name.padEnd(5)} from the landing: exit (19,11) ${door.has('19,11') ? 'yes' : 'no'}, room (16,11) ${door.has('16,11') ? 'yes' : 'no'}; from the room (15,11): landing (18,11) ${room.has('18,11') ? 'yes' : 'no'}, exit (19,11) ${room.has('19,11') ? 'yes' : 'no'}`);
}
