// dungeonsTabFollower.js - the Dungeons tab follows the loaded world (slice frontend-firstload-fixes).
//
// ⚖ the maintainer 2026-12-13: "the dungeons panel is only for alttp worlds", and (Q1–Q3): on a world whose rules
// list dungeons, open the tab without taking focus; on one without, close it (close ≠ disable: the module stays on
// and Quick Launch still opens it). It follows the ACTIVE player's world. Only a change INTO a world with dungeons
// opens it, so a tab the user closed on such a world is not reopened by the next load of one. The `full` layout
// (test modes, automation) is left as it is: the follower acts only on a small preset (`default`, `default+<mode>`).
//
// Takes everything it reads as arguments, so it is pinned without a browser.

import { worldHasDungeons } from './worldHasDungeons.js';

export const DUNGEONS_PANEL = 'dungeonsPanel';

/** What one rules load did (for the log and the pins). */
export const DUNGEONS_TAB_ACTIONS = Object.freeze({
    INACTIVE: 'inactive', // not a small preset (full, an explicit layout): nothing done
    NO_LAYOUT: 'no-layout', // no panel manager (a CLI, a unit test)
    OPENED: 'opened',
    ALREADY_OPEN: 'already-open',
    KEPT: 'kept', // still a world with dungeons: the tab is left as the user left it
    CLOSED: 'closed',
    ABSENT: 'absent',
});

/**
 * @param {object} deps
 * @param {() => object|null} deps.getOpener - the panel manager (panelOpener.getPanelOpener).
 * @param {() => object|null} deps.getStaticData - the active player's static data.
 * @param {() => boolean} deps.isActive - true on a small preset.
 * @returns {{ onRulesLoaded: () => Promise<string>, reset: () => void }}
 */
export function createDungeonsTabFollower({ getOpener, getStaticData, isActive }) {
    let lastHad = null; // null: no rules seen yet
    return {
        async onRulesLoaded() {
            const has = worldHasDungeons(getStaticData());
            const prev = lastHad;
            lastHad = has;
            if (!isActive()) return DUNGEONS_TAB_ACTIONS.INACTIVE;
            const opener = getOpener();
            if (!opener) return DUNGEONS_TAB_ACTIONS.NO_LAYOUT;
            if (has) {
                if (prev === true) return DUNGEONS_TAB_ACTIONS.KEPT;
                if (opener.hasPanel(DUNGEONS_PANEL)) return DUNGEONS_TAB_ACTIONS.ALREADY_OPEN;
                await opener.ensurePanel(DUNGEONS_PANEL, { focus: false });
                return DUNGEONS_TAB_ACTIONS.OPENED;
            }
            if (!opener.hasPanel(DUNGEONS_PANEL)) return DUNGEONS_TAB_ACTIONS.ABSENT;
            return (await opener.closePanel(DUNGEONS_PANEL)) ? DUNGEONS_TAB_ACTIONS.CLOSED : DUNGEONS_TAB_ACTIONS.ABSENT;
        },
        /** Forget the last world (an in-app row that sets its own state). */
        reset() { lastHad = null; },
    };
}
