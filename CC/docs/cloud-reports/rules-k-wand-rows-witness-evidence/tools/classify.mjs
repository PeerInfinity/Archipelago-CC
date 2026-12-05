#!/usr/bin/env node
// rules-k-wand-rows-witness: GEOMETRY CLASSIFIER for Rule K's LavaRunner guards, derived from code (no level literal).
//
// For each guarded level: the producer's own atlas (K stamped) and `analyzeRegion` over `playthroughGridFor(level)` give
// the sub-regions (component tiles) and each internal crossing's tiles. A row's guards are the K guards whose CUT cells
// lie on the row's crossing tiles. Each such guard is then STAND-TESTED on the production model (`createRunForStaging`,
// the same chaser port levelRun plays: `chasers.chaserStep` = `Bob.as:55-76` straight-line sign-step pursuit, no pathing,
// `LavaRunner.as:17-18,84-93` swim): the player is booted on each non-lethal crossing tile (+ the cut cells), holds still
// for STAND ticks with no arm, and the tool records for THAT body: the first contact tick (a player hit whose id is the
// body's), its closest approach, whether it stood on a lava tile (17) on its way, and whether it ended still (pinned).
//
// Cell verdicts: REACH-FLOOR (contact, the body never on lava) · REACH-LAVA (contact after swimming) · PINNED (no contact,
// it chased (moved ≥ 4 px) but never touched the player in STAND ticks: a wall corner holds it) · OUT (no contact and the body never left its spawn by 4 px:
// out of leash or blocked from the start) · OTHER (the player drowned / left the level). A hit by another hazard is
// noted (`perturbed`) and the stand goes on.
// Guard class for a row: CORNER-PIN (every tested cell PINNED/OUT, ≥1 PINNED) · LAVA (every reach is REACH-LAVA, none
// PINNED) · OPEN-KITE (every reach REACH-FLOOR, none PINNED) · MIXED (any other combination) · UNTESTED (no non-lethal
// cell to stand on). A row's class is its guards' class (MIXED when two guards differ).
//
//   node tools/classify.mjs <out.json>   (≈ minutes; prints a table)
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const { analyzeRegion } = await import(join(R, 'frontend/modules/procgenPipeline/regionAtlasAnalyzer.js'));
const { tileTypesOf } = await import(join(R, 'scripts/procgen/seedlingHolderParking.js'));
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { createRunForStaging, stagingFromTape } = await M('tapeRunner.js');
const { parseTape } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const BASE = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
const LAVA = 17; const CRUMBLE = 31; const STAND = Number(process.env.STAND ?? 240);

const ARM = new Set(['Progressive Sword', 'Ghost Spear', 'Wand', 'Progressive Shield']);
const hasArm = (r) => !!r && typeof r === 'object' && ((r.rule === 'Or' && [...ARM].every((n) => r.children.some((c) => c.rule === 'Has' && c.args?.item_name === n))) || (r.children ?? []).some(hasArm));
const txt = (r) => {
    if (!r) return 'True';
    if (r.rule === 'Has') return r.args.item_name + ((r.args.count ?? 1) > 1 ? `×${r.args.count}` : '');
    if (r.rule === 'Or' && hasArm(r) && r.children.length === 4) return 'ARM';
    return `${r.rule}(${(r.children ?? []).map(txt).join(', ')})`;
};

