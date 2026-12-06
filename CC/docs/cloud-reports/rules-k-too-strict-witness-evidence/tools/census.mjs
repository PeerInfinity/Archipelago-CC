#!/usr/bin/env node
// rules-k-too-strict-witness: the NO-ARM condition census. For EVERY analyzer row (internal exit) whose rule carries Rule K's
// arm (ARM or ARM'), on the producer's own atlas at the base (`buildPlaythroughAtlas`, which applies ARM' itself), compute
// the candidate "the arm is not needed" conditions, from class data and the grid only (no level literal):
//
//   lane     = the PRODUCTION lane (`KG.laneOf`: the crossing tiles + the two sub-regions' tiles within PINCH_LANE_RADIUS,
//              standable per `KG.STAND_UNSAFE_TILES`), exactly as applyChaserPinch builds it;
//   reach    = per lane cell, the first guard body to touch a player who boots there with NO item and holds still, and its
//              tick, over STAND (default 300) ticks: the production stand (`chaserStandReach`: bootStaging with every item flag
//              false, rng seed 1 split, `createRunForStaging` on the atlas's level source), run longer than its 30-tick window;
//   minReach = the earliest such tick over the lane (null = no guard body touches a still player anywhere on the lane);
//   bodies(W)= the distinct bodies reaching within W ticks (production's C2 is bodies(30) >= 2);
//   pinOut   = every guard of the level, on every lane cell: no contact in STAND ticks (the classifier's PINNED/OUT, all bodies);
//   laneOnCut= the lane cells on some guard's K cut (the producer exposes the zone as a count only).
//
//   node tools/census.mjs <out.json> [--stand=300]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const STAND = Number(arg('stand', 300));
const P = await import(join(R, 'scripts/procgen/make-seedling-playthrough-rules.mjs'));
const KG = await import(join(R, 'scripts/procgen/seedlingChaserPursuitGuard.js'));
const HP = await import(join(R, 'scripts/procgen/seedlingHolderParking.js'));
const { analyzeRegion } = await import(join(R, 'frontend/modules/procgenPipeline/regionAtlasAnalyzer.js'));
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { createRunForStaging } = await M('tapeRunner.js');
const { PIN_NAMES } = await M('tapeFormat.js');

const has = (r, n, c = 1) => r?.rule === 'Has' && r.args?.item_name === n && (r.args.count ?? 1) === c;
const isArmOr = (r) => r?.rule === 'Or' && ['Progressive Sword', 'Ghost Spear'].every((n) => r.children.some((c) => has(c, n)))
    && r.children.some((c) => has(c, 'Progressive Shield', 2));
const armOf = (r) => (!r || typeof r !== 'object' ? null : isArmOr(r) ? r : (r.children ?? []).map(armOf).find(Boolean) ?? null);
const txt = (r) => {
    if (!r) return 'True';
    if (isArmOr(r)) return r.children.some((c) => has(c, 'Wand')) ? 'ARM' : "ARM'";
    if (r.rule === 'Has') return r.args.item_name + ((r.args.count ?? 1) > 1 ? `x${r.args.count}` : '');
    return `${r.rule}(${(r.children ?? []).map(txt).join(', ')})`;
};

