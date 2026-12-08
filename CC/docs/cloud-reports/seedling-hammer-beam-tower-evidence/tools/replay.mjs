// MEASURE-ONLY: replay one captured request in node; print the answer, the plan's ticks/hits on a fresh run, and AXE_HUB_HUG counts.
// node replay.mjs <requests.jsonl[.gz]> <i> [budgetWork]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const [file, i, budget] = process.argv.slice(2);
const ROOT = process.env.ROOT ?? '/home/user/Archipelago-CC';
const raw = file.endsWith('.gz') ? gunzipSync(readFileSync(file)).toString() : readFileSync(file, 'utf8');
const row = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l))[0];
const req = row.requests[Number(i)];
if (budget) req.request.budgetWork = Number(budget);
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { solveAnytime, ANYTIME_PASSES, replayTape } = await import(`${ROOT}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const HUG = await import(`${ROOT}/frontend/modules/seedlingDemo/axeHubHug.js`);
const EXT = process.env.EXT ? await import(`${ROOT}/frontend/modules/seedlingDemo/${process.env.EXT}`) : null;
const { restoreRequest } = await import(`${ROOT}/scripts/procgen/seedlingSolveRequestCodec.js`);
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const { passes = ANYTIME_PASSES, source, ...tape } = restoreRequest(req.request);
const levelSource = levelSourceFromAtlas(source.records);
const t0 = Date.now();
const answer = solveAnytime({ ...tape, source, levelSource }, { passes });
const text = answer.ok ? JSON.stringify(answer.plan.solution.map((k) => [...k])) : String(answer.message ?? '');
let play = '';
if (answer.ok) {
    const run = replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, equips: tape.equips ?? null,
        scratchPersistence: tape.scratchPersistence === true });
    const h0 = run.playerHits.length; const d0 = run.playerDeaths.length;
    for (const [k, held] of answer.plan.solution.entries()) {
        const slot = answer.plan.equipsAt?.get(k);
        if (slot !== undefined) run.equipNow(slot);
        run.advance(held);
    }
    const hits = run.playerHits.slice(h0).map((h) => `t${h.t} ${h.source}:${h.id}`);
    play = ` ticks=${answer.plan.solution.length} hits=${hits.length} deaths=${run.playerDeaths.length - d0} level=${run.state?.level ?? run.level} at=(${run.state?.x?.toFixed?.(1)},${run.state?.y?.toFixed?.(1)}) ${JSON.stringify(hits)}`;
}
if (answer.ok && process.env.DUMP) (await import('node:fs')).writeFileSync(process.env.DUMP, JSON.stringify(answer.plan.solution.map((k) => [...k])));
console.log(`REPLAY ${i}${budget ? ' budget=' + budget : ''} ok=${answer.ok} kind=${answer.kind ?? null} work=${answer.work} answer=${sha(text)} ms=${Date.now() - t0}${play}`);
console.log(`  live ok=${req.result?.ok} kind=${req.result?.kind} work=${req.result?.work} answer=${req.result?.answer ?? '-'}`);
console.log(`  passes=${JSON.stringify(answer.passes ?? null)?.slice(0, 400)}`);
if (!answer.ok) console.log(`  message=${process.env.FULLMSG ? text : text.slice(0, 900)}`);
console.log(`  AXE_HUB_HUG enabled=${HUG.AXE_HUB_HUG.enabled} counts=${JSON.stringify(HUG.AXE_HUB_HUG_COUNTS).slice(0, 1500)}`);
if (EXT && process.env.EXTCOUNTS) console.log(`  ${process.env.EXTCOUNTS}=${JSON.stringify(EXT[process.env.EXTCOUNTS]).slice(0, 2500)}`);
