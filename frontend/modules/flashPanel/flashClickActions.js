/**
 * ⛓ FLASH'S CLICK TELEPORT (mode-toggle design §4.2, slice CA-S4): `flash.teleport` (a REGION click teleports the
 * game there) and `flash.teleportLocation` (a LOCATION click teleports it to the location), in the "On click" strip of
 * each panel that has one. Off in every panel until the person ticks it there (PANEL-CLICKS-2: the panel's own box for
 * other panels' clicks is gone).
 *
 *   - Registered while the loaded game can teleport (`gameConfig.teleport`); unregistered on teardown and on a game
 *     that cannot (`flashPanelUI.js` `_setupTeleportUI` / `_unregisterClickActions`).
 *   - The region teleport runs at `ORDER.select` (before the path); the location teleport runs with the panel actions
 *     (after the checks).
 *
 *   - Switched off in Loop mode (⚖ the maintainer 2026-12-27, 5f658445), as the panel's own teleports are.
 *
 * `getPanel()` → the FlashPanelUI that owns them (`_teleportToRegion` / `_teleportToLocation`).
 */
import { ORDER, PANEL_ACTION_IDS, offInLoopMode } from '../regionView/clickActions.js';

const off = () => false;

/** Under the panel's own teleports and in every strip where a click teleports (⚖ the maintainer 2026-12-30, b870473e). */
export const TELEPORT_BREAKS_THE_PATH = "Only for testing: a teleport isn't added to the path, so the path no longer fits where you are.";

export function makeFlashTeleportActions(getPanel) {
    const ready = () => {
        const p = getPanel();
        return p?.adapter ? p : null;
    };
    return Object.freeze([
        Object.freeze({
            id: PANEL_ACTION_IDS.flashTeleport,
            owner: 'flash',
            label: 'Teleport there in Flash',
            summary: 'Flash TP',
            target: 'region',
            kind: 'toggle',
            order: ORDER.select,
            initial: off,
            note: TELEPORT_BREAKS_THE_PATH,
            offNow: () => offInLoopMode(),
            run: (h, ctx) => {
                const p = ready();
                if (!p) return { ok: false, reason: 'no-game' };
                p._teleportToRegion(ctx.regionName);
                return { ok: true, region: ctx.regionName };
            },
        }),
        Object.freeze({
            id: PANEL_ACTION_IDS.flashTeleportLocation,
            owner: 'flash',
            label: 'Teleport to it in Flash',
            summary: 'Flash TP',
            target: 'location',
            kind: 'toggle',
            order: ORDER.panel,
            initial: off,
            note: TELEPORT_BREAKS_THE_PATH,
            offNow: () => offInLoopMode(),
            run: (h, ctx) => {
                const p = ready();
                if (!p) return { ok: false, reason: 'no-game' };
                p._teleportToLocation(ctx.locationName);
                return { ok: true, location: ctx.locationName };
            },
        }),
    ]);
}
