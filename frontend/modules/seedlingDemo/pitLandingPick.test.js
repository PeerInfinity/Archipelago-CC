/**
 * seedlingDemo/pitLandingPick.test — ⛓⛓⛓ SEEDLING HAMMER-PHASE L16 PIT: the fast rows of `PIT_LANDING_PICK` (ON by default
 * since the speed-pit flip, ⚖ the maintainer 2026-12-16).
 * The switch's defaults and the three pure helpers, on a synthetic world. The solves are `pitLandingPick.slow.test.js`.
 * Report: `CC/docs/cloud-reports/seedling-hammer-l16-pit.md`.
 */
import { describe, expect, it } from 'vitest';

import {
    PIT_LANDING_PICK, PIT_LANDING_PICK_COUNTS, PIT_LANDING_PICK_DEFAULT, landingHits, pickPitLanding, pitExitRows,
    pitExitsField, pitLandingPickMapperOn, pitLandingSiblings, pitSiblingAllow, pitSiblingTiles, pitSiblingsField,
    resetPitLandingPickCounts, withPitLandingPick,
} from './pitLandingPick.js';
import { SOLVER_ENV_NAMES } from './solverEnvChannel.js';

const ENV = globalThis.process?.env ?? {};
const pitAt = (tx, ty) => ({ tx, ty, rect: { x: tx * 16, y: ty * 16, w: 16, h: 16 } });

