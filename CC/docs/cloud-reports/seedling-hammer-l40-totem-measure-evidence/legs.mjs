// Leg-shaped asks for the seed-1 divergence-sweep L40 legs in the totem's rooms (r0c53 / r4c4), in node.
// ⚠ NOT the sweep's own staging: the capture's L40 staging (ask 51: inventory, persistence, seam) with the boot moved to
// the leg's arrival, the leg's stagedEvents added to persistence, and the leg's goal in the controller's spelling (as
// asks 49/51 spell theirs). perTick = k idle ticks; the page's protocol (640, then the 2560 held retry on a deadline).
// usage: node legs.mjs <root> <inputs.json> <legs.jsonl> <legIndex 0..3> <kFrom> <kTo>
import { readFileSync } from 'node:fs';
const [root, inputs, legsPath, which, kFrom, kTo] = process.argv.slice(2);
const S = await import(`${root}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const F = await import(`${root}/frontend/modules/seedlingDemo/fidelityL25ApItem.js`);
const d = JSON.parse(readFileSync(inputs, 'utf8'));
const levelSource = F.l25Sets(root).deliveredSource;
const KEYS = [
  'level_40__r0c53 <- in_L41_0_160 -> location:L40 flag 7: wandlock@208,128 cleared',
  'level_40__r0c53 <- in_L42_240_336 -> location:L40 flag 7: wandlock@208,128 cleared',
  'level_40__r4c4 <- in_L41_0_160 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144',
  'level_40__r4c4 <- in_L42_240_336 ~> level_40__r0c53 -> location:Level 040 - Totem Part 64,144',
];
const legs = readFileSync(legsPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const leg = legs.find((l) => l.key === KEYS[Number(which)]);
if (!leg) throw new Error(`no leg ${KEYS[Number(which)]}`);
const base = d.asks['51'].request;
const persistence = [...base.staging.persistence, ...(leg.stagedEvents ?? []).map(({ level, tag }) => ({ level, tag }))];
const staging = { ...base.staging, boot: { level: 40, x: leg.arrive.x, y: leg.arrive.y }, persistence };
const solverGoal = leg.goal.name.startsWith('L40 flag 7')
  ? d.asks['49'].request.solverGoal : d.asks['51'].request.solverGoal;
const HELD = d.asks['52'].request.passes;
const kindOf = (a) => a.ok ? 'solved' : /anytime deadline/.test(a.message) ? 'deadline' : /HAMMER_PHASE_RUNG/.test(a.message) ? 'corner'
  : /MOVING_WAIT|BombPusher/.test(a.message) ? 'bomb-hold' : /7x7 rect|nowhere/.test(a.message) ? 'no-cell' : /EXHAUSTED/.test(a.message) ? 'ladder-exhausted' : 'other';
function solveOne(tape) { const { passes = S.ANYTIME_PASSES, ...t } = tape; return S.solveAnytime({ ...t, levelSource }, { passes }); }
for (let k = Number(kFrom); k <= Number(kTo); k += 1) {
  const t0 = Date.now();
  const perTick = Array.from({ length: k }, () => new Set());
  const run = S.replayTape({ staging, perTick, levelSource, scratchPersistence: true, equips: null, capabilities: base.capabilities });
  const tape = { ...base, staging, perTick, equips: null, solverGoal, live: S.liveOf(run), budgetWork: 640 };
  delete tape.passes;
  let a = solveOne(tape); const work = [a.work];
  if (!a.ok && kindOf(a) === 'deadline') { a = solveOne({ ...tape, budgetWork: 2560, passes: HELD }); work.push(a.work); }
  console.log(JSON.stringify({ key: leg.key, k, ok: a.ok, kind: kindOf(a), ticks: a.ok ? a.plan.solution.length : null,
    hits: a.ok ? (a.plan.modelHits?.hits ?? null) : null, work, msg: a.ok ? null : String(a.message).slice(0, 240), ms: Date.now() - t0 }));
}
