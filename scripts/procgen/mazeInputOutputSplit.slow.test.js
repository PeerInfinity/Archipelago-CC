/**
 * THE INPUT/OUTPUT SPLIT, red-first (session tile-rules-automation-r-a2, ⚖ the maintainer 2026-11-03 "3: Both at once"; the
 * designer's GO, condition 5; rules-4's review). The maze worlds copy ONLY the overlay's hand terms
 * (`handInputsFor` = `OV.handExitTerms` + `OV.handLocationTerms`); a charge the rules producer COMPOSED from the grid is
 * derived by walking the grid. Three plants, each read back with the echo method (`seedlingEchoSentinels.js`):
 *   - a sentinel in a COMPOSED atlas charge (L49's necessary Swim, `chargeNecessaryApproaches`; L19 Boss Key 0's
 *     `chargeSealedLocation`) must NOT reach a payload;
 *   - the analyzer's PRICING output (the binder the producer composes from), planted test-only, must not move a payload byte;
 *   - a sentinel in a HAND term (L82's CHARGED_DOORS row, L19 Shieldspire's LOCATION_GUARDS row) MUST reach one.
 * Expectations are the overlay's own tables (counted from them, never from this code). Default tier, on purpose
 * (rules-4): a later rules slice that composes onto a guarded location is caught here.
 * ⛓ tile-k-bprime-main (⚖ rules-17, a named companion): moved to the SLOW tier, which also runs on every push
 * (`JavaScript Unit Tests (slow Vitest shard k/N)`), so rules-4's reason holds. Its first compile pays the producer's per-process
 * whole-atlas build (the staleness guard in `wholeEventLayer`), 83% of the row's 60 s on main and over it under K-b′'s
 * lure walks; run serially, it has the CPU to itself. It uses the slow tier's own limit, 120 s
 * (⚖ the maintainer 2026-12-15): the L49 row takes 18–40 s in CI but about 61 s on a slower machine.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPlaythroughMaze, handInputsFor, LEVELS, plainLevelWorldFits } from './make-seedling-playthrough-maze.mjs';
import { plantEchoSentinels, findEchoes } from './seedlingEchoSentinels.js';
import * as OV from '../../frontend/modules/flashPanel/seedlingPlaythroughOverlay.js';

const ATLAS = JSON.parse(readFileSync(new URL('../../frontend/modules/flashPanel/atlases/seedling-playthrough.json', import.meta.url), 'utf8'));
const compile = (levels, opts = {}) => JSON.parse(buildPlaythroughMaze({ levels, embedSphereLog: false, ...opts }).text);
const echoesOf = (levels) => findEchoes(compile(levels, { plant: plantEchoSentinels }), compile(levels));
const payloads = (doc) => JSON.stringify(Object.values(doc.preset_sidecars['1']).map((sc) => sc.playable_payload ?? null));

describe('the hand inputs are the overlay\'s tables, and nothing else', () => {
    const hand = handInputsFor(ATLAS);
    it('one exit term per CHARGED_DOORS row and per connection of a DEATH_EXIT_ARENAS level; one location term per LOCATION_GUARDS row', () => {
        const arenaConns = OV.DEATH_EXIT_ARENAS.flatMap((a) => ATLAS.vanilla_layout.connections
            .filter((c) => c.from[0] === `level_${a.level}` || c.to[0] === `level_${a.level}`).map((c) => c.from.join('/')));
        expect([...hand.exits.keys()].sort()).toEqual([...new Set([...OV.CHARGED_DOORS.map((d) => `level_${d.level}/${d.exitId}`), ...arenaConns])].sort());
        expect(hand.locations.size).toBe(Object.keys(OV.LOCATION_GUARDS).length);
    });
});

describe('red-first: a COMPOSED charge never reaches a world; a HAND term always does', () => {
    it('L49\'s necessary Swim (composed) is not copied: its exit is derived', () => {
        const e = echoesOf(['level_49', 'level_50']);
        expect(e.byKind.ex).not.toContain('level_49/out_teleporter_32_128');
        expect(e.byKind.ex).toEqual([]);
    });
    it('L19: Boss Key 0\'s composed sealed-location charge is not copied; Shieldspire\'s LOCATION_GUARDS term is', () => {
        const e = echoesOf(['level_19']);
        expect(e.byKind.loc).toEqual(['level_19/Level 019 - Shieldspire']);
    });
    it('L82\'s CHARGED_DOORS term is copied (a hand input the world must carry)', () => {
        const e = echoesOf(['level_82', 'level_96']);
        expect(e.byKind.ex).toContain('level_82/out_teleporter_144_0');
        expect(e.byKind.ex).toContain('level_96/out_teleporter_32_64');
    });
    it('MUTANT: an exit the hand terms do not name, planted in the hand source, IS carried — the read-back can fail', () => {
        const doc = compile(['level_49', 'level_50'], {
            plant: (x) => { plantEchoSentinels(x); x.hand.exits.set('level_49/out_teleporter_32_128', { rule: 'Has', args: { item_name: '⟦echo|ex|level_49/out_teleporter_32_128⟧' } }); },
        });
        expect(findEchoes(doc, compile(['level_49', 'level_50'])).byKind.ex).toEqual(['level_49/out_teleporter_32_128']);
    });
    it('RULE-LESS rows are planted too: a per-sub-region crossing with no access_rule (L52\'s falls, copied open) reads as an echo', () => {
        // ⛓ session tile-rules-automation-r-a3 (designer GO; rules-4 PASS): the plant used to skip a row with no rule, so a kept-plain
        // world that copies an ABSENT rule as an open crossing read as derived True_ — an echo the sentinel could not see.
        // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): L94's crossing was the one the preset itself copied; its strip is
        // pruned and no level is kept per sub-region any more, so the row runs on the switch that still takes that path.
        const rows = ATLAS.regions.find((r) => r.region_id === 'level_52').subgraph.internal_exits.filter((x) => x.access_rule === undefined);
        expect(rows.length).toBeGreaterThan(0);
        const perSubRegion = { plainLevelWorlds: false };
        const e = findEchoes(compile(['level_52'], { plant: plantEchoSentinels, ...perSubRegion }), compile(['level_52'], perSubRegion));
        for (const x of rows) {
            expect(e.byKind.ix).toContain(`level_52/${x.from}->${x.to}`);
            expect(e.elements).toContain(`level_52__${x.from}|level_52__${x.from} -> level_52__${x.to}`);
        }
    });
    it('the analyzer\'s PRICING output does not move a payload byte (L12 one level world, L56 and L49 plain)', () => {
        const levels = ['level_12', 'level_49', 'level_50', 'level_56', 'level_52', 'level_57'];
        const KEY = { key: 4 };   // a condition that RESOLVES (Yellow Key): an unknown one would resolve to null, silently
        const plantBinder = (_region, analysis) => {
            for (const b of analysis.bindings ?? []) {
                if (b.conditionSets) b.conditionSets = b.conditionSets.map(() => ({ conditions: [KEY] }));
                if (b.necessary) b.necessary = [KEY];
                if (b.sealedIn) b.sealedIn = { ...b.sealedIn, conditions: [KEY] };
            }
            for (const c of analysis.crossings ?? []) if (c.conditionSets) c.conditionSets = c.conditionSets.map(() => ({ conditions: [KEY] }));
        };
        expect(payloads(compile(levels, { analysisHook: plantBinder }))).toBe(payloads(compile(levels)));
    });
});

describe('which plain levels become level worlds: the item-axis test, not a list', () => {
    // A level that starts failing (or passing) a test shows up here by name.
    it('every plain multi-sub-region level is one level world: none is kept per sub-region', () => {
        const { report, levelWorlds } = buildPlaythroughMaze({ levels: LEVELS, embedSphereLog: false });
        // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): L94 was the last one kept (r2c16 <-> r3c4 crosses TreeLarge's per-pixel
        // mask, which the physics model prices and the grid cannot); r3c4 is pruned, so it is ONE level world.
        expect(report.maze_notes.filter((n) => n.kind === 'plain_kept_per_sub_region').map((n) => `${n.region_id}: ${n.message}`)).toEqual([]);
        expect(report.maze_notes.some((n) => n.kind === 'plain_level_world' && n.region_id === 'level_94')).toBe(true);
        // ⛓ L20 (session tile-rules-automation-r-a4b, ⚖ the maintainer 2026-11-08 "A: R-A4b sided openers (Recommended)"): its ButtonRoom latches
        // lock@32,80 and stands behind a ShieldLock; with the sided-opener primitive the press is laid and L20 is ONE level world.
        expect(report.maze_notes.some((n) => n.kind === 'level_world' && n.region_id === 'level_20')).toBe(true);
        // ⛓ L12 (session tile-l12-one-world, ⚖ the maintainer 2026-11-04 "A: Build after R-A3 (Recommended)"): 15 items, 32,768 lattice
        // points, inside the learner's memory bound (`LEVEL_WORLD_MAX_POINTS`) — the ONE level that bound admits past the rank
        // walk's 2^12; until then it was kept per sub-region "over the lattice cap 12".
        expect(levelWorlds.get('level_12')).toBe(true);
        // ⛓ rules-k-exempt-fix: 19 -> 18. L74 is still ONE level world, but no longer by this test: K's step off the L75 landing
        // splits its doorway member r8c1, whose crossings share exit tile (2,9), so it projects as a level world by colliding crossings.
        // ⛓ rules-ap-chest-solid: 19 -> 20, L11 (split in two by its one-sided AP chest) is a plain level world.
        // ⛓ rules-remerge-chest (the chest re-merged onto main e2403ea6b4): 18 -> 19, the chest's L11 on main's count.
        expect(report.maze_notes.some((n) => n.kind === 'colliding_crossings' && n.region_id === 'level_74')).toBe(true);
        // ⛓ rules-axe-arc-build: 19 -> 18. L61 is still ONE level world, but no longer a PLAIN one: its axe-arc pocket rows
        // (r0c7 -> r6c12 at [8,6], r5c10 <-> r6c12) share exit tiles, so it is projected by the colliding-crossings arm.
        // ⛓ rules-remerge-axe (rules-axe-arc-build, the SpinningAxe spin-direction gates, re-merged onto main 88a2e6bd7a): 19 -> 18 on main's count.
        // ⛓ tile-k-bprime-lure (K-b′, the moving lure's entry gates; measured at the tip): 18 -> 19, L98 (split at its jellyfish's K-b′ gate into r2c4 + r3c3) is a plain level world.
        // ⛓ tile-dead-prune (59 dead sub-regions pruned; 8 kept so the maze projects as before): 19 -> 27. L29, L45, L47, L51,
        //   L54, L61, L87 and L99 are still ONE level world each, but by this test now: the rows that collided at a shared exit
        //   tile were a pruned member's, so the colliding-crossings arm (16 -> 8) no longer takes them. Their payloads are
        //   unchanged (seedlingDeadPruneProjection.slow.test.js compares every level against the pre-prune projection).
        // ⛓ tile-dead-kept-cleanup (⚖ the maintainer 2026-12-16 "Remove all 8", uuid 516f339f): 27 -> 28. L115 is still ONE level world,
        //   but by this test now: its row r9c4 -> r4c4 shared the exit tile [4,8] only with r9c4 -> r2c2, and r2c2 is pruned, so the
        //   colliding-crossings arm (8 -> 7) no longer takes it. Its payload loses r2c2's shared_world membership and nothing else.
        // ⛓ level94-one-level1 (⚖ the maintainer 2026-12-30): 28 -> 29, L94 joins them (it was the one level kept per sub-region).
        expect(report.maze_notes.filter((n) => n.kind === 'plain_level_world').length).toBe(29);
        expect(report.maze_notes.some((n) => n.kind === 'plain_level_world' && n.region_id === 'level_61')).toBe(true);
        expect([...levelWorlds.values()].filter((v) => v !== true)).toEqual([]);
    });
    it('the PLANTED compile takes the true compile\'s level-world decisions (a bound between L12\'s true and planted axes)', () => {
        // ⛓ session tile-l12-one-world (latent since R-A2; found by tile-l12-level-world): the echo plant REPLACES rules, so L12's
        // planted payload carries 17 axis items (its two hand sentinels in, nothing out) where the true one carries 15. A bound
        // between them (2^16 points) makes the true compile ONE world; the planted compile must follow it — deciding on its own
        // axis it kept L12 per sub-region, and the probe read the one-world pairs as echoed. RED on the pre-fix compile.
        // L83 too: L12's teleporter exit to it is wired only then, and its hand rule is the second planted sentinel (L12 alone: 16).
        const levels = ['level_12', 'level_83'];
        const bound = 2 ** 16;
        const truth = buildPlaythroughMaze({ levels, embedSphereLog: false, levelWorldBound: bound });
        expect(truth.levelWorlds.get('level_12')).toBe(true);
        const planted = buildPlaythroughMaze({ levels, plant: plantEchoSentinels, embedSphereLog: false, levelWorldBound: bound });
        expect(planted.levelWorlds.get('level_12')).toBe(true);
        const doc = JSON.parse(planted.text);
        expect(doc.preset_sidecars['1'].level_12__r0c19.playable_payload.shared_world).toBeTruthy();
        // and the planted payload really is over the bound by itself (so the inheritance, not the bound, decides it)
        expect(plainLevelWorldFits({ sidecars: doc.preset_sidecars['1'] }, { maxPoints: bound })).not.toBe(true);
    });
});
