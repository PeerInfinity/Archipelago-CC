// the refused segment's keys (SolverRefusal.perTick) for one captured request, one pass, written as a keys file.
import { readFileSync, writeFileSync } from 'node:fs';
const R='/home/user/Archipelago-CC/';
const { restoreRequest } = await import(R+'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R+'frontend/modules/seedlingDemo/atlasSource.js');
const J = await import(R+'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const [file, id, i, out, pass='dashless'] = process.argv.slice(2);
const leg = readFileSync(file,'utf8').trim().split('\n').map(JSON.parse).find(l=>l.id===Number(id));
const { passes, source, budgetWork, upgradeWindowWork, ...tape } = restoreRequest(leg.requests.find(r=>r.i===Number(i)).request);
const levelSource = levelSourceFromAtlas(source.records);
const p = passes.find((x) => x.pass === pass);
try { J.solveFromTape({ ...tape, source, levelSource, dashMode: p.dashMode, adds: p.adds ?? null }); console.log('solved — no prefix'); }
catch (e) {
  console.log('refused at', e.perTick?.length, String(e.message).slice(0, 200));
  writeFileSync(out, JSON.stringify({ keys: [...tape.perTick, ...e.perTick].map((s) => [...s]), equips: [] }));
  const run = J.replayTape({ staging: tape.staging, perTick: [...tape.perTick, ...e.perTick], levelSource, scratchPersistence: true });
  console.log('model hits', JSON.stringify((run.ledger('playerHits') ?? []).map((h) => `${h.source}:${h.id}@${h.t} kb(${h.knockback?.dx?.toFixed(2)},${h.knockback?.dy?.toFixed(2)})`)), 'end', JSON.stringify(J.liveOf(run).row));
}
