/**
 * A queue's check in another part of the level is shut, and an earlier check has no answer from Archipelago yet: the maze waits, the key
 * comes, and the check is done. Where one walk leads there then, and where only the way part by part does.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeRigs, makeRig } from '../nesMaze/loopModeRig.testkit.js';
import stateManager from '../stateManager/stateManagerProxySingleton.js';
import { allItems } from './botInMaze.testkit.js';
import { RULES, STATIC, check } from './mazeWalkForecast.testkit.js';
import { cellOfPlace } from './mazeWalkGoals.js';

afterEach(() => { closeRigs(); vi.restoreAllMocks(); });

const FROM = 'level_15__r1c9', CHEST = check('Level 015 - Chest');

describe.each(['js', 'nes'])('%s view', (view) => {
    it.each([['one walk leads there', true], ['only part by part', false]])('%s', async (_way, whole) => {
        const R = await makeRig(RULES, { view, start: FROM, held: {} });
        vi.spyOn(stateManager, 'getStaticData').mockImplementation(() => STATIC);
        await R.enter(FROM);
        const v = R.p._visualizer, cell = cellOfPlace(CHEST.locationName, R.p.world), { _findWay } = v;
        // the search for the whole walk takes too long, as in a large level; from the chest's own part it does not
        if (!whole) v._findWay = function find(to, ...a) {
            if (this._regionId === FROM && to.x === cell.x && to.y === cell.y) { this._searchGaveUp = true; return null; }
            return _findWay.call(this, to, ...a);
        };
        v._openChecks.add('the check with the key');
        R.queue([{ check: CHEST.locationName, in: CHEST.sourceRegion }], 'bot');
        await R.run(3000);
        expect([v.isWaiting(), !!R.p._loopsDrivenAction, R.snap.checkedLocations]).toEqual([true, true, []]);
        Object.assign(R.snap.inventory, allItems({ events: false }));
        R.p.constructor.moduleApis.eventBus.publish('stateManager:snapshotUpdated', { snapshot: structuredClone(R.snap) });
        await R.run(500);
        v.settleCheck('the check with the key');
        await R.run(20000);
        expect([R.snap.checkedLocations, R.errors]).toEqual([[CHEST.locationName], []]);
    }, 60000);
});
