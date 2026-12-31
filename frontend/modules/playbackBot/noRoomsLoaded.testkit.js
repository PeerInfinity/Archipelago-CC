import { afterEach, beforeEach } from 'vitest';
import { centralRegistry } from '../../app/core/centralRegistry.js';

/**
 * For test files whose world has no rooms of procgenPlayer's: it answers so. The bot asks it at every exit it plans with
 * (`loops/exitShut.js`), and without an answer each question prints an error line: 3.69 million in `discoveryRestartWorlds.test.js`.
 */
export function noRoomsLoaded() {
    beforeEach(() => { centralRegistry.registerPublicFunction('procgenPlayer', 'getWarehouse', () => null); });
    afterEach(() => { centralRegistry.publicFunctions.get('procgenPlayer')?.delete('getWarehouse'); });
}
