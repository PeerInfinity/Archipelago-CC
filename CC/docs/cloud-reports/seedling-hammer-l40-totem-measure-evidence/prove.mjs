// Step-1 proofs. usage: node prove.mjs <treeRoot> <inputs.json>
import { readFileSync } from 'node:fs';
const [root, inputs] = process.argv.slice(2);
const S = await import(`${root}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const F = await import(`${root}/frontend/modules/seedlingDemo/fidelityL25ApItem.js`);
const { stagingDigest } = await import(`${root}/frontend/modules/seedlingDemo/jsRuntimeCore.js`);
const { solveRequestIdentity } = await import(`${root}/frontend/modules/flashPanel/seedlingCheckpointResume.js`);
const { canonicalDigestText, digestOfText } = await import(`${root}/frontend/modules/seedlingDemo/levelRun.js`);
const d = JSON.parse(readFileSync(inputs, 'utf8'));
const restore = (r) => ({ ...r, perTick: (r.perTick ?? []).map((h) => new Set(h)), equips: Array.isArray(r.equips) ? new Map(r.equips) : r.equips });
const levelSource = F.l25Sets(root).deliveredSource;
const rec = d.checkpointSet.entries[0].record;
const P = (k, ok, detail) => console.log(`${ok ? 'MATCH' : 'DIFF '} ${k}: ${detail}`);
// digests
for (const k of ['49', '50', '51', '52']) {
  const r = restore(d.asks[k].request);
  const id = digestOfText(canonicalDigestText(solveRequestIdentity(r)));
  console.log(`ask ${k}: identity ${id}${id === rec.firstRequestDigest ? ' == firstRequestDigest' : ''}; stagingDigest ${stagingDigest(r.staging)}${stagingDigest(r.staging) === rec.stagingDigest ? ' == record.stagingDigest' : ''}; seamTime ${d.asks[k].seamTime}; perTick ${r.perTick.length}`);
}
console.log(`record: firstRequestDigest ${rec.firstRequestDigest} stagingDigest ${rec.stagingDigest} clock ${d.checkpointSet.entries[0].info.clock}`);
// solves
const solved = {};
for (const k of ['49', '50', '51', '52']) {
  const { passes = S.ANYTIME_PASSES, ...tape } = restore(d.asks[k].request);
  const a = S.solveAnytime({ ...tape, levelSource }, { passes });
  solved[k] = a;
  const want = d.asks[k].result;
  const msg = a.ok ? null : String(a.message ?? '');
  const inConsole = msg ? d.console.findIndex((c) => c.includes(msg.slice(0, 600))) : null;
  P(`ask ${k} verdict`, a.ok === want.ok && (a.ok ? a.plan.solution.length === want.ticks : true),
    `ok=${a.ok} ticks=${a.ok ? a.plan.solution.length : '-'} work=${a.work} hits=${JSON.stringify(a.ok ? a.plan.modelHits : null)} (recorded ok=${want.ok} ticks=${want.ticks})`);
  if (msg) {
    const exact = d.console.findIndex((c) => c.includes(msg));
    console.log(`   message[0..600] in console line ${inConsole}; whole message in console line ${exact}; len ${msg.length}`);
    console.log(`   head: ${msg.slice(0, 220)}`);
  }
}
// replay ask 49's plan to ask 50's continuation point
const a49 = solved['49'];
const t50 = restore(d.asks['50'].request);
const t49 = restore(d.asks['49'].request);
const run = S.replayTape({ staging: t49.staging, perTick: [], levelSource, scratchPersistence: t49.scratchPersistence, equips: null, capabilities: t49.capabilities });
const n = t50.perTick.length;
let keyDiff = null;
const equipsAt = [];
for (let i = 0; i < n; i += 1) {
  const slot = a49.plan.equipsAt?.get(i);
  if (slot !== undefined) { run.equipNow(slot); equipsAt.push([i, slot]); }
  const held = a49.plan.solution[i];
  const a = [...held].sort().join('+'), b = [...t50.perTick[i]].sort().join('+');
  if (keyDiff === null && a !== b) keyDiff = { i, plan: a, perTick: b };
  run.advance(held);
}
P('ask 49 plan keys[0..n) vs ask 50 perTick', keyDiff === null, keyDiff ? JSON.stringify(keyDiff) : `${n} ticks identical`);
P('ask 49 plan equips vs ask 50 equips', JSON.stringify(equipsAt) === JSON.stringify([...t50.equips]), `${JSON.stringify(equipsAt)} vs ${JSON.stringify([...t50.equips])}`);
P('staging 49 == staging 50', stagingDigest(t49.staging) === stagingDigest(t50.staging), '');
const live = S.runDigest(run);
P('replay to t' + n + ' vs ask 50 live.digest', live === d.asks['50'].live.digest, live === d.asks['50'].live.digest ? 'identical' : `\n  got  ${live.slice(0, 400)}\n  want ${d.asks['50'].live.digest.slice(0, 400)}`);
const flag7 = run.persistence?.has?.('40:7') ?? null;
console.log('row at continuation', JSON.stringify({ level: run.level, x: run.state.x, y: run.state.y }), 'recorded', JSON.stringify(d.asks['50'].live.row));
// the request's own live field, too
P('ask 50 request.live.digest == ask 50 live.digest', t50.live.digest === d.asks['50'].live.digest, '');
// The page's own play: plan[0..cut) then the perTick tail it recorded (idle ticks after the flag).
{
  const tail = t50.perTick.slice(keyDiff?.i ?? n).map((h) => [...h].join('+') || '·');
  console.log(`perTick tail from ${keyDiff?.i}: ${JSON.stringify(tail)}; plan from there: ${JSON.stringify(a49.plan.solution.slice(keyDiff?.i, n + 10).map((h) => [...h].join('+') || '·'))}`);
  const r2 = S.replayTape({ staging: t50.staging, perTick: t50.perTick, levelSource, scratchPersistence: t50.scratchPersistence, equips: t50.equips, capabilities: t50.capabilities });
  const l2 = S.runDigest(r2);
  P('replayTape(ask 50 perTick) vs ask 50 live.digest', l2 === d.asks['50'].live.digest, l2 === d.asks['50'].live.digest ? 'identical (byte-for-byte runDigest)' : l2.slice(0, 300));
  // when did flag 7 clear on the plan?
  const r3 = S.replayTape({ staging: t49.staging, perTick: [], levelSource, scratchPersistence: t49.scratchPersistence, equips: null, capabilities: t49.capabilities });
  let flagAt = null;
  const has7 = (r) => JSON.stringify(r.persistence ? [...r.persistence] : r.scratch ?? '').includes('40:7') ;
  for (let i = 0; i < n; i += 1) {
    const slot = a49.plan.equipsAt?.get(i); if (slot !== undefined) r3.equipNow(slot);
    const before = JSON.stringify(r3.clearedTags?.() ?? null);
    r3.advance(t50.perTick[i]);
    if (flagAt === null && JSON.stringify([...(r3.earnedClears ?? [])]).match(/\b40:7\b|"level":40,"tag":7/)) flagAt = i + 1;
  }
  console.log('flag 7 (40:7) first in earnedClears after tick', flagAt, JSON.stringify([...(r3.earnedClears ?? [])]).slice(0,300), 'keys:', Object.keys(r3).filter((k) => /persist|clear|tag/i.test(k)).join(','));
}
