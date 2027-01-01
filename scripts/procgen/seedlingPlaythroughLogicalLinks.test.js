/**
 * ⛓ RULES logical-links — the playthrough's sub-region links answer to the PHYSICS MODEL.
 *
 * Two defects of the transcription, measured by the JS arc (walk-plan §5.17) and fixed in the analyzer's two
 * optional oracles (`manualCrossingVerdict`, `modelReach`), which `make-seedling-playthrough-rules.mjs` fills
 * from `levelWorld.collidesSolid`:
 *   - a crossing through a building's untranscribed outline was emitted as a True_ hand row. All 10 such links
 *     (L0, L12, L66, L93 x2, both ways) are ones the model cannot walk — the Sword's `level_0__r7c6 <-> r1c6`
 *     among them;
 *   - an exit nothing reaches was bucketed into the FIRST sub-region — L0's L2 stairs into r1c6.
 *
 * Each row BUILDS the atlas fresh, so a regression in the analyzer or the generator reds here and not only in a
 * `--check` that someone has to remember to run.
 */
import { describe, it, expect, beforeAll } from 'vitest';

import {
    buildPlaythroughAtlas, modelVerdicts, refuseUnboundMembers, modelFloodTiles, playthroughGridFor,
    playthroughAnalyzerOptions,
    playthroughNoHitGates, playthroughEntitySemantics, playthroughAxeArcCensus, playthroughChaserBottlenecks, playthroughSandTrapCuts,
    deadSubRegions,
} from './make-seedling-playthrough-rules.mjs';
import { analyzeRegion } from '../../frontend/modules/procgenPipeline/regionAtlasAnalyzer.js';
import { buildGroupOpeners } from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAP = JSON.parse(readFileSync(fileURLToPath(
    new URL('../../frontend/modules/flashPanel/atlases/seedling-map.json', import.meta.url)), 'utf8'));

let atlas;
beforeAll(() => { atlas = buildPlaythroughAtlas(); }, 120_000);

const regionOf = (id) => atlas.regions.find((r) => r.region_id === id);

