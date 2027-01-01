#!/usr/bin/env node
/**
 * record-seedling-solve — RECORD EVERYTHING ONE SEEDLING SOLVE GENERATES to a file, from a captured request or from a
 * solve set up here. Measure-only: the recording changes no answer (`--check` proves it for the solve at hand).
 *
 * THE SOLVE is the page's own: `createRuntimeSolver` over a live session, each ask the real `solveAnytime` on the
 * request's own budget and passes. So the first ask, the longer held retry and the re-ask after a few idle ticks are
 * the page's decisions, not this script's. `--first-ask-only` stops after the first one.
 *
 * INPUT, one of:
 *   · a captured request: `--requests=<jsonl[.gz]>` with `--id=` (a line's id, or the start of it) and `--i=` (which of
 *     the line's `requests`). Lines are `{id, request}` or `{id, requests: [{request}]}` (`seedlingSolveRequestCodec`).
 *   · `--set-up`: the same file's request lends its items and save state, and the player is put in `--level` at
 *     `--from` (a level number: the door that leads in from it; or `x,y`), `--arrival-ticks` idle ticks after arriving
 *     (default 3; the page asks 1 to 7 ticks after an arrival and the number can change the plan).
 * `--goal=exit:<level>|exit:x,y|collect:x,y` replaces the goal. `--strip=<entity type>` removes those entities from the
 * level (a what-if; the header says so). `--rooms=request|delivered` picks the rooms: the request's own records when it
 * has them (the default), else the committed seed-1 delivered set.
 *
 * OUTPUT: `--out=<file.jsonl.gz>` (default `.cache/solve-recordings/<name>.jsonl.gz`), opened by
 * `frontend/modules/seedlingDemo/solveRecording.html` and by `ask-seedling-recording.mjs`. One JSON summary on stdout.
 * `--dry` solves without recording (the control). `--check` runs both in fresh processes and compares every ask's answer;
 * exit 1 when one differs.
 *
 * Run: node scripts/procgen/record-seedling-solve.mjs --requests=<jsonl> --id=<id> [--i=0] [--set-up --level=22 --from=29 [--arrival-ticks=3]] [--goal=exit:25] [--strip=<type>] [--rooms=request|delivered] [--out=<file>] [--first-ask-only] [--dry] [--check]
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

import { argvHelp, isEntryPoint } from '../../scripts/procgen/argvHelp.js';
import { arg, flag, REPO } from '../../scripts/procgen/reference/lib.mjs';
import { captureRequest, restoreRequest } from '../../scripts/procgen/seedlingSolveRequestCodec.js';



import * as await0 from 'node:fs';
const MODULE = new URL('../../frontend/modules/seedlingDemo', import.meta.url).href;
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);

/** The captured request `id` (or the start of one) / `i` of a requests file, still encoded. */
export function readCaptured(file, id, i = 0) {
    const bytes = readFileSync(file);
    const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString();
    const lines = text.trim().split('\n').map((l) => JSON.parse(l));
    const line = id === undefined ? lines[0] : lines.find((l) => String(l.id) === id) ?? lines.find((l) => String(l.id).startsWith(id));
    if (!line) throw new Error(`no request ${JSON.stringify(id)} in ${file}`);
    const request = line.request ?? line.requests?.[i]?.request;
    if (!request) throw new Error(`line ${JSON.stringify(line.id)} of ${file} has no request ${i}`);
    return { id: String(line.id), request };
}

const xy = (s) => { const m = /^(-?\d+),(-?\d+)$/.exec(s); return m ? { x: Number(m[1]), y: Number(m[2]) } : null; };
const doorTo = (record, level) => {
    const door = record.entities.find((e) => e.type === 'teleporter' && e.attrs?.to === String(level));
    if (!door) throw new Error(`level ${record.level} has no door to level ${level}`);
    return door;
};

/** `exit:25`, `exit:0,128`, `collect:160,640` → a solver goal in `level`. */
export function goalFrom(spec, level, levelSource) {
    const m = /^(exit|collect):(.+)$/.exec(spec);
    if (!m) throw new Error(`--goal must be exit:<level>, exit:x,y or collect:x,y, got ${JSON.stringify(spec)}`);
    const at = xy(m[2]);
    if (m[1] === 'collect') {
        if (!at) throw new Error(`--goal=collect needs x,y, got ${JSON.stringify(m[2])}`);
        return { kind: 'collect-placement', placement: at };
    }
    if (at) return { kind: 'reach-exit', exit: at };
    const door = doorTo(levelSource(level), m[2]);
    return { kind: 'reach-exit', exit: { x: door.x, y: door.y } };
}

