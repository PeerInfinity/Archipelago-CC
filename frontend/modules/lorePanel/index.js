/**
 * lorePanel — short texts about the things of the running world, each unlocked when the player meets the thing.
 * `worldLore.js` reads a world's things from its document, `loreTracker.js` remembers what was met, `lorePanelUI.js` is the
 * panel; the texts are the content pack `lore`, and an unlocked one is drawn as a card of the Concept Library.
 *
 * ⛓ A later unlock signal (a check done, say) is one more subscription below and one more method of the tracker.
 */
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';
import { getGameStateSingleton } from '../gameState/singleton.js';
import { createLoreTracker } from './loreTracker.js';
import { LorePanelUI } from './lorePanelUI.js';

export const moduleInfo = {
    name: 'lorePanel',
    title: 'Lore',
    componentType: 'lorePanel',
    docs: 'docs/json/user/modules/lore.md',
    icon: '📜',
    column: 2,
    category: 'Data and Configuration Panels',
    description: 'Short texts about the things in the world you are playing. Each one unlocks when you meet the thing.',
    requires: ['stateManager', 'gameState'],
    storage: [
        { key: 'lorePanel:unlocked:v1', kind: STORAGE_KINDS.user, label: 'Your unlocked lore, per world' },
    ],
};

const tracker = createLoreTracker({ currentRegion: () => getGameStateSingleton().getCurrentRegion() });

export function register(registrationApi) {
    if (typeof document !== 'undefined') {
        // The card's own rules too: the Concept Library's module may be off.
        for (const href of ['modules/conceptLibraryPanel/conceptLibraryPanel.css', 'modules/lorePanel/lorePanel.css']) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            document.head.appendChild(link);
        }
    }
    registrationApi.registerPanelComponent('lorePanel', class extends LorePanelUI {
        constructor(container) { super(container, tracker); }
    });
}

export function initialize(_moduleId, _priorityIndex, initializationApi) {
    const eventBus = initializationApi.getEventBus();
    eventBus.subscribe('stateManager:rawJsonDataLoaded', tracker.documentAnnounced);
    eventBus.subscribe('stateManager:rulesLoaded', tracker.loadConfirmed);
    eventBus.subscribe('gameState:regionChanged', tracker.regionChanged);
    eventBus.subscribe('stateManager:snapshotUpdated', tracker.snapshotUpdated);
    eventBus.subscribe('content:thingExamined', tracker.thingExamined);
}
