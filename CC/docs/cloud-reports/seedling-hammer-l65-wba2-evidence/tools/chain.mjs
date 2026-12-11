// Measurement only. 3-leg chain 37:8 -> L65->L68 (184,64) -> L68 Health, as the l65-l68-hit report's chain3.mjs.
// Env: the arm under test via SEEDLING_* (process env). PREFIX_ARM=off|same: solve 37:8 with the arm OFF (train row's
// prefix) or under the same env. Prints each leg + the fresh full replay.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const R = '/home/user/Archipelago-CC/';
const { restoreRequest } = await import(R + 'scripts/procgen/seedlingSolveRequestCodec.js');
const { levelSourceFromAtlas } = await import(R + 'frontend/modules/seedlingDemo/atlasSource.js');
const J = await import(R + 'frontend/modules/seedlingDemo/jsRuntimeSolver.js');
const W = await import(R + 'frontend/modules/seedlingDemo/walkBladeArm.js');
const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const file = R + 'frontend/modules/seedlingDemo/fixtures/whole-game-wasm-remeasure-10-evidence/S1.stop-requests-32-33-37.jsonl.gz';
const legsIn = gunzipSync(readFileSync(file)).toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
const cap = legsIn.find((l) => l.id === 37).requests.find((r) => r.i === 8).request;
const { passes = J.ANYTIME_PASSES, source, ...tape0 } = restoreRequest(cap);
const levelSource = levelSourceFromAtlas(source.records);
const solve = (req) => J.solveAnytime({ ...req, source, levelSource }, { passes });
function chainNext(prevTape, plan, solverGoal) {
  const off = prevTape.perTick.length;
  const perTick = [...prevTape.perTick, ...plan.solution];
  const equips = new Map([...(prevTape.equips ?? new Map())]);
  for (const [t, s] of plan.equipsAt ?? []) equips.set(t + off, s);
  const run = J.replayTape({ staging: prevTape.staging, perTick, levelSource, equips, scratchPersistence: prevTape.scratchPersistence === true });
  return { tape: { ...prevTape, perTick, equips, live: J.liveOf(run), solverGoal, budgetWork: 640, upgradeWindowWork: 85 }, run };
}
const row = (name, a, from, ms) => ({ name, ok: a.ok, ticks: a.ok ? a.plan.solution.length : null, work: a.work,
  answer: sha(a.ok ? JSON.stringify(a.plan.solution.map((k) => [...k])) : String(a.message ?? '')), from, ms,
  passes: a.passes.map((p) => `${p.pass}:${p.ok ? p.ticks + 't' : 'refused'}${p.modelHits ? '/' + p.modelHits.hits + 'h' : ''}${p.work != null ? '/w' + p.work : ''}${p.limit ? '/' + p.limit : ''}${p.cut ? '/cut:' + p.cut : ''}${p.tries != null ? '/tries' + p.tries : ''}`).join(' '),
  verbs: a.ok ? a.plan.verbs : null, budgetCut: J.budgetCut(a), msg: a.ok ? null : String(a.message).slice(0, Number(process.env.MSG ?? 300)), arm: W.WALK_BLADE_ARM_COUNTS.rows.slice(0, 4) });
const armOn = W.WALK_BLADE_ARM.enabled;
const prefixOff = process.env.PREFIX_ARM === 'off';
const out = [];
let tape = tape0;
let t0 = Date.now();
W.resetWalkBladeArmCounts();
let a = prefixOff ? W.withWalkBladeArm(false, () => solve(tape)) : solve(tape);
out.push(row('37:8 L63->L65', a, 't0', Date.now() - t0));
const goals = [{ kind: 'reach-exit', exit: { x: 184, y: 64 } }, { kind: 'collect-placement', placement: { x: 16, y: 16 } }];
for (const [i, g] of goals.entries()) {
  if (!a.ok) break;
  const { tape: t, run } = chainNext(tape, a.plan, g);
  const r0 = J.liveOf(run).row;
  tape = t; W.resetWalkBladeArmCounts(); t0 = Date.now(); a = solve(tape);
  out.push(row(i === 0 ? 'L65->L68 (184,64)' : 'L68 Health (16,16)', a, `L${r0.level} (${r0.x.toFixed(1)},${r0.y.toFixed(1)}) t${tape.perTick.length} primary=${run.state?.primary ?? '?'}`, Date.now() - t0));
  if (i === 0 && a.ok) {
    const off = tape.perTick.length;
    const eq = new Map([...tape.equips, ...[...a.plan.equipsAt].map(([tt, s]) => [tt + off, s])]);
    const rr = J.replayTape({ staging: tape.staging, perTick: [...tape.perTick, ...a.plan.solution], levelSource, equips: eq, scratchPersistence: tape.scratchPersistence === true });
    out.at(-1).legHits = rr.ledger('playerHits').filter((h) => h.t > off).map((h) => `${h.source}:${h.id}@t${h.t}`);
  }
}
let full = null;
if (a.ok) {
  const off = tape.perTick.length;
  const perTick = [...tape.perTick, ...a.plan.solution];
  const equips = new Map([...tape.equips, ...[...a.plan.equipsAt].map(([t, s]) => [t + off, s])]);
  const run = J.replayTape({ staging: tape.staging, perTick, levelSource, equips, scratchPersistence: true });
  full = { ticks: perTick.length, hits: run.ledger('playerHits').map((h) => `${h.source}:${h.id}@t${h.t}`), deaths: run.ledger('playerDeaths').length, end: J.liveOf(run).row,
    equips: [...equips].sort((x, y) => x[0] - y[0]) };
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ perTick: perTick.map((k) => [...k]), equips: full.equips }));
}
console.log('ARM', armOn, 'prefix', prefixOff ? 'off' : 'same', 'env', Object.keys(process.env).filter((k) => k.startsWith('SEEDLING_')).map((k) => k + '=' + process.env[k]).join(';'));
for (const l of out) console.log(JSON.stringify(l));
console.log('FULL', JSON.stringify(full && { ...full, equips: undefined }));
