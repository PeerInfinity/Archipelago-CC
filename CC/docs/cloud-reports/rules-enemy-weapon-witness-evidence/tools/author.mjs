#!/usr/bin/env node
// rules-l40-pinned-witness: closed-loop line author on the MODEL (the production levelRun the solver plays). A line is
// { scn, hold, segs:[…] }; a seg holds `keys` for `n` ticks, or until a condition on a named body or on the player:
//   {keys:['down'], n:30}                      hold n ticks
//   {keys:[], until:{body:'bob@736,752', dy:'<=', v:20}, max:300}   until (body.y - player.y) <= 20 (dx / dist / bx / by / py / px too)
//   {to:[x,y], tol:0.75, max:300}               drive the player's centre to the pixel (x,y) (8-way keys)
// Verdict MODEL-CLEAN = 0 player hits and 0 drown, and the end in a dst tile (within 12 px of a dst tile centre) / the item
// collected / the level changed (exitOk). Writes <dir>/<name>.tape.json + .meta.json (for l40w.mjs --play).
//   node author.mjs --out=<dir> --lines=<lines.json> [--only=a,b] [--trace=k]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const W = await import('./l40w.mjs');
const { createRunForStaging } = await import(join(R, 'frontend/modules/seedlingDemo/tapeRunner.js'));
const { buildStagedTape } = await import(join(R, 'frontend/modules/seedlingDemo/botDriverV1.js'));
const { l25Sets } = await import(join(R, 'frontend/modules/seedlingDemo/fidelityL25ApItem.js'));
const SOURCE = l25Sets(R).deliveredSource;
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? null;

export function author(name, L, { trace = 0 } = {}) {
    const S = W.SCN[L.scn];
    const boot = L.boot ? { level: 40, x: L.boot[0] * 16, y: L.boot[1] * 16 } : S.boot;
    const staging = W.stagingFor(L.hold, boot);
    const run = createRunForStaging(staging, SOURCE);
    const meta = { ...W.metaFor(L.scn), ...(L.dst ? { dst: L.dst } : {}) };
    const keys = []; const trail = [];
    let hits = 0; let firstHit = null; let drown = 0;
    const body = (id) => (run.entities('chasers') ?? []).find((c) => c.id === id && !c.destroy);
    const inDst = () => run.level === 40 && meta.dst.some(([cx, cy]) => Math.abs(run.state.x - (cx * 16 + 8)) <= 12 && Math.abs(run.state.y - (cy * 16 + 8)) <= 12);
    const done = () => (meta.exitOk && run.level !== 40) || (L.stopAtDst !== false && inDst());
    const step = (k) => {
        keys.push(new Set(k)); run.advance(new Set(k));
        if (run.playerHits.length > hits) { hits = run.playerHits.length; firstHit ??= { t: keys.length - 1, src: `${run.playerHits.at(-1).source}:${run.playerHits.at(-1).id ?? ''}`, at: [+run.state.x.toFixed(1), +run.state.y.toFixed(1)] }; }
        if (run.state.drown && (run.state.drown.timer > 0 || run.state.drown.drowning)) drown++;
        if (trace && keys.length % trace === 0) trail.push(`${keys.length} P(${run.state.x.toFixed(1)},${run.state.y.toFixed(1)}) ${(run.entities('chasers') ?? []).filter((c) => !c.destroy && Math.hypot(c.x - run.state.x, c.y - run.state.y) < 100).map((c) => `${c.id}(${c.x.toFixed(1)},${c.y.toFixed(1)})`).join(' ')} ${k.join('+')}${hits ? ' H' + hits : ''}`);
    };
    const test = (u) => {
        const b = u.body ? body(u.body) : null;
        if (u.body && !b) return true;
        const v = { dy: b ? b.y - run.state.y : 0, dx: b ? b.x - run.state.x : 0, dist: b ? Math.hypot(b.x - run.state.x, b.y - run.state.y) : 0, bx: b?.x, by: b?.y, px: run.state.x, py: run.state.y }[u.q];
        return u.op === '<=' ? v <= u.v : v >= u.v;
    };
    for (const s of L.segs) {
        if (hits || done()) break;
        if (s.to) {
            const [tx, ty] = s.to; const tol = s.tol ?? 0.75;
            for (let i = 0; i < (s.max ?? 300) && !hits && !done(); i++) {
                const dx = tx - run.state.x; const dy = ty - run.state.y;
                if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) break;
                const k = []; if (Math.abs(dx) > tol) k.push(dx > 0 ? 'right' : 'left'); if (Math.abs(dy) > tol) k.push(dy > 0 ? 'down' : 'up');
                step(k);
            }
        } else if (s.until) {
            for (let i = 0; i < (s.max ?? 300) && !hits && !done() && !test(s.until); i++) step(s.keys);
        } else for (let i = 0; i < (s.n ?? 1) && !hits && !done(); i++) step(s.keys);
    }
    if (!hits && done()) for (let i = 0; i < (L.tail ?? 3); i++) step([]);
    const ok = hits === 0 && drown === 0 && ((meta.exitOk && run.level !== 40) || inDst());
    const tape = buildStagedTape({ staging, perTick: keys, name });
    return { tape, meta, trail, row: { line: name, scn: L.scn, hold: L.hold, ticks: keys.length, verdict: ok ? 'MODEL-CLEAN' : hits ? 'MODEL-NO (hit)' : drown ? 'MODEL-NO (drown)' : 'MODEL-NO (not at dst)', firstHit, end: { level: run.level, x: +run.state.x.toFixed(1), y: +run.state.y.toFixed(1) } } };
}

if (process.argv[1]?.endsWith('author.mjs')) {
    const out = arg('out'); mkdirSync(out, { recursive: true });
    const lines = JSON.parse(readFileSync(arg('lines'), 'utf8'));
    const only = arg('only')?.split(',');
    for (const [name, L] of Object.entries(lines)) {
        if (name.startsWith('_') || (only && !only.includes(name))) continue;
        const r = author(name, L, { trace: Number(arg('trace') ?? 0) });
        writeFileSync(join(out, `${name}.tape.json`), JSON.stringify(r.tape));
        writeFileSync(join(out, `${name}.meta.json`), JSON.stringify(r.meta));
        console.log('MODEL', JSON.stringify(r.row));
        if (r.trail.length) console.log(r.trail.join('\n'));
    }
}
