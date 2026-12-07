#!/usr/bin/env node
// rules-l40-pinned-witness: a GENERIC closed-loop avoider on the MODEL. No level literal: the walkable cells are the
// producer grid's (open / directional / gated-with-held-conditions), the bodies are the run's own `strikeBodies` (every
// live enemy rect: bob, puncher, bobsoldier…) and `spinnerBodies`, read each tick. Each tick it scores the 9 key sets by a
// kinematic look-ahead (player 1.2 px/t per axis against the walls; each body advanced `H` ticks along its last motion,
// or toward the player at its class speed when it has none) and takes the best:
//     score = goalField(p') + Σ_bodies wDanger · max(0, R − gap(p', body'))²  (+ a small cost for standing)
// goalField is the BFS distance (px) to the goal tiles over walkable cells. A line is a parameter set; the sweep writes
// every MODEL-CLEAN one as a tape + meta (for l40w.mjs --play) and prints a row per parameter set.
//   node avoid.mjs --out=<dir> --scn=<s> --hold=<h> [--boot=x,y] [--goal=x,y;x,y] [--max=1500] [--keep=4]
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const W = await import('./l40w.mjs');
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const { createRunForStaging } = await import(join(R, 'frontend/modules/seedlingDemo/tapeRunner.js'));
const { buildStagedTape } = await import(join(R, 'frontend/modules/seedlingDemo/botDriverV1.js'));
const { l25Sets } = await import(join(R, 'frontend/modules/seedlingDemo/fidelityL25ApItem.js'));
const { ENEMY_CLASSES } = await import(join(R, 'frontend/modules/seedlingDemo/combat.js'));
const SOURCE = l25Sets(R).deliveredSource;
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;
const T = 16;
const level = P.PLAYTHROUGH_MAP.levels.find((l) => l.level === 40);
const grid = P.playthroughGridFor(level);
const condOk = (c, f) => (c.flag ? !!f[c.flag] : c.any ? c.any.some((x) => condOk(x, f)) : c.all ? c.all.every((x) => condOk(x, f)) : false);

