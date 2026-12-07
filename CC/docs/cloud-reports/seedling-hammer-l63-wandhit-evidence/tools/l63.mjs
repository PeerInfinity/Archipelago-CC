import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const D = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { withContactFidelity } = await import(D + 'contactFidelity.js');
const { withSpearPressGateWait } = await import(D + 'spearPressGateWait.js');
const { atlasLevelSource } = await import(D + 'levelSource.js');
const { parseTape } = await import(D + 'tapeFormat.js');
const { solveStaging, stagingFromTape } = await import(D + 'tapeRunner.js');
const { liveOf, replayTape, solveFromTape } = await import(D + 'jsRuntimeSolver.js');
const levelSource = atlasLevelSource();
const keys = { wandShotTrapBodies: true, wandShotEnemyBodies: true, ...(process.env.KEY === '0' ? {} : { wandShotChaserHit: true }) };
const fixture = () => {
  const tape = parseTape(JSON.parse(readFileSync(join(D, 'fixtures', 'tapes', 'r8-solve-11.json'), 'utf8')));
  const staging = solveStaging(stagingFromTape(tape));
  staging.boot = { level: 63, x: 144, y: 104 };
  staging.persistence = (staging.persistence ?? []).filter((r) => r.at === undefined);
  staging.seam = { ...staging.seam, items: { ...(staging.seam?.items ?? {}), hasSpear: true, hasWand: true } };
  return staging;
};
const perTick = [new Set(['primary'])];
const equips = new Map([[0, 1]]);
const out = withContactFidelity(keys, () => withSpearPressGateWait(true, () => {
  const staging = fixture();
  const run = replayTape({ staging, perTick, levelSource, equips, scratchPersistence: true });
  try {
    const r = solveFromTape({ staging, perTick, live: liveOf(run), levelSource, scratchPersistence: true, equips,
      solverGoal: { kind: 'reach-exit', exit: { x: 0, y: 96 } } });
    return r;
  } catch (e) { return { error: String(e.message) }; }
}));
globalThis.OUT = out;
if (out.error) console.log('ERR', out.error.slice(0, 600));
else { console.log(Object.keys(out).join(","), JSON.stringify(out.modelHits), out.verbs); }
export default out;
if (!out.error) { const s = out; for (const k of Object.keys(s)) { const v = s[k]; console.log(k, Array.isArray(v) ? `array(${v.length})` : typeof v === 'object' && v ? Object.keys(v).slice(0,12).join('|') : String(v).slice(0,100)); } }
if (!out.error) {
  const pr = []; out.solution.forEach((s, i) => { const a = [...(s instanceof Set ? s : new Set(s.keys ?? s))]; if (a.includes('primary')) pr.push(i + ':' + a.join('+')); });
  console.log('primary ticks', pr.join(' '));
  console.log('equipsAt', JSON.stringify([...out.equipsAt]), 'len', out.solution.length);
  console.log('sol0', JSON.stringify([...(out.solution[0]||[])]), typeof out.solution[0]);
}
if (!out.error && process.env.REPLAY) {
  const { STRIKE_SLOT_COUNTS } = await import(D + 'strikeSlot.js');
  const { WALK_BLADE_ARM_COUNTS } = await import(D + 'walkBladeArm.js');
  console.log('SS', JSON.stringify(STRIKE_SLOT_COUNTS), 'WBA', JSON.stringify(WALK_BLADE_ARM_COUNTS));
  withContactFidelity(keys, () => {
    const staging = fixture();
    const all = [...perTick, ...out.solution];
    for (const t of [7,43,51,115,129,130,131,138,149,160,165,168]) {
      const run = replayTape({ staging, perTick: all.slice(0, t), levelSource, equips: new Map([...equips, ...out.equipsAt]), scratchPersistence: true });
      const p = run.state;
      console.log('t', t, 'wpn', run.progress('primaryWeapon'), 'pos', p.x?.toFixed?.(1), p.y?.toFixed?.(1), 'next', [...(all[t]||[])].join('+'));
    }
  });
}
if (!out.error) {
  const e = out.expected; console.log('rowkeys', Object.keys(e[0]).join(','));
  let prev = e[0]; for (let i = 1; i < e.length; i++) { const r = e[i]; for (const k of ['hits','health','deaths','hp']) if (k in r && JSON.stringify(r[k]) !== JSON.stringify(prev[k])) console.log('row', i, k, JSON.stringify(prev[k]), '->', JSON.stringify(r[k]), 'pos', r.x?.toFixed?.(1), r.y?.toFixed?.(1)); prev = r; }
}
if (!out.error) {
  withContactFidelity(keys, () => {
    const staging = fixture();
    const all = [...perTick, ...out.solution];
    const run = replayTape({ staging, perTick: all, levelSource, equips: new Map([...equips, ...out.equipsAt]), scratchPersistence: true });
    console.log('HITS', JSON.stringify(run.ledger('playerHits')).slice(0, 800));
    console.log('WCH', JSON.stringify(run.wandChaserHits.map(h => ({t: h.t ?? h.tick, id: h.id ?? h.body, shot: h.shot, ...h}))).slice(0, 1500));
  });
}
if (!out.error) {
  withContactFidelity(keys, () => {
    const staging = fixture();
    const all = [...perTick, ...out.solution];
    const run = replayTape({ staging, perTick: all.slice(0, 1), levelSource, equips: new Map([...equips, ...out.equipsAt]), scratchPersistence: true });
    const em = new Map([...equips, ...out.equipsAt]);
    // step tick by tick
    const rows = [];
    for (let t = 1; t < Math.min(all.length, 215); t++) {
      if (em.has(t) && run.equip) {} // replayTape handles equips only at replay; fall back to full replays below
    }
    const pr = run.ledger('presses'); 
  });
  // per-tick jellyfish watch via replays (cheap enough on a window)
  withContactFidelity(keys, () => {
    const staging = fixture(); const all = [...perTick, ...out.solution];
    const run = replayTape({ staging, perTick: all, levelSource, equips: new Map([...equips, ...out.equipsAt]), scratchPersistence: true });
    console.log('PRESSES', JSON.stringify(run.ledger('presses').filter(p => (p.t ?? p.tick) >= 100 && (p.t ?? p.tick) <= 175)).slice(0, 1500));
    const sb = run.entities('strikeBodies') ?? []; console.log('SB0', JSON.stringify(sb[0])?.slice(0,300));
  });
}
if (!out.error && process.env.WATCH) {
  const [a, b] = process.env.WATCH.split('-').map(Number);
  withContactFidelity(keys, () => {
    const staging = fixture(); const all = [...perTick, ...out.solution];
    for (let t = a; t <= b; t++) {
      const run = replayTape({ staging, perTick: all.slice(0, t), levelSource, equips: new Map([...equips, ...out.equipsAt]), scratchPersistence: true });
      const j = (run.entities('chasers') ?? []).filter(c => /jellyfish@160,64/.test(c.id));
      const s = run.state;
      console.log('W', t, 'p', s.x.toFixed(1), s.y.toFixed(1), 'wpn', run.progress('primaryWeapon'), 'keys', [...(all[t] ?? [])].join('+'), j.map(c => `${c.id} (${(c.x ?? c.rect?.x)?.toFixed?.(1)},${(c.y ?? c.rect?.y)?.toFixed?.(1)}) ht=${c.hitsTimer ?? c.hits_timer} h=${c.hits}`).join(' '));
    }
    const r = replayTape({ staging, perTick: all.slice(0, a), levelSource, equips: new Map([...equips, ...out.equipsAt]), scratchPersistence: true });
    console.log('CH', JSON.stringify((r.entities('chasers')??[]).find(c => /jellyfish@160,64/.test(c.id))));
  });
}
if (!out.error && process.env.CF) {
  withContactFidelity(keys, () => {
    const staging = fixture(); const all = [...perTick, ...out.solution];
    for (const drop of process.env.CF.split(',').map(Number)) {
      const alt = all.map((s, i) => (i === drop ? new Set([...s].filter((k) => k !== 'primary')) : s));
      const run = replayTape({ staging, perTick: alt.slice(0, 200), levelSource, equips: new Map([...equips, ...out.equipsAt]), scratchPersistence: true });
      console.log('CF drop', drop, 'hits', JSON.stringify(run.ledger('playerHits').map(h => [h.t, h.id])), 'wch', JSON.stringify(run.wandChaserHits.map(h => [h.t, h.id])));
    }
  });
}