/** Where a player entering `level` from `from` (a level number, or `x,y`) stands. */
export function entryFrom(from, level, levelSource) {
    const at = xy(from);
    if (at) return at;
    const { attrs } = doorTo(levelSource(Number(from)), level);
    return { x: Number(attrs.playerx), y: Number(attrs.playery) };
}

async function solve(options, recorder, hooks) {
    const { levelSourceFromAtlas } = await import(`${MODULE}/atlasSource.js`);
    const J = await import(`${MODULE}/jsRuntimeSolver.js`);
    const rig = await import(`${MODULE}/declineIdleReaskRig.js`);
    const { createManualSession } = await import(`${MODULE}/watchManual.js`);
    const progress = await import(`${MODULE}/solveProgress.js`);
    hooks?.assertAllWrapped();
    if (recorder) recorder.labels = progress;

    const { id, request } = readCaptured(options.requests, options.id, options.i);
    const req = restoreRequest(request);
    const own = options.rooms !== 'delivered' && req.source?.records;
    let levelSource = own ? levelSourceFromAtlas(req.source.records) : rig.totemAsks(REPO).levelSource;
    const level = options.setUp ? options.level : req.staging.boot.level;
    if (options.strip) {
        const base = levelSource;
        const bare = { ...base(level), entities: base(level).entities.filter((e) => e.type !== options.strip) };
        if (bare.entities.length === base(level).entities.length) throw new Error(`level ${level} has no ${options.strip} to strip`);
        levelSource = (n) => (n === level ? bare : base(n));
    }
    const staging = structuredClone(req.staging);
    let perTick = (req.perTick ?? []).map((k) => new Set(k));
    let equips = req.equips instanceof Map ? req.equips : new Map(req.equips ?? []);
    if (options.setUp) {
        Object.assign(staging.boot, { level, ...entryFrom(options.from, level, levelSource) });
        perTick = rig.idleKeys(options.arrivalTicks);
        equips = new Map();
    }
    const solverGoal = options.goal ? goalFrom(options.goal, level, levelSource) : req.solverGoal;
    let idle = 0;
    while (idle < perTick.length && perTick[perTick.length - 1 - idle].size === 0) idle += 1;
    const planKeys = perTick.slice(0, perTick.length - idle);

    const tape = { scratchPersistence: req.scratchPersistence === true, capabilities: req.capabilities ?? null };
    const session = createManualSession({ levelSource, staging: structuredClone(staging), name: 'js-runtime', ...tape });
    const { run } = session;
    const view = { get staging() { return session.staging; }, get perTick() { return session.perTick; }, run, capabilities: session.capabilities };
    let priming = planKeys.length > 0;
    /** What came before the ask, played through the solver as an earlier goal's plan (a continuation, as on the page). */
    const earlierPlan = () => {
        const shadow = J.replayTape({ staging: structuredClone(staging), perTick: [], levelSource, equips, ...tape });
        const row = () => ({ level: shadow.level, x: shadow.state.x, y: shadow.state.y, deaths: shadow.playerDeaths.length });
        const expected = [row()];
        planKeys.forEach((keys, i) => { if (equips.has(i)) shadow.equipNow(equips.get(i)); shadow.advance(keys); expected.push(row()); });
        return { solution: planKeys, expected, equipsAt: equips, verbs: ['walk'], replayMs: 0, solveMs: 0, prefixLength: 0 };
    };
    const asks = [];
    let first = null;
    const answer = (request_) => {
        // A snapshot: the session's array grows on.
        const q = { ...request_, perTick: [...request_.perTick], solverGoal, name: req.name };
        first ??= q.perTick.length;
        const offset = q.perTick.length - first;
        const name = asks.length === 0 ? 'first ask' : offset > asks.at(-1).offset ? 'asked again' : 'retry';
        const data = { offset, budget: q.budgetWork ?? null, passes: (q.passes ?? J.ANYTIME_PASSES).map((p) => p.pass) };
        const units = recorder?.units ?? 0;
        const t0 = performance.now();
        let out;
        const ask = () => { out = rig.budgetedAnswer(q, levelSource); return out.result; };
        const r = recorder ? progress.withSolveProgress(() => {}, () => recorder.around('ask', name, data, ask, (a) => ({
            result: a.ok ? 'ok' : a.deadline ? 'cut' : 'failed', why: a.ok ? null : a.message ?? null, whyKind: a.ok ? null : progress.progressKind(a),
            data: { ticks: a.ok ? a.plan.solution.length : null, rows: a.passes ?? null } }))) : ask();
        if (r.ok) {
            const eq = new Map([...equips, ...[...(r.plan.equipsAt ?? [])].map(([t, v]) => [t + q.perTick.length, v])]);
            const sh = J.replayTape({ staging: structuredClone(staging), perTick: [], levelSource, equips: eq, ...tape });
            const rows = []; const keys = [...q.perTick, ...r.plan.solution];
            for (let i = 0; i < keys.length; i += 1) {
                if (eq.has(i)) sh.equipNow(eq.get(i));
                const bodies = [...(sh.entities('strikeBodies') ?? []), ...(sh.entities('spinnerBodies') ?? [])];
                rows.push({ t: i, x: sh.state.x, y: sh.state.y, k: [...keys[i]], b: bodies.map((b) => [b.id, b.rect, b.hits ?? null, b.hitsTimer ?? null]) });
                try { sh.advance(keys[i]); } catch (e) { console.error('REPLAY STOPPED', i, String(e.message).slice(0, 200), 'equips', JSON.stringify([...eq]), 'around', JSON.stringify(keys.slice(880, 905).map((k) => [...k].join('+')))); break; }
            }
            const fs = await0; fs.writeFileSync(process.env.DUMP + '-' + asks.length + '.json', JSON.stringify({ hits: sh.ledger('playerHits'), passes: out.result.passes ?? r.passes ?? null, rows: rows.length, x: sh.state.x, y: sh.state.y, landings: sh.ledger('spinnerPressHits') ?? null, deaths: sh.playerDeaths.length }));
        }
        asks.push({ name, offset, budget: data.budget, ok: r.ok === true, kind: r.kind ?? null, work: r.work ?? null, ...(recorder ? { units: recorder.units - units } : {}),
            ticks: r.ok ? r.plan.solution.length : null, ms: Math.round(performance.now() - t0), ...(r.ok ? {} : { why: String(r.message).slice(0, 9000) }),
            answer: sha(r.ok ? JSON.stringify([r.plan.solution.map((k) => [...k]), [...(r.plan.equipsAt ?? [])]]) : String(r.message ?? '')) });
        return out;
    };
    const reArrivals = [];
    const solver = J.createRuntimeSolver({ getSession: () => view, getLevelSource: () => levelSource,
        solveService: rig.settledService((q) => (priming ? { result: { ok: true, plan: earlierPlan() } } : answer(q))),
        placementOf: (g) => g.at, reArrive: (why) => { reArrivals.push(why); return true; } });
    solver.enabled = true;
    const goal = { kind: 'location', level, name: 'the recorded goal', at: { x: 0, y: 0 } };
    const tick = () => { const o = solver.keysFor(run, goal, {}); if (o?.held) session.step(o.held); return o; };
    for (let i = 0; i < planKeys.length; i += 1) if (!tick()?.held) throw new Error(`the keys before the ask stopped at tick ${i}`);
    for (let i = 0; i < idle; i += 1) session.step(new Set());
    if (options.setUp && (run.level !== level || run.playerDeaths.length > 0)) throw new Error(`the player did not survive ${options.arrivalTicks} idle ticks in level ${level}`);
    priming = false;
    solver.clear();
    const faithful = options.setUp || options.strip || options.goal || !req.live?.digest ? null : J.runDigest(run) === req.live.digest;
    let o = null;
    for (let i = 0; i < 400; i += 1) {
        o = tick();
        if (options.firstAskOnly && asks.length) break;
        if (o?.solving && reArrivals.length === 0) continue;
        if (!o?.held || solver.planning) break;
    }
    const end = solver.planning ? 'solved' : reArrivals.length ? 're-arrival' : o?.declined ? 'declined' : o?.failed ? 'failed' : options.firstAskOnly ? 'stopped after the first ask' : 'other';
    if (asks.length === 0) throw new Error(`the page's solver never asked: ${JSON.stringify(o)?.slice(0, 300)}`);
    const { source, ...kept } = captureRequest({ ...req, staging, perTick, equips, solverGoal });
    const SB = await import(`${MODULE}/solverBot.js`); console.error('RELOOK ' + JSON.stringify(SB.STRIKE_RELOOK)); console.error('STOP ' + JSON.stringify(SB.STRIKE_UNSAFE_STOP)); console.error('CLOSE ' + JSON.stringify(SB.CLOSE_IN)); for (const a of asks) if (!a.ok) console.error('REFUSED ' + a.why); console.error('BAIT ' + JSON.stringify(SB.BAIT_ARMED)); console.error('AHEAD ' + JSON.stringify(SB.STUN_LOOKAHEAD));
    return { asks, end, header: { source: { file: options.requests.replace(process.env.HOME ?? '\0', '~'), id, i: options.i, rooms: own ? 'request' : 'delivered' },
        setUp: options.setUp ? { from: options.from, arrivalTicks: options.arrivalTicks } : null, strip: options.strip || null,
        faithful, level, entry: { x: staging.boot.x, y: staging.boot.y }, goal: solverGoal, ticksBefore: perTick.length, request: kept } };
}

