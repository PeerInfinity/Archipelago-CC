/**
 * The Menu panel's Restart in a world that starts in a maze (⚖ the maintainer 2026-12-26, 0fb7430f): the player goes on into
 * the start room, by the hop the load took (`procgenPlayer.retakeStartHop`, which refuses while "Skip the menu" is off). It is
 * an ordinary entry into that room. `flashPanel/seedlingRegionGlue.js` does the same where the start is a Seedling room.
 */
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { returnToMenu } from '../procgenCore/restartWarp.js';
import { playerOfRawPayload, rulesOfRawPayload } from '../flashPanel/mapDocumentPath.js';
import { substrateRegistryEntry } from './mazeRoomLibrary.js';

/**
 * Is a Restart of this world the maze's to finish? The world starts in a maze and says that a Restart leads to its start; and
 * no substrate that warps its own game there plays any of its rooms: such a world has the flag for that one's sake, and in it
 * the player stays on the menu.
 */
export function mazeAnswersRestart({ payload, procgen }) {
    const regions = [...(procgen.getWarehouse?.()?.regions?.values?.() ?? [])];
    const start = procgen.getRegionInfo?.(procgen.getResolvedStartRegion?.() ?? null);
    return start?.substrate === substrateRegistryEntry.id
        && returnToMenu(rulesOfRawPayload(payload), playerOfRawPayload(payload))
        && !regions.some((entry) => substrateRegistry.get(entry.substrate)?.restartWarp);
}

/** `menuPanel:restarted`, which comes when the player is on the menu. In Loop mode Loops has moved them. → was the hop taken? */
export function onMenuRestarted(data, { payload, procgen, panel }) {
    if (data?.mode !== 'world' || !mazeAnswersRestart({ payload, procgen })) return false;
    panel?.endWalkForRestart();
    return procgen.retakeStartHop?.()?.taken === true;
}
