/**
 * SEEDLING HAMMER-PHASE FIREWAND-PRESS: the solver presses the Fire Wand at a magical lock (`resolveWandStrategy`,
 * `execWand`; `CONTACT_FIDELITY.fireWandUse`). One request of a played game in Level 101, solved as the page solves it: the
 * way out to Level 110 is behind a fire lock, and the game holds the Fire Wand.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withContactFidelity } from './contactFidelity.js';
import { replayTape, solveAnytime } from './jsRuntimeSolver.js';
import { atlasLevelSource } from './levelSource.js';
import { INVENTORY_ITEM_IDS } from './tapeFormat.js';

const REQUEST = JSON.parse(readFileSync(new URL('./fixtures/hammer-firewand-press/l101-request.json', import.meta.url), 'utf8'));
const LOCK = 'magicallockfire@96,48';
const requestOf = () => {
    const r = structuredClone(REQUEST);
    return { ...r, perTick: r.perTick.map((k) => new Set(k)), equips: r.equips ? new Map(r.equips) : r.equips,
        levelSource: atlasLevelSource() };
};
const solve = (on) => withContactFidelity({ fireWandUse: on }, () => solveAnytime(requestOf()));

describe('hammer-phase FIREWAND-PRESS: Level 101 as a played game asked it', () => {
    it('OFF: refused by name at the fire lock', () => {
        const off = solve(false);
        expect(off.ok).toBe(false);
        expect(off.message).toContain(`${LOCK} cannot be opened by this run`);
        expect(off.message).toContain('needs the FIRE WAND');
    }, 120_000);

    it('ON (the default): the lock is opened and the run leaves for Level 110 without a hit', () => {
        const on = solveAnytime(requestOf());
        expect(on.ok).toBe(true);
        const r = requestOf();
        const at = r.perTick.length;
        const equips = new Map([...(r.equips ?? []), ...[...(on.plan.equipsAt ?? [])].map(([t, slot]) => [t + at, slot])]);
        const run = replayTape({ ...r, perTick: [...r.perTick, ...on.plan.solution.map((k) => new Set(k))], equips });
        expect(run.level).toBe(110);
        expect(run.playerHits).toEqual([]);
        // the selected slot is given back after the press: a later swing must not be a wand press
        expect(equips.size).toBeGreaterThanOrEqual(2);
        expect(run.progress('primaryWeapon')).not.toBe('firewand');
        expect(run.progress('inventorySlots')).toContain(INVENTORY_ITEM_IDS.firewand);
    }, 120_000);
});
