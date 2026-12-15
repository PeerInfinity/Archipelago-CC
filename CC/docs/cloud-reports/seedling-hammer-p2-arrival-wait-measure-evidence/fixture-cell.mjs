// Step 4: one captured request (one process). usage (repo root): node fixture-cell.mjs <file> <path> [id]
// The request is asked as a FRESH page ask (640, then the held retry at 2560: the captured budget/passes are dropped,
// so a captured retry is re-asked from its first attempt), with the P2 arm inside each ask (stride 1). Then:
//   - hazard: the periodic hazard any refusal text names (P2's own gate reads the widest pass's EXHAUSTED text);
//   - DIR (the planner's 2026-12-15 definition): only when the kept answer is a refusal with no deadline; one schedule
//     (each captured request = one refused ask); offsets +8/+16/+24/+32, each a whole PAGE ask from k+offset idle
//     ticks; the last allowed offset is 39 - (trailing no-input ticks in the captured perTick, the proxy for "ticks
//     since the later of the boot and the last plan tick"); offsets at or past the first idle hit are never asked;
//     hitless plans only.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { restoreRequest } from '../../../../scripts/procgen/seedlingSolveRequestCodec.js';
import { pageAsk, withIdle, firstIdleStop, periodicHazard, runOf, summary, replayComposed, solveOnce, BIG, S } from './p2lib.mjs';

const root = process.cwd();
const [file, path, id] = process.argv.slice(2);
const text = file.endsWith('.gz') ? gunzipSync(readFileSync(file)).toString() : readFileSync(file, 'utf8');
let doc, rest = path;
if (path.startsWith('#')) { const m = /^#(\d+)(.*)$/.exec(path); doc = JSON.parse(text.split('\n').filter(Boolean)[Number(m[1])]); rest = `$${m[2]}`; }
else doc = JSON.parse(text);
const toks = [...rest.slice(1).matchAll(/\.([^.[]+)|\[(\d+)\]/g)].map((m) => m[1] ?? Number(m[2]));
let parent = null, o = doc;
for (const t of toks) { parent = o; o = o[t]; }
const { levelSourceFromAtlas } = await import(`${root}/frontend/modules/seedlingDemo/atlasSource.js`);
const { atlasLevelSource } = await import(`${root}/frontend/modules/seedlingDemo/levelSource.js`);
const req = restoreRequest(structuredClone(o));
let levelSource, recordsFrom;
if (req.source?.records) { levelSource = levelSourceFromAtlas(req.source.records); recordsFrom = 'source'; }
else if (parent?.records) {
    // the witness stores only its own room(s): a level it does not carry (a neighbour the exit leads to) is the atlas's
    const own = levelSourceFromAtlas(restoreRequest(parent.records)); const base = atlasLevelSource();
    levelSource = (l) => { try { return own(l); } catch { return base(l); } };
    recordsFrom = 'sibling records over the committed atlas';
}
else if (Array.isArray(parent?.levels)) {
    const base = atlasLevelSource(); const own = new Map(parent.levels.map(([l, r]) => [l, restoreRequest(r)]));
    levelSource = (l) => own.get(l) ?? base(l); recordsFrom = 'sibling levels over the committed atlas';
} else { levelSource = atlasLevelSource(); recordsFrom = 'committed atlas'; }
const { passes: _p, budgetWork: _b, upgradeWindowWork: _w, budgetMs: _bm, upgradeWindowMs: _wm, source: _s, ...tape0 } = req;
const tape = { ...tape0, levelSource };
const row = { id, file, path, name: req.name ?? null, level: req.staging?.boot?.level ?? null, goal: req.solverGoal?.kind ?? null,
    perTick: tape.perTick.length, recordsFrom };
const t0 = Date.now();
try {
    const { page, p2page } = pageAsk(tape, { p2: { stride: 1 } });
    row.page = { ...summary(page.final), attempts: page.attempts.map(({ msg, ...a }) => a) };
    row.p2 = { ...summary(p2page.final), attempts: p2page.attempts.map(({ msg, ...a }) => a) };
    if (p2page.final.ok && p2page.final.plan.p2Wait) row.p2.replay = replayComposed(tape, p2page.final.plan);
    if (!page.final.ok && process.env.FIXTURE_UNCAPPED === '1') {
        // one ask at a budget no solve reaches, with the P2 arm (the "P2 uncapped" column of step 2)
        const one = solveOnce(tape, BIG, S.ANYTIME_PASSES, { p2: { stride: 1 } });
        row.uncapped = summary(one.base);
        row.p2uncapped = { ...summary(one.out), row: one.p2 };
        if (one.out.ok && one.out.plan.p2Wait) row.p2uncapped.replay = replayComposed(tape, one.out.plan);
    }
    if (!page.final.ok) {
        const run = runOf(tape);
        const texts = [page.final.message, ...page.attempts.map((a) => a.msg)].filter(Boolean);
        row.hazard = texts.map((m) => periodicHazard(m, run)).find(Boolean) ?? null;
        row.namesHazardText = texts.some((m) => /hazard:(spinningaxe|lavachain|beamtower)@/.test(m));
        row.exhausted = texts.some((m) => m.includes('the combat ladder is EXHAUSTED'));
        row.idleStop = firstIdleStop(tape, 64);
        let trailing = 0;
        for (let i = tape.perTick.length - 1; i >= 0 && tape.perTick[i].size === 0; i -= 1) trailing += 1;
        row.trailingIdle = trailing;
        const roomRefusal = page.final.kind === 'refusal' && !S.deadlineOf(page.final);
        row.dir = { eligible: roomRefusal, lastOffset: 39 - trailing, tries: [], shipped: null };
        if (roomRefusal) {
            for (const d of [8, 16, 24, 32]) {
                if (d > 39 - trailing) { row.dir.stop = `cap (${d} > ${39 - trailing})`; break; }
                if (row.idleStop && d >= row.idleStop.k) { row.dir.stop = `idle ${row.idleStop.why} at ${row.idleStop.k}`; break; }
                const a = pageAsk(withIdle(tape, d)).page.final;
                const s = summary(a);
                row.dir.tries.push({ d, ok: s.ok, ticks: s.ticks, hits: s.hits, work: s.work, kind: s.kind, deadline: s.deadline });
                if (a.ok && S.planTakesHit(a.plan) !== true) { row.dir.shipped = d; break; }
            }
        }
    }
} catch (e) { row.error = String(e?.stack ?? e).slice(0, 600); }
row.ms = Date.now() - t0;
console.log(JSON.stringify(row));
