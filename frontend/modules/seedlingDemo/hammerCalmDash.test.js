/**
 * SEEDLING HAMMER-PHASE L12-DASH-2 (`DASH_CALM_LEG`; ⚖ the maintainer 2026-12-27) — a long straight walk may dash in a
 * room with no enemy but punchers, unless a puncher leaves the roster on that walk. The rows walk L26 (two punchers, a
 * 239-tick climb between them) and L12 (one, far from the long column).
 *
 * MUTANTS, each caught here:
 *  (a) `calmDashRoom` reads `strikeBodies` alone (no census)         -> 'what is calm' (turrets, hazards)
 *  (b) `rosterHolds` always true                                      -> 'a try on which a puncher is killed'
 *  (c) `rosterHolds` ignores the tile under a body                    -> 'a body on a tile that removes it'
 *  (d) a pre-check cut ends the search in a calm room too               -> 'OFF', 'L12'
 *  (e) `calm` ignores the switch                                      -> 'OFF'
 * and for `DASH_RESUME` (a try resumed from a snapshot), all in 'every start tick' unless named:
 *  (f) the snapshot shares its chaser forecast instead of copying it
 *  (g) the resumed policy forgets what it remembered (`owed`, the aim)
 *  (h) the sword's window or the slash state is not carried
 *  (i) the ticks already spent on the waypoint are not carried        -> 'a corridor that stalls'
 *  (j) only the ticks played are counted as work                      -> 'the same work'
 *  (k) the pre-check is lifted although the undashed walk loses a puncher -> 'keeps the pre-check'
 *  (m) the scan without the bound is always returned                    -> 'the shorter of the two'
 *  (n) the scan without the bound counts as work                        -> 'counts no work'
 *  (o) that scan starts over instead of at the fork                     -> 'the common part'
 * and for `DASH_NEAR`:
 *  (p) the scan with the bound uses it too                              -> 'never longer than'
 *  (q) a try sooner at the corner is refused as well                    -> 'it refuses only'
 *  (r) a try sooner at the corner counts on its cut walk                -> 'played and certified whole'
 *  (l) a variable of the walk, the forecast or the policy left out of the snapshot -> 'nothing a preview remembers'
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DEFAULT_TOLERANCE } from './botDriverV1.js';
import { drive } from './botDriverV2.js';
import { createLevelRun } from './levelRun.js';
import { atlasLevelSource, levelSourceFromAtlas } from './levelSource.js';
import { ROLES } from './levelWorld.js';
import {
    PREVIEW_AGREEMENT_BOUND, PREVIEW_METER_COUNTS, calmDashRoom, planSwordDash, previewWalk, rosterHolds, strikePolicyFor, withDashCalmLeg,
    withDashLegPrecheck, withDashLegStop, withDashNear, withDashResume, withSolveDeadline,
} from './solverBot.js';
import { createRunForStaging } from './tapeRunner.js';

/** hammerDashShape's recorded L40 corridor: bobs, a bobsoldier, punchers and a live spit forecast. */
const PIT = JSON.parse(readFileSync(new URL('./fixtures/dash-shape/sweep-392-l40.json', import.meta.url), 'utf8'));
const l40 = () => createRunForStaging(PIT.staging, levelSourceFromAtlas({ levels: PIT.records }), { scratchPersistence: PIT.scratchPersistence });
const MAP = JSON.parse(readFileSync(new URL('../flashPanel/atlases/seedling-map.json', import.meta.url), 'utf8'));
const runIn = (level, x, y, items = {}) => createLevelRun({
    levelSource: atlasLevelSource(), boot: { level, x, y }, noclip: false, noHazards: [], noDamage: false, grants: [],
    persistence: [], despawn: [], equips: [], pins: ['dead_frames', 'sound'], save: { totem_parts: [], keys: [], seal_parts: [] },
    rng: null, seam: { items: { hasSword: true, ...items } }, roles: ROLES,
});
/** L26's climb between its two punchers. */
const l26 = (items) => runIn(26, 64, 304, items);
const CLIMB = [{ x: 72, y: 40 }];
/** L12's long column, far from its puncher. */
const l12 = () => runIn(12, 208, 432);
const COLUMN = [{ x: 216, y: 776 }];

