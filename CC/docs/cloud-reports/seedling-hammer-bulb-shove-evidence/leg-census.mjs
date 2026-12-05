// Seed-1 divergence-sweep leg census for BULB_SHOVE (read-only). For every leg of `seedling-divergence-legs.mjs`'s list
// (pass its jsonl as argv[2]), every chaser of the leg's level whose class a shield bump moves, and per body:
//   near  — a tile within BULB_SHOVE.reach of its spawn tile kills its class (the rung's precondition, at spawn);
//   c1    — its spawn tile is a 1-wide corridor cell (exactly two open 4-neighbours, opposite each other; open = a
//           `Tile`-typed tile whose type kills no body, i.e. no lava/water/pit);
//   shield — the leg's AP inventory holds a Progressive Shield (the rung needs one).
// A leg CAN MOVE under the switch iff some body has near && the leg holds a shield. Prints a summary and the keys.
import { readFileSync } from 'node:fs';
import { PLAYTHROUGH_MAP } from '../../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
import { CHASERS, chaserKnocksBack } from '../../../../frontend/modules/seedlingDemo/chasers.js';
import { BULB_SHOVE } from '../../../../frontend/modules/seedlingDemo/bulbShove.js';
import { terrainKillsTag } from '../../../../frontend/modules/seedlingDemo/solverBot.js';
import { DESTROYING_TILE_TYPES } from '../../../../frontend/modules/seedlingDemo/solverView.js';
import { buildLevelWorld } from '../../../../frontend/modules/seedlingDemo/levelWorld.js';
import { levelSourceFromAtlas } from '../../../../frontend/modules/seedlingDemo/atlasSource.js';

const legs = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const source = levelSourceFromAtlas(PLAYTHROUGH_MAP);
const perLevel = new Map();
function bodiesOf(level) {
    if (perLevel.has(level)) return perLevel.get(level);
    let out = [];
    try {
        const w = buildLevelWorld(source(level));
        const at = new Map(w.walkableTiles.map((t) => [`${t.tx},${t.ty}`, t]));
        const open = (tx, ty) => { const t = at.get(`${tx},${ty}`); return !!t && t.entityType === 'Tile' && !DESTROYING_TILE_TYPES[t.t]; };
        out = (w.pressEnemies ?? []).filter((e) => CHASERS[e.tag]).map((e) => {
            let knocks = false;
            try { knocks = chaserKnocksBack(e.tag); } catch { knocks = false; }
            const bx = Math.floor((e.x + 8) / 16);
            const by = Math.floor((e.y + 8) / 16);
            const R = BULB_SHOVE.reach;
            const near = w.walkableTiles.some((t) => Math.abs(t.tx - bx) <= R && Math.abs(t.ty - by) <= R && terrainKillsTag(e.tag, t.t));
            const h = open(bx - 1, by) && open(bx + 1, by) && !open(bx, by - 1) && !open(bx, by + 1);
            const v = open(bx, by - 1) && open(bx, by + 1) && !open(bx - 1, by) && !open(bx + 1, by);
            return { id: `${e.tag}@${e.x},${e.y}`, tag: e.tag, knocks, near, c1: h || v };
        }).filter((b) => b.knocks);
    } catch { out = []; }
    perLevel.set(level, out);
    return out;
}
const can = [];
const corridor = [];
for (const leg of legs) {
    const bodies = bodiesOf(leg.level);
    const shield = (leg.sphere?.inventory ?? []).includes('Progressive Shield');
    const near = bodies.filter((b) => b.near);
    const c1 = bodies.filter((b) => b.c1 || b.tag === 'bulb');
    if (near.length && shield) can.push({ key: leg.key, bodies: near.map((b) => b.id) });
    if (c1.length) corridor.push({ key: leg.key, bodies: c1.map((b) => `${b.id}${b.c1 ? ' [1-wide]' : ''}`) });
}
console.log(`legs ${legs.length}; legs whose level holds a bump-moved body with a killing tile within ${BULB_SHOVE.reach} AND whose inventory holds a shield (CAN MOVE): ${can.length}`);
for (const r of can) console.log(`  CAN  ${r.key}  — ${r.bodies.join(', ')}`);
console.log(`\nlegs whose level holds a Bulb, or a bump-moved body spawning in a 1-wide corridor cell: ${corridor.length}`);
for (const r of corridor) console.log(`  C1   ${r.key}  — ${r.bodies.join(', ')}`);
