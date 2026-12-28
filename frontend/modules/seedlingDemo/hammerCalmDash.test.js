/**
 * SEEDLING HAMMER-PHASE L12-DASH-2 (`DASH_CALM_LEG`; ⚖ the maintainer 2026-12-27) — a long straight walk may dash in a
 * room with no enemy but punchers, unless a puncher leaves the roster on that walk. The rows walk L26 (two punchers, a
 * 239-tick climb between them) and L12 (one, far from the long column).
 *
 * MUTANTS, each caught here:
 *  (a) `calmDashRoom` reads `strikeBodies` alone (no census)         -> 'what is calm' (turrets, hazards)
 *  (b) `rosterHolds` always true                                      -> 'a try on which a puncher is killed'
 *  (c) `rosterHolds` ignores the tile under a body                    -> 'a body on a tile that removes it'
 *  (d) `calm` does not reach `dashLegPrecheck`                        -> 'L12: the long column'
 *  (e) `calm` ignores the switch                                      -> 'OFF'
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DEFAULT_TOLERANCE } from './botDriverV1.js';
import { drive } from './botDriverV2.js';
import { createLevelRun } from './levelRun.js';
import { atlasLevelSource } from './levelSource.js';
import { ROLES } from './levelWorld.js';
import {
    PREVIEW_AGREEMENT_BOUND, calmDashRoom, planSwordDash, previewWalk, rosterHolds, strikePolicyFor, withDashCalmLeg,
    withDashLegPrecheck, withSolveDeadline,
} from './solverBot.js';

const MAP = JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'));
const runIn = (level, x, y, items = {}) => createLevelRun({
    levelSource: atlasLevelSource(), boot: { level, x, y }, noclip: false, noHazards: [], noDamage: false, grants: [],
    persistence: [], despawn: [], equips: [], pins: ['dead_frames'], save: { totem_parts: [], keys: [], seal_parts: [] },
    rng: null, seam: { items: { hasSword: true, ...items } }, roles: ROLES,
});
/** L26's climb between its two punchers. */
const l26 = (items) => runIn(26, 64, 304, items);
const CLIMB = [{ x: 72, y: 40 }];
/** L12's long column, far from its puncher. */
const l12 = () => runIn(12, 208, 432);
const COLUMN = [{ x: 216, y: 776 }];

const plan = (on, run, wps, opts = {}) => withDashCalmLeg(on, () => planSwordDash(run, wps, { tolerance: DEFAULT_TOLERANCE, ...opts }));
const kindsOf = (d) => new Set(d.candidates.map((c) => (c.certified ? 'certified' : c.kind)));
/** The scan stopped at its first accepted window (`DASH_KEEP_PARTIAL`), so the dashed walk stays long. */
function firstWindow(run, wps, from = 0) {
    let asks = 0;
    let last = null;
    for (let stop = 5 + from; stop < 400; stop += 4) {
        asks = 0;
        last = withSolveDeadline({ shouldStop: () => (asks += 1) > stop }, () => plan(true, run(), wps));
        if (last.plan) return last;
    }
    return last;
}

describe('DASH_CALM_LEG — what is calm', () => {
    it('no enemy but punchers, or none at all; the census decides, not the stepped bodies', () => {
        expect(calmDashRoom(l12())).toBe(true);
        expect(calmDashRoom(l26())).toBe(true);
        expect(calmDashRoom(runIn(0, 80, 128))).toBe(true);
        // bobs, which can die: not calm
        expect(calmDashRoom(runIn(14, 160, 64))).toBe(false);
        // every other room of the census the atlas holds: never calm with another enemy or a hazard that hurts
        let bodiless = 0;
        for (const { level } of MAP.levels) {
            const run = runIn(level, 80, 80);
            const { enemies, hazards } = run.world.combat;
            const only = enemies.every((e) => e.tag === 'puncher') && hazards.every((h) => h.tag === 'pull');
            if (!only) expect([level, calmDashRoom(run)]).toEqual([level, false]);
            if (!only && run.entities('strikeBodies').every((b) => b.tag === 'puncher')) bodiless += 1;
        }
        // rooms the stepped bodies alone would have called calm
        expect(bodiless).toBeGreaterThan(0);
    }, 120_000);

    it('a body that arrived later, a shake writer, a scripted fight or a missing census: not calm', () => {
        const run = l12();
        const wrap = (over) => new Proxy(run, { get: (t, k) => (k in over ? over[k] : t[k]) });
        const entities = (family, value) => (f) => (f === family ? value : run.entities(f));
        expect(calmDashRoom(wrap({}))).toBe(true);
        expect(calmDashRoom(wrap({ entities: entities('strikeBodies', [{ id: 'bob@0,0', tag: 'bob' }]) }))).toBe(false);
        expect(calmDashRoom(wrap({ shakeWritersHere: ['rockFallLanding'] }))).toBe(false);
        expect(calmDashRoom(wrap({ entities: entities('bobBoss', new Map([['rock', {}]])) }))).toBe(false);
        expect(calmDashRoom(wrap({ entities: entities('lightsFight', { bodies: [] }) }))).toBe(false);
        expect(calmDashRoom(wrap({ world: { combat: null } }))).toBe(false);
    });
});

