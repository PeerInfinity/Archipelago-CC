/**
 * What a maze step costs, and paying it: the one place (⚖ the maintainer 2026-12-23, 105c8f91-6c5a-499e-9758-f5bd3821dc75: "Every step
 * costs the same, whoever makes it, and is paid in the room where it was made").
 *
 * A step is a move, a crossing, an exit, a wait, a turn or a use. All cost a tile of the room; an open check costs its own
 * price instead. The caller says which room and which check, so a step already made can be paid too: nothing here reads the
 * current room, the view or who pressed. Whether a room charges for steps at all is `roomCostsMana`'s answer; whether for the
 * step being made is the caller's question (`mazeRoomUI._shouldDeductMazeMana`).
 */
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { chargeMana, xpAdjustedCost } from '../resourceChannels/resourceChannelsLibrary.js';

/** Without cost data: a region's move, a check. */
const DEFAULT_REGION_COST = 50;
const DEFAULT_CHECK_COST = 10;

/** The host's cost data once it is loaded, or null. */
function costData() {
    const costs = centralRegistry.getPublicFunction?.('loops', 'getCostDataManager')?.();
    return costs?.isLoaded?.() ? costs : null;
}

const gameState = () => { try { return getGameStateSingleton() ?? null; } catch { return null; } };

/**
 * Do the steps in `world` cost mana now, in some kind of play? With `loopModeMana` (the Seedling playthrough maze; ⚖ the
 * maintainer 2026-12-23, bf71e608-f61e-48cc-999f-2f3be28f16e5) only while the game state says that Loop mode is on.
 */
export function roomCostsMana(world) {
    return !!world?.manaEnabled || (!!world?.loopModeMana && gameState()?.isLoopModeActive === true);
}

/** The price of one step (as `stepPrice` takes it) before any XP. */
export function stepBase({ world, region, check = null }) {
    return check
        ? costData()?.getLocationCost?.(check) ?? DEFAULT_CHECK_COST
        : (costData()?.getRegionCost?.(region) ?? DEFAULT_REGION_COST) / Math.max(1, world?.longestShortestPath ?? 1);
}

/**
 * The price of one step, after the XP of `region`.
 * @param {object} step
 * @param {object} step.world - the room's world: a tile is the region's cost shared over `longestShortestPath`
 * @param {string|null} step.region - the AP region the step was made in (a crossing: the one it arrives in)
 * @param {string|null} [step.check] - the NAME of the open location the step arrives on
 */
export const stepPrice = (step) => xpAdjustedCost(stepBase(step), step.region);

/**
 * Pay one step: the mana, and the XP to `region`.
 * @param {object} step - as `stepPrice`, and:
 * @param {() => void} step.endLoop - begins the new loop when this spend took the last mana and nobody else has begun one
 *   (Loops does during the spend, in a block the player plays)
 * @returns {{cost: number, newLoop: boolean}} `newLoop`: one began, so the rest of the step belongs to a loop that is over
 */
export function chargeStep({ world, region, check = null, endLoop }) {
    const gs = gameState();
    if (!gs) return { cost: 0, newLoop: false };
    const loop = gs.loopResetCount;
    const cost = stepPrice({ world, region, check });
    const { depleted } = chargeMana({ substrateId: 'maze', amount: cost, regionId: region });
    if (depleted) endLoop();
    return { cost, newLoop: gs.loopResetCount !== loop };
}
