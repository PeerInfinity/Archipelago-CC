/**
 * ⛓ SEEDLING HAMMER W58 AP-CHEST — the solver's three hand-overs from fidelity's W58 (`Pickups/APChest` in the model).
 *
 * On a build declaring `apchest` (p4h) a delivered chest is a `world.chests` row with `apChest: true`. Its open is
 * the AP take and spawns NO SealPiece (`APChest.as:82-94`), so:
 *   1. the `chest` verb (`botDriverV2.runChest`) finishes at the OPEN (the `earnedClears` row `by` its `apItemId`),
 *      where it used to wait for a SealPiece and refuse *"opened at tick 1 but its SealPiece was never collected"*;
 *   2. the CHESTSEAL arm (`chestSealRemovedFor`) never treats an AP chest as removed — it has no `checkBySeal()`;
 *   3. `resolveCollectStrategy`'s `collect` rejection says what an AP chest's open does.
 * The witnesses are fidelity's own plans (`AP_CHEST_PLANS` `l25-below`/`l11-below`), booted 16 px further south so
 * the solver plans the approach. The guard is the DATA: no `apChest` row, no new branch (the vanilla control rows).
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONTACT_FIDELITY } from './contactFidelity.js';
import { atlasLevelSource } from './levelSource.js';
import { parseTape } from './tapeFormat.js';
import { createRunForStaging, solveStaging, stagingFromTape } from './tapeRunner.js';
import { apChestOwnVolumeKey, chestSealRemovedFor, resolveCollectStrategy, solveSegment, withReplanPerDrive } from './solverBot.js';
import { l25Sets } from './fidelityL25ApItem.js';
import { AP_CHEST_PLANS, apChestPlanTape } from './fidelityApChest.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const MANIFEST = JSON.parse(readFileSync(join(ROOT, 'frontend/modules/flashPanel/wasm/builds.json'), 'utf8'));
const P4H_CAPS = MANIFEST.builds.find((b) => b.name === 'seedling_bot_ap_p4h').capabilities;
const DELIVERED = l25Sets(ROOT).deliveredSource;
const VANILLA = atlasLevelSource();
const ALL_SEALS = Array.from({ length: 16 }, (_, i) => i);

/** The witness legs: fidelity's plan, booted one cell further south, goal = the chest's own placement. */
const LEGS = { 'l25-below': { level: 25, x: 96, y: 96 }, 'l11-below': { level: 11, x: 32, y: 48 } };
function staged(name, { src = DELIVERED, capabilities = P4H_CAPS, seals = null } = {}) {
    const p = AP_CHEST_PLANS.find((q) => q.name === name);
    let tape = apChestPlanTape(ROOT, { ...p, boot: { ...p.boot, y: p.boot.y + 16 } });
    if (seals) tape = parseTape({ ...tape, save: { ...tape.save, seal_parts: [...seals] } });
    const staging = solveStaging(stagingFromTape(tape));
    const run = createRunForStaging(staging, src, { capabilities, scratchPersistence: true });
    const c = LEGS[name];
    const goals = [{ kind: 'collect-placement', placement: { x: c.x, y: c.y } }];
    return { run, boot: staging.boot, goals, chest: c };
}