function standTest(levelNo, cell, ids) {
    const items = { ...BASE.seam.items }; for (const f of ARM_FLAGS) items[f] = false;
    const st = { ...BASE, boot: { level: levelNo, x: cell[0] * 16, y: cell[1] * 16 }, seam: { ...BASE.seam, items } };
    const run = createRunForStaging(st, SOURCE);
    const rec = Object.fromEntries(ids.map((id) => [id, { contact: null, minD: 1e9, lava: false, moved: 0, still: 0, last: null, start: null }]));
    let other = null; let lastHits = 0; let perturbed = null;
    const g = P.playthroughGridFor(P.PLAYTHROUGH_MAP.levels.find((l) => l.level === levelNo));
    const tt = tileTypesOf(P.PLAYTHROUGH_MAP.levels.find((l) => l.level === levelNo), g.width);
    for (let t = 0; t < STAND; t++) {
        try { run.advance(new Set()); } catch (e) { other = `refused t${t}: ${String(e.message).slice(0, 80)}`; break; }
        if (run.level !== levelNo) { other = `left level t${t}`; break; }
        const cs = run.entities('chasers') ?? [];
        for (const id of ids) {
            const c = cs.find((x) => x.id?.includes(id.split('@')[1]) && x.tag === id.split('@')[0]);
            const r = rec[id]; if (!c) continue;
            if (!r.start) r.start = [c.x, c.y];
            const d = Math.hypot(c.x - run.state.x, c.y - run.state.y); r.minD = Math.min(r.minD, d);
            if (tt.get(Math.floor((c.y) / 16) * g.width + Math.floor((c.x) / 16)) === LAVA) r.lava = true;
            r.moved = Math.max(r.moved, Math.hypot(c.x - r.start[0], c.y - r.start[1]));
            if (r.last && Math.hypot(c.x - r.last[0], c.y - r.last[1]) < 0.05) r.still++; else r.still = 0;
            r.last = [c.x, c.y];
        }
        if (run.playerHits.length > lastHits) {
            const h = run.playerHits.at(-1); lastHits = run.playerHits.length;
            const id = ids.find((i) => String(h.id ?? '').includes(i.split('@')[1]));
            if (id) { if (rec[id].contact === null) rec[id].contact = t; break; }
            if (!perturbed) perturbed = `hit by ${h.source}:${h.id ?? ''} t${t}`;   // another hazard: keep standing, note it
        }
        if (run.state.drown && (run.state.drown.timer > 0 || run.state.drown.drowning)) { other = `drown t${t}`; break; }
    }
    const out = {};
    for (const id of ids) {
        const r = rec[id];
        const v = r.contact !== null ? (r.lava ? 'REACH-LAVA' : 'REACH-FLOOR')
            : other ? 'OTHER' : r.moved < 4 ? 'OUT' : 'PINNED';
        out[id] = { v, contact: r.contact, minD: +r.minD.toFixed(1), lava: r.lava, moved: +r.moved.toFixed(1), still: r.still, other, perturbed };
    }
    return out;
}

