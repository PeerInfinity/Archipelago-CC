/** Test prices for `mazeStepCharge.js`: XP changes none of them. */
import { centralRegistry } from '../../app/core/centralRegistry.js';

const unregister = () => centralRegistry.publicFunctions.get('loops')?.delete('getCostDataManager');

/** `tile`: a step in a room without a `longestShortestPath`; `check`: an open check. @returns {() => void} takes them away */
export function flatStepPrices({ tile = 1, check = tile } = {}) {
    const costs = { isLoaded: () => true, getRegionCost: () => tile, getLocationCost: () => check, getRegionXpEffect: () => 'none' };
    unregister();
    centralRegistry.registerPublicFunction('loops', 'getCostDataManager', () => costs);
    return unregister;
}
