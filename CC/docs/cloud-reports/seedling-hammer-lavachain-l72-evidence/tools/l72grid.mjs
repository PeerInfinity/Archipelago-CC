const R='/home/user/Archipelago-CC/';
const { atlasLevelSource } = await import(R+'frontend/modules/seedlingDemo/levelSource.js');
const { buildLevelWorld } = await import(R+'frontend/modules/seedlingDemo/levelWorld.js');
const bd = await import(R+'frontend/modules/seedlingDemo/botDriverV2.js');
const lv = Number(process.argv[2] ?? 72);
const W = buildLevelWorld(atlasLevelSource()(lv));
const ww = W.world ?? {}; console.log('world', JSON.stringify(ww).slice(0,200));
const cols = Math.ceil((ww.width ?? 320)/16), rows = Math.ceil((ww.height ?? 320)/16);
for (const h of (W.combat?.hazards ?? [])) console.log('HAZ', h.tag, h.x, h.y, 'c', h.cx, h.cy, JSON.stringify(h.attrs));
for (const k of ['enemies','chasers','teleporters','exits']) if (W[k]) console.log(k, JSON.stringify(W[k]).slice(0,600));
console.log('   '+Array.from({length:cols},(_,i)=>String(i%10)).join(''));
for (let ty = 0; ty < rows; ty++) { let row='';
  for (let tx = 0; tx < cols; tx++) { const o = bd.plannerObstacleAt(W, tx*16+8, ty*16+8, null, {}); row += o===null?'.':String(o.kind??'X')[0]; }
  console.log(String(ty).padStart(2), row); }
