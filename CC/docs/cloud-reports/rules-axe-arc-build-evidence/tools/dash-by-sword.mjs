import fs from 'node:fs';
const R=new URL('../../../../../', import.meta.url).pathname; const M=R+'frontend/modules/seedlingDemo/';
const { createRunForStaging } = await import(M+'tapeRunner.js');
const { bootStaging } = await import(M+'procgenOracle.js');
const { atlasLevelSource } = await import(M+'levelSource.js');
const G = await import(R+'scripts/procgen/seedlingAxeArcGates.js');
const census = JSON.parse(fs.readFileSync(process.argv[2]));
const cases=[[61,'spinningaxe@160,80'],[71,'spinningaxe@256,144'],[75,'spinningaxe@80,144']];
for (const drop of [[],['hasGhostSword'],['hasFireWand'],['hasGhostSword','hasFireWand'],['hasSword'],['hasSword','hasFireWand']]) {
  const items=Object.fromEntries(G.ITEM_FLAGS.map(f=>[f,f!=='hasDarkSuit' && !drop.includes(f)]));
  const cert = G.walkCertificate({ createRunForStaging, bootStaging: (o)=>bootStaging({...o, items}), levelSource: atlasLevelSource() });
  const out=[];
  for (const [L,id] of cases){ const row=census.find(r=>r.level===L&&r.axe.id===id); for (const t of row.transits) for (const [d,v] of Object.entries(t.dirs)) if (v.verdict==='blocked') for (const c of v.corridors) for (const every of [8,12,20]) out.push(`L${L}${d}c${c.cells[0]}e${every}:${cert({level:L,axe:row.axe,cells:[...c.lead,...c.cells],dash:{every}}).clean}`); }
  console.log('drop',drop.join('+')||'none', out.filter(s=>!s.endsWith(':0')).join(' ')||'all 0');
}
