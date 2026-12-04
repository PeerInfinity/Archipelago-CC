const R='/home/user/Archipelago-CC/';
const { atlasLevelSource } = await import(R+'frontend/modules/seedlingDemo/levelSource.js');
const { buildLevelWorld } = await import(R+'frontend/modules/seedlingDemo/levelWorld.js');
const bd = await import(R+'frontend/modules/seedlingDemo/botDriverV2.js');
const rec = atlasLevelSource()(74);
const W = buildLevelWorld(rec);
const L = W;
console.log('keys', Object.keys(W).slice(0,30).join(','));
const inv = process.argv[2] === 'suit' ? { hasDarkSuit: true, darksuit: true } : null;
for (let ty = 0; ty < 10; ty++) {
  let row = '';
  for (let tx = 0; tx < 20; tx++) {
    const c = bd.nodeCentre ? bd.nodeCentre(tx, ty, 16) : { x: tx*16+8, y: ty*16+8 };
    const o = bd.plannerObstacleAt(L, c.x, c.y, null, inv ? { inventory: inv } : {});
    row += o === null ? '.' : (String(o.kind ?? o.reason ?? o.type ?? 'X')[0]); if (process.env.V && o && ty>=5 && tx<6) console.log(tx,ty,JSON.stringify(o).slice(0,160));
  }
  console.log(String(ty).padStart(2), row);
}
