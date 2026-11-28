#!/usr/bin/env node
/**
 * axe-census — slice rules-axe-arc-scout (REPORT ONLY; writes no rule). For every SpinningAxe of the DELIVERED set
 * (`make-seedling-playthrough-rules.mjs`'s `PLAYTHROUGH_MAP`), on that producer's own finished grid
 * (`playthroughGridFor`):
 *
 *   Z  the SWEEP ZONE: passable cells where NO standing point (5 samples of the player's entity point in the cell) is
 *      out of the blade's reach (`spinningAxe.axeCanReach` on `playerBoxAt`) — a cell nobody can wait on.
 *   S  the SAFE components: passable cells outside Z, 4-connected, under the NO-LAVA item set (every engine flag but
 *      `hasDarkSuit`; keys/events permissive — the axe question is geometric).
 *   a TRANSIT is a pair of safe components that touch the same Z component and are NOT joined without Z (no detour).
 *      Its corridor is the BFS shortest cell path through Z; its SWEEP is Σ Δatan2 of the cell centres about the hub.
 *      The blade's atan2 moves by −rate degrees per update (`SpinningAxe.as:52-55`, y down), so a direction is WITH
 *      the blade when sign(sweep) = −sign(rate), AGAINST it otherwise.
 *   For each transit and direction it drives the corridor on the engine (`axe-sweep.mjs`'s walker, imported) over
 *   every doorstep stall 0 … period−1, and reports clean members; and it names the bypass item set (which flag joins
 *   the two safe components without Z).
 *
 * Run: node axe-census.mjs [--json=out.json] [--level=N]
 */
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../../../..');
const MOD = join(REPO, 'frontend/modules/seedlingDemo');
const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };

