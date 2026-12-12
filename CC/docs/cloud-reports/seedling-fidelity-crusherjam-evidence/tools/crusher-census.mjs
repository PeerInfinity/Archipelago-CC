// MEASURE-ONLY: every crusher in the atlas; the Solids in each of its four charge paths (static load).
const ROOT = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const { atlasLevelSource } = await import(ROOT + 'levelSource.js');
const { ROLES, buildLevelWorld, rectsOverlap } = await import(ROOT + 'levelWorld.js');
const { crusherRect, DIRECTIONS, CRUSHER } = await import(ROOT + 'crusher.js');
const src = atlasLevelSource();
for (let n = 1; n <= 200; n++) {
  let s; try { s = src(n); } catch { continue; }
  if (!s) continue;
  const cr = (s.entities ?? []).filter((e) => e.type === 'crusher');
  if (!cr.length) continue;
  const kinds = {}; for (const e of s.entities) kinds[e.type] = (kinds[e.type] ?? 0) + 1;
  console.log(`L${n}`, s.width, s.height, JSON.stringify(kinds));
  const w = buildLevelWorld(s, { roles: ROLES, inventory: { hasSword: true, hasFire: true } });
  const live = w.normalizeLive ? null : null;
  for (const c of cr) {
    const id = `crusher@${c.x},${c.y}`;
    const cx = c.x + CRUSHER.dx, cy = c.y + CRUSHER.dy;
    let boxes;
    try { boxes = w.solidBoxesForMover(w.liveGeometryOpts ? w.liveGeometryOpts() : {}, id); } catch (e) { console.log('  err', e.message.slice(0,200)); continue; }
    for (const d of DIRECTIONS) {
      let k = 0; let hit = null;
      while (k < 640) { const r = crusherRect({ x: cx + d.dx * (k + 1), y: cy + d.dy * (k + 1) }); hit = boxes.find((b) => rectsOverlap(r, b)); if (hit) break; k++; }
      console.log(`  ${id} ${d.name} reach ${k} stop ${hit ? (hit.id ?? hit.tag ?? 'tile') + ` [${hit.x},${hit.y},${hit.right},${hit.bottom}]` : '-'}`);
    }
  }
}