describe('hammer-phase L16 PIT — PIT_LANDING_PICK, the fast rows', () => {
    it('ships ON, `=0` in the env alone turns it off, and the worker channel knows its name', () => {
        expect(PIT_LANDING_PICK_DEFAULT).toBe(true);
        expect(PIT_LANDING_PICK.enabled).toBe(ENV.SEEDLING_PIT_LANDING_PICK !== '0');
        withPitLandingPick(true, () => expect(PIT_LANDING_PICK.enabled).toBe(true));
        withPitLandingPick(false, () => expect(PIT_LANDING_PICK.enabled).toBe(false));
        expect(SOLVER_ENV_NAMES).toContain('SEEDLING_PIT_LANDING_PICK');
    });

    it('withPitLandingPick restores the previous value after a throw', () => {
        const was = PIT_LANDING_PICK.enabled;
        expect(() => withPitLandingPick(!was, () => { throw new Error('x'); })).toThrow('x');
        expect(PIT_LANDING_PICK.enabled).toBe(was);
    });

    it('pitLandingSiblings: the other pits that fall to the goal pit\'s level, nearest first, a lethal pit skipped', () => {
        const world = { pitTiles: [pitAt(2, 2), pitAt(3, 2), pitAt(2, 3), pitAt(4, 2), pitAt(9, 9), pitAt(3, 3)] };
        // (9,9) falls elsewhere; (4,2) is lethal (its fall throws)
        const fallTo = ({ x, y }) => {
            if (x === 9 * 16 + 8 && y === 9 * 16 + 8) return 7;
            if (x === 4 * 16 + 8) throw new Error('lethal');
            return 5;
        };
        expect(pitLandingSiblings(world, { tx: 2, ty: 2 }, fallTo).map((p) => [p.tx, p.ty])).toEqual([[3, 2], [2, 3], [3, 3]]);
        expect(pitLandingSiblings(world, { tx: 2, ty: 2 }, fallTo, 2).map((p) => [p.tx, p.ty])).toEqual([[3, 2], [2, 3]]);
        expect(pitLandingSiblings(world, { tx: 2, ty: 2 }, fallTo)[0]).toEqual({ tx: 3, ty: 2, cx: 56, cy: 40 });
        // the goal's own pit absent, or lethal: no sibling is a crossing to compare against
        expect(pitLandingSiblings(world, { tx: 0, ty: 0 }, fallTo)).toEqual([]);
        expect(pitLandingSiblings(world, { tx: 4, ty: 2 }, fallTo)).toEqual([]);
    });

    it('landingHits: only the hits from the index on, in the destination level', () => {
        const hits = [{ t: 3, level: 16, source: 'chaser', id: 'a' }, { t: 9, level: 16, source: 'chaser', id: 'b' },
            { t: 12, level: 17, source: 'chaser', id: 'c', extra: 1 }];
        expect(landingHits(hits, 1, 17)).toEqual([{ t: 12, level: 17, source: 'chaser', id: 'c' }]);
        expect(landingHits(hits, 1, 16)).toEqual([{ t: 9, level: 16, source: 'chaser', id: 'b' }]);
        expect(landingHits(null, 0, 17)).toEqual([]);
    });

    it('pickPitLanding: acceptable only; a clear look-ahead first; then the fewest ticks; then the first', () => {
        const r = (tile, ok, ticks, settleHits) => ({ tile, ok, ticks, settleHits });
        expect(pickPitLanding([r('a', false, 10, 0)])).toBeNull();
        expect(pickPitLanding([r('a', true, 120, 0), r('b', true, 109, 1), r('c', true, 110, 0)]).tile).toBe('c');
        expect(pickPitLanding([r('a', true, 120, 2), r('b', true, 109, 1)]).tile).toBe('b');
        expect(pickPitLanding([r('a', true, 110, 0), r('b', true, 110, 0)]).tile).toBe('a');
    });

    // ⛓⛓ PIT PIN SOURCE GUARD (slice `seedling-hammer-pit-pin`): a crafted level shaped like a 3×3 pit block split over
    // three source sub-regions (each pit exit one tile, all to one target), in both sidecar shapes the presets use.
    const SPLIT = { A: [[1, 1], [2, 1], [1, 2]], B: [[3, 1], [2, 2], [3, 2], [3, 3]], C: [[1, 3], [2, 3]] };
    const splitRules = (perLevelShape = false) => {
        const regions = {};
        const sidecars = {};
        const rows = [];
        for (const [src, tiles] of Object.entries(SPLIT)) {
            regions[`lv__${src}`] = { exits: tiles.map((t, i) => ({ name: `lv__${src} -> next #${i}`, connected_region: 'next' })) };
            tiles.forEach((t, i) => rows.push({ src, t, i }));
        }
        regions.next = { exits: [] };
        if (perLevelShape) {
            sidecars.lv__A = { playable_payload: { level: 9, exits: rows.map(({ src, t, i }) => ({ exit_id: `lv__${src} -> next #${i}`,
                exitName: `lv__${src} -> next #${i}`, x: t[0], y: t[1], targetRegion: 'next', atlas_exit_id: `out_pit_${t[0]}_${t[1]}` })) } };
        } else {
            for (const src of Object.keys(SPLIT)) {
                sidecars[`lv__${src}`] = { playable_payload: { level: 9, exits: rows.filter((r) => r.src === src).map(({ t, i }) => ({
                    exit_id: `out_pit_${t[0]}_${t[1]}`, exitName: `lv__${src} -> next #${i}`, exit_tiles: [t], targetRegion: 'next' })) } };
            }
        }
        return { regions: { 1: regions }, preset_sidecars: { 1: sidecars } };
    };

    it.each([['per-sub-region sidecars', false], ['one per-level sidecar', true]])(
        'pitExitRows + pitSiblingTiles (%s): only the goal exit\'s own source sub-region and target', (_l, shape) => {
            const rows = pitExitRows(splitRules(shape), '1');
            expect(rows).toHaveLength(9);
            expect(new Set(rows.map((r) => r.source))).toEqual(new Set(['lv__A', 'lv__B', 'lv__C']));
            expect(pitSiblingTiles(rows, 'lv__B -> next #1')).toEqual(SPLIT.B);
            expect(pitSiblingTiles(rows, 'lv__C -> next #0')).toEqual(SPLIT.C);
            // not a pit exit / unknown name → no sibling (stricter)
            expect(pitSiblingTiles(rows, 'nope')).toEqual([]);
        });

    it('pitSiblingTiles: an unresolved source or a different target leaves the goal with no sibling / drops that exit', () => {
        const r = splitRules();
        r.regions[1].lv__B.exits[2].connected_region = 'elsewhere'; // (3,2) now leaves for another region
        const rows = pitExitRows(r, '1');
        expect(rows.find((x) => x.tiles[0][0] === 3 && x.tiles[0][1] === 2).target).toBeNull(); // the sidecar says 'next'
        expect(pitSiblingTiles(rows, 'lv__B -> next #2')).toEqual([]);
        expect(pitSiblingTiles(rows, 'lv__B -> next #0')).toEqual([[3, 1], [2, 2], [3, 3]]);
    });

    it('the rung\'s filter: a sibling from another source sub-region is refused (and counted); no field refuses every sibling', () => {
        const world = { pitTiles: Object.values(SPLIT).flat().map(([tx, ty]) => pitAt(tx, ty)) };
        const fallTo = () => 5;
        const rows = pitExitRows(splitRules(), '1');
        const goal = { kind: 'reach-pit', pit: { tx: 3, ty: 2 }, ...pitSiblingsField(rows, 'lv__B -> next #2') };
        resetPitLandingPickCounts();
        expect(pitLandingSiblings(world, goal.pit, fallTo).map((p) => [p.tx, p.ty])).toHaveLength(8); // OFF's view
        expect(PIT_LANDING_PICK_COUNTS.sourceRefused).toBe(0);
        expect(pitLandingSiblings(world, goal.pit, fallTo, 8, pitSiblingAllow(goal)).map((p) => [p.tx, p.ty]))
            .toEqual([[3, 1], [2, 2], [3, 3]]); // nearest first, then ty
        expect(PIT_LANDING_PICK_COUNTS.sourceRefused).toBe(5); // A's three, C's two
        expect(pitLandingSiblings(world, goal.pit, fallTo, 8, pitSiblingAllow({ kind: 'reach-pit', pit: goal.pit }))).toEqual([]);
        expect(PIT_LANDING_PICK_COUNTS.sourceRefused).toBe(13);
        resetPitLandingPickCounts();
        expect(PIT_LANDING_PICK_COUNTS.sourceRefused).toBe(0);
    });

    it('the mapper\'s switch read (main thread): OFF no field; the page URL or the switch turns it on', () => {
        const rules = splitRules();
        const on = { location: { search: '?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=1' } };
        const off = { location: { search: '' } };
        withPitLandingPick(false, () => {
            expect(pitLandingPickMapperOn(off)).toBe(false);
            expect(pitExitsField(rules, '1', off)).toEqual({});
            expect(pitSiblingsField(undefined, 'lv__A -> next #0')).toEqual({});
            expect(pitLandingPickMapperOn(on)).toBe(true);
            expect(pitExitsField(rules, '1', on).pitExits).toHaveLength(9);
        });
        withPitLandingPick(true, () => expect(pitExitsField(rules, '1', off).pitExits).toHaveLength(9));
    });

    it('the opt-out (main thread): `SEEDLING_PIT_LANDING_PICK=0` in the page URL turns the mapper off with the switch ON', () => {
        const rules = splitRules();
        const optOut = { location: { search: '?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=0' } };
        const other = { location: { search: '?seedlingSolverEnv=SEEDLING_DASH_DOOR_CHECK=0' } };
        withPitLandingPick(true, () => {
            expect(pitLandingPickMapperOn(optOut)).toBe(false);
            expect(pitExitsField(rules, '1', optOut)).toEqual({});
            expect(pitLandingPickMapperOn(other)).toBe(true);
            expect(pitLandingPickMapperOn({ location: { search: '' } })).toBe(true);
        });
    });

    it('the opt-out at load: the switch reads `=0` from the env, and from its own scope\'s URL (the worker\'s, the page\'s)', async () => {
        const { vi } = await import('vitest');
        const load = async () => { vi.resetModules(); return (await import('./pitLandingPick.js')).PIT_LANDING_PICK.enabled; };
        const env = process.env.SEEDLING_PIT_LANDING_PICK;
        const loc = Object.getOwnPropertyDescriptor(globalThis, 'location');
        try {
            delete process.env.SEEDLING_PIT_LANDING_PICK;
            expect(await load()).toBe(true);
            process.env.SEEDLING_PIT_LANDING_PICK = '0';
            expect(await load()).toBe(false);
            delete process.env.SEEDLING_PIT_LANDING_PICK;
            Object.defineProperty(globalThis, 'location', { value: { search: '?seedlingSolverEnv=SEEDLING_PIT_LANDING_PICK=0' },
                configurable: true, writable: true });
            expect(await load()).toBe(false);
        } finally {
            if (env === undefined) delete process.env.SEEDLING_PIT_LANDING_PICK; else process.env.SEEDLING_PIT_LANDING_PICK = env;
            if (loc) Object.defineProperty(globalThis, 'location', loc); else delete globalThis.location;
            vi.resetModules();
        }
    });
});
