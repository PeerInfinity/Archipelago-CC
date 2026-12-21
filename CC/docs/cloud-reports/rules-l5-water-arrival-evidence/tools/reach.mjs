#!/usr/bin/env node
/**
 * rules-l5-water-arrival — WHICH CELLS DOES A CANDIDATE OPEN? (model search; the brief's item 4 "opens no new route").
 *
 * For one room variant (`today`, `A`, `B`, `C`) and one inventory (`bare`, `feather`, `sword`), on the MODEL:
 *   · seeds: L5's three landings (L12's stairs = the water arrival, L4's stairs, L6's teleporter);
 *   · a DRY cell (not water, not solid) reached is flood-filled to its 4-connected dry neighbours (walking on dry
 *     ground is hazard-free in this room: no pit, ice, lava or spikes; the arrow traps fire only on the button);
 *   · from every reached position that BORDERS water (and from the water arrival itself) a program search: one held
 *     direction (8 ways, 2..48 ticks) and two held directions in turn (8×8 ways, 4..32 then 4..28 ticks), then 30
 *     idle ticks; `sword` adds the dash keying (`primary` double-pressed at each segment's start, again every 5).
 *     A run that ends ALIVE on a dry cell adds that cell; a run that crosses a door adds that level.
 *   · iterate to a fixpoint.
 * Every booted run is a FRESH life (a full drown timer), so the search OVER-approximates a water crossing: a cell it
 * does not find is not reachable by these programs from a full timer either.
 * The three `bob`s are REMOVED for the search (they chase, die in the water and, in the model, stop the run at the
 * room's kill lock, `lock@48,112`); their knockback is a crossing vector this search does not explore (the report
 * says so).
 *
 * Run: node reach.mjs <today|A|B|C> <bare|feather|sword> [--seed=all|arrival|L4|L6[,…]] [--out=<file>]
 * `--seed` keeps the landings apart, so the result says which SIDE reaches which cell.
 * @own-argv
 */
import { writeFileSync } from 'node:fs';
import * as A from './l5arms.mjs';

const [cand, inv] = process.argv.slice(2);
const OUT = (process.argv.find((a) => a.startsWith('--out=')) ?? '').slice(6);
const SEED = (process.argv.find((a) => a.startsWith('--seed=')) ?? '--seed=all').slice(7);
if (!A.CANDIDATES[cand] || !A.INVENTORIES[inv]) {
    console.error('usage: node reach.mjs <today|A|B|C> <bare|feather|sword> [--out=<file>]');
    process.exit(2);
}

const doc = A.mapFor(cand);
const noBobs = { ...doc, levels: doc.levels.map((r) => (r.level !== 5 ? r
    : { ...r, entities: r.entities.filter((e) => e.type !== 'bob') })) };
const source = A.levelSourceFromAtlas(noBobs);
const L5 = noBobs.levels.find((r) => r.level === 5);
const tile = new Map(L5.layers[0].tiles.map((t) => [`${t[0]},${t[1]}`, t[2]]));
const W = L5.width;
const H = L5.height;
const isWater = (cx, cy) => tile.get(`${cx},${cy}`) === A.TX.water;
const isWall = (cx, cy) => tile.get(`${cx},${cy}`) === A.TX.wall || tile.get(`${cx},${cy}`) === undefined;
const isDry = (cx, cy) => cx >= 0 && cy >= 0 && cx < W && cy < H && !isWater(cx, cy) && !isWall(cx, cy);
const cellOf = (x, y) => [Math.floor(x / 16), Math.floor((y + 1) / 16)]; // the state point (Player.checkOffsetY = 1)

const DIRS = ['up', 'down', 'left', 'right', 'up+left', 'up+right', 'down+left', 'down+right'];
const range = (a, b, s) => { const o = []; for (let v = a; v <= b; v += s) o.push(v); return o; };
function programs() {
    const out = [];
    for (const d of DIRS) for (const n of range(2, 48, 2)) out.push([[d, n]]);
    for (const d1 of DIRS) for (const d2 of DIRS) {
        if (d1 === d2) continue;
        for (const n1 of range(4, 32, 4)) for (const n2 of range(4, 28, 4)) out.push([[d1, n1], [d2, n2]]);
    }
    return out;
}
function inputsOf(prog, dash) {
    const s = A.seq([...prog, [null, 30]]);
    if (!dash) return s;
    let t = 0;
    const presses = [];
    for (const [, n] of prog) {
        for (const p of [t, t + 2]) presses.push(p);
        for (let p = t + 7; p < t + n; p += 5) presses.push(p);
        t += n;
    }
    return { ticks: s.ticks, inputs: [...s.inputs, ...presses.map((p) => ({ key: 'primary', from: p, to: p + 1 }))] };
}

