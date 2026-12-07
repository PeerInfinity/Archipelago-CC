// census: the 78 wand-on-chaser legs, route inventory, the wand SELECTED; model key ON; switch OFF vs ON. One leg per process.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
const REPO = '/home/user/Archipelago-CC/';
const M = (p) => import(REPO + 'frontend/modules/' + p);
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const ITEMS = (inv) => {
  const n = (x) => inv.filter((i) => i === x).length;
  const it = { hasSword: n('Progressive Sword') >= 1, hasDarkSword: n('Progressive Sword') >= 2, hasShield: n('Progressive Shield') >= 1,
    hasDarkShield: n('Progressive Shield') >= 2, canSwim: n('Progressive Swim') >= 1, hasFeather: n('Progressive Swim') >= 2,
    hasWand: n('Wand') >= 1, hasFire: n('Fire') >= 1, hasFireWand: n('Fire Wand Fusion') >= 1, hasSpear: n('Ghost Spear') >= 1,
    hasGhostSword: n('Ghost Sword') >= 1, hasDarkSuit: n('Dark Suit') >= 1, hasTorch: n('Light') >= 1 };
  return it;
};
async function one(leg, dumpPath, on) {
  const { createJsRuntime } = await M('seedlingDemo/jsRuntimeCore.js');
  const { arrivalSolverGoal } = await M('seedlingDemo/wasmArrival.js');
  const { mountedRecordsOf } = await M('seedlingDemo/wasmWalkTape.js');
  const { atlasBossGoal, atlasEventGoal, atlasLocationGoal, wiredBossOf } = await M('flashPanel/seedlingPlaybackController.js');
  const { levelSourceFromAtlas } = await M('seedlingDemo/atlasSource.js');
  const { liveOf, replayTape, solveFromTape } = await M('seedlingDemo/jsRuntimeSolver.js');
  const { inventorySlotsFor, INVENTORY_ITEM_IDS } = await M('seedlingDemo/tapeFormat.js');
  const WW = await M('seedlingDemo/wandChaserWindow.js');
  const dump = JSON.parse(readFileSync(dumpPath, 'utf8'));
  const RECS = mountedRecordsOf(dump.deliveredSet);
  const SRC = levelSourceFromAtlas(RECS);
  const out = { id: leg.id, key: leg.key, arm: on ? 'on' : 'off' };
  const t0 = Date.now();
  try {
    let goal;
    if (leg.goal.kind === 'exit') goal = { kind: 'exit', level: leg.level, tiles: leg.goal.tiles, name: leg.goal.name };
    else { const e = dump.entries.find((x) => x.location === leg.goal.name);
      const ev = (dump.events ?? []).find((x) => x.location === leg.goal.name); if (ev) goal = atlasEventGoal(ev, ev.sideLevel, leg.goal.name);
      const boss = !e && !ev ? wiredBossOf(dump, leg.goal.name) : null; if (boss) goal = atlasBossGoal(boss, leg.goal.name);
      if (!e && !goal) { out.outcome = 'unresolved'; out.err = (ev ? 'event without flag/cell' : (dump.refused.find((r) => r.location === leg.goal.name)?.why ?? 'not bound')); return out; }
      goal ??= atlasLocationGoal(e, leg.goal.name); }
    const rt = createJsRuntime(); rt.setVanilla(RECS);
    rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [leg.level, leg.arrive.x, leg.arrive.y] }]); rt.tick();
    if (rt.run?.level !== leg.level) { out.outcome = 'boot-failed'; return out; }
    let staging = rt.session.staging;
    const flags = [...(leg.stagedEvents ?? [])];
    if (flags.length) {
      const all = [...(staging.persistence ?? []), ...flags.map(({ level, tag }) => ({ level, tag }))];
      staging = { ...staging, persistence: [...new Map(all.map((c) => [`${c.level}:${c.tag}`, { level: c.level, tag: c.tag }])).values()] };
    }
    const items = { ...(staging.seam?.items ?? {}), ...ITEMS(leg.sphere?.inventory ?? []) };
    staging = { ...staging, seam: { ...(staging.seam ?? {}), items } };
    const slots = inventorySlotsFor(items);
    const wandSlot = slots.indexOf(INVENTORY_ITEM_IDS.wand);
    out.slots = slots; out.items = Object.keys(items).filter((k) => items[k] === true);
    if (wandSlot < 0) { out.outcome = 'no-wand'; return out; }
    const mapped = arrivalSolverGoal(goal, { staging, levelSource: SRC, record: RECS.get(leg.level) });
    if (!mapped.goal) { out.outcome = 'no-solver-goal'; out.err = String(mapped.walker).slice(0, 200); return out; }
    const perTick = [new Set()]; const equips = process.env.CENSUS_DEFAULT === '1' ? new Map() : new Map([[0, wandSlot]]);
    const run = replayTape({ staging, perTick, levelSource: SRC, equips, scratchPersistence: true });
    out.weapon = run.progress('primaryWeapon');
    const deadline = Date.now() + Number(process.env.CENSUS_MS ?? 90000);
    WW.resetWandChaserWindowCounts();
    WW.resetWandWindowEquipCounts();
    const plan = WW.withWandWindowEquip(on && process.env.CENSUS_EQUIP === '1', () => WW.withWandChaserWindow(on, () => solveFromTape({ staging, perTick, live: liveOf(run), levelSource: SRC, scratchPersistence: true, equips,
      solverGoal: mapped.goal, shouldStop: () => Date.now() > deadline })));
    out.outcome = 'solved'; out.ticks = plan.solution.length; out.verbs = plan.verbs; out.modelHits = plan.modelHits ?? null;
    if (plan.deadline?.tripped) out.deadline = true;
  } catch (e) { out.outcome = 'refused'; out.err = String(e.message).split('\n')[0].slice(0, 300); }
  out.ww = { asked: WW_COUNTS().asked, forks: WW_COUNTS().forks, kept: WW_COUNTS().kept, driven: WW_COUNTS().driven,
    last: (WW_COUNTS().rows.at(-1)?.refused ?? null)?.slice(0, 200) ?? null };
  { const E = globalThis.__WEC; out.eq = { armed: E.armed, noSlot: E.noSlot, forks: E.forks, kept: E.kept, driven: E.driven }; }
  out.wwRows = (WW_COUNTS().rows ?? []).map((r) => ({ t: r.t, level: r.level, targets: r.targets, refused: r.refused?.slice(0, 400), kept: r.kept }));
  out.ms = Date.now() - t0;
  return out;
  function WW_COUNTS() { return globalThis.__WWC; }
}
if (process.argv[2] === '--one') {
  const leg = JSON.parse(process.argv[3]);
  const WW = await M('seedlingDemo/wandChaserWindow.js'); globalThis.__WWC = WW.WAND_CHASER_WINDOW_COUNTS; globalThis.__WEC = WW.WAND_WINDOW_EQUIP_COUNTS;
  const r = await one(leg, process.argv[4], process.argv[5] === 'on');
  console.log(JSON.stringify(r));
} else {
  const legs = readFileSync(arg('legs'), 'utf8').trim().split('\n').map(JSON.parse);
  const ids = new Set(); for (const p of arg('ids').split(',')) { const [a, b] = p.split('-').map(Number); for (let i = a; i <= (b ?? a); i++) ids.add(i); }
  const todo = legs.filter((l) => ids.has(l.id)).flatMap((l) => [[l, 'off'], [l, 'on']]);
  const rows = []; const jobs = Number(arg('jobs', '4'));
  const worker = async () => { for (let j; (j = todo.shift());) {
    const [leg, armOn] = j;
    const r = await new Promise((res) => { const p = spawn(process.execPath, [process.argv[1], '--one', JSON.stringify(leg), arg('dump'), armOn], { env: process.env });
      let so = ''; p.stdout.on('data', (d) => { so += d; }); const t = setTimeout(() => p.kill('SIGKILL'), 600000);
      p.on('close', () => { clearTimeout(t); const line = so.split('\n').filter((l) => l.startsWith('{')).at(-1); res(line ? JSON.parse(line) : { id: leg.id, key: leg.key, arm: armOn, outcome: 'crash' }); }); });
    rows.push(r); console.log('ROW', JSON.stringify(r).slice(0, 260));
  } };
  await Promise.all(Array.from({ length: jobs }, worker));
  rows.sort((a, b) => a.id - b.id || (a.arm < b.arm ? -1 : 1));
  writeFileSync(arg('out'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
}