const P = await import(join(REPO, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const { axeCanReach } = await import(join(MOD, 'spinningAxe.js'));
const { playerBoxAt } = await import(join(MOD, 'playerPhysicsV2.js'));
const { walkCorridor } = await import(join(HERE, 'axe-walk.mjs'));
import { readFileSync } from 'node:fs';
const AP = JSON.parse(readFileSync(join(REPO, 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json'), 'utf8'));
const PART = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-subregion-partition.json'), 'utf8'));
const part = Object.values(PART.atlases).find((a) => a.atlas === 'seedling-playthrough.json');
const ALPHA = PART.alphabet;

const T = 16;
const ALL_FLAGS = ['hasSword', 'hasGhostSword', 'hasShield', 'hasFire', 'hasWand', 'hasFireWand', 'canSwim', 'hasSpear',
    'hasDarkShield', 'hasDarkSuit', 'hasDarkSword', 'hasFeather', 'hasTorch'];
const sat = (c, have) => {
    if (c == null) return true;
    if (typeof c !== 'object') return true;
    if ('flag' in c) return have.has(c.flag) || !ALL_FLAGS.includes(c.flag);
    if (Array.isArray(c.any)) return c.any.some((x) => sat(x, have));
    if (Array.isArray(c.all)) return c.all.every((x) => sat(x, have));
    return true; // keys, events, counts: permissive
};
const cellPassable = (cell, have) => {
    if (!cell) return false;
    if (cell.kind === 'wall' || cell.kind === 'sink') return false;
    if (cell.kind === 'gated') return (cell.conditions ?? []).every((c) => sat(c, have));
    return true;
};
const NO_LAVA = new Set(ALL_FLAGS.filter((f) => f !== 'hasDarkSuit'));

function analyseLevel(level) {
    const axes = (level.entities ?? []).filter((e) => e.type === 'spinningaxe')
        .map((e) => ({ id: `spinningaxe@${e.x},${e.y}`, cx: Number(e.x) + 8, cy: Number(e.y) + 8, rate: Number(e.attrs.rate),
            colortype: Number(e.attrs.colortype ?? 0) }));
    if (!axes.length) return null;
    const grid = P.playthroughGridFor(level);
    const W = grid.width, H = grid.height;
    const idx = (x, y) => y * W + x;
    const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const pr = level.level in {} ? null : part.regions[`level_${level.level}`];
    const regionAt = (x, y) => { const ch = pr?.rows?.[y]?.[x]; return ch && ch !== '.' ? pr.sub_regions[ALPHA.indexOf(ch)] : null; };
    const out = [];
    for (const axe of axes) {
        const reach = (x, y) => [[8, 8], [3, 4], [12, 4], [3, 13], [12, 13]].every(([dx, dy]) => axeCanReach(axe, playerBoxAt(x * T + dx, y * T + dy)));
        // the hub's own cell: an 8x8 "Solid" at its centre inside the 12x12 hit rect (`SpinningAxe.as:42,58`) — no corridor runs through it
        const hub = idx(Math.floor((axe.cx - 8) / T), Math.floor((axe.cy - 8) / T));
        const pass = (x, y, have) => inB(x, y) && idx(x, y) !== hub && cellPassable(grid.cells[idx(x, y)], have);
        const Z = new Set();
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (pass(x, y, NO_LAVA) && reach(x, y)) Z.add(idx(x, y));
        // safe components (no lava)
        const comp = new Map();
        let nc = 0;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const i = idx(x, y);
            if (!pass(x, y, NO_LAVA) || Z.has(i) || comp.has(i)) continue;
            const q = [[x, y]]; comp.set(i, nc);
            while (q.length) { const [a, b] = q.pop(); for (const [dx, dy] of N4) { const u = a + dx, v = b + dy, j = idx(u, v);
                if (pass(u, v, NO_LAVA) && !Z.has(j) && !comp.has(j)) { comp.set(j, nc); q.push([u, v]); } } }
            nc++;
        }
        // Z components and their safe neighbours
        const zc = new Map(); let nz = 0; const zAdj = [];
        for (const i of Z) {
            if (zc.has(i)) continue;
            const q = [i]; zc.set(i, nz); const adj = new Set();
            while (q.length) { const k = q.pop(); const a = k % W, b = Math.floor(k / W);
                for (const [dx, dy] of N4) { const u = a + dx, v = b + dy; if (!inB(u, v)) continue; const j = idx(u, v);
                    if (Z.has(j) && !zc.has(j)) { zc.set(j, nz); q.push(j); } else if (comp.has(j)) adj.add(comp.get(j)); } }
            zAdj.push([...adj]); nz++;
        }
        const row = { level: level.level, axe, zone: [...Z].map((k) => [k % W, Math.floor(k / W)]), transits: [] };
        // with every item but the suit, are two safe comps joined without Z? (comp ids are distinct ⇒ no.) With the suit?
        const joinedWith = (ca, cb, have) => {
            const start = [...comp].find(([, c]) => c === ca)[0];
            const seen = new Set([start]); const q = [start];
            while (q.length) { const k = q.pop(); if (comp.get(k) === cb) return true; const a = k % W, b = Math.floor(k / W);
                for (const [dx, dy] of N4) { const u = a + dx, v = b + dy, j = idx(u, v);
                    if (pass(u, v, have) && !Z.has(j) && !seen.has(j)) { seen.add(j); q.push(j); } } }
            return false;
        };
        for (let z = 0; z < nz; z++) {
            const adj = zAdj[z];
            for (let p = 0; p < adj.length; p++) for (let r = p + 1; r < adj.length; r++) {
                const [ca, cb] = [adj[p], adj[r]];
                // CLOSURE: per direction, certify corridors until one passes or none is left (each failed corridor's
                // steps are banned for that direction, so the next BFS is a different line through Z).
                const corridorFrom = (src, dst, banned) => {
                    const prev = new Map(); const q = [];
                    for (const [k, c] of comp) if (c === src) { const a = k % W, b = Math.floor(k / W);
                        if (N4.some(([dx, dy]) => inB(a + dx, b + dy) && zc.get(idx(a + dx, b + dy)) === z)) { prev.set(k, -1); q.push(k); } }
                    let end = -1;
                    while (q.length && end < 0) { const k = q.shift(); const a = k % W, b = Math.floor(k / W);
                        for (const [dx, dy] of N4) { const u = a + dx, v = b + dy; if (!inB(u, v)) continue; const j = idx(u, v);
                            if (prev.has(j) || banned.has(`${k}>${j}`)) continue;
                            if (zc.get(j) === z && (comp.get(k) === src || zc.get(k) === z)) { prev.set(j, k); q.push(j); }
                            else if (comp.get(j) === dst && zc.get(k) === z) { prev.set(j, k); end = j; break; } } }
                    if (end < 0) return null;
                    const path = []; for (let k = end; k !== -1; k = prev.get(k)) path.unshift(k);
                    return path;
                };
                const sweepOf = (path) => {
                    let sweep = 0;
                    for (let s = 1; s < path.length; s++) {
                        const [x0, y0] = [path[s - 1] % W, Math.floor(path[s - 1] / W)], [x1, y1] = [path[s] % W, Math.floor(path[s] / W)];
                        let d = (Math.atan2(y1 * T + 8 - axe.cy, x1 * T + 8 - axe.cx) - Math.atan2(y0 * T + 8 - axe.cy, x0 * T + 8 - axe.cx)) * 180 / Math.PI;
                        while (d > 180) d -= 360; while (d < -180) d += 360; sweep += d;
                    }
                    return Math.round(sweep);
                };
                const blade = -Math.sign(axe.rate);
                const xy = (k) => [k % W, Math.floor(k / W)];
                // the LEAD-IN: the BFS path inside the source component from the nearest FULLY safe cell (no sample of
                // the entity point reachable) to the corridor's first cell — the doorstep stall happens there.
                const fullySafe = (k) => [[8, 8], [3, 4], [12, 4], [3, 13], [12, 13]].every(([dx, dy]) => !axeCanReach(axe, playerBoxAt((k % W) * T + dx, Math.floor(k / W) * T + dy)));
                const leadTo = (k0) => {
                    const c0 = comp.get(k0); const prev = new Map([[k0, -1]]); const q = [k0];
                    while (q.length) { const k = q.shift(); if (fullySafe(k)) { const p = []; for (let j = k; j !== -1; j = prev.get(j)) p.push(j); return p.slice(0, -1); }
                        const a = k % W, b = Math.floor(k / W);
                        for (const [dx, dy] of N4) { const u = a + dx, v = b + dy; if (!inB(u, v)) continue; const j = idx(u, v);
                            if (!prev.has(j) && comp.get(j) === c0) { prev.set(j, k); q.push(j); } } }
                    return [];
                };
                const dirs = {};
                let firstPath = null;
                for (const [name, src, dst] of [['A->B', ca, cb], ['B->A', cb, ca]]) {
                    // Yen-style: a failed corridor spawns one ban-set per step of it, so corridors that share a prefix
                    // with a failed one are still asked; `max-corridors` certified lines per direction.
                    const corridors = []; let verdict = 'nocorridor'; const seenPaths = new Set();
                    const frontier = [new Set()]; const blockedSteps = new Set();
                    let open = false;
                    while (frontier.length) {
                        const banned = frontier.shift();
                        const path = corridorFrom(src, dst, banned);
                        if (!path) continue;
                        const key = path.join('>');
                        if (seenPaths.has(key)) continue;
                        if (corridors.length >= Number(arg('max-corridors', 8))) { open = true; break; }
                        seenPaths.add(key);
                        if (!firstPath) firstPath = path;
                        const sweep = sweepOf(path);
                        const lead = leadTo(path[0]);
                        const w = walkCorridor({ level: level.level, axe, cells: [...lead, ...path].map(xy) });
                        const { sample, ...wr } = w;
                        corridors.push({ cells: path.map(xy), lead: lead.map(xy), sweepDeg: sweep, relative: Math.sign(sweep) === blade ? 'with' : sweep === 0 ? 'radial' : 'against', ...wr });
                        if (w.clean > 0) { verdict = 'passable'; break; }
                        verdict = 'blocked';
                        for (let s = 1; s < path.length; s++) { blockedSteps.add(`${path[s - 1]}>${path[s]}`); frontier.push(new Set([...banned, `${path[s - 1]}>${path[s]}`])); }
                    }
                    if (verdict === 'blocked' && open) verdict = 'blocked-open'; // budget ran out with corridors unasked
                    const banned = blockedSteps;
                    dirs[name] = { verdict, corridors, bannedSteps: [...banned].map((b) => b.split('>').map(Number).map(xy)) };
                }
                if (!firstPath) continue;
                const bypass = [];
                if (joinedWith(ca, cb, new Set(ALL_FLAGS))) {
                    for (const f of ALL_FLAGS) if (joinedWith(ca, cb, new Set([...NO_LAVA, f]))) bypass.push(f);
                }
                row.transits.push({ A: { comp: ca, region: regionAt(...xy(firstPath[0])), tile: xy(firstPath[0]) },
                    B: { comp: cb, region: regionAt(...xy(firstPath.at(-1))), tile: xy(firstPath.at(-1)) }, bypass, dirs });
            }
        }
        out.push(row);
    }
    return out;
}

const only = arg('level') ? Number(arg('level')) : null;
const rows = [];
for (const level of P.PLAYTHROUGH_MAP.levels) {
    if (only !== null && level.level !== only) continue;
    const r = analyseLevel(level);
    if (r) rows.push(...r);
}
for (const r of rows) {
    console.log(`L${r.level} ${r.axe.id} rate ${r.axe.rate} colour ${r.axe.colortype}: zone ${r.zone.length} cell(s), ${r.transits.length} transit(s)`);
    for (const t of r.transits) {
        console.log(`  A ${t.A.region ?? '?'}@${t.A.tile} <-> B ${t.B.region ?? '?'}@${t.B.tile} bypass [${t.bypass.join(',') || 'none'}]`);
        for (const [d, v] of Object.entries(t.dirs)) {
            console.log(`    ${d}: ${v.verdict.toUpperCase()}`);
            for (const c of v.corridors) console.log(`      ${c.relative.padEnd(7)} sweep ${String(c.sweepDeg).padStart(4)}° ${c.members} member(s), crossed ${c.crossed}, 0 hits ${c.clean}, 0 axe hits ${c.axeClean}`
                + `${c.firstClean ? ` (first clean s=${c.firstClean.s}, ${c.firstClean.ticks} t)` : ''}${c.refused ? `; ${c.refused} refused` : ''} :: ${c.cells.map((x) => x.join(',')).join(' ')}`);
        }
    }
}
if (arg('json')) writeFileSync(arg('json'), JSON.stringify(rows, null, 1));
