#!/usr/bin/env node
// rules-bulb-knockback-witness: the MODEL search over moving lures (a) and lure-then-kill-off-the-choke lines (c), per holdings.
// Every candidate is a kb.mjs line, authored closed loop on the production engine (`createRunForStaging`); clean ones are
// written as tapes for --play.
//
//   node srch.mjs --fam=a|c|all --hold=<h>[,<h>…] [--out=<dir>] [--max=N]
//
// Start: a staged boot at (64,64) -> the player at (72,72) = tile (4,4), inside r2c2, with the r2c2 LavaRunner alive at its
// spawn @24,56 and the Bulb at its spawn (3,7). An armed holdings first strikes the LavaRunner (the row's own arm term);
// an unarmed one leaves it.
//
// Geometry (no-suit walkable cells of Dungeon7/3.oel near the passage; Igneous only, crumble cells excluded), from the L74
// report's grid (`Game.as:2120-2210` tile map, `Tile.as:24-27` types). CHOKE = the corridor r2c2 -> r8c1, every cell of
// which is a cut vertex: (4,5) (4,6) (4,7) (3,7) (2,7) (1,7) (1,8).
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const { author } = await import('./kb.mjs');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;

const OPEN = ['2,2', '3,2', '1,3', '2,3', '3,3', '4,3', '1,4', '2,4', '3,4', '4,4', '5,4', '3,5', '4,5', '4,6', '4,7', '3,7', '2,7', '1,7', '1,8', '1,9'];
const CHOKE = new Set(['4,5', '4,6', '4,7', '3,7', '2,7', '1,7', '1,8']);
const LURE_CELLS = OPEN.filter((c) => !CHOKE.has(c) && c !== '1,9');
const C = (c) => c.split(',').map((v) => +v * 16 + 8);
function bfs(from, to, blocked = new Set()) {
    const ok = new Set(OPEN.filter((c) => !blocked.has(c)));
    const prev = new Map([[from, null]]); const q = [from];
    while (q.length) {
        const c = q.shift(); if (c === to) break;
        const [x, y] = c.split(',').map(Number);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = `${x + dx},${y + dy}`; if (ok.has(n) && !prev.has(n)) { prev.set(n, c); q.push(n); } }
    }
    if (!prev.has(to)) return null;
    const p = []; for (let c = to; c; c = prev.get(c)) p.unshift(c);
    return p;
}
const ARMED = { sword: [], sword1: [], spear: [{ equip: 'spear' }], wand: [{ equip: 'wand' }] };
function armOf(hold) { return Object.keys(ARMED).find((a) => hold === a || hold.startsWith(`${a}-`)) ?? null; }
function lrKill(hold) {
    const a = armOf(hold);
    if (!a || a === 'wand') return [];   // the model refuses wand hits on chasers (wandShotChaserBodies OFF)
    const [reach, every] = (arg('lr') ?? '22,8').split(',').map(Number);   // --lr: the LavaRunner strike's reach,every
    return [...ARMED[a], { strike: 'lr', reach, every, max: 400 }, { wait: 4 }];
}
// The exit: walk the BFS tile path to (1,9), then hold down through the door.
const exitSteps = (fromCell, blocked) => {
    const p = bfs(fromCell, '1,9', blocked);
    if (!p) return null;
    return [{ path: p.slice(1).map(C) }, { until: 'level75', keys: ['down'], max: 200 }];
};

