// MEASUREMENT-ONLY (remeasure-14): replay ONE captured request and print the plan as run-length key runs, with the player position at each run start and the room each run ends in. node plan-keys.mjs <jsonl> <id> <i>
// the switches' own counters afterwards (BOS, GSW, PM, PKH, SPL, KTA from re-measure-9, plus PKSW, PKRB, DSS, LHM), and,
// for a plan, its ticks and hits: the plan's keys replayed on a FRESH run after the request's own prefix
// (hammerPkswHitsRows.js's freshReplay). The answer hash = the page's when the keys are the page's, so the hits are the page plan's.
// Run with the same SEEDLING_* env as the page's worker.
// node replay-counts.mjs <requests.jsonl[.gz]> <id> <i> [budgetWork override]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const [file, id, i, budget] = process.argv.slice(2);
const ROOT = '/home/user/Archipelago-CC';
const raw = file.endsWith('.gz') ? gunzipSync(readFileSync(file)).toString() : readFileSync(file, 'utf8');
const row = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((r) => String(r.id) === id);
const req = row.requests[Number(i)];
if (budget) req.request.budgetWork = Number(budget);
const sb = await import(`${ROOT}/frontend/modules/seedlingDemo/solverBot.js`);
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const JS = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const { solveAnytime, ANYTIME_PASSES, replayTape } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const HPR = await import(`${ROOT}/frontend/modules/seedlingDemo/hitPlanRetry.js`);
const { CONTACT_FIDELITY: CF } = await import(`${ROOT}/frontend/modules/seedlingDemo/contactFidelity.js`);
const WBA = await import(`${ROOT}/frontend/modules/seedlingDemo/walkBladeArm.js`);
const SPGW = await import(`${ROOT}/frontend/modules/seedlingDemo/spearPressGateWait.js`);
const PGF = await import(`${ROOT}/frontend/modules/seedlingDemo/pressGlideFollow.js`);
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const e = (n) => process.env[`SEEDLING_${n}`] ?? '-';
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req.request);
const levelSource = levelSourceFromAtlas(source.records);
const answer = solveAnytime({ ...tape, source, levelSource }, { passes });
const text = answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : String(answer.message ?? '');
console.log(`PLAN ${id}:${i} ok=${answer.ok} work=${answer.work} answer=${sha(text)} passes=${JSON.stringify((answer.passes ?? answer.plan?.passes ?? []).map?.((p) => [p.pass, p.ok]) ?? null)}`);
if (!answer.ok) console.log(`  MESSAGE ${text}`);
if (answer.ok) {
    const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null, scratchPersistence: tape.scratchPersistence === true });
    const pos = () => { let p = null; try { p = run.progress?.('player') ?? run.progress?.('position') ?? null; } catch { p = null; } p = p?.state ?? p; return p ? `(${Number(p.x).toFixed(1)},${Number(p.y).toFixed(1)})` : '?'; };
    const lvl = () => run.level ?? run.state?.level ?? run.levelNumber ?? '?';
    const dashes = []; let cur = null; let n = 0; let start = 0; let at = pos();
    const flush = (t) => { if (cur !== null) console.log(`  t${start}-${t - 1} x${n} [${cur}] from ${at} L${lvl()}`); };
    for (const [k, held] of answer.plan.solution.entries()) {
        const key = [...held].sort().join('+') || '-';
        if (key !== cur) { flush(k); cur = key; n = 0; start = k; at = pos(); }
        n += 1;
        const slot = answer.plan.equipsAt?.get(k);
        if (slot !== undefined) { console.log(`  t${k} equip slot ${slot}`); run.equipNow(slot); }
        const before = run.progress?.('slashInfo')?.state?.slashDashed === true;
        run.advance(held);
        if (!before && run.progress?.('slashInfo')?.state?.slashDashed === true) dashes.push(k);
    }
    flush(answer.plan.solution.length);
    console.log(`  end ${pos()} L${lvl()} hits=${run.playerHits.length} dashPresses=${JSON.stringify(dashes)}`);
}
