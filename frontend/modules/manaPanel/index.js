/**
 * manaPanel — the mana bar as one line, for the mini strip above the RIGHT column (modules/miniPanels places
 * it, shows and hides it, and remembers the switch). It is no panel of its own: `miniOnly` keeps it out of the
 * phone's tabs and out of Quick Launch's "All panels" (its switch is in that panel's Mini panels section).
 *
 * ⛓ Enabled in the mode configs, not opened on request like Checks: a strip put in place after the start moves the
 * right column in the page, and that reloads a game page (an iframe) in it.
 */
import { ManaPanelUI } from './manaPanelUI.js';
import { ROW2_EVENTS } from './manaRow2.js';

export const moduleInfo = {
    name: 'manaPanel',
    title: 'Mana',
    componentType: 'manaPanel',
    icon: '💧',
    column: 3,
    category: 'Loop Mode Modules',
    description: 'The mana bar as one line above the right column (Quick Launch → Mini panels).',
    miniOnly: true,
    requires: [],
};

export function register(registrationApi) {
    if (typeof document !== 'undefined') {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'modules/manaPanel/manaPanel.css';
        document.head.appendChild(link);
    }
    registrationApi.registerPanelComponent(moduleInfo.componentType, ManaPanelUI);
    registrationApi.registerEventBusSubscriberIntent('gameState:manaChanged');
    registrationApi.registerEventBusSubscriberIntent('gameState:loopModeChanged');
    registrationApi.registerEventBusSubscriberIntent('gameState:loopReset');
    for (const event of ROW2_EVENTS) registrationApi.registerEventBusSubscriberIntent(event);
    registrationApi.registerSettingsSchema({
        type: 'object',
        properties: { secondRow: { type: 'boolean', default: true, label: 'Mana: show the second row' } },
    });
}

export async function initialize() {}