const L4 = A.MAP.levels.find((r) => r.level === 4).entities.find((e) => e.attrs?.to === '5');
const L6 = A.MAP.levels.find((r) => r.level === 6).entities.find((e) => e.attrs?.to === '5');
const SEEDS = { arrival: A.ARRIVAL, L4: { level: 5, x: Number(L4.attrs.playerx), y: Number(L4.attrs.playery) },
    L6: { level: 5, x: Number(L6.attrs.playerx), y: Number(L6.attrs.playery) } };
const seeds = SEED === 'all' ? Object.values(SEEDS) : SEED.split(',').map((k) => SEEDS[k] ?? (console.error(`--seed: ${k}?`), process.exit(2)));

const reached = new Map(); // "cx,cy" -> how
const exits = new Map(); // level -> how
const frontier = [];
const addCell = (cx, cy, how) => {
    const k = `${cx},${cy}`;
    if (reached.has(k) || !isDry(cx, cy)) return;
    reached.set(k, how);
    frontier.push([cx, cy]);
};
const searched = new Set();
const PROGS = programs();
let runs = 0;
let stops = 0;
function search(boot, label) {
    const key = `${boot.x},${boot.y}`;
    if (searched.has(key)) return;
    searched.add(key);
    for (const prog of PROGS) {
        const { ticks, inputs } = inputsOf(prog, inv === 'sword');
        const tape = A.tapeAt('reach', boot, inv, ticks, inputs);
        let m;
        runs += 1;
        try { m = A.runTape(tape, { levelSource: source }); } catch (e) { stops += 1; continue; }
        const how = `${label} ${JSON.stringify(prog)}${inv === 'sword' ? ' +dash' : ''}`;
        for (const tr of m.transitions) if (tr.from_level === 5 && !exits.has(tr.to_level)) exits.set(tr.to_level, `${how} @t${tr.t}`);
        if (m.playerDeaths.length || m.transitions.length) continue;
        const last = m.ticks.at(-1);
        const [cx, cy] = cellOf(last.x, last.y);
        addCell(cx, cy, how);
    }
}

// the arrival: dry? (A/B/C make it floor) — then it is a seed cell; else a search start of its own.
for (const s of seeds) {
    const [cx, cy] = cellOf(s.x + 8, s.y + 8);
    if (isDry(cx, cy)) addCell(cx, cy, `seed L5 landing (${s.x},${s.y})`);
    else search(s, `from the landing (${s.x},${s.y}) in water`);
}
while (frontier.length) {
    const [cx, cy] = frontier.shift();
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) addCell(nx, ny, `walk from (${cx},${cy})`);
    const bordersWater = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
        .some(([dx, dy]) => isWater(cx + dx, cy + dy));
    if (bordersWater) search({ level: 5, x: cx * 16, y: cy * 16 }, `from (${cx},${cy})`);
    // door tiles: a dry cell that is a door is an exit by walking onto it from a neighbour (the flood reaches it).
}
const doors = L5.entities.filter((e) => /stairs|teleporter/.test(e.type))
    .map((e) => ({ to: Number(e.attrs.to), cell: [Number(e.x) / 16, Number(e.y) / 16], lock: L5.entities.some((l) => l.type === 'lock' && l.x === e.x && l.y === e.y) }))
    .filter((d) => reached.has(d.cell.join(',')));
for (const d of doors) if (!exits.has(d.to)) exits.set(d.to, `walk onto the door cell (${d.cell})${d.lock ? ' — LOCKED (lock@)' : ''}`);

const result = { cand, inv, seed: SEED, runs, modelStops: stops, starts: [...searched],
    cells: Object.fromEntries([...reached].sort()), exits: Object.fromEntries([...exits].sort()) };
console.log(`${cand}/${inv}/${SEED}: ${runs} runs (${stops} model stops) · cells ${[...reached.keys()].sort().join(' ')} · exits ${[...exits.keys()].join(',')}`);
if (OUT) writeFileSync(OUT, `${JSON.stringify(result, null, 1)}\n`);