describe('a link the physics model cannot walk is NOT emitted as True_', () => {
    it('the model is asked only where a building\'s mask covers a tile in part: L93\'s two pools; L94\'s TreeLarge', () => {
        // ⛓ tile-primitives-pixelmask-l86: a building's footprint is its Pixelmask, so the ten building-only crossings
        // (L0 r1c6 <-> the hub, L12 r0c37 <-> r43c21, L66 r1c2 <-> r5c4, L93 r10c7 <-> r1c0 / r1c13) are no question any
        // more — the model SEALED each, and the grid now walls the tiles wholly inside the mask. What is left is L93's
        // pair across building7's partly covered edge columns, which the model walks with the Conch; both ends are
        // still pruned pockets (below).
        expect([...modelVerdicts].sort()).toEqual([
            'level_93/r1c0->r1c13 WALKABLE [flag:canSwim]', 'level_93/r1c13->r1c0 WALKABLE [flag:canSwim]',
            // ⛓ RULES footprints: TreeLarge's footprint became its mask's bounding box (10x12 tiles; it was a 1x1
            // placeholder), so L94's crossings through it are the model's question too — two it walks, four it seals.
            'level_94/r2c16->r3c4 WALKABLE [free]', 'level_94/r2c16->r9c4 SEALED',
            'level_94/r3c4->r2c16 WALKABLE [free]', 'level_94/r3c4->r9c4 SEALED',
            'level_94/r9c4->r2c16 SEALED', 'level_94/r9c4->r3c4 SEALED',
        ]);
    });

    it('the Sword\'s old link is gone, and nothing replaces it as a free row', () => {
        const rows = regionOf('level_0').subgraph.internal_exits;
        expect(rows.filter((e) => [e.from, e.to].includes('r1c6') && [e.from, e.to].includes('r7c6'))).toEqual([]);
        // ⛓ tile-dead-kept-cleanup (⚖ the maintainer 2026-12-16 "Remove all 8", uuid 516f339f): r1c6, the strip behind the breakable rock at (12,2), is a pruned dead region.
        expect(regionOf('level_0').subgraph.pruned_sub_regions.map((p) => p.sub_region)).toContain('r1c6');
        expect(rows.filter((e) => [e.from, e.to].includes('r1c6'))).toEqual([]);
    });

    // ⛓ RULES re-closing locks: a ruleless row is now LEGITIMATE in exactly one shape — the free side of a
    // grouped lock only a plain Button opens (its own crossing, one-way). Every other True_ the census found
    // was model-blocked, so a ruleless row in a level with no such lock is still a defect.
    it('no internal exit is left WITHOUT a rule, except through a re-closing lock — every other True_ was model-blocked', () => {
        const groups = buildGroupOpeners(MAP);
        const reclosingLevels = new Set(MAP.levels.filter((l) => l.entities.some((e) => ['lock', 'wandlock', 'grasslock'].includes(e.type)
            && Number(e.attrs?.tset) >= 0 && !groups.get(`${l.level}:${e.attrs.tset}`)?.latching
            && groups.get(`${l.level}:${e.attrs.tset}`)?.holders.length)).map((l) => `level_${l.level}`));
        const ruleless = atlas.regions.flatMap((r) => (r.subgraph?.internal_exits ?? [])
            .filter((e) => e.access_rule === undefined).map((e) => ({ region: r.region_id, row: `${e.from}->${e.to}`, oneWay: !e.bidirectional })));
        // ⛓ RULES footprints: and the model's own WALKABLE [free] verdict through a mask — a free analyzer row, not a hand
        // row; read off `modelVerdicts`, never typed. ⛓ None is left: L94's (round TreeLarge) went with its pruned strip r3c4
        // (level94-one-level1, ⚖ the maintainer 2026-12-30).
        const modelFree = (x) => [x.row, x.row.split('->').reverse().join('->')]
            .some((row) => modelVerdicts.includes(`${x.region}/${row} WALKABLE [free]`));
        expect(ruleless.filter((x) => modelFree(x)).map((x) => `${x.region} ${x.row}`)).toEqual([]);
        // ⛓ RULES l55-waterfall: and a FALL — one-way, its reverse a climb up the same waterfall that costs the
        // Feather (`dirs: {N: hasFeather}`, `Player.as:1557`). Read off the rows, never typed; only L52's floored pools
        // (probe-seedling-l55-waterfall's top-swim is the top -> middle fall, on the game).
        const featherClimb = playthroughAnalyzerOptions.resolveCondition({ flag: 'hasFeather' });
        const fall = (x) => {
            const [from, to] = x.row.split('->');
            const back = regionOf(x.region).subgraph.internal_exits.find((e) => e.from === to && e.to === from);
            return x.oneWay && JSON.stringify(back?.access_rule) === JSON.stringify(featherClimb);
        };
        expect(ruleless.filter((x) => !modelFree(x) && fall(x)).map((x) => `${x.region} ${x.row}`))
            .toEqual(['level_52 r0c7->r2c2', 'level_52 r0c7->r5c10', 'level_52 r2c2->r5c10']);
        // ⛓ RULES no-hit-directional: and the FREE direction of a directional no-hit gate (⚖ the user 2026-11-11, a
        // per-room table for now: `seedlingNoHitDirectionalGates`) — one-way, its reverse the crossing of the wallflyer
        // band that costs the gate's arm set. Read off the table through the producer, never typed.
        const noHitGates = playthroughNoHitGates();
        const noHitFree = (x) => {
            const [from, to] = x.row.split('->');
            const back = regionOf(x.region).subgraph.internal_exits.find((e) => e.from === to && e.to === from);
            return x.oneWay && noHitGates.some((g) => `level_${g.gate.level}` === x.region
                && JSON.stringify(back?.access_rule) === JSON.stringify(playthroughAnalyzerOptions.resolveCondition(g.condition)));
        };
        expect(noHitGates.length).toBeGreaterThan(0);
        expect(ruleless.filter((x) => !modelFree(x) && !fall(x) && noHitFree(x)).map((x) => x.region).sort())
            .toEqual(noHitGates.map((g) => `level_${g.gate.level}`).sort());
        // ⛓ rules-ap-chest-solid: and the free way THROUGH a one-sided Solid (the AP chest, `probe` with no condition) —
        // one-way (the far side enters it only by another way round, if any). Read off the overlay's ruling per placed entity,
        // never typed; a level that also holds a re-closing lock keeps that exception's own reading below.
        const oneSidedLevels = new Set(MAP.levels.filter((l) => l.entities.some((e) => {
            const sem = playthroughEntitySemantics(e, l);
            return sem?.kind === 'directional' && sem.probe && !sem.condition && !sem.opensFrom;
        })).map((l) => `level_${l.level}`));
        // ⛓ tile-k-bprime-lure (K-b′, ⚖ the maintainer 2026-12-07 "Build the moving lure"): and the FREE side of a K-b′ chaser gate —
        // one-way, its reverse the step into the chaser's resting cut cell that no lure frees, priced Or(arm, Shield×1).
        // Read off the producer's own record (`playthroughChaserBottlenecks`, filled by the grid build), never typed. L98's
        // r3c3 -> r2c4 is this shape: r2c4 holds 0 locations and 0 exits (every L98 door and exit is on r3c3), and the
        // reverse r2c4 -> r3c3 is the stricter Or(Sword, Ghost Spear, Wand, Shield×1). It is not a way through L98's chest.
        const lureLevels = new Set([...playthroughChaserBottlenecks]
            .filter(([, recs]) => recs.some((r) => (r.gates ?? []).some((g) => /^GATED/.test(g.verdict)))).map(([l]) => `level_${l}`));
        const lureFree = (x) => {
            if (!x.oneWay || !lureLevels.has(x.region)) return false;
            const [from, to] = x.row.split('->');
            const back = regionOf(x.region).subgraph.internal_exits.find((e) => e.from === to && e.to === from);
            return back !== undefined && back.access_rule !== undefined && JSON.stringify(back.access_rule).includes('Progressive Shield');
        };
        expect(lureLevels.size).toBeGreaterThan(0);
        expect(ruleless.filter((x) => !modelFree(x) && !fall(x) && !noHitFree(x) && lureFree(x)).map((x) => `${x.region} ${x.row}`).sort())
            // measured at the tip: L40's and L54's free sides were passed by the re-closing-lock reading below; named here.
            // ⛓ tile-dead-prune: 5 -> 4, 'level_54 r18c15->r20c6' went with its pruned (dead) end; ⛓ tile-dead-kept-cleanup:
            //   4 -> 3, L98's r3c3 -> r2c4 went with r2c4 (dead, pruned).
            .toEqual(['level_40 r26c13->r30c10', 'level_40 r30c10->r31c8', 'level_40 r35c20->r31c8']);
        expect(deadSubRegions.map((d) => d.name)).toContain('level_54__r20c6');
        const throughOneSided = (x) => x.oneWay && oneSidedLevels.has(x.region) && !reclosingLevels.has(x.region) && !lureFree(x);
        expect(ruleless.filter((x) => !modelFree(x) && !fall(x) && !noHitFree(x) && throughOneSided(x)).map((x) => `${x.region} ${x.row}`))
            .toEqual(['level_11 r4c2->r0c2', 'level_25 r7c6->r2c7', 'level_38 r8c9->r0c9']);
        // ⛓ rules-axe-arc-build: and the FREE direction of a SpinningAxe's spin-direction gate (⚖ the maintainer 2026-11-28: the axe
        // "is intended to block travel in that direction") — one-way, its reverse the blocked direction, priced (the sword
        // dash, the Dark Suit's lava detour). Read off the producer's own census, never typed. (A reverse that is absent is
        // not claimed here: L71's r11c7 -> r0c6 is its re-closing lock's free side, below.)
        const axeLevels = new Set([...playthroughAxeArcCensus].filter(([, v]) => v.gates.length > 0).map(([l]) => `level_${l}`));
        const axeFree = (x) => {
            if (!x.oneWay || !axeLevels.has(x.region)) return false;
            const [from, to] = x.row.split('->');
            const back = regionOf(x.region).subgraph.internal_exits.find((e) => e.from === to && e.to === from);
            return back !== undefined && back.access_rule !== undefined;
        };
        expect(axeLevels.size).toBeGreaterThan(0);
        expect(ruleless.filter((x) => !modelFree(x) && !fall(x) && !noHitFree(x) && !lureFree(x) && !throughOneSided(x) && axeFree(x)).map((x) => `${x.region} ${x.row}`).sort())
            // ⛓ tile-dead-prune: 4 -> 2, 'level_61 r0c7->r5c10' and 'level_61 r5c10->r6c12' went with their pruned (dead) end.
            .toEqual(['level_61 r0c7->r6c12', 'level_71 r0c6->r6c16']);
        expect(deadSubRegions.map((d) => d.name)).toContain('level_61__r5c10');
        // ⛓ rules-l8-weapon (⚖ the maintainer 2026-12-31): and the FREE side of a sand trap's cut — one-way, the side whose button arms
        // the arrows that kill it. Read off the producer's own record, never typed.
        const sandTrapFree = (x) => x.oneWay && (playthroughSandTrapCuts.get(Number(x.region.slice('level_'.length))) ?? [])
            .some((c) => c.free.length > 0 && c.gated.length > 0);
        expect(ruleless.filter((x) => !modelFree(x) && !fall(x) && sandTrapFree(x)).map((x) => `${x.region} ${x.row}`)).toEqual(['level_8 r1c6->r6c6']);
        const rest = ruleless.filter((x) => !modelFree(x) && !fall(x) && !noHitFree(x) && !lureFree(x) && !throughOneSided(x) && !axeFree(x) && !sandTrapFree(x));
        expect(rest.filter((x) => !reclosingLevels.has(x.region))).toEqual([]);
        expect(rest.every((x) => x.oneWay)).toBe(true);
    });

    it('the pockets only a sealed row reached are pruned (L66 r1c2, L93 r1c0 / r1c13)', () => {
        expect(regionOf('level_66').subgraph.sub_regions).toEqual(['r5c4', 'r9c8']);
        // ⛓ tile-primitives-pixelmask-l86: + r5c7, building7's door into L98 (its mask leaves the door tile clear).
        expect(regionOf('level_93').subgraph.sub_regions).toEqual(['r5c7', 'r10c7', 'r14c7']);
    });

    // ⚠ NOT a probe that shares the subject's assumption: §5.17 called L93's four links "model-walkable" off a
    // flood that walked over its PITS. The model's own collision does not know a pit is a fall; the analyzer's
    // grid does, and the pit cells are excluded here.
    it('L93: the model reaches the corner pockets ONLY across the pit cells', () => {
        const level = MAP.levels.find((l) => l.level === 93);
        const grid = playthroughGridFor(level);
        const a = analyzeRegion({ region_id: 'level_93', exits: [], locations: [] }, grid, playthroughAnalyzerOptions);
        const tiles = (id) => a.components.find((c) => c.id === id).tiles;
        const target = new Set(tiles('r1c0').map((t) => t.join(',')));
        const hits = (enterable) => modelFloodTiles(level, tiles('r10c7'), enterable).some((t) => target.has(t.join(',')));
        expect(hits(() => true)).toBe(true);
        expect(hits((x, y) => grid.cells[y * grid.width + x].kind !== 'sink')).toBe(false);
    });

    it('rules darktrap-events: `avoid` keeps the box off a live contact body — L62\'s darktrap cuts the room in two; no avoid = as before', () => {
        const level = MAP.levels.find((l) => l.level === 62);
        const grid = playthroughGridFor(level);
        const free = (x, y) => ['open', 'manual'].includes(grid.cells[y * grid.width + x].kind);
        const bottom = [[3, 18]];  // L61 teleporter@112,0's landing (48,288)
        const top = '7,5';         // L64's landing (112,80)
        const trap = { x: 112, y: 208, right: 128, bottom: 224 };  // darktrap@112,208's contact rect
        const reached = (opts) => modelFloodTiles(level, bottom, free, opts).map((t) => t.join(','));
        expect(reached().includes(top)).toBe(true);
        expect(reached({ avoid: [trap] }).includes(top)).toBe(false);
        expect(reached({ avoid: [] })).toEqual(reached());
    });
});

