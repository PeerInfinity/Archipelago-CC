#!/usr/bin/env node
/**
 * axe-sweep — slice rules-axe-arc-scout (REPORT ONLY). On the production engine (`levelRun`, the axe billed:
 * `CONTACT_FIDELITY.spinningAxePlayerHit` ON, the shipped default), walk a tile route through ONE SpinningAxe's arc in
 * each direction, after a doorstep stall of s = 0 … period−1 ticks (every phase the corridor can be entered at, the
 * axePricedCrossing certificate's family), and report per stall whether the walk reached the far end with no
 * spinning-axe hit. Optional `--mid=<k>`: also stall s2 = 0 … period−1 at route waypoint k (a two-stall family).
 *
 * The walk is a greedy waypoint follower over tile centres (both axes held while both errors exceed 1 px), at the
 * walk speed the engine gives (`dMS` 0.8, `Player.as:73`). It is NOT the solver; it is a family of hand-shaped
 * inputs, each one emitted as a tape (`--emit=<dir>`) so the game can replay it.
 *
 * Run: node axe-sweep.mjs --case=<case.json> [--dir=up|down] [--mid=k] [--emit=dir] [--json=out.json]
 * A case: {level, boot:{level,x,y}, axe:{id,cx,cy,rate}, routes:{up:[[tx,ty]...], down:[...]}, goalRadius,
 *          base:"<witness json under seedlingDemo/fixtures/chaser-witness>"}
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../../../..');
const MOD = join(REPO, 'frontend/modules/seedlingDemo');
const { parseTape } = await import(join(MOD, 'tapeFormat.js'));
const { createRunForStaging, stagingFromTape } = await import(join(MOD, 'tapeRunner.js'));
const { atlasLevelSource } = await import(join(MOD, 'levelSource.js'));
const { playerBoxAt } = await import(join(MOD, 'playerPhysicsV2.js'));
const { axeHitsPlayer } = await import(join(MOD, 'spinningAxe.js'));

const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const C = JSON.parse(readFileSync(resolve(arg('case')), 'utf8'));
const SRC = atlasLevelSource();
const baseWitness = JSON.parse(readFileSync(join(MOD, 'fixtures/chaser-witness', C.base), 'utf8'));
const baseTape = parseTape(JSON.stringify(baseWitness.tape));
const period = Math.round(360 / Math.abs(C.axe.rate));
const T = 16;

function walk(dir, s, mid = null, s2 = 0) {
    const route = C.routes[dir];
    const boot = C.boots[dir];
    const staging = stagingFromTape({ ...baseTape, boot, rng: { ...baseTape.rng, split: C.split ?? baseTape.rng.split } });
    const run = createRunForStaging(staging, SRC);
    const inputs = [];
    const hold = (keys, t) => { for (const k of keys) inputs.push({ key: k, from: t, to: t + 1 }); };
    let t = 0;
    let wp = 0;
    let wait = s;
    const maxT = s + s2 + 600;
    const hits = [];
    let refused = null;
    let reached = false;
    const minDist = { d: Infinity };
    while (t < maxT) {
        if (run.level !== C.level) break;
        const st = run.state;
        const d = Math.hypot(st.x - C.axe.cx, st.y - C.axe.cy);
        if (d < minDist.d) minDist.d = d;
        let held = new Set();
        if (wait > 0) { wait--; }
        else if (wp < route.length) {
            const [tx, ty] = route[wp];
            const gx = tx * T + 8, gy = ty * T + (C.yOff ?? 8);
            const dx = gx - st.x, dy = gy - st.y;
            const last = wp === route.length - 1;
            if (Math.abs(dx) <= 1.2 && Math.abs(dy) <= 1.2 && last && C.finish === 'waypoint') { reached = true; break; }
            if (Math.abs(dx) <= 1.2 && Math.abs(dy) <= 1.2 && !last) {
                wp++;
                if (mid !== null && wp === mid) wait = s2;
                continue;
            }
            if (dx > 1) held.add('right'); else if (dx < -1) held.add('left');
            if (dy > 1) held.add('down'); else if (dy < -1) held.add('up');
            if (last && C.finish !== 'waypoint') { // walk off the edge through the door
                if (dir === 'up') held.add('up'); else held.add('down');
            }
        } else break;
        hold(held, t);
        try { run.advance(held); } catch (e) { refused = String(e.message).slice(0, 160); break; }
        t++;
    }
    for (const h of run.playerHits) hits.push({ t: h.t, source: h.source, id: h.id });
    const axeHits = hits.filter((h) => /spinningaxe/i.test(`${h.source} ${h.id}`));
    // merge per-tick unit spans
    const merged = [];
    for (const span of inputs.sort((a, b) => a.from - b.from || a.key.localeCompare(b.key))) {
        const prev = merged.findLast((m) => m.key === span.key && m.to === span.from);
        if (prev) prev.to = span.to; else merged.push({ ...span });
    }
    return {
        dir, s, mid, s2, ticks: t, refused, left: reached || run.level !== C.level, endLevel: run.level, hits, axeHits: axeHits.length,
        minDist: Math.round(minDist.d * 10) / 10, end: { x: run.state.x, y: run.state.y },
        tape: { ...baseWitness.tape, rng: { ...baseWitness.tape.rng, split: C.split ?? baseWitness.tape.rng.split }, name: `axe-${C.level}-${dir}-s${s}${mid !== null ? `-m${mid}-${s2}` : ''}`, boot,
            tick_count: t, inputs: merged.sort((a, b) => a.from - b.from) },
    };
}

const dirs = arg('dir') ? [arg('dir')] : Object.keys(C.routes);
const mid = arg('mid') === null ? null : Number(arg('mid'));
const out = [];
for (const dir of dirs) {
    const rows = [];
    for (let s = 0; s < period; s++) {
        if (mid === null) rows.push(walk(dir, s));
        else for (let s2 = 0; s2 < period; s2 += Number(arg('step2', 1))) rows.push(walk(dir, s, mid, s2));
    }
    const clean = rows.filter((r) => r.left && r.hits.length === 0);
    const axeClean = rows.filter((r) => r.left && r.axeHits === 0);
    const crossed = rows.filter((r) => r.left);
    console.log(`L${C.level} ${dir}${mid !== null ? ` mid=${mid}` : ''}: ${rows.length} member(s); left the room ${crossed.length};`
        + ` 0 hits ${clean.length}; 0 axe hits ${axeClean.length}; axe-hit ${rows.filter((r) => r.axeHits > 0).length}`);
    for (const r of rows.slice(0, mid === null ? period : 0)) {
        console.log(`  s=${String(r.s).padStart(2)} ticks=${r.ticks} left=${r.left ? `L${r.endLevel}` : 'no'} hits=[${r.hits.map((h) => `t${h.t} ${h.source}`).join(', ')}] minDist=${r.minDist}${r.refused ? ` REFUSED ${r.refused}` : ''}`);
    }
    if (clean.length) console.log(`  first clean: s=${clean[0].s} s2=${clean[0].s2} ticks=${clean[0].ticks}`);
    out.push({ dir, mid, rows: rows.map(({ tape, ...r }) => r), clean: clean.map((r) => r.tape) });
    const emit = arg('emit');
    if (emit) {
        mkdirSync(emit, { recursive: true });
        const pick = clean[0] ?? rows[0];
        writeFileSync(join(emit, `${pick.tape.name}.json`), JSON.stringify(pick.tape, null, 1));
    }
}
if (arg('json')) writeFileSync(arg('json'), JSON.stringify(out, null, 1));