const lines = {};
const fams = (arg('fam') ?? 'all').split(',');
const holds = (arg('hold') ?? 'sword-noshield').split(',');
for (const hold of holds) {
    // `route` / `route-noshield`: start from the route's own Darkshield prefix (both LavaRunners already dead, the player
    // on (3,2)); the Bulb phase then uses NO item unless the family says so.
    const viaPrefix = hold.startsWith('route');
    const bootXY = (arg('boot') ?? '64,64').split(',').map(Number);   // --boot: the staged boot (player lands at +8,+8)
    const start = viaPrefix ? { prefix: 'route' } : { boot: { level: 74, x: bootXY[0], y: bootXY[1] } };
    const pre = viaPrefix ? [{ path: bfs('3,2', '4,5').slice(1).map(C) }] : lrKill(hold);
    // PULL: stand at P on the corridor's east edge until the Bulb unpins (passes `rel`), then retreat. P x `rel` is swept.
    const PULLS = [];
    for (const py of [88, 96, 100, 104]) for (const rel of ['bulbX>69', 'bulbX>70.5', 'bulbY<116', 'bulbY<112'])
        PULLS.push({ tag: `p${py}${rel.replace(/[^0-9XY<>.]/g, '')}`, steps: [{ path: [[72, 88], [77, 88], [77, py]] }, { until: rel, max: 250 }] });
    if (fams.includes('a') || fams.includes('all')) {
        // (a) MOVING LURE, no kill: pull it out of the corridor, retreat to a lure cell T (via the BFS path), stand W ticks
        // (or until the Bulb is within `near` px), then run the BFS exit.
        for (const P of PULLS) for (const T of LURE_CELLS) for (const W of [0, 40]) for (const near of [0, 30]) {
            if (W && near) continue;
            const pull = P.steps;
            const back = bfs('4,6', T); if (!back) continue;
            const ex = exitSteps(T, new Set()); if (!ex) continue;
            const wait = near ? [{ until: `bulbNear:${near}`, max: 300 }] : (W ? [{ wait: W }] : []);
            lines[`a.${hold}.${P.tag}.T${T.replace(',', '')}.W${W}.n${near}`] = { hold, family: 'a', ...start,
                steps: [...pre, ...pull, { path: back.slice(1).map(C) }, ...wait, ...ex] };
        }
    }
    if ((fams.includes('c') || fams.includes('all')) && (armOf(hold) || viaPrefix) && armOf(hold) !== 'wand') {
        // (c) LURE THEN KILL OFF THE CHOKE: pull it out, retreat to T, strike when it is within `reach` (its corpse's tile
        // becomes lava, `Bulb.as:74-79`), then the BFS exit around the lava tile.
        for (const P of PULLS) for (const T of LURE_CELLS) for (const reach of [14, 22, 28]) {
            const pull = P.steps;
            const back = bfs('4,6', T); if (!back) continue;
            lines[`c.${hold}.${P.tag}.T${T.replace(',', '')}.r${reach}`] = { hold, family: 'c', ...start, T, reach,
                steps: [...pre, ...pull, { path: back.slice(1).map(C) }, { strike: 'bulb', reach, every: 10, max: 400 }, { wait: 40 }] };
        }
    }
}

const out = arg('out'); if (out) mkdirSync(out, { recursive: true });
let n = 0; const tally = {};
for (const [name, L] of Object.entries(lines)) {
    if (arg('max') && n >= +arg('max')) break; n++;
    try {
        let res = author({ name, ...L });
        if (L.family === 'c') {
            // second half: the exit around the lava the kill wrote (the corpse's tile), re-authored as one line
            const f = res.row.bulbFate;
            const lava = f?.how === 'killed' ? `${f.tile[0]},${f.tile[1]}` : null;
            const pc = `${Math.floor(res.row.end.x / 16)},${Math.floor(res.row.end.y / 16)}`;
            const ex = res.row.contacts === 0 && lava && !CHOKE.has(lava) ? exitSteps(pc, new Set([lava])) : null;
            if (ex) res = author({ name, ...L, steps: [...L.steps, ...ex] });
            res.row.lavaTile = lava;
        }
        const r = res.row; const key = `${r.family}.${r.hold}`;
        tally[key] ??= { tried: 0, clean: 0 }; tally[key].tried++;
        if (r.verdict === 'MODEL-CLEAN') { tally[key].clean++; if (out) writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(res.tape)); }
        console.log('SRCH', JSON.stringify({ name, verdict: r.verdict, ticks: r.ticks, contacts: r.contacts, firstContact: r.firstContact, bulbFate: r.bulbFate, lavaTile: r.lavaTile ?? null, end: r.end }));
    } catch (e) { console.log('SRCH', JSON.stringify({ name, error: String(e.message).slice(0, 300) })); const key = `${L.family}.${L.hold}`; tally[key] ??= { tried: 0, clean: 0 }; tally[key].tried++; tally[key].refused = (tally[key].refused ?? 0) + 1; }
}
console.log('TALLY', JSON.stringify(tally));
