/**
 * conceptLibraryPanel — the Concept Library: the places, characters, things and tasks of the content packs, one entry per
 * thing, and of every text where it comes from. `conceptLibrary.js` is the data (DOM-free), `entryCard.js` one entry's
 * card, `conceptLibraryPanelUI.js` the panel.
 */
import { ConceptLibraryPanelUI } from './conceptLibraryPanelUI.js';

export const moduleInfo = {
    name: 'conceptLibraryPanel',
    title: 'Concept Library',
    componentType: 'conceptLibraryPanel',
    docs: 'docs/json/user/modules/conceptLibrary.md',
    icon: '📚',
    column: 2,
    category: 'Data and Configuration Panels',
    description: 'Places, characters, things and tasks from the app\'s content sets, and where each text comes from: the original game, a person or AI.',
    requires: [],
};

export function register(registrationApi) {
    if (typeof document !== 'undefined') {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'modules/conceptLibraryPanel/conceptLibraryPanel.css';
        document.head.appendChild(link);
    }
    registrationApi.registerPanelComponent('conceptLibraryPanel', ConceptLibraryPanelUI);
}