describe('an exit no component reaches binds to the component the model reaches — or is refused by name', () => {
    // ⛓ RULES patched-set: L110's pit no longer ARRIVES in L0 — its descent fires these stairs, so the fall ends in
    // L2 (`seedlingPatchedSet.test.js`); the L0 landing was never a place to stand.
    it('L0\'s L2 stairs and its L2 arrival stand in r7c6, beside the start; no L110 pit arrives in L0', () => {
        const at = (id) => regionOf('level_0').exits.find((e) => e.exit_id === id).sub_region;
        expect(at('out_stairsdown_256_272')).toBe('r7c6');
        expect(at('in_L2_48_16')).toBe('r7c6');
        expect(regionOf('level_0').exits.filter((e) => e.exit_id.startsWith('in_pit_L110'))).toEqual([]);
    });

    it('refuses an unbound member of a SPLIT region by name, and passes an unsplit one', () => {
        const unbound = [{ kind: 'exit', id: 'out_x', tile: [1, 2] }];
        expect(() => refuseUnboundMembers({ region_id: 'level_9', subgraph: { sub_regions: ['a', 'b'] } }, unbound))
            .toThrow(/level_9 is split into sub-regions, and exit "out_x" at \[1,2\] binds to NO walkable component/);
        expect(() => refuseUnboundMembers({ region_id: 'level_52' }, unbound)).not.toThrow();
        expect(() => refuseUnboundMembers({ region_id: 'level_9', subgraph: {} }, [])).not.toThrow();
    });
});

