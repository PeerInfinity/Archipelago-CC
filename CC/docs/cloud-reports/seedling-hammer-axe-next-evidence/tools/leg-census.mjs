// Seed-1 divergence-sweep leg census for AXE_PARTIAL_STALL (read-only; the l101 census's scaffolding, unchanged corridor:
// `planWaypoints` from the arrival to the goal, the goal's teleporter allowed, opts {}). For every leg whose level holds a
// spinning axe:
//   reach   — the corridor enters a spinning axe's reach (blade + 5 px): the AXE arm can be asked there at all;
//   after   — the non-axe hazards and live bodies of the room (any of them can be the danger an axe-clean stall's walk
//             stops at, which is what the switch keeps). A reach leg with none can never be moved by the switch.
// The switch is asked only when the probe names the axe on the run AND `partialDodgeReprobe` is ON: this is the upper
// bound; the page sweep measures it.
import { readFileSync } from 'node:fs';
import { PLAYTHROUGH_MAP } from '/home/user/Archipelago-CC/scripts/procgen/make-seedling-playthrough-rules.mjs';
import { ROLES, buildLevelWorld } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/levelWorld.js';
import { levelSourceFromAtlas } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/atlasSource.js';
import { planWaypoints } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/botDriverV2.js';
import { SPINNING_AXE } from '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/solverView.js';

const legs = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const source = levelSourceFromAtlas(PLAYTHROUGH_MAP);
const worlds = new Map();
const worldOf = (level) => {
    if (!worlds.has(level)) {
        let w = null;
        try { w = buildLevelWorld(source(level), { roles: ROLES }); } catch { w = null; }
        const hz = w?.combat?.hazards ?? [];
        const axes = hz.filter((h) => h.tag === 'spinningaxe').map((h) => ({ id: `axe@${h.x},${h.y}`, cx: h.cx, cy: h.cy }));
        const others = hz.filter((h) => h.tag !== 'spinningaxe').map((h) => `${h.tag}@${h.x},${h.y}`);
        const rec = source(level);
        const bodies = (rec?.entities ?? []).filter((e) => /flyer|runner|bob|spinner|puncher|chaser|bat|ghost|slime|sandtrap|bulb/i.test(e.type))
            .map((e) => `${e.type}@${e.x},${e.y}`);
        worlds.set(level, { w, axes, others: [...new Set(others)], bodies });
    }
    return worlds.get(level);
};
const reach = SPINNING_AXE.length + 5;
const rows = [];
for (const leg of legs) {
    const { w, axes, others, bodies } = worldOf(leg.level);
    if (!w || axes.length === 0) continue;
    const from = { x: leg.arrive.x, y: leg.arrive.y };
    if (leg.goal.kind !== 'exit' || !leg.goal.tiles?.length) { rows.push({ key: leg.key, tag: 'loc' }); continue; }
    const [tx, ty] = leg.goal.tiles[0];
    const to = { x: tx * 16 + 8, y: ty * 16 + 8 };
    const tpi = w.teleporters.findIndex((tp) => to.x >= tp.rect.x && to.x < tp.rect.right && to.y >= tp.rect.y && to.y < tp.rect.bottom);
    let wps = null;
    try { wps = planWaypoints(w, from, to, tpi < 0 ? null : tpi, {}); } catch (e) { rows.push({ key: leg.key, tag: 'noplan' }); continue; }
    // the corridor sampled every px
    const pts = [from, ...wps];
    const sm = [];
    for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1]; const b = pts[i]; const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
        for (let k = 0; k < n; k += 1) sm.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
    }
    const hit = axes.filter((a) => sm.some((p) => Math.hypot(p.x - a.cx, p.y - a.cy) <= reach));
    if (hit.length === 0) { rows.push({ key: leg.key, tag: 'clear' }); continue; }
    const after = [...others, ...bodies];
    rows.push({ key: leg.key, tag: after.length ? 'REACH+after' : 'reach-only', axes: hit.map((a) => a.id), after });
}
const by = (t) => rows.filter((r) => r.tag === t);
console.log(`legs ${legs.length}; legs in a level with a spinning axe: ${rows.length}`);
for (const [t, m] of [['REACH+after', 'the corridor enters an axe reach AND the room holds a non-axe hazard or live body (upper bound of the switch)'],
    ['reach-only', 'enters a reach, nothing else in the room (the switch cannot keep a partial)'], ['clear', 'never enters a reach'],
    ['loc', 'location goal'], ['noplan', 'the static plan fails']]) console.log(`  ${t}: ${by(t).length} — ${m}`);
for (const t of ['REACH+after', 'reach-only']) {
    console.log(`\n${t}`);
    for (const r of by(t)) console.log(`  ${r.key}  — ${r.axes.join(', ')}; after: ${r.after.join(', ') || '-'}`);
}