const doc = P.buildPlaythroughAtlas();
const result = { stand: STAND, rows: [], guards: {} };
const levels = [...P.playthroughChaserGuards.entries()].filter(([, v]) => v.guards.length).map(([l]) => l).sort((a, b) => a - b);
for (const n of levels) {
    const level = P.PLAYTHROUGH_MAP.levels.find((l) => l.level === n);
    const region = doc.regions.find((r) => r.region_id.startsWith(`level_${n}`) && levelOfRegion(r) === n);
    const grid = P.playthroughGridFor(level);
    const tt = tileTypesOf(level, grid.width);
    const a = analyzeRegion(region, grid, P.playthroughAnalyzerOptionsFor(level));
    const guards = P.playthroughChaserGuards.get(n).guards;
    const cutOf = guards.map((gd) => new Set(gd.cut.map(([x, y]) => `${x},${y}`)));
    const cache = new Map();
    const stand = (cell) => { const k = cell.join(','); if (!cache.has(k)) cache.set(k, standTest(n, cell, guards.map((gd) => gd.body))); return cache.get(k); };
    for (const e of region.subgraph?.internal_exits ?? []) {
        if (!hasArm(e.access_rule)) continue;
        const cr = a.crossings.find((c) => (c.from === e.from && c.to === e.to) || (c.from === e.to && c.to === e.from));
        const tiles = cr?.tiles ?? [];
        const onCut = guards.map((gd, k) => tiles.filter(([x, y]) => cutOf[k].has(`${x},${y}`)).length);
        const gIdx = onCut.map((c, k) => (c ? k : -1)).filter((k) => k >= 0);
        const comp = (id) => a.components.find((c) => c.id === id)?.tiles ?? [];
        const near = [...comp(e.from), ...comp(e.to)].filter(([x, y]) => tiles.some(([u, v]) => Math.max(Math.abs(u - x), Math.abs(v - y)) <= 2));
        const testCells = [...tiles, ...near].filter(([x, y]) => { const ty = tt.get(y * grid.width + x); return ty !== LAVA && ty !== CRUMBLE && grid.cells[y * grid.width + x].kind !== 'solid'; });
        const lavaTiles = tiles.filter(([x, y]) => tt.get(y * grid.width + x) === LAVA).length;
        const per = {};
        for (const k of gIdx) {
            const id = guards[k].body;
            const cells = testCells.map((c) => ({ c: c.join(','), ...stand(c)[id] }));
            const vs = new Set(cells.map((c) => c.v));
            const reach = cells.filter((c) => c.v.startsWith('REACH'));
            let cls;
            if (!cells.length) cls = 'UNTESTED';
            else if (!reach.length && vs.has('PINNED')) cls = 'CORNER-PIN';
            else if (!reach.length) cls = vs.has('OUT') && vs.size === 1 ? 'OUT' : 'MIXED';
            else if (vs.has('PINNED')) cls = 'MIXED';
            else if (reach.every((c) => c.v === 'REACH-LAVA')) cls = 'LAVA';
            else if (reach.every((c) => c.v === 'REACH-FLOOR')) cls = 'OPEN-KITE';
            else cls = 'MIXED';
            per[id] = { cls, cells };
        }
        // EVERY guard of the level on the same lane cells (not only the cut's): which LavaRunners reach the lane at all
        const all = {};
        for (const gd of guards) { const cs = testCells.map((c) => stand(c)[gd.body]); const r = cs.filter((c) => c.v.startsWith('REACH')); if (r.length) all[gd.body] = { cells: r.length, tMin: Math.min(...r.map((c) => c.contact)) }; }
        const classes = new Set(Object.values(per).map((p) => p.cls));
        const rowCls = classes.size === 1 ? [...classes][0] : classes.size === 0 ? 'NO-GUARD-ON-CROSSING' : 'MIXED';
        result.rows.push({ level: n, pair: `${e.from}->${e.to}`, shape: txt(e.access_rule), crossing: tiles.map((t) => t.join(',')).join(' '), lavaTiles, guards: per, cls: rowCls, reachAll: all });
        console.log(`L${n} ${e.from}->${e.to} | ${txt(e.access_rule)} | tiles ${tiles.length} (lava ${lavaTiles}) | ${Object.entries(per).map(([id, p]) => `${id}:${p.cls}[${p.cells.map((c) => ({ 'REACH-FLOOR': 'F', 'REACH-LAVA': 'L', PINNED: 'P', OUT: 'o', OTHER: 'x' })[c.v]).join('')}]`).join(' ')} => ${rowCls}`);
    }
    for (const [k, gd] of guards.entries()) {
        const rowsOf = result.rows.filter((r) => r.level === n && r.guards[gd.body]);
        const cnt = {}; for (const r of rowsOf) cnt[r.guards[gd.body].cls] = (cnt[r.guards[gd.body].cls] ?? 0) + 1;
        result.guards[`${n}:${gd.body}`] = cnt;
        console.log(`GUARD L${n} ${gd.body} K${k}`, JSON.stringify(cnt));
    }
}
function levelOfRegion(r) { return Number(String(r.map_ref?.level ?? r.map_ref ?? '').match(/\d+/)?.[0] ?? r.region_id.match(/level_(\d+)/)[1]); }
writeFileSync(process.argv[2], JSON.stringify(result, null, 1));