describe('W58 hand-over 1 — the `chest` verb on an AP chest finishes at the open', () => {
    for (const name of Object.keys(LEGS)) {
        it(`${name} (+16 px south, p4h): solved, the record is the AP take, no SealPiece and no seal slot`, () => {
            const { run, boot, goals, chest } = staged(name);
            expect(run.world.chests).toHaveLength(1);
            expect(run.world.chests[0]).toMatchObject({ apChest: true, apItemId: `apitem@${chest.x},${chest.y}` });
            const out = solveSegment({ run, goals, name: `w58-${name}`, boot });
            expect(out.records).toHaveLength(1);
            const r = out.records[0];
            expect(r).toMatchObject({
                goal: 'collect-placement', strategy: 'chest',
                chest: { id: `chest@${chest.x},${chest.y}`, persistTag: 0 },
                apTake: { by: `apitem@${chest.x},${chest.y}`, level: chest.level, tag: 0 },
            });
            expect(r.openedAt).toBe(r.apTake.t);
            expect(r.collectedAt).toBeUndefined();
            expect(r.deadFrames).toBeUndefined();
            // the open is the finish: the verb stands at most a tick past it (no 60-tick fade stand)
            expect(r.ticks).toBeLessThanOrEqual(1);
            // the open happened on the approach (the line is crossed walking north), before the verb's own ticks
            expect(out.perTick.length - r.ticks).toBeGreaterThanOrEqual(r.apTake.t);
            expect(run.earnedClears).toEqual([{ level: chest.level, tag: 0, by: `apitem@${chest.x},${chest.y}`, t: r.apTake.t }]);
            expect(run.chestOpens).toEqual([]);
            expect(run.sealCollections).toEqual([]);
            expect(run.sealPiece).toBe(null);
            expect(run.playerHits ?? []).toEqual([]);
            expect(run.entities('openChests').has(`chest@${chest.x},${chest.y}`)).toBe(true);
        });
    }

    it('the vanilla control (atlas, no build named): the same leg opens, collects its SealPiece and stands the fade', () => {
        const { run, boot, goals, chest } = staged('l11-below', { src: VANILLA, capabilities: null });
        expect(run.world.chests[0].apChest).toBeUndefined();
        const out = solveSegment({ run, goals, name: 'w58-l11-vanilla', boot });
        const r = out.records[0];
        expect(r).toMatchObject({ goal: 'collect-placement', strategy: 'chest', chest: { id: `chest@${chest.x},${chest.y}` } });
        expect(r.apTake).toBeUndefined();
        expect(Number.isInteger(r.collectedAt)).toBe(true);
        expect(r.deadFrames).toBeGreaterThan(0);
        expect(r.ticks).toBeGreaterThan(60);
        expect(run.chestOpens.map((c) => c.id)).toEqual([`chest@${chest.x},${chest.y}`]);
        expect(run.sealCollections.map((s) => s.from)).toEqual([`chest@${chest.x},${chest.y}`]);
    });
});

describe('W58 hand-over 2 — the CHESTSEAL arm never treats an AP chest as removed', () => {
    it.skipIf(!CONTACT_FIDELITY.chestSealRemoval)('a sixteen-seal save on p4h: the AP chest is opened by the verb, not `seal-removed`', () => {
        const { run, boot, goals, chest } = staged('l11-below', { seals: ALL_SEALS });
        expect(run.chestsSealRemoved).toBe(true);
        expect(chestSealRemovedFor(run, run.world.chests[0])).toBe(false);
        expect(run.entities('openChests').has(`chest@${chest.x},${chest.y}`)).toBe(false);
        const out = solveSegment({ run, goals, name: 'w58-l11-seals', boot });
        expect(out.records[0].arm).toBeUndefined();
        expect(out.records[0].apTake).toMatchObject({ by: `apitem@${chest.x},${chest.y}`, tag: 0 });
    });

    it.skipIf(!CONTACT_FIDELITY.chestSealRemoval)('the vanilla control: the same save removes the vanilla chest (`seal-removed`, 0 ticks)', () => {
        const { run, boot, goals, chest } = staged('l11-below', { src: VANILLA, capabilities: null, seals: ALL_SEALS });
        expect(chestSealRemovedFor(run, run.world.chests[0])).toBe(true);
        const out = solveSegment({ run, goals, name: 'w58-l11-vanilla-seals', boot });
        expect(out.perTick.length).toBe(0);
        expect(out.records[0]).toMatchObject({ strategy: 'chest', arm: 'seal-removed', chest: { id: `chest@${chest.x},${chest.y}` } });
    });

    it('below sixteen seals the arm is off for both kinds', () => {
        for (const src of [DELIVERED, VANILLA]) {
            const { run } = staged('l11-below', { src, capabilities: src === DELIVERED ? P4H_CAPS : null });
            expect(chestSealRemovedFor(run, run.world.chests[0])).toBe(false);
        }
    });
});