// OFF is the control its rows are compared with try by try, so there every try is played whole (`DASH_LEG_STOP`, never asked in a calm room)
const plan = (on, run, wps, opts = {}) => {
    const ask = () => withDashCalmLeg(on, () => planSwordDash(run, wps, { tolerance: DEFAULT_TOLERANCE, ...opts }));
    return on ? ask() : withDashLegStop(false, ask);
};
const kindsOf = (d) => new Set(d.candidates.map((c) => (c.certified ? 'certified' : c.kind)));
/** `fn` as a request with `left` units, and a window of `dashWindow` tries in a row when given (jsRuntimeSolver's reads). */
const limited = (left, fn, dashWindow = null) => withSolveDeadline({ shouldStop: Object.defineProperties(() => false,
    { unitsLeft: { value: () => left }, dashWindow: { value: dashWindow } }) }, fn);
/** The scan stopped at its first accepted window, so the dashed walk stays long. */
function firstWindow(run, wps) {
    for (let left = 4; left < 400; left += 4) {
        const d = limited(left, () => plan(true, run(), wps));
        if (d.plan) return d;
    }
    return null;
}

/** Keys, positions and the bodies the policy is handed, tick by tick, both sides of one certified plan. */
function both(mk, wps, dash, avoidVolumes = []) {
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
            avoidVolumes, strike });
    }
    return { previewed, driven, walk, hits: b.ledger('playerHits').length };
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
        for (const family of ['bosses', 'bobBoss', 'lightsFight', 'lavaBossFight', 'tentacleBeastFight']) {
            for (const there of [[{}], new Map([['rock', {}]]), { bodies: [] }]) {
                expect([family, calmDashRoom(wrap({ entities: entities(family, there) }))]).toEqual([family, false]);
            }
            for (const none of [null, undefined, [], new Map()]) {
                expect([family, calmDashRoom(wrap({ entities: entities(family, none) }))]).toEqual([family, true]);
            }
        }
        expect(calmDashRoom(wrap({ world: { combat: null } }))).toBe(false);
    });
});

describe('DASH_CALM_LEG — the scan', () => {
    it('OFF, both long walks get no dash; ON, both do', () => {
        const off12 = plan(false, l12(), COLUMN);
        expect(off12.plan).toBeNull();
        expect(off12.why).toMatch(/^DASH_LEG_PRECHECK: /);
        // L26 without the pre-check: every try is played, and refused for the bound
        let asks = 0;
        const off26 = withDashLegPrecheck(false, () => withSolveDeadline({ shouldStop: () => (asks += 1) > 80 }, () => plan(false, l26(), CLIMB)));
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
        const on = withDashNear(false, () => plan(true, l26({ hasDarkSword: true }), CLIMB));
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

    it('an undashed walk that already loses a puncher keeps the pre-check', () => {
        // L12's long way up and round to the puncher, which the dark sword kills at its end
        const wps = [[232, 264], [184, 264], [184, 184], [344, 88], [344, 184], [376, 264], [424, 264]].map(([x, y]) => ({ x, y }));
        const mk = (items) => runIn(12, 232, 600, items);
        const holds = (items) => { const run = mk(items); return rosterHolds(run, previewWalk(run, wps, DEFAULT_TOLERANCE, { strike: strikePolicyFor(run) })); };
        expect([holds({}), holds({ hasDarkSword: true })]).toEqual([true, false]);
        const on = plan(true, mk({ hasDarkSword: true }), wps);
        expect([on.plan, on.candidates.length]).toEqual([null, 0]);
        expect(on.why).toMatch(/^DASH_LEG_PRECHECK: /);
    }, 60_000);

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
        let refused = 0;
        const on = limited(60, () => plan(true, l26(), CLIMB, { certify: (samples) => { refused += 1; return samples.find((s) => s.y < 200) ?? null; } }));
        expect(on.plan).toBeNull();
        expect(refused).toBeGreaterThan(0);
    }, 120_000);
});