describe('DASH_CALM_LEG — the scan', () => {
    it('OFF, both long walks get no dash; ON, both do', () => {
        const off12 = plan(false, l12(), COLUMN);
        expect(off12.plan).toBeNull();
        expect(off12.why).toMatch(/^DASH_LEG_PRECHECK: /);
        // L26 without the pre-check: every try is played, and refused for the bound
        const off26 = withDashLegPrecheck(false, () => plan(false, l26(), CLIMB));
        expect(off26.baseline).toBeGreaterThan(PREVIEW_AGREEMENT_BOUND);
        expect([off26.plan, [...kindsOf(off26)]]).toEqual([null, ['leg-bound']]);
        for (const [run, wps] of [[l12, COLUMN], [l26, CLIMB]]) {
            const on = plan(true, run(), wps);
            expect(on.plan).not.toBeNull();
            expect(on.ticks).toBeLessThan(on.baseline);
        }
    }, 120_000);

    it('a try on which a puncher is killed keeps the bound', () => {
        // the dark sword kills in two hits
        const on = plan(true, l26({ hasDarkSword: true }), CLIMB);
        const bound = on.candidates.filter((c) => c.kind === 'leg-bound');
        expect(bound.length).toBeGreaterThan(0);
        for (const c of bound) {
            const run = l26({ hasDarkSword: true });
            const accepted = on.windows.filter((w) => w.at + 20 <= c.at);
            const ticks = new Set([...accepted, { at: c.at, prefix: c.prefix }].flatMap((w) => w.prefix.map((d) => w.at + d)));
            const walk = previewWalk(run, CLIMB, DEFAULT_TOLERANCE, { strike: strikePolicyFor(run, { dashPlan: { ticks } }) });
            expect(walk.samples).toHaveLength(c.ticks);
            expect(rosterHolds(run, walk)).toBe(false);
        }
        // the plain sword needs three hits: nobody dies, and nothing is refused for the bound
        expect(kindsOf(plan(true, l26(), CLIMB)).has('leg-bound')).toBe(false);
    }, 120_000);

    it('a body on a tile that removes it does not hold the roster', () => {
        const run = l12();
        const walk = previewWalk(run, COLUMN, DEFAULT_TOLERANCE, { strike: strikePolicyFor(run) });
        expect(rosterHolds(run, walk)).toBe(true);
        const at = (x, y) => ({ samples: walk.samples.map((s, i) => (i === 40
            ? { ...s, chasers: s.chasers.map((b) => ({ ...b, x, y })) } : s)) });
        const tile = (type) => {
            for (let ty = 0; ty < 60; ty += 1) for (let tx = 0; tx < 40; tx += 1) {
                if (run.world.nearestWalkableTile(tx * 16 + 8, ty * 16 + 8)?.t === type) return [tx * 16 + 8, ty * 16 + 8];
            }
            throw new Error(`L12 has no tile ${type}`);
        };
        expect(rosterHolds(run, at(...tile(6)))).toBe(false); // the pit
        expect(rosterHolds(run, at(...tile(1)))).toBe(false); // water
        // and one that is gone, or dying
        expect(rosterHolds(run, { samples: [{ chasers: [] }] })).toBe(false);
        expect(rosterHolds(run, { samples: [{ chasers: walk.samples[0].chasers.map((b) => ({ ...b, dying: true })) }] })).toBe(false);
    }, 60_000);

    it('a room with an enemy that can die keeps the bound', () => {
        const run = () => runIn(14, 160, 64);
        const wps = [{ x: 24, y: 72 }];
        const strip = (d) => JSON.stringify([d.plan, d.baseline, d.candidates, d.why]);
        const three = (on) => { let n = 0; return withSolveDeadline({ shouldStop: () => (n += 1) > 9 }, () => plan(on, run(), wps)); };
        expect(strip(three(true))).toBe(strip(three(false)));
    }, 60_000);

    it('a dangerous dash is still refused: the caller\'s certificate decides', () => {
        let asks = 0;
        const on = withSolveDeadline({ shouldStop: () => (asks += 1) > 60 },
            () => plan(true, l26(), CLIMB, { certify: (samples) => samples.find((s) => s.y < 200) ?? null }));
        expect(on.plan).toBeNull();
        expect(kindsOf(on).has('danger')).toBe(true);
        expect(kindsOf(on).has('certified')).toBe(false);
    }, 120_000);
});

describe('DASH_CALM_LEG — the preview and the drive agree over a leg past the bound', () => {
    /** Keys, positions and the bodies the policy is handed, tick by tick, both sides of one certified plan. */
    function both(mk, wps, dash) {
        const spy = (run, rows) => {
            const p = strikePolicyFor(run, { dashPlan: dash.plan });
            const decide = p.decide.bind(p);
            p.decide = (state, bodies, tick, held, opts) => {
                const out = decide(state, bodies, tick, held, opts);
                rows.push(JSON.stringify([tick, state.x, state.y, [...out.held].sort(),
                    bodies.map((b) => [b.id, b.x, b.y, b.hits, b.hitsTimer].join(' ')).sort()]));
                return out;
            };
            return p;
        };
        const previewed = [];
        const driven = [];
        const a = mk();
        const walk = previewWalk(a, wps, DEFAULT_TOLERANCE, { strike: spy(a, previewed) });
        const b = mk();
        const strike = spy(b, driven);
        for (const wp of wps) {
            drive(b, wp, [], { until: 'arrival', tolerance: DEFAULT_TOLERANCE, maxTicks: 1000, what: 'the calm walk',
                avoidVolumes: [], strike });
        }
        return { previewed, driven, walk, hits: b.ledger('playerHits').length };
    }

    it.each([['L12, the puncher far away', l12, COLUMN], ['L26, two punchers chasing and struck', l26, CLIMB]])('%s', (_, mk, wps) => {
        const dash = firstWindow(mk, wps);
        expect(dash.plan).not.toBeNull();
        expect(Math.max(...dash.legs)).toBeGreaterThan(PREVIEW_AGREEMENT_BOUND);
        const r = both(mk, wps, dash);
        expect(r.previewed).toHaveLength(dash.ticks);
        expect(r.driven).toEqual(r.previewed);
    }, 120_000);
});
