/**
 * ⚖ (the maintainer 2026-12-04) The Playback Bot's ☑ Instant box is cleared by nothing but the box, and the bot panel stays
 * mounted from one in-app row to the next. A row that calls `bot.instant()` (tick the box, then ▶) therefore wraps its
 * test function in this, so the box is put back the way the row found it (off when the panel was not mounted yet) and
 * a paced row later in the same page does not inherit Instant. ⚖ In-app tests set, and restore, their own state.
 */
import { getActivePanel } from '../playbackBot/index.js';

const botOf = () => getActivePanel()?.getBot?.() ?? null;

export function restoringBotInstant(testFunction) {
    return async function restoringBotInstantRow(testController) {
        const before = botOf()?.isInstant?.() === true;
        try {
            return await testFunction(testController);
        } finally {
            botOf()?.setInstant?.(before);
        }
    };
}
