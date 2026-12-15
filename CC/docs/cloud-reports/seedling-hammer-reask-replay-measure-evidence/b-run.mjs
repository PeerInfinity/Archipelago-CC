// (b) one request, one arm, on the PAGE's own solver. usage:
//   TREE=<root> node b-run.mjs <fp|totem-cont|totem-rearr> <arm: neither|reask|p1|both> <out.jsonl> [k] [cap: unheld|plan]
// The request (b-set.json) is restored (`seedlingSolveRequestCodec.restoreRequest`); its room source is
// `levelSourceFromAtlas(source.records)` (the worker's own dispatch), or the committed vanilla map without records.
// The session is built from its staging and its perTick prefix: the trailing empty key sets are IDLE (unheld: the
// cap counts them), everything before them is played as an earlier goal's plan through the solver (so the ask is a
// continuation, as on the page). `k` (L63 only) adds k idle ticks in front of the ask; cap 'plan' plays them as plan
// ticks instead (the other reading of the cap). The page's first ask is always 640 (its own sequence), whatever budget
// the capture had. The solver's own goal mapping is bypassed: every ask is answered for the CAPTURED solverGoal and
// name (the rig's goal is a placeholder the service replaces), on the request's own budget/passes as the page sends them.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as L from './lib.mjs';

const [fp, arm, file, kArg = '0', capArg = 'unheld'] = process.argv.slice(2);
const k = Number(kArg);
const { restoreRequest } = await import(`${L.T}/scripts/procgen/seedlingSolveRequestCodec.js`);
const { levelSourceFromAtlas } = await import(`${L.T}/frontend/modules/seedlingDemo/atlasSource.js`);
const { enumerate } = await import('./enumerate.mjs');
const { createManualSession } = await import(`${L.T}/frontend/modules/seedlingDemo/watchManual.js`);
const { indexLevels } = await import(`${L.T}/frontend/modules/seedlingDemo/atlasSource.js`);
// the committed vanilla map, as the tests read it (`dashOnlyWindow.test.js`)
const vanilla = indexLevels(JSON.parse(readFileSync(`${L.T}/frontend/modules/flashPanel/atlases/seedling-map.json`, 'utf8')));

