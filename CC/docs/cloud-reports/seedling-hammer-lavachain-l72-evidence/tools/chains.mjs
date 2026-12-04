const R='/home/user/Archipelago-CC/';
const { atlasLevelSource } = await import(R+'frontend/modules/seedlingDemo/levelSource.js');
const src = atlasLevelSource();
const out = [];
for (let L = 0; L < 200; L++) { let rec; try { rec = src(L); } catch { continue; } if (!rec) continue;
  const n = (rec.entities ?? []).filter((e) => e.type === 'lavachain'); if (n.length) out.push(`L${L}:${n.length}`); }
console.log(out.join(' '));
