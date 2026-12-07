import { readFileSync } from 'node:fs';
const M = process.cwd()+'/frontend/modules/seedlingDemo/';
const { levelSourceFromAtlas } = await import(M + 'atlasSource.js');
const { patchedMapDocument } = await import(M + 'seedlingSetPatches.js');
const { parseTape } = await import(M + 'tapeFormat.js');
const { createRunForStaging, solveStaging, stagingFromTape } = await import(M + 'tapeRunner.js');
const { twoPassSolve } = await import(M + 'twoPassSolve.js');
const B = await import(M + 'bulbPlacement.js');
let SOURCE = levelSourceFromAtlas(patchedMapDocument(JSON.parse(readFileSync(M + '../flashPanel/atlases/seedling-map.json', 'utf8'))));
if (process.env.DELIVERED) { const { l25Sets } = await import(M + 'fidelityL25ApItem.js'); SOURCE = l25Sets(process.cwd()+'/').deliveredSource; }
const staging = solveStaging(stagingFromTape(parseTape(readFileSync(M + 'fixtures/bulb-shove/survey-step-195-boot.json', 'utf8'))));
const makeRun = (p) => createRunForStaging({ ...staging, persistence: p }, SOURCE);
const GOALS = [{ kind: 'collect-placement', placement: { x: 48, y: 32 } }, { kind: 'reach-exit', exit: { x: 16, y: 144 } }];
const t0 = Date.now();
try {
  const s = await twoPassSolve({ makeRun, goals: GOALS, name: 't195', boot: staging.boot, persistence: staging.persistence, log: () => {} });
  const run = makeRun(s.persistence);
  const eq = new Map((s.out.equips ?? []).map((e) => [e.t, e.slot]));
  let last = null;
  s.out.perTick.forEach((h, t) => { if (eq.has(t)) run.equipNow(eq.get(t)); if (run.level === 74) { const b = run.entities('chasers').find((c) => c.id === 'bulb@48,112'); if (b) last = { t, x: +b.x.toFixed(1), y: +b.y.toFixed(1), destroy: b.destroy }; } run.advance(h); });
  console.log('SOLVED', s.out.perTick.length, 't hits', run.playerHits.length, 'deaths', run.playerDeaths.length, 'level', run.level);
  console.log('bulb last', JSON.stringify(last), 'kills', JSON.stringify(run.chaserKills.filter((k) => k.id.startsWith('bulb')).map(k=>({t:k.t,by:k.by,weapon:k.weapon}))), 'bulbEvents', JSON.stringify(run.bulbEvents));
} catch (e) { console.log('REFUSED', e.message.slice(0, 700));
  const pt = e.perTick ?? e.details?.perTick ?? e.cause?.perTick; const eqs = e.equips ?? [];
  console.log('refusal keys', Object.keys(e), 'perTick', pt?.length); if (process.env.ROWS) console.log('ROWS', (e.rows??[]).map(r=>[r.tick, r.goal?.kind, r.strategy?.verb, r.strategy?.rung, r.strategy?.target ?? '', (r.strategy?.refusedWith??'').slice(0,90)].join('|')).join('\n'));
  if (pt) { const run = makeRun(staging.persistence); const eq = new Map(eqs.map((q) => [q.t, q.slot])); const tr=[];
    pt.forEach((h, t) => { if (eq.has(t)) run.equipNow(eq.get(t)); const b = run.level===74 ? run.entities('chasers').find((c) => c.id === 'bulb@48,112') : null; if (b && t>=370) tr.push(`${t}:(${b.x.toFixed(1)},${b.y.toFixed(1)}) v(${b.vx.toFixed(2)},${b.vy.toFixed(2)}) h${b.hits}${b.dying?'D':''}${b.destroy?'X':''} p(${run.state.x.toFixed(0)},${run.state.y.toFixed(0)})`); run.advance(h); });
    console.log('kills', JSON.stringify(run.chaserKills.filter((k) => k.id.startsWith('bulb'))), 'bulbEvents', JSON.stringify(run.bulbEvents), 'hits', run.playerHits.length);
    if (process.env.TRACE) console.log(tr.join(' ')); } }
console.log('carry', JSON.stringify({ ...B.REWIND_CARRY_COUNTS, rows: B.REWIND_CARRY_COUNTS.rows }));
console.log('ms', Date.now() - t0);
if (process.env.XDBG) { const rows = globalThis.__xdbg ?? []; console.log('vetoAsks', rows.length); const seen = new Set(); for (const r of rows) { const k = JSON.stringify(r); if (seen.has(k)) continue; seen.add(k); if (r.t >= 380) console.log(k); } }
if (B.BULB_KNOCKBACK_REACH_COUNTS) console.log('reach', JSON.stringify({ asks: B.BULB_KNOCKBACK_REACH_COUNTS.asks, widened: B.BULB_KNOCKBACK_REACH_COUNTS.widened, flipped: B.BULB_KNOCKBACK_REACH_COUNTS.flipped, rows: B.BULB_KNOCKBACK_REACH_COUNTS.rows.slice(0,4) }));
