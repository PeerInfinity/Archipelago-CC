// (l104-cost: every level with a beam tower OR a lava chain)
// Seed-1 divergence-sweep leg census for PHASE_SERIES_PARTIAL (read-only; the l103-axe census's scaffolding: corridor =
// `planWaypoints` from the arrival to the goal, the goal's teleporter allowed, opts {}). For every leg whose level holds
// a BEAM TOWER, the corridor sampled every px, and per sample the phase hazards (beam towers, lava chains) whose reach
// (`dangerMap.phaseHazardCanReach`, any phase) holds the player box. Classes:
//   series — the corridor crosses one phase hazard's reach, stands out of every phase reach (a gap), then enters ANOTHER
//            phase hazard's reach: the shape the switch keeps (its upper bound; the run decides whether it is asked);
//   single — it crosses phase reach, but never two distinct hazards with a gap between;
//   clear  — no phase reach on the corridor;  loc — a location goal;  noplan — the static plan fails.
// node leg-census.mjs <legs.jsonl>
import { readFileSync } from 'node:fs';
const ROOT = process.env.ROOT ?? '/home/user/Archipelago-CC';
const { PLAYTHROUGH_MAP } = await import(`${ROOT}/scripts/procgen/make-seedling-playthrough-rules.mjs`);
const { ROLES, buildLevelWorld } = await import(`${ROOT}/frontend/modules/seedlingDemo/levelWorld.js`);
const { levelSourceFromAtlas } = await import(`${ROOT}/frontend/modules/seedlingDemo/atlasSource.js`);
const { planWaypoints } = await import(`${ROOT}/frontend/modules/seedlingDemo/botDriverV2.js`);
const { phaseHazardCanReach } = await import(`${ROOT}/frontend/modules/seedlingDemo/dangerMap.js`);
const { playerBoxAt } = await import(`${ROOT}/frontend/modules/seedlingDemo/playerPhysicsV2.js`);
const legs = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const source = levelSourceFromAtlas(PLAYTHROUGH_MAP);
const worlds = new Map();
const worldOf = (level) => {
  if (!worlds.has(level)) {
    let w = null; try { w = buildLevelWorld(source(level), { roles: ROLES }); } catch { w = null; }
    const hz = w?.combat?.hazards ?? [];
    worlds.set(level, { w, towers: hz.filter((h) => h.tag === 'beamtower'), phase: hz.filter((h) => h.tag === 'beamtower' || h.tag === 'lavachain') });
  }
  return worlds.get(level);
};
const rows = [];
for (const leg of legs) {
  const { w, towers, phase } = worldOf(leg.level);
  if (!w || phase.length === 0) continue;
  const from = { x: leg.arrive.x, y: leg.arrive.y };
  if (leg.goal.kind !== 'exit' || !leg.goal.tiles?.length) { rows.push({ key: leg.key, tag: 'loc' }); continue; }
  const [tx, ty] = leg.goal.tiles[0]; const to = { x: tx * 16 + 8, y: ty * 16 + 8 };
  const tpi = w.teleporters.findIndex((tp) => to.x >= tp.rect.x && to.x < tp.rect.right && to.y >= tp.rect.y && to.y < tp.rect.bottom);
  let wps = null; try { wps = planWaypoints(w, from, to, tpi < 0 ? null : tpi, {}); } catch { wps = null; }
  if (!wps) { rows.push({ key: leg.key, tag: 'noplan' }); continue; }
  const pts = [from, ...wps]; const seq = [];
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]; const b = pts[i]; const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    for (let k = 0; k < n; k += 1) {
      const x = a.x + (b.x - a.x) * k / n; const y = a.y + (b.y - a.y) * k / n;
      const ids = phase.filter((h) => phaseHazardCanReach(h, playerBoxAt(x, y), w.world)).map((h) => `${h.tag}@${h.x},${h.y}`).sort().join('+');
      if (seq.at(-1) !== ids) seq.push(ids);
    }
  }
  const spans = seq; // alternating reach sets and '' (the gaps)
  const touched = new Set(spans.filter(Boolean).flatMap((s) => s.split('+')));
  let series = false;
  for (let i = 0; i < spans.length; i += 1) {
    if (!spans[i]) continue;
    for (let j = i + 2; j < spans.length; j += 1) {
      if (!spans[j]) continue;
      const gap = spans.slice(i + 1, j).some((s) => s === '');
      const other = spans[j].split('+').some((id) => !spans[i].split('+').includes(id))
        || spans[i].split('+').some((id) => !spans[j].split('+').includes(id));
      if (gap && other) series = true;
    }
  }
  rows.push({ key: leg.key, tag: touched.size === 0 ? 'clear' : series ? 'series' : 'single', spans: spans.map((s) => s || '-').join(' > '), towers: '' });
}
const by = {}; for (const r of rows) (by[r.tag] ??= []).push(r);
console.log(`legs with a phase hazard (beam tower or lava chain) in their level: ${rows.length}`);
for (const [k, v] of Object.entries(by)) console.log(`${k}: ${v.length}`);
for (const r of rows) console.log(`${r.tag.padEnd(6)} ${r.key}${r.spans ? `  [${r.spans}]` : ''}`);
