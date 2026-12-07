import { readFileSync } from 'node:fs';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { atlasLevelSource } = await import(R + 'levelSource.js');
const { parseTape } = await import(R + 'tapeFormat.js');
const { solveStaging, stagingFromTape } = await import(R + 'tapeRunner.js');
const { liveOf, replayTape, solveFromTape } = await import(R + 'jsRuntimeSolver.js');
const { withContactFidelity } = await import(R + 'contactFidelity.js');
const W = await import(R + 'wandChaserWindow.js');
const SRC = atlasLevelSource();
const name = process.argv[2]; const slot = Number(process.argv[3] ?? 0); const eq = process.argv[4] === 'on';
const fx = JSON.parse(readFileSync(R + `fixtures/wandchaserhit-witness/${name}.json`, 'utf8'));
const staging = solveStaging(stagingFromTape(parseTape(fx.tape)));
const equips = new Map([[0, slot]]);
const out = withContactFidelity({ wandShotChaserHit: true }, () => W.withWandWindowEquip(eq, () => W.withWandChaserWindow(true, () => {
  W.resetWandChaserWindowCounts(); W.resetWandWindowEquipCounts();
  const perTick = [new Set()];
  const run = replayTape({ staging, perTick, levelSource: SRC, equips, scratchPersistence: true });
  const o = { weapon: run.progress('primaryWeapon'), slots: run.progress('inventorySlots') };
  try { const plan = solveFromTape({ staging, perTick, live: liveOf(run), levelSource: SRC, scratchPersistence: true, equips,
      solverGoal: { kind: 'reach-exit', exit: { x: 16, y: 144 } } });
    Object.assign(o, { ticks: plan.solution.length, verbs: plan.verbs, modelHits: plan.modelHits, equipsAt: plan.equipsAt instanceof Map ? [...plan.equipsAt] : plan.equipsAt, equipItems: plan.equipItems });
    if (process.argv[5]) o.solution = plan.solution.map((s) => [...s].sort().join('+'));
  } catch (e) { o.refused = e.message.split('\n')[0].slice(0, 300); }
  o.ww = { ...W.WAND_CHASER_WINDOW_COUNTS, rows: W.WAND_CHASER_WINDOW_COUNTS.rows.map((r) => r.kept ?? r.refused?.slice(0, 200)) };
  o.eq = { ...W.WAND_WINDOW_EQUIP_COUNTS };
  return o; })));
console.log(JSON.stringify(out, null, 1));
