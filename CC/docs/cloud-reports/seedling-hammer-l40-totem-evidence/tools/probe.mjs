// scratch probe (not committed): solve one captured request with transplanted staging fields / another budget.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = '/home/user/Archipelago-CC';
const { restoreRequest } = await import(ROOT + '/scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(ROOT + '/frontend/modules/seedlingDemo/atlasSource.js');
const { solveAnytime, ANYTIME_PASSES, replayTape, runDigest } = await import(ROOT + '/frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const sb = await import(ROOT + '/frontend/modules/seedlingDemo/solverBot.js');
const { withSolveProgress } = await import(ROOT + '/frontend/modules/seedlingDemo/solveProgress.js');
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return [m[1], m[2] ?? '1']; }));
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
function load(spec) {
    const [f, id, i] = spec.split(':');
    if (f.endsWith('.request.json')) return JSON.parse(readFileSync(f, 'utf8')).request;
    for (const l of readFileSync(f, 'utf8').split('\n')) { if (!l) continue; const d = JSON.parse(l);
        if (String(d.id) === id) return d.requests.find((r) => String(r.i) === i).request; }
    throw new Error('nf ' + spec);
}
const cap = load(args.req);
const srcCap = args.src ? load(args.src) : cap;
if (args.from) {
    const other = load(args.from);
    for (const f of (args.fields ?? '').split(',').filter(Boolean)) {
        const path = f.split('.'); let a = cap, b = other;
        for (const p of path.slice(0, -1)) { a = a[p]; b = b[p]; }
        a[path.at(-1)] = JSON.parse(JSON.stringify(b[path.at(-1)]));
    }
}
if (args.idle) cap.perTick = [...Array(Number(args.idle)).fill(null).map(() => ({ __set: [] })), ...(cap.perTick ?? [])];
if (args.time) cap.staging.seam.time = Number(args.time);
if (args.seed) cap.staging.rng.seed = Number(args.seed);
const req = restoreRequest(cap);
let { passes = ANYTIME_PASSES, source, ...tape } = req;
source = source ?? restoreRequest(srcCap).source;
if (args.budget !== undefined) tape.budgetWork = Number(args.budget);
if (args.window !== undefined) tape.upgradeWindowWork = Number(args.window);
if (args.passes) passes = ANYTIME_PASSES.filter((p) => args.passes.split(',').includes(p.pass));
const levelSource = levelSourceFromAtlas(source.records);
if (args.idle) {
    const sh = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, scratchPersistence: tape.scratchPersistence ?? false,
        equips: tape.equips ?? null, capabilities: tape.capabilities ?? null });
    tape.live = { ...tape.live, digest: runDigest(sh) };
    console.log('IDLE', args.idle, 'hits', JSON.stringify((sh.playerHits ?? []).map((h) => `t${h.t} ${h.source}:${h.id}`)), 'deaths', (sh.playerDeaths ?? []).length, 'at', sh.level, sh.state?.x, sh.state?.y);
}
const sites = {}; let points = 0;
const t0 = Date.now();
const stacks = {};
const answer = withSolveProgress((site) => { sites[site] = (sites[site] ?? 0) + 1; points += 1;
    if (args.stacks && site === args.stacks) { const st = new Error().stack.split('\n').slice(2, 2 + Number(args.depth ?? 14))
        .map((l) => (/at (\S+)/.exec(l)?.[1] ?? '?') + ':' + (/:(\d+):\d+\)?$/.exec(l)?.[1] ?? '')).filter((x) => !/^(withSolveProgress|progress|fineDeadline|Object\.)/.test(x)).join(' < ');
        stacks[st] = (stacks[st] ?? 0) + 1; } },
    () => (args.disable ? sb.withStrategyDisable(args.disable.split(','), () => solveAnytime({ ...tape, source, levelSource }, { passes }))
        : solveAnytime({ ...tape, source, levelSource }, { passes })));
const text = answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : String(answer.message ?? '');
console.log(JSON.stringify({ tag: args.tag ?? null, budget: tape.budgetWork, ok: answer.ok, work: answer.work, answer: sha(text),
    ticks: answer.ok ? answer.plan.solution.length : null, modelHits: answer.ok ? answer.plan.modelHits ?? null : null,
    passes: (answer.passes ?? []).map(({ ms, ...r }) => r), ms: Date.now() - t0, points }));
console.log('SITES', JSON.stringify(sites));
console.log('ASW', JSON.stringify(sb.APITEM_START_WAIT_COUNTS));
for (const [k, v] of Object.entries(stacks).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log('STACK', v, k);
if (!answer.ok) console.log('MSG', text.slice(0, args.msglen ? Number(args.msglen) : 1500));