async function main() {
    const options = { requests: arg('requests', ''), id: arg('id', '') || undefined, i: Number(arg('i', '0')), setUp: flag('set-up'), level: Number(arg('level', '') || NaN),
        from: arg('from', ''), arrivalTicks: Number(arg('arrival-ticks', '3')), goal: arg('goal', ''), strip: arg('strip', ''), rooms: arg('rooms', 'request'), firstAskOnly: flag('first-ask-only') };
    if (!options.requests) throw new Error('--requests=<jsonl> is needed (see --help)');
    if (options.setUp && (!Number.isInteger(options.level) || !options.from || !options.goal)) throw new Error('--set-up needs --level=, --from= and --goal=');
    if (!Number.isInteger(options.arrivalTicks) || options.arrivalTicks < 0) throw new Error('--arrival-ticks must be a whole number');
    if (!['request', 'delivered'].includes(options.rooms)) throw new Error('--rooms must be request or delivered');
    if (!options.setUp && (options.from || Number.isInteger(options.level))) throw new Error('--level= and --from= need --set-up');
    if (flag('check')) {
        const rest = process.argv.slice(2).filter((a) => a !== '--check' && a !== '--dry');
        const one = (extra) => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), ...rest, ...extra], { encoding: 'utf8', maxBuffer: 1e8 }).trim().split('\n').at(-1));
        const dry = one(['--dry']); const rec = one([]);
        const pick = (r) => JSON.stringify([r.end, r.asks.map(({ name, offset, budget, ok, kind, work, ticks, answer }) => [name, offset, budget, ok, kind, work, ticks, answer])]);
        const same = pick(dry) === pick(rec);
        console.log(JSON.stringify({ ...rec, check: same ? 'same answers with and without recording' : 'ANSWERS DIFFER', msWithout: dry.asks.map((a) => a.ms) }));
        process.exit(same ? 0 : 1);
    }
    let recorder = null; let hooks = null;
    if (!flag('dry')) {
        const R = await import('../../scripts/procgen/seedlingSolveRecorder.js');
        recorder = new R.SolveRecorder();
        hooks = R.installRecorderHooks(recorder);
    }
    const { asks, end, header } = await solve(options, recorder, hooks);
    const summary = { end, asks };
    if (recorder) {
        const goalAt = header.goal.exit ?? header.goal.placement;
        const name = `L${header.level}-${options.setUp ? `from-${options.from.replace(',', '_')}` : header.source.id}-to-${goalAt ? `${goalAt.x}_${goalAt.y}` : header.goal.kind}${options.strip ? `-no-${options.strip}` : ''}`;
        const out = arg('out', join(REPO, '.cache', 'solve-recordings', `${name}.jsonl.gz`));
        mkdirSync(dirname(out), { recursive: true });
        const git = (...a) => { try { return execFileSync('git', ['-C', REPO, ...a], { encoding: 'utf8' }).trim(); } catch { return null; } };
        const total = recorder.t();
        await recorder.save(out, { name, commit: git('rev-parse', 'HEAD'), recordedAt: new Date().toISOString(), ...header }, { end, asks, ms: Math.round(total) });
        Object.assign(summary, { out, recorderMs: Math.round(recorder.self), lines: recorder.counts });
    }
    console.log(JSON.stringify(summary));
}

if (isEntryPoint(import.meta.url)) await main();
