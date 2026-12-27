import { centralRegistry } from '../../app/core/centralRegistry.js';

/** For a click of the player that clears the calculator: that takes the whole Loops queue out, and Loops asks first when the way here goes with it. */
export function askClear(clear) {
    const entries = centralRegistry.getPublicFunction('gameState', 'trimmedBy')?.() ?? [];
    const askNewLoop = centralRegistry.getPublicFunction('loops', 'askNewLoop');
    if (askNewLoop) askNewLoop(entries, {}, clear);
    else clear();
}
