/**
 * The region set directly (Trim Path, "overwrite path"; Loop mode off): procgenPlayer sends the room of the new region as an ordinary
 * entry (⚖ the maintainer 2026-12-27), and the maze shows it, in both views. The room is loaded here as `procgenPlayer.tellRegion` does:
 * no way in, no `sameWorld`, before the panel hears `gameState:regionChanged`. `cross`: A and B are two parts of ONE level.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { buildWarehouse } from '../procgenPlayer/procgenPlayerEngine.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { closeRigs, cross, makeRig, paid, plain } from './loopModeRig.testkit.js';

afterEach(closeRigs);

/** Trim Path's `setCurrentRegion`, with procgenPlayer's answer to it. */
async function setDirectly(r, rules, region) {
    r.p.applyLoadedRegion({ region_id: region, world: buildWarehouse(rules, '1', substrateRegistry).get(region).world, arrivedFrom: null });
    r.gs.setCurrentRegion(region);
    await r.run(3000);
}

describe.each(['js', 'nes'])('%s view', (view) => {
    it.each([['another room', plain, 'A', 'B'], ['another part of the same level', cross, 'A', 'B'], ['and back', cross, 'B', 'A']])(
        'to %s: the maze stands where an ordinary entry puts the player, and nothing is paid, checked or moved', async (_n, rules, from, to) => {
            const control = await makeRig(rules, { view });
            await control.enter(to);
            const entry = control.where();
            control.close();
            const r = await makeRig(rules, { view });
            await r.enter(from);
            await setDirectly(r, rules, to);
            expect([r.gs.getCurrentRegion(), r.p.currentRegionId, r.where()]).toEqual([to, to, entry]);
            expect([paid(r.outcome()), r.log, r.snap.checkedLocations, r.errors]).toEqual([[], [], [], []]);
        }, 60000);
});