const sw = { neither: {}, reask: { reask: true }, p1: { p1: true }, both: { reask: true, p1: true } }[arm];
let req;
let name;
let levelSource;
let sourceKind = 'the seed-1 delivered set (l25Sets, declineIdleReaskRig)';
if (fp === 'totem-cont' || fp === 'totem-rearr') {
    const a = fp === 'totem-cont' ? L.ASKS.continuation : L.ASKS.reArrival;
    req = { staging: a.staging, perTick: a.perTick, equips: a.equips, capabilities: a.capabilities, solverGoal: a.solverGoal,
        name: a.name, scratchPersistence: true };
    name = `l40-totem-asks.json ${fp === 'totem-cont' ? 'continuation (R1)' : 'reArrival (R1)'}`;
    levelSource = L.levelSource;
} else {
    const set = JSON.parse(readFileSync(new URL('./results/b-set.json', import.meta.url), 'utf8'));
    const e = set.list.find((x) => x.fp === fp);
    const b = readFileSync(`${L.T}/${e.file}`);
    const t = (e.file.endsWith('.gz') ? gunzipSync(b) : b).toString();
    const hit = enumerate(t).find((x) => x.fp === fp);
    req = restoreRequest(hit.request);
    name = `${e.file.replace('frontend/modules/seedlingDemo/fixtures/', '')}${e.sel}`;
    // the document holding the request (a JSON file, or one line of a JSONL file): its own rooms, if it carries them
    let doc = null;
    try { doc = JSON.parse(t); } catch { const m = /^L(\d+)/.exec(e.sel); doc = m ? JSON.parse(t.trim().split('\n')[Number(m[1])]) : null; }
    const own = doc?.levels ? new Map(doc.levels.map(([lv, rec]) => [lv, restoreRequest(rec)]))
        : doc?.records ? restoreRequest(doc.records) : null;
    if (req.source?.records) { levelSource = levelSourceFromAtlas(req.source.records); sourceKind = 'request source.records'; }
    else if (own instanceof Map && own.size) {
        // the fixture's own rooms over the committed map, as its tests read it (hammerLatchedHoldMoveRows.js:40-43)
        const base = levelSourceFromAtlas(vanilla);
        levelSource = (level) => own.get(level) ?? base(level);
        sourceKind = `file ${doc.levels ? 'levels' : 'records'} [${[...own.keys()].join(',')}] over the committed map`;
    } else { levelSource = levelSourceFromAtlas(vanilla); sourceKind = 'the committed map (seedling-map.json)'; }
}
const perTick = (req.perTick ?? []).map((s) => new Set(s));
let trail = 0;
for (let i = perTick.length - 1; i >= 0 && perTick[i].size === 0; i -= 1) trail += 1;
const planLen = perTick.length - trail;
const equips = req.equips instanceof Map ? req.equips : new Map(req.equips ?? []);
const t0 = Date.now();
const row = { fp, name, sourceKind, arm, k, cap: capArg, prefix: perTick.length, trailIdle: trail, goal: req.solverGoal.kind, level: req.staging.boot.level };
try {
    L.withSwitches(sw, () => {
        const session = createManualSession({ levelSource, staging: structuredClone(req.staging), name: 'js-runtime',
            scratchPersistence: req.scratchPersistence === true, capabilities: req.capabilities ?? null });
        const run = session.run;
        const view = { get staging() { return session.staging; }, get perTick() { return session.perTick; }, run, capabilities: session.capabilities };
        const answers = [];
        const reArrivals = [];
        const planKeys = [...perTick.slice(0, planLen), ...(capArg === 'plan' ? L.idleKeys(k) : [])];
        const idle = trail + (capArg === 'plan' ? 0 : k);
        let priming = planKeys.length > 0;
        const earlierPlan = () => {
            const shadow = L.J.replayTape({ staging: structuredClone(req.staging), perTick: [], levelSource,
                scratchPersistence: req.scratchPersistence === true, equips, capabilities: req.capabilities ?? null });
            const r = () => ({ level: shadow.level, x: shadow.state.x, y: shadow.state.y, deaths: shadow.playerDeaths.length });
            const expected = [r()];
            planKeys.forEach((ks, i) => { if (equips.has(i)) shadow.equipNow(equips.get(i)); shadow.advance(ks); expected.push(r()); });
            return { solution: planKeys, expected, equipsAt: equips, verbs: ['walk'], replayMs: 0, solveMs: 0, prefixLength: 0 };
        };
        const service = L.R.settledService((request) => {
            if (priming) return { result: { ok: true, plan: earlierPlan() } };
            const q = { ...request, solverGoal: req.solverGoal, name: req.name };
            const s = Date.now();
            const a = L.R.budgetedAnswer(q, levelSource);
            const ms = Date.now() - s;
            answers.push({ at: request.perTick.length, row: L.rowOfAnswer(a.result, q, ms), live: request.live?.digest ?? null });
            return a;
        });
        const solver = L.J.createRuntimeSolver({ getSession: () => view, getLevelSource: () => levelSource, solveService: service,
            placementOf: (g) => g.at, reArrive: (why) => { reArrivals.push(why); return true; } });
        solver.enabled = true;
        const placeholder = { kind: 'location', level: req.staging.boot.level, name: 'placeholder', at: { x: 0, y: 0 } };
        const tick = () => { const o = solver.keysFor(run, placeholder, {}); if (o?.held) session.step(o.held); return o; };
        for (let i = 0; i < planKeys.length; i += 1) if (!tick()?.held) throw new Error(`the prefix plan stopped at tick ${i}`);
        for (let i = 0; i < idle; i += 1) session.step(new Set());
        priming = false;
        solver.clear();
        // the captured request's own live digest, against the session the rig built (k = 0 only)
        if (k === 0 && req.live?.digest) row.liveMatches = L.J.runDigest(run) === req.live.digest;
        let o;
        for (let i = 0; i < 400; i += 1) {
            o = tick();
            if (o?.solving && reArrivals.length === 0) continue;
            if (!o?.held || solver.planning) break;
        }
        const first = answers[0]?.at ?? 0;
        row.asks = answers.map((a) => ({ offset: a.at - first, ...a.row }));
        row.end = solver.planning ? 'solved' : reArrivals.length ? 're-arrival' : o?.declined ? 'declined' : o?.failed ? 'failed' : 'other';
        // the plan the solver plays: the last offset's answer whose ticks are `lastSolve.keys` (a retry may keep the
        // cut attempt's plan, `betterAnswer`)
        if (row.end === 'solved') {
            const keys = solver.stats.lastSolve.keys;
            const lastAt = answers.at(-1).at;
            const s = answers.filter((a) => a.at === lastAt && a.row.ticks === keys).at(-1);
            row.shipped = { offset: lastAt - first, ticks: keys, hits: s ? s.row.hits : null, pass: solver.stats.lastSolve.pass ?? null };
        } else row.shipped = null;
        row.work = answers.reduce((n, a) => n + (a.row.work ?? 0), 0);
        row.solveMs = answers.reduce((n, a) => n + a.row.ms, 0);
        row.reask = solver.stats.idleReasks?.[0] ?? null;
        row.reasks = Math.max(0, new Set(answers.map((a) => a.at)).size - 1);
        row.p1Eligible = (answers[0]?.row.passRows?.[0]?.[3] === 'budget') && answers.length > 1;
        row.why = o?.declined ? L.whyOf(o.declined) : o?.failed ? L.whyOf(o.failed) : null;
        row.unheld = row.reask?.unheld ?? null;
    });
} catch (e) { row.error = String(e?.stack ?? e).slice(0, 600); }
row.ms = Date.now() - t0;
L.out(file, row);
console.log(JSON.stringify({ ...row, asks: row.asks?.length }).slice(0, 300));
