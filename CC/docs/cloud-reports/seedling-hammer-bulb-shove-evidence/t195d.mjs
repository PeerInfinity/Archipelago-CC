import { readFileSync } from 'node:fs';
const M = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { levelSourceFromAtlas } = await import(M + 'atlasSource.js');
const { patchedMapDocument } = await import(M + 'seedlingSetPatches.js');
const { parseTape } = await import(M + 'tapeFormat.js');
const { createRunForStaging, solveStaging, stagingFromTape } = await import(M + 'tapeRunner.js');
const { twoPassSolve } = await import(M + 'twoPassSolve.js');
const S = await import(M + 'bulbShove.js');
const { l25Sets } = await import(M + 'fidelityL25ApItem.js'); const SOURCE = process.env.DELIVERED ? l25Sets('/home/user/Archipelago-CC/').deliveredSource : levelSourceFromAtlas(patchedMapDocument(JSON.parse(readFileSync(M + '../flashPanel/atlases/seedling-map.json', 'utf8'))));
const staging = solveStaging(stagingFromTape(parseTape(readFileSync(M + 'fixtures/bulb-shove/survey-step-195-boot.json', 'utf8'))));
const makeRun = (p) => createRunForStaging({ ...staging, persistence: p }, SOURCE);
const GOALS = process.env.EXITONLY ? [{ kind: 'reach-exit', exit: { x: 16, y: 144 } }] : [{ kind: 'collect-placement', placement: { x: 48, y: 32 } }, { kind: 'reach-exit', exit: { x: 16, y: 144 } }];
if (process.env.NOSHIELD) staging.seam = { ...staging.seam, items: { ...staging.seam.items, hasShield: false, hasDarkShield: false } };
console.log('items', JSON.stringify(staging.seam.items));
try {
  const s = await twoPassSolve({ makeRun, goals: GOALS, name: 't195', boot: staging.boot, persistence: staging.persistence, log: () => {} });
  const run = makeRun(s.persistence);
  const eq = new Map((s.out.equips ?? []).map((e) => [e.t, e.slot]));
  let last = null;
  s.out.perTick.forEach((h, t) => { if (eq.has(t)) run.equipNow(eq.get(t)); if (run.level === 74) { const b = run.entities('chasers').find((c) => c.id === 'bulb@48,112'); if (b) last = { t, x: +b.x.toFixed(1), y: +b.y.toFixed(1), destroy: b.destroy, dying: b.dying, px: +run.state.x.toFixed(1), py: +run.state.y.toFixed(1) }; } run.advance(h); });
  console.log('SOLVED', s.out.perTick.length, 'hits', run.playerHits.length, 'deaths', run.playerDeaths.length, 'level', run.level);
  console.log('bulb last seen', JSON.stringify(last), 'kills', JSON.stringify(run.chaserKills.filter((k) => k.id.startsWith('bulb'))), 'bulbEvents', JSON.stringify(run.bulbEvents));
  console.log('rows', JSON.stringify(S.BULB_SHOVE_COUNTS.rows));
  if (process.env.TAPE) {
    const { buildStagedTape } = await import(M + 'botDriverV1.js');
    const tape = buildStagedTape({ staging: { ...staging, persistence: s.persistence, equips: [...(staging.equips ?? []), ...(s.out.equips ?? [])] }, perTick: s.out.perTick, name: 'bulb-shove-step-195-delivered' });
    (await import('node:fs')).writeFileSync(process.env.TAPE, JSON.stringify(tape, null, 4) + '\n');
    console.log('wrote', process.env.TAPE);
  }
} catch (e) { console.log('REFUSED', e.message.slice(0, 300)); console.log('rows', JSON.stringify(S.BULB_SHOVE_COUNTS.rows).slice(0, 3000)); }
