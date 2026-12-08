// MEASURE-ONLY (lane walk) — seed-1 divergence-sweep leg census for BEAM_WALL_LANE (read-only; beam-tower's leg-census
// scaffolding: corridor = `planWaypoints` from the arrival to the goal, the goal's teleporter allowed, opts {}).
// For every leg whose level holds a BEAM TOWER, the corridor sampled every px; per sample, the HORIZONTAL bands (a
// tower's side 0/2 that its `rate` visits) whose any-phase reach (the band ± BEAM_BOB_SPAN, `phaseHazardCanReach`'s
// own widening) holds the box; and the planner's floor interval there (centre-y, every 0.25 px within 24 px).
// Classes (by the corridor's in-reach stretches):
//   one-band  — a stretch inside exactly ONE band's reach whose floor is TALLER than the band's blocked centre-y (h+9):
//               a wall lane exists at some phase; the switch's shape;
//   one-band-tight — one band, but the floor is no taller than the blocked span: no lane at any phase;
//   band-to-band — two bands' reach at once (BEAMLANE's lane, already ON by default);
//   clear     — no band reach on the corridor;  loc / noplan as beam-tower's census.
// node lane-census.mjs <legs.jsonl>
import { readFileSync } from 'node:fs';
const ROOT = process.env.ROOT ?? '/home/user/Archipelago-CC';
const { PLAYTHROUGH_MAP } = await import(`${ROOT}/scripts/procgen/make-seedling-playthrough-rules.mjs`);
const { ROLES, buildLevelWorld } = await import(`${ROOT}/frontend/modules/seedlingDemo/levelWorld.js`);
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { planWaypoints, plannerObstacleAt } = await import(`${ROOT}/frontend/modules/seedlingDemo/botDriverV2.js`);
const { floorIntervalAt } = await import(`${ROOT}/frontend/modules/seedlingDemo/beamWallLane.js`);
const BT = await import(`${ROOT}/frontend/modules/seedlingDemo/beamTower.js`);
const DM = await import(`${ROOT}/frontend/modules/seedlingDemo/dangerMap.js`);
const HZ = await import(`${ROOT}/frontend/modules/seedlingDemo/hazards.js`).catch(() => ({})); const SPAN = HZ.BEAM_BOB_SPAN;
const legs = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const source = levelSourceFromAtlas(PLAYTHROUGH_MAP);
const worlds = new Map();
const worldOf = (level) => {
  if (!worlds.has(level)) {
    let w = null; try { w = buildLevelWorld(source(level), { roles: ROLES }); } catch { w = null; }
    worlds.set(level, { w, towers: (w?.combat?.hazards ?? []).filter((h) => h.tag === 'beamtower') });
  }
  return worlds.get(level);
};
const bandsOf = (h, size) => {
  const t = BT.createBeamTower(h, size); const out = [];
  for (let d = t.direction, i = 0; i < 4; i += 1, d = (d + t.rate + 4) % 4) if ((d === 0 || d === 2) && !out.some((b) => b.d === d)) out.push({ d, r: BT.beamRect(t, d), id: `beamtower@${h.x},${h.y}` });
  return out;
};
const rows = [];
for (const leg of legs) {
  const { w, towers } = worldOf(leg.level);
  if (!w || towers.length === 0) continue;
  const from = { x: leg.arrive.x, y: leg.arrive.y };
  if (leg.goal.kind !== 'exit' || !leg.goal.tiles?.length) { rows.push({ key: leg.key, tag: 'loc' }); continue; }
  const [tx, ty] = leg.goal.tiles[0]; const to = { x: tx * 16 + 8, y: ty * 16 + 8 };
  const tpi = w.teleporters.findIndex((tp) => to.x >= tp.rect.x && to.x < tp.rect.right && to.y >= tp.rect.y && to.y < tp.rect.bottom);
  let wps = null; try { wps = planWaypoints(w, from, to, tpi < 0 ? null : tpi, {}); } catch { wps = null; }
  if (!wps) { rows.push({ key: leg.key, tag: 'noplan' }); continue; }
  const bands = towers.flatMap((h) => bandsOf(h, w.world));
  const free = (x, y) => plannerObstacleAt(w, x, y, tpi < 0 ? null : tpi, {}) === null;
  const pts = [from, ...wps]; let oneBand = 0, tight = 0, two = 0; const ids = new Set(); let maxFloor = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]; const b = pts[i]; const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let k = 0; k < n; k += 1) {
      const x = a.x + (b.x - a.x) * k / n; const y = a.y + (b.y - a.y) * k / n;
      const inR = bands.filter(({ r }) => x + 2 >= r.x && x - 2 <= r.x + r.w && y + 3 >= r.y - SPAN && y - 2 <= r.y + r.h + SPAN);
      if (inR.length === 0) continue;
      inR.forEach((q) => ids.add(q.id));
      if (inR.length >= 2) { two += 1; continue; }
      const fl = floorIntervalAt(free, x, y); const tall = fl ? fl.hi - fl.lo : 0; maxFloor = Math.max(maxFloor, tall);
      if (tall > inR[0].r.h + 5) oneBand += 1; else tight += 1;
    }
  }
  const tag = ids.size === 0 ? 'clear' : oneBand > 0 ? 'one-band' : two > 0 ? 'band-to-band' : 'one-band-tight';
  rows.push({ key: leg.key, tag, px: { oneBand, tight, two }, maxFloor, bands: [...ids].join(' ') });
}
const by = {}; for (const r of rows) (by[r.tag] ??= []).push(r);
console.log(`legs with a beam tower in their level: ${rows.length}  (BEAM_BOB_SPAN ${SPAN})`);
for (const [k, v] of Object.entries(by)) console.log(`${k}: ${v.length}`);
for (const r of rows) console.log(`${r.tag.padEnd(14)} ${r.key}${r.px ? `  px one-band ${r.px.oneBand} tight ${r.px.tight} two ${r.px.two}; floor ≤ ${r.maxFloor}; ${r.bands}` : ''}`);