// ⛓ The playthrough's FIRST AP goal must keep a route at sphere 0 (the planner's gate). The REAL StateManager
// (as the worker builds it) and the REAL PathFinder, over the committed rules.json; the bidirectional setting is
// the proxy's own derivation (exporter["1"] declares false). Before this slice the route was 10 hops through the
// sealed logical link `level_0__r7c6 -> level_0__r1c6`; now the stairs leave r7c6 itself.
describe('the Sword keeps its sphere-0 route (PathFinder over the real StateManager)', () => {
    it('level_0__r7c6 -> level_10 in 10 hops (L8 is two parts), the stairs taken straight from r7c6', async () => {
        const { StateManager } = await import('../../frontend/modules/stateManager/stateManager.js');
        const { StateManagerProxy } = await import('../../frontend/modules/stateManager/stateManagerProxy.js');
        const { evaluateRule } = await import('../../frontend/modules/shared/ruleEngine.js');
        const { workerLoggerInstance } = await import('../../frontend/app/core/universalLogger.js');
        const { PathFinder } = await import('../../frontend/modules/shared/pathfinder.js');
        const rules = JSON.parse(readFileSync(fileURLToPath(new URL(
            '../../frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json', import.meta.url)), 'utf8'));
        const sm = new StateManager(evaluateRule, workerLoggerInstance);
        sm.loadFromJSON(structuredClone(rules), '1');
        const sd = sm.getStaticGameData();
        const snap = sm.getSnapshot();
        expect(Object.values(snap.inventory).every((n) => n === 0)).toBe(true);
        const bidir = StateManagerProxy.prototype.getEffectiveBidirectionalSetting.call({ staticDataCache: sd });
        expect(bidir).toMatchObject({ assumeBidirectional: false, source: 'explicit' });
        expect(sd.locations.get('Level 010 - Sword').parent_region_name).toBe('level_10');
        const pf = new PathFinder({
            getStaticData: () => sd, getLatestStateSnapshot: () => snap, getEffectiveBidirectionalSetting: () => bidir,
        });
        expect(pf.findPath('level_0__r7c6', 'level_10')).toEqual({
            steps: ['level_0__r7c6', 'level_2', 'level_3__r0c4', 'level_4', 'level_5__r1c5', 'level_6', 'level_7',
                'level_8__r1c6', 'level_8__r6c6', 'level_9', 'level_10'],
            nextExit: 'level_0__r7c6 -> level_2',
            length: 10,
        });
        // what lies past a gate is no sphere-0 place: L0's house-door pocket r6c5 stands behind its breakable rock.
        expect(sd.regions.has('level_0__r6c5')).toBe(true);
        expect(pf.findPath('level_0__r7c6', 'level_0__r6c5')).toBeNull();
    }, 60_000);
});
