// Arrival-moment scan. usage: node scan.mjs <treeRoot> <inputs.json> <scan A|B|C> <kFrom> <kTo> [contIdle=5]
//  A: arrival chain — ask 49's request with perTick = k idle ticks; its plan played to flag 40:7, then `contIdle`
//     idle ticks, then ask 50's request form (640, ANYTIME_PASSES; a deadline refusal -> the held retry 2560 + passes).
//  B: re-arrival — ask 51's request with perTick = k idle ticks (640); a deadline refusal -> ask 52's form (2560 + passes).
//  C: continuation — ask 50's request with perTick = ask 49 (k=0) plan[0..1434) + k idle ticks.
// The arm is the process env (SEEDLING_WALK_BLADE_ARM[_VERB_HOLD]). One JSON line per cell on stdout.
import { readFileSync } from 'node:fs';
const [root, inputs, scan, kFrom, kTo, contIdleArg] = process.argv.slice(2);
const contIdle = contIdleArg === undefined ? 5 : Number(contIdleArg);
const S = await import(`${root}/frontend/modules/seedlingDemo/jsRuntimeSolver.js`);
const F = await import(`${root}/frontend/modules/seedlingDemo/fidelityL25ApItem.js`);
const W = await import(`${root}/frontend/modules/seedlingDemo/walkBladeArm.js`);
const d = JSON.parse(readFileSync(inputs, 'utf8'));
const levelSource = F.l25Sets(root).deliveredSource;
const restore = (r) => ({ ...r, perTick: (r.perTick ?? []).map((h) => new Set(h)), equips: Array.isArray(r.equips) ? new Map(r.equips) : r.equips });
const idle = (k) => Array.from({ length: k }, () => new Set());
const arm = W.WALK_BLADE_ARM.enabled ? 'WBA-on' : 'WBA-off';
const HELD = d.asks['52'].request.passes;

function kindOf(a) {
  if (a.ok) return 'solved';
  const m = String(a.message ?? '');
  if (m.includes('anytime deadline')) return 'deadline';
  if (m.includes('HAMMER_PHASE_RUNG')) return 'press-corner(HAMMER_PHASE_RUNG)';
  if (m.includes('MOVING_WAIT') || m.includes("BombPusher")) return 'hold-in-bomb-reach(MOVING_WAIT)';
  if (m.includes('7x7 rect') || m.includes('nowhere')) return 'press-no-cell';
  return 'other';
}
function solve(tape) {
  const { passes = S.ANYTIME_PASSES, ...t } = tape;
  const a = S.solveAnytime({ ...t, levelSource }, { passes });
  return a;
}
// the page's ask then, on a deadline refusal, its held retry (2560 + the passes)
// the page's `live` for the moved moment: its run after exactly `perTick` (the page's own run IS this replay)
function withLive(tape) {
  const run = S.replayTape({ staging: tape.staging, perTick: tape.perTick, levelSource, scratchPersistence: tape.scratchPersistence,
    equips: tape.equips ?? null, capabilities: tape.capabilities });
  return { ...tape, live: S.liveOf(run) };
}
function ask(tape0) {
  const tape = withLive(tape0);
  const first = solve(tape);
  if (first.ok || kindOf(first) !== 'deadline') return { a: first, retried: false, work: [first.work] };
  const second = solve({ ...tape, budgetWork: 2560, passes: HELD });
  return { a: second, retried: true, work: [first.work, second.work] };
}
const summary = (a) => ({ ok: a.ok, kind: kindOf(a), ticks: a.ok ? a.plan.solution.length : null,
  hits: a.ok ? (a.plan.modelHits?.hits ?? null) : null, deaths: a.ok ? (a.plan.modelHits?.deaths ?? null) : null,
  msg: a.ok ? null : String(a.message ?? '').replace(/^solverBot\(js-runtime-L40-location\) /, '').slice(0, 260) });
// play a plan from a run; stop when 40:7 is earned. Returns the number of plan ticks played, or null.
function playToFlag(staging, perTick, plan, tape) {
  const run = S.replayTape({ staging, perTick, levelSource, scratchPersistence: tape.scratchPersistence, equips: null, capabilities: tape.capabilities });
  const played = []; const equips = new Map();
  for (let i = 0; i < plan.solution.length; i += 1) {
    const slot = plan.equipsAt?.get(i);
    if (slot !== undefined) { run.equipNow(slot); equips.set(perTick.length + i, slot); }
    run.advance(plan.solution[i]); played.push(plan.solution[i]);
    if ([...(run.earnedClears ?? [])].some((c) => c.level === 40 && c.tag === 7)) return { played, equips, at: i + 1, row: { x: run.state.x, y: run.state.y, hits: run.playerHits.length } };
  }
  return { played, equips, at: null, row: { x: run.state.x, y: run.state.y, hits: run.playerHits.length } };
}

const r49 = restore(d.asks['49'].request), r50 = restore(d.asks['50'].request), r51 = restore(d.asks['51'].request);
for (let k = Number(kFrom); k <= Number(kTo); k += 1) {
  const t0 = Date.now();
  let cell = { scan, arm, k };
  try {
    if (scan === 'A') {
      const first = ask({ ...r49, perTick: idle(k) });
      cell.arrival = { ...summary(first.a), work: first.work, retried: first.retried };
      if (first.a.ok) {
        const p = playToFlag(r49.staging, idle(k), first.a.plan, r49);
        cell.flag7At = p.at; cell.atFlag = p.row;
        if (p.at !== null) {
          const perTick = [...idle(k), ...p.played, ...idle(contIdle)];
          const cont = ask({ ...r50, perTick, equips: p.equips.size ? p.equips : null });
          cell.cont = { ...summary(cont.a), work: cont.work, retried: cont.retried, contIdle };
        }
      }
    } else if (scan === 'B') {
      const one = ask({ ...r51, perTick: idle(k) });
      cell.rearrival = { ...summary(one.a), work: one.work, retried: one.retried };
    } else if (scan === 'C') {
      // the RECORDED play (ask 50's perTick to the flag, proven in step 1), then k idle ticks
      const cut = r50.perTick.length - 5;
      const perTick = [...r50.perTick.slice(0, cut), ...idle(k)];
      const cont = ask({ ...r50, perTick });
      cell.cont = { ...summary(cont.a), work: cont.work, retried: cont.retried, flag7At: cut };
    }
  } catch (e) { cell.error = String(e?.stack ?? e).slice(0, 400); }
  cell.ms = Date.now() - t0;
  console.log(JSON.stringify(cell));
}
