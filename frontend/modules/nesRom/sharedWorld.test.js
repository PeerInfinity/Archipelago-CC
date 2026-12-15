/**
 * S9 acceptance 1 (the JS half): shared level worlds, entry gates, doors and latch events in the packed stepper and
 * its engine loop, against `mazeRoomEngine.step` and the maze panel's crossing (`sharedWorldCrossing`), with no ROM:
 *   - EXHAUSTIVE: every reachable (region, position, facing, blocks, latched, broken) × input × inventory (every subset
 *     of the items the world's mechanisms name, its latch events included) of the SHARED_GADGET fixture (with and
 *     without its latch event) and of L15 (the in-memory level wrapper, planner ruling 2026-12-14 Q4 (a)): refusal,
 *     position, turn, facing, blocks, latched, broken, and the crossing a successful move makes (region and link).
 *   - THE ENGINE LOOP: seeded random walks, host mode (exits and crossings answered ARRIVE / STAY / PARK+ARRIVE, random
 *     grants) and vanilla mode, on the gadget and on every Seedling level S9 makes playable (derived: its features
 *     pass the S9 list and fail S8's).
 * Properties only: no count measured from a preset is pinned as a literal.
 */
import { describe, expect, it } from 'vitest';
import { EVENT, levelRules, sharedGadgetRules } from './sharedWorld.testkit.js';
import { loopWalks, packS9, playthroughRules, s9Levels, sharedDifferential } from './sharedWorld.harness.testkit.js';

// ── the tests ───────────────────────────────────────────────────────────────────────────────────────────────────────

describe('S9: the shared gadget (crossings, entry gates, a door, a latch event) = step, exhaustively', () => {
    for (const latchEvent of [true, false]) {
        it(`latch event ${latchEvent ? 'carried as an item' : 'absent (per visit)'}: every reachable state × input × inventory`, () => {
            const rules = sharedGadgetRules({ latchEvent });
            const pk = packS9(rules);
            const { n, divergences, capped } = sharedDifferential({ ...pk, rules });
            expect(capped).toBe(false);
            expect(divergences.slice(0, 5)).toEqual([]);
            for (const k of ['crossings', 'nullLinkCrossings', 'entryRefusals', 'latches', 'pushes']) expect(n[k], k).toBeGreaterThan(0);
            if (latchEvent) expect(pk.manifest.items.find((i) => i.name === EVENT)?.event).toBe(true);
            console.log(`gadget latchEvent=${latchEvent}`, JSON.stringify(n));
        });
    }
});

describe('S9: the engine loop on the shared gadget = step', () => {
    it('host: 60 seeded walks × 150 inputs; crossings ARRIVE / STAY, exits ARRIVE / STAY / PARK+ARRIVE', () => {
        const rules = sharedGadgetRules();
        const n = loopWalks(rules, packS9(rules), { walks: 60, inputs: 150, vanilla: false });
        for (const k of ['crossings', 'crossStays', 'nullLinkCrossings', 'exits', 'checks', 'grants']) expect(n[k], k).toBeGreaterThan(0);
    });
    it('vanilla: 60 seeded walks × 150 inputs; the ROM crosses itself', () => {
        const rules = sharedGadgetRules();
        const n = loopWalks(rules, packS9(rules), { walks: 60, inputs: 150, vanilla: true });
        for (const k of ['crossings', 'exits', 'checks']) expect(n[k], k).toBeGreaterThan(0);
    });
});

describe('S9: the Seedling levels S9 makes playable (the in-memory level wrapper)', () => {
    const levels = s9Levels();
    it('the derived list holds L15 and a level with an event pickup (an id-null location on a cell)', () => {
        expect(levels).toContain('level_15');
        const rules = playthroughRules();
        const events = new Set(Object.values(rules.regions['1']).flatMap((r) => (r.locations ?? []).filter((l) => l.id === null).map((l) => l.name)));
        const pickup = levels.some((L) => Object.entries(rules.preset_sidecars['1'])
            .some(([n, sc]) => (n === L || n.startsWith(`${L}__`)) && (sc.playable_payload?.items ?? []).some((it) => events.has(it.locationName))));
        expect(pickup).toBe(true);
    });
    it('every one: the packed engine loop equals step (host and vanilla seeded walks, the wrapper\'s items held)', () => {
        let crossings = 0;
        for (const L of levels) {
            const rules = levelRules(playthroughRules(), L);
            const pk = packS9(rules);
            for (const vanilla of [false, true]) {
                try {
                    crossings += loopWalks(rules, pk, { walks: 12, inputs: 120, vanilla, give: rules.granted }).crossings;
                } catch (e) {
                    throw new Error(`${L} ${vanilla ? 'vanilla' : 'host'}: ${e.message}`);
                }
            }
        }
        expect(crossings).toBeGreaterThan(0);
    });
    // CAPPED here (the default tier's budget): at most LEVEL_CAP states per level; the uncapped sweep is the slow tier's
    // (sharedWorldLevels.slow.test.js). A capped level still compares every transition it reached.
    const LEVEL_CAP = 20000;
    it(`every one: the exhaustive leg (at most ${LEVEL_CAP} states a level) = step, with null-link crossings among them`, () => {
        const totals = { crossings: 0, nullLinkCrossings: 0, entryRefusals: 0 };
        for (const L of levels) {
            const rules = levelRules(playthroughRules(), L);
            const { n, divergences } = sharedDifferential({ ...packS9(rules), rules }, { cap: LEVEL_CAP });
            expect(divergences.slice(0, 3), L).toEqual([]);
            for (const k of Object.keys(totals)) totals[k] += n[k];
        }
        for (const k of Object.keys(totals)) expect(totals[k], k).toBeGreaterThan(0);
    });
});
