// MEASURE-ONLY (l102 flyer) — seed-1 divergence-sweep leg census for WALL_LANE_LEASH_STALL (read-only; lane-walk's
// lane-census scaffolding: corridor = `planWaypoints` from the arrival to the goal, the goal's teleporter allowed).
// For every leg whose level holds a BEAM TOWER: the corridor sampled every px; its DOORSTEP = the last sample before the
// first sample inside any beam tower's any-phase reach (`phaseHazardCanReach`); the room's chasers at their census homes
// with their leash (`ENEMY_CLASSES[tag].aggro.range`). Classes:
//   leash-shape — the arrival is outside every chaser's leash AND some chaser's leash holds the doorstep (the switch's
//                 shape: wait where nothing wakes, not at a doorstep a chaser reaches);
//   door-chaser-only — a chaser holds the doorstep but the arrival is inside a leash too (the switch refuses the stance);
//   no-chaser-at-door — no chaser's leash holds the doorstep (the base wall lane's own question);
//   clear — no beam reach on the corridor; loc / noplan as lane-census.
import { readFileSync } from 'node:fs';
const ROOT = process.env.ROOT ?? '/home/user/Archipelago-CC';
const { PLAYTHROUGH_MAP } = await import(`${ROOT}/scripts/procgen/make-seedling-playthrough-rules.mjs`);
const { ROLES, buildLevelWorld } = await import(`${ROOT}/frontend/modules/seedlingDemo/levelWorld.js`);
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { planWaypoints } = await import(`${ROOT}/frontend/modules/seedlingDemo/botDriverV2.js`);
const DM = await import(`${ROOT}/frontend/modules/seedlingDemo/dangerMap.js`);
const { playerBoxAt } = await import(`${ROOT}/frontend/modules/seedlingDemo/playerPhysicsV2.js`);
const { ENEMY_CLASSES } = await import(`${ROOT}/frontend/modules/seedlingDemo/combat.js`);
const legs = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const source = levelSourceFromAtlas(PLAYTHROUGH_MAP);
const worlds = new Map();
const worldOf = (level) => {
  if (!worlds.has(level)) { let w = null; try { w = buildLevelWorld(source(level), { roles: ROLES }); } catch { w = null; }
    worlds.set(level, { w, towers: (w?.combat?.hazards ?? []).filter((h) => h.tag === 'beamtower'),
      chasers: (w?.combat?.enemies ?? []).filter((e) => typeof ENEMY_CLASSES[e.tag]?.aggro?.range === 'number' && /chase/.test(ENEMY_CLASSES[e.tag]?.aggro?.kind ?? '')) }); }
  return worlds.get(level);
};
const rows = [];
for (const leg of legs) {
  const { w, towers, chasers } = worldOf(leg.level);
  if (!w || towers.length === 0) continue;
  const from = { x: leg.arrive.x, y: leg.arrive.y };
  if (leg.goal.kind !== 'exit' || !leg.goal.tiles?.length) { rows.push({ key: leg.key, tag: 'loc' }); continue; }
  const [tx, ty] = leg.goal.tiles[0]; const to = { x: tx * 16 + 8, y: ty * 16 + 8 };
  const tpi = w.teleporters.findIndex((tp) => to.x >= tp.rect.x && to.x < tp.rect.right && to.y >= tp.rect.y && to.y < tp.rect.bottom);
  let wps = null; try { wps = planWaypoints(w, from, to, tpi < 0 ? null : tpi, {}); } catch { wps = null; }
  if (!wps) { rows.push({ key: leg.key, tag: 'noplan' }); continue; }
  const pts = [from, ...wps]; let door = null; let prev = from; let found = false;
  for (let i = 1; i < pts.length && !found; i += 1) {
    const a = pts[i - 1]; const b = pts[i]; const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let k = 0; k <= n; k += 1) { const x = a.x + (b.x - a.x) * k / n; const y = a.y + (b.y - a.y) * k / n;
      if (towers.some((h) => DM.phaseHazardCanReach(h, playerBoxAt(x, y), w.world))) { door = prev; found = true; break; } prev = { x, y }; }
  }
  if (!found) { rows.push({ key: leg.key, tag: 'clear' }); continue; }
  const lead = (p) => chasers.filter((c) => Math.hypot((c.cx ?? c.x) - p.x, (c.cy ?? c.y) - p.y) <= ENEMY_CLASSES[c.tag].aggro.range).map((c) => `${c.tag}@${c.x},${c.y}`);
  const atDoor = lead(door); const atArr = lead(from);
  const tag = atDoor.length === 0 ? 'no-chaser-at-door' : atArr.length === 0 ? 'leash-shape' : 'door-chaser-only';
  rows.push({ key: leg.key, tag, door: `(${door.x.toFixed(0)},${door.y.toFixed(0)})`, atDoor: atDoor.join(' '), atArr: atArr.join(' ') });
}
const by = {}; for (const r of rows) (by[r.tag] ??= []).push(r);
console.log(`legs with a beam tower in their level: ${rows.length}`);
for (const [k, v] of Object.entries(by)) console.log(`${k}: ${v.length}`);
for (const r of rows) console.log(`${r.tag.padEnd(18)} ${r.key}${r.door ? `  door ${r.door}; chasers at door: ${r.atDoor || '-'}; at arrival: ${r.atArr || '-'}` : ''}`);
