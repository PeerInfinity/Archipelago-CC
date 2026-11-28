import fs from 'node:fs';
const R=new URL('../../../../../', import.meta.url).pathname;
const P = await import(R+'scripts/procgen/make-seedling-playthrough-rules.mjs');
const G = await import(R+'scripts/procgen/seedlingAxeArcGates.js');
const { createRunForStaging } = await import(R+'frontend/modules/seedlingDemo/tapeRunner.js');
const { bootStaging } = await import(R+'frontend/modules/seedlingDemo/procgenOracle.js');
const { atlasLevelSource } = await import(R+'frontend/modules/seedlingDemo/levelSource.js');
const certify = G.walkCertificate({ createRunForStaging, bootStaging, levelSource: atlasLevelSource() });
const t0=Date.now(); const rows=[];
for (const level of P.PLAYTHROUGH_MAP.levels) { if (!G.axesOf(level).length) continue; rows.push(...G.axeArcCensus({ level, grid: P.playthroughGridFor(level), certify })); }
console.log('census ms', Date.now()-t0);
fs.writeFileSync(process.argv[2], JSON.stringify(rows,null,1));
const scout = JSON.parse(fs.readFileSync(process.argv[3]));
for (const r of rows) { const s = scout.find(x=>x.level===r.level && x.axe.id===r.axe.id);
  console.log(`L${r.level} ${r.axe.id} zone ${r.zone.length}/${s.zone.length} transits ${r.transits.length}/${s.transits.length}`);
  r.transits.forEach((t,i)=>{ const st=s.transits[i]; for (const d of ['A->B','B->A']) { const v=t.dirs[d], w=st?.dirs[d];
    console.log(`  ${t.A.tile}<->${t.B.tile} ${d}: ${v.verdict}/${w?.verdict} clean ${v.corridors.map(c=>c.walk.clean)}/${w?.corridors.map(c=>c.clean)} dash ${v.dash?JSON.stringify(v.dash.members.map(m=>m.every+':'+m.clean)):'-'}`);}});
}
const g = G.axeArcGatesOf(rows); console.log(JSON.stringify(g.reported)); console.log('gates', g.gates.length, JSON.stringify(g.gates.map(x=>[x.axe,x.tile,x.dir,x.cost?'dash':null])));