describe('DASH_CALM_LEG — the preview and the drive agree over a leg past the bound', () => {
    it.each([['L12, the puncher far away', l12, COLUMN], ['L26, two punchers chasing and struck', l26, CLIMB]])('%s', (_, mk, wps) => {
        const dash = firstWindow(mk, wps);
        expect(dash.plan).not.toBeNull();
        expect(Math.max(...dash.legs)).toBeGreaterThan(PREVIEW_AGREEMENT_BOUND);
        const r = both(mk, wps, dash);
        expect(r.previewed).toHaveLength(dash.ticks);
        expect(r.driven).toEqual(r.previewed);
    }, 120_000);
});

describe('DASH_CALM_LEG — two scans, the shorter walk', () => {
    /**
     * Corridors the survey walks where the two scans part: two on L0 (steps 143, 154) that the scan without the bound
     * ends 3 and 1 ticks LATER, one on L47 (step 80) it shortens.
     */
    const LATE = { canSwim: true, hasDarkSword: true, hasGhostSword: true, hasFeather: true };
    const BOTH_SCANS = [
        [() => runIn(0, 48, 192, LATE), [{ x: 264, y: 216 }, { x: 264, y: 184 }]],
        [() => runIn(0, 16, 128, LATE), [{ x: 248, y: 152 }, { x: 248, y: 184 }, { x: 264, y: 184 }]],
        [() => runIn(47, 240, 448, { canSwim: true }), [{ x: 216, y: 440 }, { x: 216, y: 136 }, { x: 224, y: 120 }]],
    ];
    const answer = (d) => JSON.stringify([d.plan && { ...d.plan, ticks: [...d.plan.ticks] }, d.ticks, d.baseline, d.legs, d.windows, d.candidates, d.why]);

    it('the shorter of the two, and the bound\'s own answer on a tie or a loss', () => {
        const seen = { shorter: 0, kept: 0 };
        for (const [mk, wps] of BOTH_SCANS) {
            const off = plan(false, mk(), wps);
            const on = plan(true, mk(), wps);
            expect(on.ticks ?? on.baseline).toBeLessThanOrEqual(off.ticks ?? off.baseline);
            if ((on.ticks ?? on.baseline) < (off.ticks ?? off.baseline)) seen.shorter += 1;
            else { expect(answer(on)).toBe(answer(off)); seen.kept += 1; }
        }
        expect(seen.shorter).toBeGreaterThan(0);
        expect(seen.kept).toBeGreaterThan(0);
    }, 120_000);

    it('the common part: tries both scans refuse are listed once, first, as the bound\'s own scan has them', () => {
        const [mk, wps] = BOTH_SCANS[2];
        const off = plan(false, mk(), wps);
        const on = plan(true, mk(), wps);
        const parts = on.candidates.findIndex((c, i) => JSON.stringify(c) !== JSON.stringify(off.candidates[i]));
        expect(parts).toBeGreaterThan(0);
        // the first try only the second scan takes, at the start tick the scans part on
        expect(off.candidates[parts].kind).toBe('leg-bound');
        expect(on.windows[0].at).toBe(off.candidates[parts].at);
        expect(on.scanned).toBe(on.candidates.length);
        const seen = on.candidates.map((c) => `${c.at}:${c.prefix}`);
        expect(new Set(seen).size).toBe(seen.length);
    }, 60_000);

    it('the second scan counts no work: the same asks at the same places', () => {
        for (const [mk, wps] of [...BOTH_SCANS, [l12, COLUMN]]) {
            const count = (on) => {
                const sites = [];
                withSolveDeadline({ fineCheckpoints: true, shouldStop: (site) => { sites.push(site); return false; } }, () => plan(on, mk(), wps));
                return sites;
            };
            expect(count(true)).toEqual(count(false));
        }
    }, 120_000);

    it('the second scan stops at the units the request has left, or at the window of tries in a row', () => {
        const cutAt = (left, dashWindow) => limited(left, () => plan(true, l12(), COLUMN), dashWindow);
        const whole = plan(true, l12(), COLUMN);
        expect(answer(cutAt(1e6, null))).toBe(answer(whole));
        const cut = cutAt(9, null);
        expect(cut.candidates).toHaveLength(9);
        expect(cut.plan === null || cut.ticks < cut.baseline).toBe(true);
        expect(cutAt(0, null).plan).toBeNull();
        // the window: more than two tries in a row without an accepted window ends it, so nothing is accepted here
        expect(cutAt(1e6, 2).plan).toBeNull();
        // and an accepted window starts the count again: L47 keeps what it has when the first long run ends it
        const [mk, wps] = BOTH_SCANS[2];
        const l47 = (dashWindow) => limited(1e6, () => plan(true, mk(), wps), dashWindow);
        const [all, some] = [l47(null), l47(12)];
        expect(some.candidates.length).toBeLessThan(all.candidates.length);
        expect(some.candidates.length - some.windows.length * 4).toBeGreaterThan(0);
        expect([some.kept, some.ticks < some.baseline, some.windows.length > 1]).toEqual(['deadline', true, true]);
        expect(all.windows.slice(0, some.windows.length)).toEqual(some.windows);
    }, 60_000);

    it('a first scan the limit cut is returned as it is', () => {
        const [mk, wps] = BOTH_SCANS[0];
        const cut = (on) => { let n = 0; return answer(withSolveDeadline({ shouldStop: () => (n += 1) > 30 }, () => plan(on, mk(), wps))); };
        expect(cut(true)).toBe(cut(false));
    }, 60_000);
});

