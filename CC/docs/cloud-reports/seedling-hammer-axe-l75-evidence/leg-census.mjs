// Seed-1 divergence-sweep leg census for AXE_HUB_HUG (read-only; nothing tracked changes). For every leg of
// `seedling-divergence-legs.mjs`'s list (its jsonl as argv[2]) whose level holds a spinning axe:
//   corridor — the planner's own waypoints from the arrival to the goal (`planWaypoints`, the goal's teleporter allowed;
//              an exit goal's first tile centre; a location goal has no point here and is listed as `loc`);
//   inReach  — the corridor (or its start) enters an axe's reach (blade + hubMargin);
//   pull     — `hubHugCorridor` moves at least one interior bend (the rung's geometric precondition, with the
//              planner's leg test `planLegClear`).
// A leg CAN MOVE under the switch only if `pull` holds AND, on the run, the AXE arm is reached with no AXETIMING
// crossing (the probe names an axe on that corridor). The second half is a run fact: this census is the upper bound.
import { readFileSync } from 'node:fs';
import { PLAYTHROUGH_MAP } from '../../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
import { ROLES, buildLevelWorld } from '../../../../frontend/modules/seedlingDemo/levelWorld.js';
import { levelSourceFromAtlas } from '../../../../frontend/modules/seedlingDemo/atlasSource.js';
import { planWaypoints } from '../../../../frontend/modules/seedlingDemo/botDriverV2.js';
import { AXE_HUB_HUG, hubHugCorridor, planLegClear } from '../../../../frontend/modules/seedlingDemo/axeHubHug.js';
import { SPINNING_AXE } from '../../../../frontend/modules/seedlingDemo/solverView.js';

const legs = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const source = levelSourceFromAtlas(PLAYTHROUGH_MAP);
const worlds = new Map();
const worldOf = (level) => {
    if (!worlds.has(level)) {
        let w = null;
        try { w = buildLevelWorld(source(level), { roles: ROLES }); } catch { w = null; }
        const axes = (w?.combat?.hazards ?? []).filter((h) => h.tag === 'spinningaxe')
            .map((h) => ({ id: `axe@${h.x},${h.y}`, cx: h.rect ? h.rect.x + h.rect.w / 2 : h.x + 8, cy: h.rect ? h.rect.y + h.rect.h / 2 : h.y + 8 }));
        worlds.set(level, { w, axes });
    }
    return worlds.get(level);
};
const reach = SPINNING_AXE.length + AXE_HUB_HUG.hubMargin;
const rows = [];
for (const leg of legs) {
    const { w, axes } = worldOf(leg.level);
    if (!w || axes.length === 0) continue;
    const from = { x: leg.arrive.x, y: leg.arrive.y };
    if (leg.goal.kind !== 'exit' || !leg.goal.tiles?.length) { rows.push({ key: leg.key, tag: 'loc', axes }); continue; }
    const [tx, ty] = leg.goal.tiles[0];
    const to = { x: tx * 16 + 8, y: ty * 16 + 8 };
    // the leg's own teleporter (the planner's `allowTeleporter`: an index into `teleporters`) is the goal, not a wall
    const tpi = w.teleporters.findIndex((tp) => to.x >= tp.rect.x && to.x < tp.rect.right && to.y >= tp.rect.y && to.y < tp.rect.bottom);
    const allow = tpi < 0 ? null : tpi;
    let wps = null;
    try { wps = planWaypoints(w, from, to, allow, {}); } catch (e) { rows.push({ key: leg.key, tag: 'noplan', axes, why: String(e.message).slice(0, 80) }); continue; }
    const pts = [from, ...wps];
    const hit = axes.filter((a) => pts.some((p) => Math.hypot(p.x - a.cx, p.y - a.cy) <= reach));
    const hug = hit.length ? hubHugCorridor(wps, from, hit, planLegClear(w, allow, {})) : null;
    rows.push({ key: leg.key, tag: hug ? 'PULL' : hit.length ? 'reach' : 'clear', axes: hit.length ? hit : axes, moved: hug?.moved ?? 0, n: wps.length });
}
const by = (t) => rows.filter((r) => r.tag === t);
console.log(`legs ${legs.length}; legs in a level with a spinning axe: ${rows.length}`);
console.log(`  PULL  (corridor enters reach AND a bend moves — the rung's precondition): ${by('PULL').length}`);
console.log(`  reach (corridor enters reach, no interior bend to pull — the rung returns before previewing): ${by('reach').length}`);
console.log(`  clear (corridor never enters reach): ${by('clear').length}`);
console.log(`  loc   (location goal, no point to plan to here): ${by('loc').length}`);
console.log(`  noplan: ${by('noplan').length}`);
for (const t of ['PULL', 'reach', 'loc', 'noplan', 'clear']) {
    console.log(`\n${t}`);
    for (const r of by(t)) console.log(`  ${r.key}  — ${r.axes.map((a) => a.id).join(', ')}${r.moved ? `  moved ${r.moved}/${r.n}` : ''}${r.why ? `  (${r.why})` : ''}`);
}
