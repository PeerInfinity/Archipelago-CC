// MEASUREMENT-ONLY: solve one committed fixture request as the page does, OFF or ON (APITEM_START_WAIT), print one json row.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const ROOT = '/home/user/Archipelago-CC';
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, replayTape, ANYTIME_PASSES } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { atlasLevelSource } = await import(`${ROOT}/frontend/modules/seedlingDemo/levelSource.js`);
const sb = await import(`${ROOT}/frontend/modules/seedlingDemo/solverBot.js`);
const [f, li, ri, mode] = process.argv.slice(2);
const buf = readFileSync(`${ROOT}/${f}`);
const txt = f.endsWith('.gz') ? gunzipSync(buf).toString() : buf.toString();
const raw = JSON.parse(f.includes('.jsonl') ? txt.split('\n').filter(Boolean)[Number(li)] : txt);
const body = raw.requests ? raw.requests[Number(ri)].request : (raw.request ?? raw);
const req = restoreRequest(body);
const { passes = ANYTIME_PASSES, source, ...tape } = req;
let levelSource = source ? levelSourceFromAtlas(source.records) : atlasLevelSource();
if (raw.levels) { const base = levelSource; const own = new Map(raw.levels.map(([l, r]) => [l, restoreRequest(r)])); levelSource = (l) => own.get(l) ?? base(l); }
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const t0 = Date.now();
const a = sb.withApitemStartWait(mode === 'on', () => solveAnytime({ ...tape, ...(source ? { source } : {}), levelSource }, { passes }));
const text = a.ok ? JSON.stringify(a.plan.solution.map((k) => [...k])) : String(a.message ?? '');
let fresh = null;
if (a.ok) {
    const run = replayTape({ staging: tape.staging, perTick: tape.perTick ?? [], levelSource, scratchPersistence: tape.scratchPersistence ?? false,
        equips: tape.equips ?? null, capabilities: tape.capabilities ?? null });
    const h0 = run.playerHits.length, d0 = run.playerDeaths.length;
    const base = (tape.perTick ?? []).length;
    for (const [i, held] of a.plan.solution.entries()) { const slot = a.plan.equipsAt?.get(i); if (slot !== undefined) run.equipNow(slot); run.advance(held); }
    fresh = { hits: run.playerHits.length - h0, deaths: run.playerDeaths.length - d0 };
}
const c = sb.APITEM_START_WAIT_COUNTS;
console.log(JSON.stringify({ f, li: Number(li), ri: Number(ri), name: body.name, mode, ok: a.ok, work: a.work, answer: sha(text),
    ticks: a.ok ? a.plan.solution.length : null, modelHits: a.ok ? a.plan.modelHits ?? null : null, fresh,
    passes: (a.passes ?? []).map(({ ms, ...p }) => `${p.pass}:${p.ok ? 'ok' : p.kind}:${p.work}${p.deadline ? ':' + p.deadline : ''}`).join(' '),
    asw: { asked: c.asked, deferred: c.deferred, tries: c.tries.map((t) => `${t.wait}:${t.ok ? 'ok' : 'no'}`), fallbacks: c.fallbacks },
    msg: a.ok ? null : text.slice(0, 160), ms: Date.now() - t0 }));