export function avoidLine(name, { scn, hold, boot, goal, phases = null, H = 8, Rsafe = 14, wD = 40, wStand = 0.3, puncherPad = 10, max = 1500, stopAtGoal = true, seedJitter = 0, then = null }) {
    const S = W.SCN[scn];
    const bootPx = boot ? { level: 40, x: boot[0] * T, y: boot[1] * T } : S.boot;
    const staging = W.stagingFor(hold, bootPx);
    const flags = staging.seam.items;
    const walk = new Uint8Array(grid.cells.length);
    grid.cells.forEach((c, i) => { walk[i] = c.kind === 'open' || c.kind === 'directional' || (c.kind === 'gated' && (c.conditions ?? []).every((x) => condOk(x, flags))) ? 1 : 0; });
    const PH = phases ?? [{ goal: goal ?? W.metaFor(scn).dst }];
    const goals = PH.at(-1).goal;
    let ph = 0; let phGoal = PH[0].goal;
    // goal field (BFS in tiles, then px), one per phase
    const fieldOf = (gs) => {
        const d = new Float64Array(grid.cells.length).fill(1e9);
        const q = [];
        for (const [x, y] of gs) { d[y * grid.width + x] = 0; q.push(y * grid.width + x); }
        for (let h = 0; h < q.length; h++) {
            const u = q[h]; const ux = u % grid.width, uy = Math.floor(u / grid.width);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const vx = ux + dx, vy = uy + dy; if (vx < 0 || vy < 0 || vx >= grid.width || vy >= grid.height) continue;
                const v = vy * grid.width + vx; if (!walk[v] || d[v] <= d[u] + 1) continue; d[v] = d[u] + 1; q.push(v);
            }
        }
        return d;
    };
    const dists = PH.map((p) => fieldOf(p.goal));
    let dist = dists[0];
    const field = (x, y) => {
        const cx = Math.floor(x / T), cy = Math.floor(y / T); const i = cy * grid.width + cx;
        if (!walk[i]) return 1e9;
        // the tile's own distance + the pull toward the next tile's centre
        let best = dist[i] * T + Math.hypot(x - (cx * T + 8), y - (cy * T + 8)) * 0.5;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const j = (cy + dy) * grid.width + cx + dx; if (walk[j] && dist[j] < dist[i]) best = Math.min(best, dist[j] * T + Math.hypot(x - ((cx + dx) * T + 8), y - ((cy + dy) * T + 8)));
        }
        return best;
    };
    const blocked = (x, y) => { // the player box [x-2,x+2]x[y-2,y+3] against non-walkable cells
        for (const [ox, oy] of [[-2, -2], [1.99, -2], [-2, 2.99], [1.99, 2.99]]) { const i = Math.floor((y + oy) / T) * grid.width + Math.floor((x + ox) / T); if (!walk[i]) return true; }
        return false;
    };
    const run = createRunForStaging(staging, SOURCE);
    const keys = []; let hits = 0; let firstHit = null;
    const prev = new Map();
    const ACTS = [[], ['left'], ['right'], ['up'], ['down'], ['left', 'up'], ['left', 'down'], ['right', 'up'], ['right', 'down']];
    const inGoal = () => run.level === 40 && goals.some(([cx, cy]) => Math.abs(run.state.x - (cx * T + 8)) <= 6 && Math.abs(run.state.y - (cy * T + 8)) <= 6);
    let jit = seedJitter;
    const phaseLog = [];
    const at = (gs) => gs.some(([cx, cy]) => Math.abs(run.state.x - (cx * T + 8)) <= 6 && Math.abs(run.state.y - (cy * T + 8)) <= 6);
    const cond = (u) => {
        if (!u) return true;
        const b = (run.entities('strikeBodies') ?? []).find((c) => c.id === u.body && !c.destroy);
        if (!b) return true;
        const v = { dy: b.y - run.state.y, dx: b.x - run.state.x, dist: Math.hypot(b.x - run.state.x, b.y - run.state.y), bx: b.x, by: b.y }[u.q];
        return u.op === '<=' ? v <= u.v : v >= u.v;
    };
    for (let t = 0; t < max; t++) {
        while (ph < PH.length - 1 && (PH[ph].any || at(PH[ph].goal)) && cond(PH[ph].until) && (PH[ph].minT ?? 0) <= t) { ph++; dist = dists[ph]; phaseLog.push([ph, t]); }
        if (run.level !== 40 || (stopAtGoal && ph === PH.length - 1 && inGoal())) break;
        const px = run.state.x, py = run.state.y;
        const bodies = [];
        for (const b of run.entities('strikeBodies') ?? []) if (!b.destroy && b.rect) bodies.push({ id: b.id, x: b.x, y: b.y, w: b.rect.w, h: b.rect.h, tag: b.tag, spd: ENEMY_CLASSES[b.tag]?.speed ?? 0.5, pad: b.tag === 'puncher' ? puncherPad : b.tag === 'bobsoldier' ? 16 : 0 });
        for (const b of run.entities('spinnerBodies') ?? []) if (!b.destroy) bodies.push({ id: b.id, x: b.x, y: b.y, w: b.rect.w, h: b.rect.h, spin: true, pad: 2 });
        const near = bodies.filter((b) => Math.hypot(b.x - px, b.y - py) < 120);
        let best = null;
        for (const a of ACTS) {
            let x = px, y = py;
            const vx = (a.includes('left') ? -1.2 : a.includes('right') ? 1.2 : 0), vy = (a.includes('up') ? -1.2 : a.includes('down') ? 1.2 : 0);
            let danger = 0;
            for (let k = 1; k <= H; k++) {
                if (!blocked(x + vx, y)) x += vx; if (!blocked(x, y + vy)) y += vy;
                for (const b of near) {
                    const pv = prev.get(b.id); let bx = b.x, by = b.y;
                    if (b.spin && pv) { bx += (b.x - pv[0]) * k; by += (b.y - pv[1]) * k; }
                    else if (!b.spin) { const d = Math.hypot(x - b.x, y - b.y) || 1; const s = d <= 80 ? b.spd * 0.8 * k : 0; bx += (x - b.x) / d * Math.min(s, d); by += (y - b.y) / d * Math.min(s, d); }
                    const gx = Math.max(0, Math.abs(x - bx) - (2 + b.w / 2) - b.pad), gy = Math.max(0, Math.abs(y - by) - (2.5 + b.h / 2) - b.pad);
                    const gap = Math.max(gx, gy);
                    const Rb = PH[ph].radius?.[b.id] ?? Rsafe;
                    if (gap < Rb) danger += (Rb - gap) ** 2 / k;
                }
            }
            const s = field(x, y) + wD * danger + (a.length ? 0 : wStand) + (jit ? ((Math.sin(t * 12.9898 + ACTS.indexOf(a) * 78.233 + jit) * 43758.5453) % 1) * 0.01 : 0);
            if (!best || s < best.s) best = { s, a };
        }
        for (const b of bodies) prev.set(b.id, [b.x, b.y]);
        keys.push(new Set(best.a)); run.advance(new Set(best.a));
        if (run.playerHits.length > hits) { hits = run.playerHits.length; firstHit ??= { t, src: `${run.playerHits.at(-1).source}:${run.playerHits.at(-1).id ?? ''}`, at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)] }; break; }
    }
    // `then`: scripted key segments [[keys], n] run after the last phase's goal is reached (a hand tail on an avoided prefix)
    // a `then` element is [keys, n] or {to:[x,y], max} (drive the centre to that pixel, 8-way)
    const tailKeys = function* (el) {
        if (Array.isArray(el)) { for (let i = 0; i < el[1]; i++) yield el[0]; return; }
        for (let i = 0; i < (el.max ?? 300); i++) {
            const dx = el.to[0] - run.state.x; const dy = el.to[1] - run.state.y;
            if (Math.abs(dx) <= 0.75 && Math.abs(dy) <= 0.75) return;
            const k = []; if (Math.abs(dx) > 0.75) k.push(dx > 0 ? 'right' : 'left'); if (Math.abs(dy) > 0.75) k.push(dy > 0 ? 'down' : 'up');
            yield k;
        }
    };
    if (then && !hits && inGoal()) for (const el of then) for (const k of tailKeys(el)) {
        if (hits || run.level !== 40) break;
        keys.push(new Set(k)); run.advance(new Set(k));
        if (run.playerHits.length > hits) { hits = run.playerHits.length; firstHit ??= { t: keys.length - 1, src: `${run.playerHits.at(-1).source}:${run.playerHits.at(-1).id ?? ''}`, at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)] }; }
    }
    for (let i = 0; i < 3 && !hits && run.level === 40; i++) { keys.push(new Set()); run.advance(new Set()); if (run.playerHits.length > hits) { hits = run.playerHits.length; firstHit = { t: keys.length - 1, src: 'tail' }; } }
    const exitTo = W.SCN[scn].exitTo ?? null;
    const ok = hits === 0 && (inGoal() || (W.metaFor(scn).exitOk && run.level !== 40 && (exitTo === null || run.level === exitTo)));
    const tape = buildStagedTape({ staging, perTick: keys, name });
    return { tape, meta: { ...W.metaFor(scn), dst: goals }, row: { line: name, scn, hold, ticks: keys.length, phases: phaseLog, verdict: ok ? 'MODEL-CLEAN' : hits ? 'MODEL-NO (hit)' : 'MODEL-NO (not at goal)', firstHit, end: { level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1) } } };
}

