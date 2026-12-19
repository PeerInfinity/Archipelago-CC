// seedling-hammer-reask-cuts-measure — ONE case, ONE arm, on the PAGE's own solver (`createRuntimeSolver`), every ask the
// real `solveAnytime` on the request's own budget and passes (`declineIdleReaskRig.budgetedAnswer`). Nothing scripted.
// usage: TREE=<root> node case.mjs <game|fix> <id> <off|on|cuts> <k> <out.jsonl>
//   game: a line of ../inputs/game-asks.jsonl.gz (by `id`), its rooms the rig's level source (`lib.levelSource`, as
//         ../earlier/digest.mjs replays them to their live digest).
//   fix:  a request of the earlier measure (../earlier/b-set.json by fp, or totem-cont / totem-rearr), its rooms
//         chosen exactly as ../earlier/b-run.mjs chose them.
//   arm:  off = DECLINE_IDLE_REASK off; on = on; cuts = on, run with TREE = the untracked copy whose `roomRefusal`
//         also accepts a cut (on-cuts.diff). The arm 'cuts' REFUSES to run on a tree whose roomRefusal is unchanged.
//   k:    extra idle ticks in front of the ask (level 75 sweep); 0 = the recorded moment.
// The session: the request's staging and perTick. Trailing empty key sets are IDLE (the cap counts them), everything
// before them is played through the solver as an earlier goal's plan (a continuation, as on the page; b-run.mjs's rule).
// Every plan the solver ends up playing is REPLAYED from a fresh `replayTape` (prefix + plan, equips) and its model
// hits and deaths counted here, independent of the answer's own `modelHits`.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as L from '../earlier/lib.mjs';

const [src, id, arm, kArg = '0', file] = process.argv.slice(2);
const k = Number(kArg);
const here = (p) => new URL(p, import.meta.url);
const { restoreRequest } = await import(`${L.T}/scripts/procgen/seedlingSolveRequestCodec.js`);
const { levelSourceFromAtlas, indexLevels } = await import(`${L.T}/frontend/modules/seedlingDemo/atlasSource.js`);
const { createManualSession } = await import(`${L.T}/frontend/modules/seedlingDemo/watchManual.js`);
const { enumerate } = await import('../earlier/enumerate.mjs');

// the arm's own definition of a room refusal, read from the tree it runs on
const cutTree = L.D.roomRefusal({ ok: false, kind: 'refusal', deadline: { tripped: true } }) === true;
if ((arm === 'cuts') !== cutTree) throw new Error(`arm ${arm} on a tree whose roomRefusal ${cutTree ? 'accepts' : 'refuses'} a cut`);
const mainRoomRefusal = (a) => a?.ok === false && a.kind === 'refusal' && !a.deadline; // today's rule, every arm

let req; let levelSource; let name;
if (src === 'game') {
    const line = gunzipSync(readFileSync(here('../inputs/game-asks.jsonl.gz'))).toString().trim().split('\n').map((l) => JSON.parse(l)).find((e) => e.id === id);
    req = restoreRequest(line.request);
    levelSource = L.levelSource;
    name = `game ${line.games.join(',')}`;
} else if (id === 'totem-cont' || id === 'totem-rearr') {
    const a = id === 'totem-cont' ? L.ASKS.continuation : L.ASKS.reArrival;
    req = { staging: a.staging, perTick: a.perTick, equips: a.equips, capabilities: a.capabilities, solverGoal: a.solverGoal, name: a.name, scratchPersistence: true };
    levelSource = L.levelSource;
    name = `l40-totem-asks.json ${id}`;
} else {
    const vanilla = indexLevels(JSON.parse(readFileSync(`${L.T}/frontend/modules/flashPanel/atlases/seedling-map.json`, 'utf8')));
    const set = JSON.parse(readFileSync(here('../earlier/b-set.json'), 'utf8'));
    const e = set.list.find((x) => x.fp === id);
    const b = readFileSync(`${L.T}/${e.file}`);
    const t = (e.file.endsWith('.gz') ? gunzipSync(b) : b).toString();
    req = restoreRequest(enumerate(t).find((x) => x.fp === id).request);
    name = `${e.file.replace('frontend/modules/seedlingDemo/fixtures/', '')}${e.sel}`;
    let doc = null;
    try { doc = JSON.parse(t); } catch { const m = /^L(\d+)/.exec(e.sel); doc = m ? JSON.parse(t.trim().split('\n')[Number(m[1])]) : null; }
    const own = doc?.levels ? new Map(doc.levels.map(([lv, rec]) => [lv, restoreRequest(rec)])) : doc?.records ? restoreRequest(doc.records) : null;
    if (req.source?.records) levelSource = levelSourceFromAtlas(req.source.records);
    else if (own instanceof Map && own.size) { const base = levelSourceFromAtlas(vanilla); levelSource = (lv) => own.get(lv) ?? base(lv); }
    else levelSource = levelSourceFromAtlas(vanilla);
}

