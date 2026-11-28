import fs from 'node:fs';
const R=new URL('../../../../../', import.meta.url).pathname; const M=R+'frontend/modules/seedlingDemo/';
const { createRunForStaging, stagingFromTape } = await import(M+'tapeRunner.js');
const { parseTape } = await import(M+'tapeFormat.js');
const { bootStaging } = await import(M+'procgenOracle.js');
const { atlasLevelSource } = await import(M+'levelSource.js');
const G = await import(R+'scripts/procgen/seedlingAxeArcGates.js');
const BASE = parseTape(JSON.stringify(JSON.parse(fs.readFileSync(M+'fixtures/chaser-witness/spinningaxe-l75-163-plan.json')).tape));
const census = JSON.parse(fs.readFileSync(process.argv[2]));
const row = census.find(r=>r.level===61 && r.axe.id==='spinningaxe@160,80'); const v=row.transits[0].dirs['B->A']; const c=v.corridors[0];
const cells=[...c.lead,...c.cells]; console.log(JSON.stringify(cells));
const variants = {
  scout: (boot)=>stagingFromTape({...BASE, boot, rng:{...BASE.rng, split:true}}),
  mine: (boot)=>{const s=bootStaging({boot, items:Object.fromEntries(G.ITEM_FLAGS.map(f=>[f,f!=='hasDarkSuit'])), pins:['sound','dead_frames']}); s.rng={...s.rng,seed:1,split:true}; return s;},
};
const base = variants.scout({level:61,x:0,y:0});
for (const k of ['time','hits_max','primary','beam','first_use','extended']) variants['mine+'+k]=(boot)=>{const s=variants.mine(boot); s.seam={...s.seam,[k]:base.seam[k]}; return s;};
variants['mine+rng']=(boot)=>{const s=variants.mine(boot); s.rng={...base.rng}; return s;};
variants['mine+persist']=(boot)=>{const s=variants.mine(boot); s.persistence=base.persistence; s.save=base.save; return s;};
variants['scout-fullseam-mine']=(boot)=>{const s=variants.mine(boot); s.seam={...base.seam}; return s;};
for (const [name, mk] of Object.entries(variants)) {
  const cert = G.walkCertificate({ createRunForStaging, bootStaging: ({boot})=>mk(boot), levelSource: atlasLevelSource() });
  const w = cert({level:61, axe:row.axe, cells, dash:{every:8}}); const w0 = cert({level:61, axe:row.axe, cells, dash:null});
  console.log(name, 'dash8', w.clean, 'walk', w0.clean);
}
console.log(JSON.stringify(variants.mine({level:61,x:0,y:0}).seam), JSON.stringify(base.seam));