describe('DASH_NEAR — a try judged at the first corner after its window', () => {
    /** L12's round trip up the left side: seven legs, so most tries have a corner after their window. */
    const ROUND = [[232, 264], [184, 264], [184, 184], [344, 88], [344, 184], [376, 264]].map(([x, y]) => ({ x, y }));
    const round = () => runIn(12, 232, 600);
    const near = (on, mk, wps, opts) => withDashNear(on, () => plan(true, mk(), wps, opts));

    it('never longer than the scan with the bound, whose own scan it does not touch', () => {
        for (const [mk, wps] of [[l12, COLUMN], [l26, CLIMB], [round, ROUND],
            [() => runIn(47, 240, 448, { canSwim: true }), [{ x: 216, y: 440 }, { x: 216, y: 136 }, { x: 224, y: 120 }]]]) {
            const bound = withDashNear(true, () => plan(false, mk(), wps));
            const got = near(true, mk, wps);
            expect(got.ticks ?? got.baseline).toBeLessThanOrEqual(bound.ticks ?? bound.baseline);
            expect(JSON.stringify(bound.candidates)).toBe(JSON.stringify(withDashNear(false, () => plan(false, mk(), wps)).candidates));
            expect(bound.candidates.some((c) => c.kind === 'late-at-corner')).toBe(false);
        }
    }, 120_000);

    it('every accepted window is played and certified whole, and the plan returned is the last of them', () => {
        const seen = [];
        const d = near(true, round, ROUND, { certify: (samples) => { seen.push(samples.map((s) => [s.tick, s.x, s.y].join())); return null; } });
        const late = d.candidates.filter((c) => c.kind === 'late-at-corner');
        expect(late.length).toBeGreaterThan(0);
        expect(late.every((c) => c.ticks === null && !c.certified)).toBe(true);
        expect(seen).toHaveLength(d.candidates.filter((c) => c.certified).length);
        const run = round();
        const walk = previewWalk(run, ROUND, DEFAULT_TOLERANCE, { strike: strikePolicyFor(run, { dashPlan: d.plan }) });
        const whole = walk.samples.map((s) => [s.tick, s.x, s.y].join());
        expect(whole).toHaveLength(d.ticks);
        expect(walk.truncated).toBeFalsy();
        expect(seen.some((w) => JSON.stringify(w) === JSON.stringify(whole))).toBe(true);
    }, 60_000);

    it('each try names the preview it was judged on, and says so only to a reader that asks', () => {
        const [mk, wps] = [() => runIn(47, 240, 448, { canSwim: true }), [{ x: 216, y: 440 }, { x: 216, y: 136 }, { x: 224, y: 120 }]];
        const one = plan(false, mk(), wps).candidates;
        expect(one.map((c) => c.preview)).toEqual(one.map((_, i) => i + 1)); // one scan, each try played once
        const two = plan(true, mk(), wps).candidates.map((c) => c.preview);
        expect(two.every((n, i) => i === 0 || n > two[i - 1])).toBe(true);
        expect(two.at(-1)).toBeGreaterThan(one.length); // past the whole first scan
        expect(Object.keys(one[0])).not.toContain('preview');
    }, 60_000);

    it('it refuses only a try that is no sooner at that corner, each checked against its own whole walk', () => {
        const d = near(true, round, ROUND);
        const run = round();
        const ticksOf = (wins) => new Set(wins.flatMap((w) => w.prefix.map((k) => w.at + k)));
        const walkOf = (wins) => previewWalk(run, ROUND, DEFAULT_TOLERANCE, { strike: strikePolicyFor(run, { dashPlan: { ticks: ticksOf(wins) } }) }).samples;
        const soFar = new Map(); // the plan so far's walk, by how many windows it holds
        const reach = (samples, leg) => samples.find((s) => s.wp > leg)?.tick;
        for (const c of d.candidates.filter((q) => q.kind === 'late-at-corner')) {
            const before = d.windows.filter((w) => w.at < c.at);
            if (!soFar.has(before.length)) soFar.set(before.length, walkOf(before));
            const mine = walkOf([...before, c]);
            const leg = mine.find((s) => s.tick - run.ticksCompleted >= c.at + 20).wp;
            expect(reach(mine, leg)).toBeGreaterThanOrEqual(reach(soFar.get(before.length), leg));
        }
    }, 120_000);
});