const hitCount = (run) => (typeof run?.ledger === 'function' ? run.ledger('playerHits').length : Array.isArray(run?.playerHits) ? run.playerHits.length : 0);
const perTick = (req.perTick ?? []).map((s) => new Set(s));
let trail = 0;
for (let i = perTick.length - 1; i >= 0 && perTick[i].size === 0; i -= 1) trail += 1;
const planLen = perTick.length - trail;
const equips = req.equips instanceof Map ? req.equips : new Map(req.equips ?? []);
const t0 = Date.now();
const row = { src, id, name, arm, k, level: req.staging.boot.level, goal: req.solverGoal.kind,
    route: `L${req.staging.boot.level} ${req.solverGoal.kind} ${req.name ?? ''}`.trim(), prefix: perTick.length, trailIdle: trail };
try {
    L.withSwitches({ reask: arm !== 'off' }, () => {
        const session = createManualSession({ levelSource, staging: structuredClone(req.staging), name: 'js-runtime',
            scratchPersistence: req.scratchPersistence === true, capabilities: req.capabilities ?? null });
        const run = session.run;
        const view = { get staging() { return session.staging; }, get perTick() { return session.perTick; }, run, capabilities: session.capabilities };
        const answers = [];
        const reArrivals = [];
        const planKeys = perTick.slice(0, planLen);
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
            const q = { ...request, perTick: [...request.perTick], solverGoal: req.solverGoal, name: req.name }; // a snapshot: the session's array grows on
            const s = Date.now();
            const a = L.R.budgetedAnswer(q, levelSource);
            const ms = Date.now() - s;
            answers.push({ at: request.perTick.length, q, result: a.result, ms });
            return a;
        });
        const solver = L.J.createRuntimeSolver({ getSession: () => view, getLevelSource: () => levelSource, solveService: service,
            placementOf: (g) => g.at, reArrive: (why) => { reArrivals.push(why); return true; } });
        solver.enabled = true;
        const placeholder = { kind: 'location', level: req.staging.boot.level, name: 'placeholder', at: { x: 0, y: 0 } };
        const tick = () => { const o = solver.keysFor(run, placeholder, {}); if (o?.held) session.step(o.held); return o; };
        for (let i = 0; i < planKeys.length; i += 1) if (!tick()?.held) throw new Error(`the prefix plan stopped at tick ${i}`);
        for (let i = 0; i < trail + k; i += 1) session.step(new Set());
        priming = false;
        solver.clear();
        if (k === 0 && req.live?.digest) row.liveMatches = L.J.runDigest(run) === req.live.digest;
        let o;
        for (let i = 0; i < 400; i += 1) {
            o = tick();
            if (o?.solving && reArrivals.length === 0) continue;
            if (!o?.held || solver.planning) break;
        }
        const first = answers[0]?.at ?? 0;
        row.asks = answers.map((a) => {
            const r = a.result;
            return { offset: a.at - first, budget: a.q.budgetWork ?? null, ok: r.ok === true, kind: r.kind ?? null, work: r.work ?? null,
                cut: r.ok !== true && r.kind === 'refusal' && !!r.deadline, roomRefusal: mainRoomRefusal(r),
                ticks: r.ok ? r.plan.solution.length : null, hits: r.ok && r.plan.modelHits ? r.plan.modelHits.hits + r.plan.modelHits.deaths : null,
                why: r.ok ? null : L.whyOf(r.message), ms: a.ms };
        });
        row.end = solver.planning ? 'solved' : reArrivals.length ? 're-arrival' : o?.declined ? 'declined' : o?.failed ? 'failed' : 'other';
        const firstMoment = answers.filter((a) => a.at === first);
        const lastFirst = firstMoment.at(-1)?.result;
        row.firstEnd = lastFirst ? (lastFirst.ok ? 'ok' : mainRoomRefusal(lastFirst) ? 'room-refusal' : lastFirst.kind === 'refusal' && lastFirst.deadline ? 'cut' : `other:${lastFirst.kind}`) : null;
        row.reasks = Math.max(0, new Set(answers.map((a) => a.at)).size - 1);
        row.reaskWork = answers.filter((a) => a.at !== first).reduce((n, a) => n + (a.result.work ?? 0), 0);
        row.reaskMs = answers.filter((a) => a.at !== first).reduce((n, a) => n + a.ms, 0);
        row.reaskIdleTicks = session.perTick.length - first; // ticks the room stood after the first ask
        row.reask = solver.stats.idleReasks?.[0] ?? null;
        row.work = answers.reduce((n, a) => n + (a.result.work ?? 0), 0);
        row.solveMs = answers.reduce((n, a) => n + a.ms, 0);
        row.why = o?.declined ? L.whyOf(o.declined) : o?.failed ? L.whyOf(o.failed) : null;
        row.shipped = null;
        if (row.end === 'solved') {
            const keys = solver.stats.lastSolve.keys;
            const lastAt = answers.at(-1).at;
            const s = answers.filter((a) => a.at === lastAt && a.result.ok && a.result.plan.solution.length === keys).at(-1)
                ?? answers.filter((a) => a.result.ok && a.result.plan.solution.length === keys).at(-1);
            row.shipped = { offset: lastAt - first, ticks: keys, pass: solver.stats.lastSolve.pass ?? null };
            if (s) {
                const plan = s.result.plan;
                row.shipped.hits = plan.modelHits ? plan.modelHits.hits + plan.modelHits.deaths : null;
                // the independent replay: a fresh tape of the asked prefix + the plan, its own hits and deaths counted
                const pre = s.q.perTick.map((x) => new Set(x));
                const eq = new Map(s.q.equips instanceof Map ? s.q.equips : s.q.equips ?? []);
                for (const [i, slot] of plan.equipsAt ?? new Map()) eq.set(i + pre.length, slot);
                const base = L.J.replayTape({ staging: structuredClone(s.q.staging), perTick: pre, levelSource,
                    scratchPersistence: s.q.scratchPersistence === true, equips: eq, capabilities: s.q.capabilities ?? null });
                const h0 = hitCount(base); const d0 = base.playerDeaths.length;
                const full = L.J.replayTape({ staging: structuredClone(s.q.staging), perTick: [...pre, ...plan.solution], levelSource,
                    scratchPersistence: s.q.scratchPersistence === true, equips: eq, capabilities: s.q.capabilities ?? null });
                const last = plan.expected.at(-1);
                row.shipped.replay = { hits: hitCount(full) - h0, deaths: full.playerDeaths.length - d0,
                    endMatches: full.level === last.level && full.state.x === last.x && full.state.y === last.y };
                if (!row.shipped.replay.endMatches) {
                    const at = (r) => ({ level: r.level, x: r.state.x, y: r.state.y });
                    row.shipped.replay.start = [at(base), plan.expected[0], Object.keys(s.q).join(',')];
                    for (let i = 0; i < plan.solution.length; i += 1) {
                        if (eq.has(i + pre.length)) base.equipNow(eq.get(i + pre.length));
                        base.advance(plan.solution[i]);
                        const e = plan.expected[i + 1];
                        if (base.level !== e.level || base.state.x !== e.x || base.state.y !== e.y) { row.shipped.replay.diverge = [i, at(base), e]; break; }
                    }
                }
            }
        }
    });
} catch (e) { row.error = String(e?.stack ?? e).slice(0, 600); }
row.ms = Date.now() - t0;
L.out(file, row);
console.log(JSON.stringify({ src, id, arm, k, end: row.end, reasks: row.reasks, shipped: row.shipped, ms: row.ms, error: row.error?.slice(0, 160) }));
