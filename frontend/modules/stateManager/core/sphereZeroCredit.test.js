/**
 * Sphere-0 crediting in the spoiler test (`sphereZeroCredit.js`).
 *
 * Sphere 0's log inventory is the starting items PLUS what the world computed from them.
 * The spoiler test used to skip sphere 0 outright ("starting items already added during
 * init"), so a computed item's sphere-0 value was never credited and every later delta
 * landed on a short base. jakanddaxter's "Reachable Orbs" was the case in the corpus: 332 at
 * sphere 0, so the orb trades gated on 1530 never opened at 3.15 (1304 instead of 1636).
 *
 * That preset went with js-helpers-removal (2026-11-29). It was the ONLY committed sphere log
 * whose sphere 0 resolved_items name an item its base_items do not, so the REAL-worker rows
 * now run on a made-up document instead (`fixtures/sphereZeroCredit/`, jh-leftovers
 * 2026-11-30): a computed item logged at sphere 0 and again later, and a location gated on
 * the sum. The rows read the item, the gate and the counts from the fixture; no name is in
 * the test logic. It is 4 lines of log and runs in well under a second, so it stays in the
 * default tier (the jakanddaxter through-3.15 half needed the slow tier, ~9 s).
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { findUncreditedSphereZeroItems } from './sphereZeroCredit.js';

describe('findUncreditedSphereZeroItems', () => {
    const counts = (inv) => (name) => inv[name] ?? 0;

    it('credits what the live state lacks, and only that', () => {
        expect(findUncreditedSphereZeroItems({ 'Reachable Orbs': 332, Sword: 1 }, counts({ Sword: 1 })))
            .toEqual({ 'Reachable Orbs': 332 });
        expect(findUncreditedSphereZeroItems({ Arrows: 5 }, counts({ Arrows: 2 }))).toEqual({ Arrows: 3 });
    });

    it('credits nothing the init or a game hook already produced', () => {
        expect(findUncreditedSphereZeroItems({ 'Computed Count': 7 }, counts({ 'Computed Count': 7 })))
            .toEqual({});
        expect(findUncreditedSphereZeroItems({ Sword: 1 }, counts({ Sword: 2 }))).toEqual({});
    });

    it('a logged boolean flag counts as 1 (a computed "fresh" flag)', () => {
        expect(findUncreditedSphereZeroItems({ Fresh: true, Stale: false }, counts({}))).toEqual({ Fresh: 1 });
    });

    it('skips the names it is told to (accumulator targets in resolved mode)', () => {
        expect(findUncreditedSphereZeroItems({ 'Tradeable Orbs': 50, X: 1 }, counts({}), new Set(['Tradeable Orbs'])))
            .toEqual({ X: 1 });
    });

    it('an empty or missing log inventory credits nothing', () => {
        expect(findUncreditedSphereZeroItems({}, counts({}))).toEqual({});
        expect(findUncreditedSphereZeroItems(undefined, counts({}))).toEqual({});
    });
});

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'sphereZeroCredit', 'sphere_zero_fixture');

describe('the REAL worker spoiler test on the made-up sphere-0 fixture', () => {
    const rules = JSON.parse(readFileSync(`${FIXTURE}_rules.json`, 'utf8'));
    const setup = async () => {
        const { StateManager } = await import('../stateManager.js');
        const { evaluateRule } = await import('../../shared/ruleEngine.js');
        const { workerLoggerInstance } = await import('../../../app/core/universalLogger.js');
        const { WorkerSpoilerTest } = await import('./workerSpoilerTest.js');
        const { SphereState } = await import('../../sphereState/sphereState.js');
        const sm = new StateManager(evaluateRule, workerLoggerInstance);
        sm.loadFromJSON(structuredClone(rules), '1');
        const spheres = new SphereState(null);
        spheres.setCurrentPlayerId('1');
        spheres.parseSphereLog(readFileSync(`${FIXTURE}_sphere_log.jsonl`, 'utf8'));
        return { sm, test: new WorkerSpoilerTest(sm, () => {}), sphereData: spheres.getSphereData() };
    };
    // The fixture's own fields name the subject: its computed item(s), and the location(s)
    // gated on a count of one.
    const computed = Object.values(rules.items['1']).filter((i) => i.type === 'computed').map((i) => i.name);
    const gated = Object.values(rules.regions['1']).flatMap((r) => r.locations)
        .filter((l) => computed.includes(l.access_rule?.args?.item_name) && l.access_rule.args.count > 1);

    it('the fixture has the shape the rows need: a computed item sphere 0 logs, gated beyond it', async () => {
        const { sphereData } = await setup();
        expect(computed.length).toBeGreaterThan(0);
        expect(gated.length).toBeGreaterThan(0);
        const s0 = sphereData[0].inventoryDetails;
        expect(String(sphereData[0].sphereIndex)).toBe('0');
        for (const name of computed) {
            expect(Number(s0.resolved_items[name]), name).toBeGreaterThan(0);
            expect(s0.base_items[name], name).toBeUndefined();
        }
        for (const l of gated) {
            expect(Number(s0.resolved_items[l.access_rule.args.item_name])).toBeLessThan(l.access_rule.args.count);
        }
    });

    it('sphere 0 credits the computed items the log holds, and a starting item is not credited twice', async () => {
        const { sm, test, sphereData } = await setup();

        const result = await test.run(sphereData.slice(0, 1), { playerId: 1 });

        expect(result.mismatchDetails).toEqual([]);
        expect(result.passed).toBe(true);
        for (const [item, n] of Object.entries(sphereData[0].inventoryDetails.resolved_items)) {
            expect(sm.getItemCount(item), item).toBe(Number(n));
        }
    }, 30000);

    it('later deltas land on the credited base, and the gated location opens where the log says', async () => {
        const { sm, test, sphereData } = await setup();
        const last = sphereData[sphereData.length - 1];

        const result = await test.run(sphereData, { playerId: 1 });

        expect(result.mismatchDetails).toEqual([]);
        expect(result.passed).toBe(true);
        for (const name of computed) {
            expect(sm.getItemCount(name), name).toBe(Number(last.inventoryDetails.resolved_items[name]));
        }
        for (const l of gated) {
            expect(sm.getItemCount(l.access_rule.args.item_name)).toBeGreaterThanOrEqual(l.access_rule.args.count);
            expect(sm.isLocationAccessible(sm.locations.get(l.name)), l.name).toBe(true);
        }
    }, 30000);
});