describe('DASH_CALM_LEG — a current on the dashed leg', () => {
    it('L12: carried by the pulls, the preview and the drive agree tick by tick', () => {
        const mk = () => runIn(12, 560, 464);
        const wps = [{ x: 568, y: 584 }, { x: 584, y: 696 }];
        const dash = plan(true, mk(), wps);
        expect(dash.plan).not.toBeNull();
        // the drive's own refusal of a pull's tiles off: the solver crosses them by naming the contact
        const r = both(mk, wps, dash, false);
        expect(r.driven).toEqual(r.previewed);
        expect(r.hits).toBe(0);
        // felt: a player who stands on one with no key held is moved
        const still = runIn(12, 576, 640);
        const from = [still.state.x, still.state.y];
        for (let i = 0; i < 5; i += 1) still.advance(new Set());
        expect([still.state.x, still.state.y]).not.toEqual(from);
        const pulls = mk().world.combat.hazards;
        const on = (s) => pulls.some((h) => s.x > h.x && s.x < h.x + 16 && s.y > h.y && s.y < h.y + 16);
        const windows = dash.windows.filter((w) => r.walk.samples.slice(w.at, w.at + 20).some(on)); // a dash window spent on a pull
        expect(r.walk.samples.filter(on).length).toBeGreaterThan(10);
        expect(windows.length).toBeGreaterThan(0);
    }, 60_000);
});