const doc = P.buildPlaythroughAtlas();
const pinchBy = new Map(P.playthroughChaserPinch.map((p) => [`${p.region}|${p.pair}`, p]));
const out = [];
const levels = [...P.playthroughChaserGuards.entries()].filter(([, v]) => v.guards.length).map(([l]) => l).sort((a, b) => a - b);
// The stand: the production's (chaserStandReach) recipe, read off its source; it is module-private, so it is rebuilt here
// from the same exports when they exist, else from the survey boot with every item flag false (the classifier's).
import { readFileSync } from 'node:fs';
const { stagingFromTape } = await M('tapeRunner.js');
const { parseTape } = await M('tapeFormat.js');
const { l25Sets } = await M('fidelityL25ApItem.js');
const SOURCE = l25Sets(R).deliveredSource;
const BASE = stagingFromTape(parseTape(readFileSync(new URL('../staging/survey-step-195-boot.json', import.meta.url), 'utf8')));
const ALL_FLAGS = Object.keys(BASE.seam.items).filter((k) => /^has/.test(k));
function stand(levelNo, x, y, bodies) {
    const items = { ...BASE.seam.items }; for (const f of ALL_FLAGS) items[f] = false;
    const run = createRunForStaging({ ...BASE, boot: { level: levelNo, x: x * 16, y: y * 16 }, seam: { ...BASE.seam, items } }, SOURCE);
    const where = bodies.map((b) => [b, b.split('@')[1]]);
    let seen = 0;
    for (let t = 0; t <= STAND; t += 1) {
        try { run.advance(new Set()); } catch { return { none: 'refused' }; }
        if (run.level !== levelNo) return { none: 'left' };
        for (; seen < run.playerHits.length; seen += 1) {
            const h = run.playerHits[seen];
            const hit = where.find(([, at]) => String(h.id ?? '').includes(at));
            if (hit) return { body: hit[0], tick: t };
        }
        const d = run.state.drown;
        if (d && (d.timer > 0 || d.drowning)) return { none: 'drown' };
    }
    return { none: 'still' };
}
for (const n of levels) {
    const level = P.PLAYTHROUGH_MAP.levels.find((l) => l.level === n);
    const region = doc.regions.find((r) => r.region_id === `level_${n}`);
    const grid = P.playthroughGridFor(level);
    const tt = HP.tileTypesOf(level, grid.width);
    const a = analyzeRegion(region, grid, P.playthroughAnalyzerOptionsFor(level));
    const guards = P.playthroughChaserGuards.get(n).guards;
    const bodies = guards.map((g) => g.body);
    const cutCells = new Set(guards.flatMap((g) => g.cut.map((c) => c.join(','))));
    const ox = grid.origin?.x ?? 0, oy = grid.origin?.y ?? 0;
    const standable = (x, y) => { const i = (y - oy) * grid.width + (x - ox); return !KG.STAND_UNSAFE_TILES.includes(tt.get(i)) && grid.cells[i]?.kind !== undefined; };
    const memo = new Map();
    const reachOf = ([x, y]) => { const k = `${x},${y}`; if (!memo.has(k)) memo.set(k, stand(n, x, y, bodies)); return memo.get(k); };
    const tilesOf = (id) => a.components.find((c) => c.id === id)?.tiles ?? [];
    for (const e of region.subgraph?.internal_exits ?? []) {
        if (!armOf(e.access_rule)) continue;
        const cr = a.crossings.find((c) => (c.from === e.from && c.to === e.to) || (c.from === e.to && c.to === e.from));
        const lane = KG.laneOf(cr?.tiles ?? [], [...tilesOf(e.from), ...tilesOf(e.to)], standable);
        const cells = lane.map((t) => ({ at: t.join(','), ...reachOf(t) }));
        const hits = cells.filter((c) => c.body);
        const minReach = hits.length ? Math.min(...hits.map((c) => c.tick)) : null;
        const bodiesW = (w) => [...new Set(hits.filter((c) => c.tick <= w).map((c) => c.body))];
        const pr = pinchBy.get(`level_${n}|${e.from}->${e.to}`);
        out.push({
            level: n, pair: `${e.from}-${e.to}`, shape: txt(e.access_rule), arm: armOf(e.access_rule).children.some((c) => has(c, 'Wand')) ? 'ARM' : "ARM'",
            pinch: pr?.pinch ?? null, bidir: e.bidirectional !== false, crossing: (cr?.tiles ?? []).map((t) => t.join(',')), lane: lane.map((t) => t.join(',')),
            laneOnCut: lane.filter((t) => cutCells.has(t.join(','))).length,
            minReach, firstBody: hits.length ? hits.reduce((p, c) => (c.tick < p.tick ? c : p)).body : null,
            b30: bodiesW(30).length, b60: bodiesW(60).length, b90: bodiesW(90).length, bAll: bodiesW(STAND).length,
            reached: hits.length, cells,
        });
        const o = out.at(-1);
        console.log(`L${n} ${o.pair} | ${o.shape} | lane ${lane.length} | minReach ${minReach ?? '-'} (${o.firstBody ?? ''}) | bodies30 ${o.b30} 90 ${o.b90} all ${o.bAll} | pinch ${o.pinch}`);
    }
}
writeFileSync(process.argv[2], JSON.stringify({ stand: STAND, rows: out }, null, 1));
