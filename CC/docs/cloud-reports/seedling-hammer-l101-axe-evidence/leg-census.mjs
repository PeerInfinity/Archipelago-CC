// Seed-1 divergence-sweep leg census for AXE_TURN_SIDE (read-only). For every leg of `seedling-divergence-legs.mjs`'s list
// (its jsonl as argv[2]) whose level holds a spinning axe (axe-l75's leg-census.mjs, the same corridor):
//   corridor — the planner's own waypoints from the arrival to the goal (`planWaypoints`, the goal's teleporter allowed);
//   AGAINST  — the corridor turns round a reached axe's hub against its blade (`turnsAgainst`): the switch's precondition;
//   cand     — the number of turn-side corridors `turnSideCandidates` offers there (the planner's legs, opts {}).
// A leg CAN MOVE under the switch only if it is AGAINST with ≥ 1 candidate AND, on the run, the probe names that axe on
// that corridor (the AXE arm is reached with no AXETIMING crossing): this census is the upper bound.
import { readFileSync } from 'node:fs';
import { PLAYTHROUGH_MAP } from '../../../../scripts/procgen/make-seedling-playthrough-rules.mjs';
import { ROLES, buildLevelWorld } from '../../../../frontend/modules/seedlingDemo/levelWorld.js';
import { levelSourceFromAtlas } from '../../../../frontend/modules/seedlingDemo/atlasSource.js';
import { planWaypoints, DEFAULT_LATTICE } from '../../../../frontend/modules/seedlingDemo/botDriverV2.js';
import { AXE_TURN_SIDE, axeTurn, bladeTurnSign, turnSideCandidates, turnsAgainst, viasNear } from '../../../../frontend/modules/seedlingDemo/axeTurnSide.js';
import { SPINNING_AXE } from '../../../../frontend/modules/seedlingDemo/solverView.js';

const legs = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const source = levelSourceFromAtlas(PLAYTHROUGH_MAP);
const worlds = new Map();
const worldOf = (level) => {
    if (!worlds.has(level)) {
        let w = null;
        try { w = buildLevelWorld(source(level), { roles: ROLES }); } catch { w = null; }
        const axes = (w?.combat?.hazards ?? []).filter((h) => h.tag === 'spinningaxe')
            .map((h) => ({ id: `axe@${h.x},${h.y}`, cx: h.cx, cy: h.cy, rate: Number(h.attrs?.rate ?? 0) }));
        worlds.set(level, { w, axes });
    }
    return worlds.get(level);
};
const reach = SPINNING_AXE.length + AXE_TURN_SIDE.reachMargin;
const plan = (w, allow) => (a, b, last) => { try { return planWaypoints(w, a, b, last ? allow : null, {}); } catch { return null; } };
const rows = [];
for (const leg of legs) {
    const { w, axes } = worldOf(leg.level);
    if (!w || axes.length === 0) continue;
    const from = { x: leg.arrive.x, y: leg.arrive.y };
    if (leg.goal.kind !== 'exit' || !leg.goal.tiles?.length) { rows.push({ key: leg.key, tag: 'loc', axes }); continue; }
    const [tx, ty] = leg.goal.tiles[0];
    const to = { x: tx * 16 + 8, y: ty * 16 + 8 };
    const tpi = w.teleporters.findIndex((tp) => to.x >= tp.rect.x && to.x < tp.rect.right && to.y >= tp.rect.y && to.y < tp.rect.bottom);
    const allow = tpi < 0 ? null : tpi;
    let wps = null;
    try { wps = planWaypoints(w, from, to, allow, {}); } catch (e) { rows.push({ key: leg.key, tag: 'noplan', axes, why: String(e.message).slice(0, 80) }); continue; }
    const pts = [from, ...wps];
    const hit = axes.filter((a) => pts.some((p) => Math.hypot(p.x - a.cx, p.y - a.cy) <= reach));
    if (hit.length === 0) { rows.push({ key: leg.key, tag: 'clear', axes }); continue; }
    const turns = hit.map((a) => `${a.id} turn ${axeTurn(from, wps, a).toFixed(2)} blade ${bladeTurnSign(a) > 0 ? '+' : '-'}`).join('; ');
    if (!turnsAgainst(from, wps, hit)) { rows.push({ key: leg.key, tag: 'with', axes: hit, turns }); continue; }
    const cands = turnSideCandidates({ from, aim: to, corridor: wps, axes: hit,
        vias: viasNear(hit, DEFAULT_LATTICE, w.width, w.height), plan: plan(w, allow) });
    rows.push({ key: leg.key, tag: cands.length ? 'AGAINST' : 'against-nocand', axes: hit, turns, cand: cands.length,
        first: cands[0] ? `via (${cands[0].via.x},${cands[0].via.y}) len ${cands[0].length.toFixed(0)}` : null });
}
const by = (t) => rows.filter((r) => r.tag === t);
console.log(`legs ${legs.length}; legs in a level with a spinning axe: ${rows.length}`);
console.log(`  AGAINST (the corridor turns against a reached blade AND a turn-side corridor exists — the switch's precondition): ${by('AGAINST').length}`);
console.log(`  against-nocand (against, but no turn-side corridor): ${by('against-nocand').length}`);
console.log(`  with (the corridor enters a reach turning with the blade, or not at all): ${by('with').length}`);
console.log(`  clear (corridor never enters reach): ${by('clear').length}`);
console.log(`  loc   (location goal, no point to plan to here): ${by('loc').length}`);
console.log(`  noplan: ${by('noplan').length}`);
for (const t of ['AGAINST', 'against-nocand', 'with', 'loc', 'noplan', 'clear']) {
    console.log(`\n${t}`);
    for (const r of by(t)) console.log(`  ${r.key}  — ${r.turns ?? r.axes.map((a) => a.id).join(', ')}${r.cand ? `  candidates ${r.cand}, first ${r.first}` : ''}${r.why ? `  (${r.why})` : ''}`);
}