describe('W58 hand-over 3 — `resolveCollectStrategy`\'s rejection text', () => {
    it('an AP chest: names `APChest.open()` as the collect and says it spawns nothing', () => {
        const { run, chest } = staged('l25-below');
        const res = resolveCollectStrategy(run, chest);
        expect(res.strategy).toBe('chest');
        const why = res.rejected[0].why;
        expect(why).toMatch(/AP chest \(apitem@96,96\)/);
        expect(why).toMatch(/`APChest\.open\(\)` IS the collect/);
        expect(why).toMatch(/spawns nothing/);
        expect(why).not.toMatch(/is what spawns the thing to collect/);
    });
    it('a vanilla chest: the text is unchanged', () => {
        const { run, chest } = staged('l11-below', { src: VANILLA, capabilities: null });
        expect(resolveCollectStrategy(run, chest).rejected[0].why).toBe(`placement (${chest.x},${chest.y}) resolves to `
            + `chest@${chest.x},${chest.y} in \`world.chests\` — a chest is a Solid with a probe line, not a pickup `
            + 'volume, and `Chest.open()` is what spawns the thing to collect');
    });
});

/**
 * ⛓ The planner's follow-up (`seedling-hammer-phase-planning-20`): END survey steps 18/48/214/230 refused the stance
 * walk into the goal AP chest's own `line-below` proximity volume. Minimal witness: L36's chest@64,48, booted at
 * (72,96) — straight below, the approach re-planned through waypoint (72,66). The vanilla chest under the same boot
 * refuses the same way (the volume is a real hazard there, and unchanged); the AP chest's volume has no effect but the
 * take, so its own goal consents it.
 */
describe('W58 follow-up — the goal AP chest\'s own proximity volume is consented by its stance walk', () => {
    const l36 = (src, capabilities) => {
        const tape = apChestPlanTape(ROOT, { name: 'l36-w58', boot: { level: 36, x: 72, y: 96 }, key: 'up', ticks: 1 });
        const staging = solveStaging(stagingFromTape(tape));
        const run = createRunForStaging(staging, src, { capabilities, scratchPersistence: true });
        return { run, boot: staging.boot, goals: [{ kind: 'collect-placement', placement: { x: 64, y: 48 } }] };
    };
    it('the key: an AP chest row names its own volume; a vanilla row (or none) names nothing', () => {
        expect(apChestOwnVolumeKey({ tag: 'chest', x: 64, y: 48, apChest: true })).toBe('proximity-hazard:chest@64,48');
        expect(apChestOwnVolumeKey({ tag: 'chest', x: 64, y: 48 })).toBe(null);
        expect(apChestOwnVolumeKey(null)).toBe(null);
    });
    it('L36 chest@64,48 from (72,96), p4h: SOLVED — the open on the approach is the AP take, no hit', () => {
        const { run, boot, goals } = l36(DELIVERED, P4H_CAPS);
        expect(run.world.chests[0]).toMatchObject({ id: 'chest@64,48', apChest: true });
        const out = solveSegment({ run, goals, name: 'w58-l36', boot });
        const r = out.records.at(-1);
        expect(r).toMatchObject({ strategy: 'chest', chest: { id: 'chest@64,48' }, apTake: { by: 'apitem@64,48', level: 36, tag: 0 } });
        expect(r.openedAt).toBe(r.apTake.t);
        expect(run.chestOpens).toEqual([]);
        expect(run.sealCollections).toEqual([]);
        expect(run.playerHits ?? []).toEqual([]);
    });
    it('the vanilla control, second try (`REPLAN_PER_DRIVE`) OFF: the same boot on the atlas refuses on the chest\'s proximity volume', () => {
        const { run, boot, goals } = l36(VANILLA, null);
        expect(run.world.chests[0].apChest).toBeUndefined();
        expect(() => withReplanPerDrive(false, () => solveSegment({ run, goals, name: 'w58-l36-vanilla', boot })))
            .toThrow(/the route entered a proximity-hazard — chest at \(64,48\) in level 36/);
    });
    it('the vanilla chest, second try ON (hammer-phase SECOND-TRY): the goal\'s own chest is walked into, opened, its SealPiece taken', () => {
        const { run, boot, goals } = l36(VANILLA, null);
        const out = withReplanPerDrive(true, () => solveSegment({ run, goals, name: 'w58-l36-second-try', boot }));
        expect(out.replans).toBe(1);
        expect(run.chestOpens.map((c) => c.id)).toEqual(['chest@64,48']);
        expect(run.sealCollections.map((s) => s.from)).toEqual(['chest@64,48']);
        expect(run.playerHits ?? []).toEqual([]);
    });
});
