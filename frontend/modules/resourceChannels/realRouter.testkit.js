/** Test kit: the real router on a real gameState, for a test of a game's bridge. `tell` is a message of the game's page. */
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { createGameStateSingleton, _testOnly_resetGameStateSingleton } from '../gameState/singleton.js';
import { initialize } from './index.js';

export function realRouter({ substrateId, pool, loop }) {
    _testOnly_resetGameStateSingleton();
    if (!substrateRegistry.has(substrateId)) substrateRegistry.register({ id: substrateId, sharing: { mana: {} } });
    const handlers = new Map();
    const gs = createGameStateSingleton(null);
    Object.assign(gs, { startRegions: ['Start'], defaultMaxMana: pool, maxMana: pool, currentMana: pool, loopResetCount: loop });
    initialize('resourceChannels', 0, {
        getEventBus: () => ({ subscribe: (name, f) => handlers.set(name, f), publish() {} }),
        getDispatcher: () => ({ publish() {} }),
    });
    return { gs, tell: (name, data) => handlers.get(name)?.(data), now: () => [gs.getCurrentMana(), gs.getLoopResetCount()] };
}