describe('DASH_RESUME — a try resumed where it differs is the try played whole', () => {
    const text = (v) => JSON.stringify(v, (k, x) => (x instanceof Set ? [...x].sort() : x));
    const PATTERNS = [[0], [0, 2], [0, 2, 8], [0, 2, 8, 14]];

    /** Everything a snapshot holds by reference, frozen: a later walk that changed any of it in place would throw. */
    const freeze = (v) => {
        const deep = (o) => {
            if (o === null || typeof o !== 'object' || Object.isFrozen(o) || o instanceof Set || o instanceof Map) return o;
            Object.freeze(o);
            Object.values(o).forEach(deep);
            return o;
        };
        const { chasers, policy, samples, plannedStruck, ...shared } = v; // copied by `fork`, by `resume`, by the spread
        [...Object.values(shared), ...samples, ...plannedStruck].forEach(deep);
        return v;
    };

    /** Every start tick of `wps`, each try resumed from the snapshot the try before it left, against the same try whole. */
    function everyTry(mk, wps, accepted, step) {
        const run = mk();
        const schedule = (wins) => ({ ticks: new Set(wins.flatMap((w) => w.prefix.map((d) => w.at + d))) });
        const whole = (plan_, resume = null) => {
            const strike = strikePolicyFor(run, { dashPlan: plan_, resume: resume?.from?.policy ?? null });
            const w = previewWalk(run, wps, DEFAULT_TOLERANCE, { strike, resume });
            return text([w, strike.trace.map(({ why, ...r }) => r), strike.lastPressAt]);
        };
        const length = previewWalk(run, wps, DEFAULT_TOLERANCE, { strike: strikePolicyFor(run, { dashPlan: schedule(accepted) }) }).samples.length;
        let from = null;
        let resumed = 0;
        for (let at = 0; at < length; at += step) {
            if (accepted.some((w) => w.at < at && at < w.at + 20)) continue; // the scan is past an accepted window's 20 ticks
            const before = accepted.filter((w) => w.at + 20 <= at);
            for (const prefix of PATTERNS) {
                const p = schedule([...before, { at, prefix }]);
                const resume = { from, at, taken: null };
                if (from) resumed += 1;
                const got = whole(p, resume);
                if (got !== whole(p)) return { at, prefix, resumed };
                if (resume.taken) from = freeze(resume.taken);
                if (from === null) return { at, prefix, resumed, why: 'no snapshot' };
            }
        }
        return { resumed, differs: null };
    }

    it.each([
        ['L26, two punchers struck', l26, CLIMB, [], 1],
        ['L26, after three accepted windows', l26, CLIMB, [{ at: 0, prefix: [0, 2, 8, 14] }, { at: 20, prefix: [0, 2] }, { at: 40, prefix: [0] }], 1],
        ['L26, the dark sword: a puncher killed', () => l26({ hasDarkSword: true }), CLIMB, [], 3],
        ['L14, bobs: enemies that die', () => runIn(14, 160, 64, { hasDarkSword: true }), [{ x: 72, y: 72 }], [], 1],
        ['L12, two legs', l12, [{ x: 216, y: 600 }, { x: 216, y: 776 }], [], 3],
    ])('every start tick: %s', (_, mk, wps, accepted, step) => {
        const r = everyTry(mk, wps, accepted, step);
        expect(r).toEqual({ resumed: r.resumed, differs: null });
        expect(r.resumed).toBeGreaterThan(100);
    }, 120_000);

    it('a snapshot that could not be taken: the next try starts from the older one, or from the start, with the same answer', () => {
        let taken = 0;
        let missed = 0;
        /** `run`, its chaser forecast refusing the copies `refuse(n)` names (a fork of a fork included). */
        const missing = (run, refuse) => {
            const wrap = (f) => f && new Proxy(f, { get: (t, k) => (k !== 'fork' ? t[k] : () => {
                taken += 1;
                if (refuse(taken)) { missed += 1; return null; }
                return wrap(t.fork());
            }) });
            return new Proxy(run, { get: (t, k) => (k === 'chaserForecast' ? () => wrap(t.chaserForecast()) : t[k]) });
        };
        const scan = (run, on) => {
            const seen = [];
            const d = withDashResume(on, () => plan(true, run, CLIMB, { certify: (samples) => { seen.push(text(samples)); return null; } }));
            return text([d, seen]);
        };
        const whole = scan(l26(), false);
        expect(scan(missing(l26(), () => true), true) === whole).toBe(true);
        expect([taken > 0, missed]).toEqual([true, taken]);
        // only the copies `snapshotHere` asks for may be refused: each try's own start is a copy of a snapshot in hand
        missed = 0;
        let asked = 0;
        const now = (n) => { asked = n; return new Error().stack.includes('snapshotHere') && n % 3 === 0; };
        expect(scan(missing(l26(), now), true) === whole).toBe(true);
        expect([missed > 0, missed < asked]).toEqual([true, true]);
    }, 120_000);

    it('L40: a live spit forecast has no copy, so nothing is taken and every try is played whole', () => {
        const run = l40();
        const wps = [{ x: 488, y: 680 }, { x: 214, y: 680 }];
        const walk = (resume) => previewWalk(run, wps, DEFAULT_TOLERANCE, { strike: strikePolicyFor(run, { dashPlan: { ticks: new Set([4, 6]) } }), resume });
        const resume = { from: null, at: 20, taken: null };
        const got = text(walk(resume));
        expect(calmDashRoom(run)).toBe(false);
        expect(resume.taken).toBeNull();
        expect(got === text(walk(null))).toBe(true);
    }, 60_000);

    /**
     * Read off the SOURCE, so a variable added to any of the three later is red here until the snapshot carries it or
     * this row says why it need not.
     */
    it('nothing a preview remembers is left out of the snapshot', () => {
        const source = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
        const between = (t, a, b) => { const i = t.indexOf(a); const j = t.indexOf(b, i); expect([a, i >= 0, b, j > i]).toEqual([a, true, b, true]); return t.slice(i, j); };
        const words = (t) => new Set(t.match(/[A-Za-z_$][\w$]*/g));
        const memory = (t, indent) => [...t.matchAll(new RegExp(`^ {${indent}}(?:let (\\w+)|const (\\w+) = (?:new (?:Map|Set)|\\[))`, 'gm'))].map((m) => m[1] ?? m[2]);
        const bot = source('./solverBot.js');
        const level = source('./levelRun.js');
        const policy = source('./strikePolicy.js');
        const walk = between(bot, 'export function previewWalk(', '    for (const wp of wps) {');
        const taken = words(between(walk, '    const snapshotHere = ', '\n    };'));
        // the snapshot is refused with a spin cursor and never asked under `lean`; the rest is set only once the transit is over, or by a stall or release
        const never = { spinPress: 'spinCursor', spinPrev: 'spinCursor', spinDeferred: 'lean', truncated: 'the end', strikeArmed: 'the tail', stalled: 'stall', released: 'release' };
        const mine = memory(walk, 4);
        expect(mine.length).toBeGreaterThan(10);
        expect(mine.filter((n) => !taken.has(n) && !(n in never))).toEqual([]);
        expect(Object.keys(never).filter((n) => !mine.includes(n))).toEqual([]);
        const forecast = between(level, '    function chaserForecastNow(', '            hit(id, playerPos) {');
        const forked = words(between(forecast, '            fork() {', '\n            },'));
        expect(memory(forecast, 8).length).toBeGreaterThan(6);
        expect(memory(forecast, 8).filter((n) => !forked.has(n) && !['ids', 'staticEnemyBoxes'].includes(n))).toEqual([]);
        const remembers = between(policy, '    const owed = new Map(', '        snapshot() {');
        const kept = words(between(policy, '        snapshot() {', '\n        },'));
        expect(memory(remembers, 4).length).toBeGreaterThan(3);
        expect(memory(remembers, 4).filter((n) => !kept.has(n))).toEqual([]);
    });

    it('a corridor that stalls stalls at the same tick', () => {
        const r = everyTry(() => runIn(26, 64, 48), [{ x: 88, y: 312 }], [], 40);
        expect(r.differs).toBeNull();
    }, 120_000);

    it('the scan: the same candidates, the same plan, the same walks certified, the same work', () => {
        // L47: the first scan runs there too, so its walks are metered on the request's own deadline
        for (const [mk, wps] of [[l26, CLIMB], [l12, COLUMN], [() => runIn(47, 240, 448, { canSwim: true }), [{ x: 216, y: 440 }, { x: 216, y: 136 }]]]) {
            const scan = (on) => {
                const seen = [];
                const sites = [];
                const states = PREVIEW_METER_COUNTS.states;
                const d = withDashResume(on, () => withSolveDeadline({ fineCheckpoints: true, shouldStop: (site) => { sites.push(site); return false; } },
                    () => plan(true, mk(), wps, { certify: (samples) => { seen.push(text(samples)); return null; } })));
                return { text: text([d, seen, sites]), states: PREVIEW_METER_COUNTS.states - states, certified: seen.length };
            };
            const off = scan(false);
            const on = scan(true);
            expect(off.certified).toBeGreaterThan(0);
            expect(off.states).toBeGreaterThan(0);
            expect(on.text === off.text).toBe(true);
            expect(on.states).toBe(off.states);
        }
    }, 120_000);
});
