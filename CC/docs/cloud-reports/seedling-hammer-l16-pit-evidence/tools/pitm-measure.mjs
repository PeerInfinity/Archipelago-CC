// Scratch, observation-only (seedling-hammer-l16-pit).
import { appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
const OUT = process.env.PITM_OUT;
const TAPES = process.env.PITM_TAPES;
const log = (o) => appendFileSync(OUT, JSON.stringify(o) + '\n');
const TILES = [[12, 3], [13, 3], [14, 3], [12, 4], [13, 4], [14, 4], [13, 5]];

export function replay(makeRun, persistence, perTick, equips = [], { extra = 0, extraKeys = () => new Set() } = {}) {
    const run = makeRun(persistence);
    const equipsAt = new Map(equips.map((e) => [e.t, e.slot]));
    let arrival = null, edge = null, landing = null, bobAtLanding = null;
    const total = perTick.length + extra;
    for (let t = 0; t < total; t++) {
        if (equipsAt.has(t)) run.equipNow(equipsAt.get(t));
        const lv0 = run.level;
        const f0 = run.state.fall?.phase ?? null;
        run.advance(t < perTick.length ? perTick[t] : extraKeys(t - perTick.length));
        const s = run.state;
        const f1 = s.fall?.phase ?? null;
        if (edge === null && run.level === 16 && f1 && !f0) edge = { t: t + 1, x: s.x, y: s.y, pitPos: s.fall?.pitPos ?? s.fall?.target ?? null };
        if (arrival === null && lv0 !== run.level) arrival = { t: t + 1, from: lv0, to: run.level, x: s.x, y: s.y, yStart: s.fall?.yStart ?? null };
        if (arrival && landing === null && f0 && !f1 && run.level === arrival.to) {
            landing = { t: t + 1, x: s.x, y: s.y };
            bobAtLanding = run.chasers.map((c) => ({ id: c.id, x: +c.x.toFixed(2), y: +c.y.toFixed(2), d: +Math.hypot(c.x - s.x, c.y - s.y).toFixed(2) }));
        }
    }
    const hits = run.playerHits.map((h) => ({ t: h.t, level: h.level, source: h.source, id: h.id }));
    return { arrival, edge, landing, bobAtLanding, hits, endLevel: run.level, ticks: total, died: run.playerDeaths.length };
}

const DIRS = { idle: [], L: ['left'], R: ['right'], U: ['up'], D: ['down'], UL: ['up', 'left'], UR: ['up', 'right'], DL: ['down', 'left'], DR: ['down', 'right'] };

export async function measure(ctx) {
    const { step, staging, goals, makeRun, solved, twoPassSolve, DASH_MODE, buildStagedTape } = ctx;
    const pitIdx = goals.findIndex((g) => g.kind === 'reach-pit');
    log({ kind: 'step', step: step.step, goals, pitIdx });
    if (pitIdx < 0) return;
    if (TAPES) mkdirSync(TAPES, { recursive: true });
    for (const [tx, ty] of TILES) {
        const g2 = goals.map((g, i) => i === pitIdx ? { kind: 'reach-pit', pit: { tx, ty, x: tx * 16, y: ty * 16 } } : g);
        const row = { kind: 'tile', step: step.step, tile: [tx, ty] };
        let sol = null;
        const t0 = Date.now();
        try {
            sol = await twoPassSolve({ makeRun, goals: g2, name: `pitm-${step.step}-${tx}-${ty}`, boot: staging.boot, dashMode: DASH_MODE, persistence: staging.persistence, log: () => {} });
        } catch (e) { row.refused = String(e.message).slice(0, 300); }
        row.ms = Date.now() - t0;
        if (sol) try {
            const pt = sol.out.perTick, eq = sol.out.equips ?? [];
            row.plan = replay(makeRun, sol.persistence, pt, eq, { extra: 60 });
            if (TAPES) {
                const walk = buildStagedTape({ staging: { ...staging, persistence: sol.persistence, equips: [...(staging.equips ?? []), ...eq] },
                    perTick: [...pt, ...Array.from({ length: 60 }, () => new Set())], name: `pitm-step-${step.step}-${tx}-${ty}` });
                writeFileSync(`${TAPES}/step-${step.step}-tile-${tx}-${ty}.json`, JSON.stringify(walk));
            }
            // (2) the first L17 actions: from the L17 arrival tick on, hold each direction (plan inputs replaced)
            const arr = row.plan.arrival?.t ?? pt.length;
            row.after = {};
            for (const [k, keys] of Object.entries(DIRS)) {
                const cut = pt.slice(0, arr - 1);
                const r = replay(makeRun, sol.persistence, cut, eq, { extra: (pt.length - cut.length) + 60, extraKeys: () => new Set(keys) });
                row.after[k] = { landing: r.landing?.t ?? null, hits: r.hits.filter((h) => h.level === 17).map((h) => h.t) };
            }
            // (1b) the arrival phase: D idle ticks prepended (replay only, no re-solve)
            row.phase = [];
            for (const D of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 20, 24, 32, 40, 48, 64, 96, 128]) {
                const pre = Array.from({ length: D }, () => new Set());
                const r = replay(makeRun, sol.persistence, [...pre, ...pt], eq.map((e) => ({ ...e, t: e.t + D })), { extra: 60 });
                row.phase.push({ D, edgeT: r.edge?.t ?? null, arrivalT: r.arrival?.t ?? null, arrivalX: r.arrival?.x ?? null, yStart: r.arrival?.yStart ?? null, landingT: r.landing?.t ?? null,
                    hits: r.hits.map((h) => `${h.t}@L${h.level}:${h.id}`), died: r.died });
            }
        } catch (e) { row.threw = String(e?.stack ?? e).slice(0, 800); }
        log(row);
    }
}