if (process.argv[1]?.endsWith('avoid.mjs')) {
    const out = arg('out'); mkdirSync(out, { recursive: true });
    const scn = arg('scn'); const hold = arg('hold') ?? 'naked';
    const boot = arg('boot') ? arg('boot').split(',').map(Number) : null;
    const goal = arg('goal') ? arg('goal').split(';').map((s) => s.split(',').map(Number)) : null;
    const keep = Number(arg('keep') ?? 4); let kept = 0;
    // --keepNo=N: also write up to N MODEL-NO (hit) lines, each first hit >= 15 ticks from every kept one (distinct lines)
    const keepNo = Number(arg('keepNo') ?? 0); const noT = [];
    const tally = {};
    for (const H of [4, 8, 14]) for (const Rsafe of [6, 10, 16, 24]) for (const wD of [5, 40]) for (const wStand of [0.3, 3]) for (const pp of [6, 14]) {
        const name = `${scn}.${hold}.av.H${H}.R${Rsafe}.w${wD}.s${wStand}.p${pp}`;
        const r = avoidLine(name, { scn, hold, boot, goal, H, Rsafe, wD, wStand, puncherPad: pp, max: Number(arg('max') ?? 1500) });
        tally[r.row.verdict] = (tally[r.row.verdict] ?? 0) + 1;
        const fh = r.row.firstHit?.src?.split(':').slice(0, 2).join(':');
        if (fh) tally[`hit by ${fh}`] = (tally[`hit by ${fh}`] ?? 0) + 1;
        if (r.row.verdict === 'MODEL-CLEAN' && kept < keep) { kept++; writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(r.tape)); writeFileSync(join(out, `${name}.meta.json`), JSON.stringify(r.meta)); }
        if (r.row.verdict === 'MODEL-NO (hit)' && noT.length < keepNo && noT.every((t) => Math.abs(t - r.row.firstHit.t) >= 15)) { noT.push(r.row.firstHit.t); writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(r.tape)); writeFileSync(join(out, `${name}.meta.json`), JSON.stringify(r.meta)); }
        console.log('AVOID', JSON.stringify(r.row));
    }
    console.log('TALLY', JSON.stringify(tally));
}
