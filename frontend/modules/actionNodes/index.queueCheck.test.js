/**
 * The app's own wiring (`index.js`): "Add it to the Loops queue" on a location reaches `performNode`. The other unit rows put in
 * their own `queueAct`, so only this one and the in-app row see what `index.js` hands to the runtime.
 */
import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createGameStateSingleton } from '../gameState/singleton.js';
import { substrateRegistryEntry } from './actionNodesLibrary.js';
import { getActionNodesRuntime } from './actionNodesRuntime.js';
import { initialize } from './index.js';

it('a click on a location puts its action into the queue, and no check', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const bus = { subscribe: () => () => {}, publish: () => {} };
    const gs = createGameStateSingleton(bus);
    const publish = (n, d) => { if (n === 'user:regionMove') gs.updatePath(d.targetRegion, d.exitName, d.sourceRegion); };
    initialize('actionNodes', 0, { getEventBus: () => bus, getDispatcher: () => ({ publish }), getModuleFunction: () => null });
    const rt = getActionNodesRuntime();
    const doc = JSON.parse(readFileSync(new URL('../../presets/action_nodes_last_tide/AP_1/AP_1_rules.json', import.meta.url), 'utf8'));
    expect(rt.loadWorld(doc, '1')).toBe(true);
    try {
        gs.setStartRegions(['Menu']);
        gs.setCurrentRegion('Menu');
        gs.setLoopModeActive(true);
        const { queueCheck } = substrateRegistryEntry.loopSupport;
        const queue = () => gs.getPath().map((e) => [e.actionName ?? e.type, e.destinationRegion ?? e.params.nodeId]);
        expect(queueCheck({ regionName: 'keybook' })).toMatchObject({ ok: true });
        expect(queue()).toEqual([['regionMove', 'noon'], ['act', 'keybook']]);
        expect(queueCheck({ regionName: 'watch', from: 'Menu', write: (edit) => { gs.clearPath(); return edit(); } })).toMatchObject({ ok: true });
        expect(queue()).toEqual([['regionMove', 'noon'], ['wait', 'watch'], ['act', 'watch']]);
    } finally {
        rt.unload();
        gs.setLoopModeActive(false);
        vi.restoreAllMocks();
    }
});
