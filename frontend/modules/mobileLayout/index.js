/**
 * mobileLayout — the Mobile Layout panel (mobileLayoutUI.js): the saved arrangement of the mobile layout's tabs.
 * ⚖ the maintainer 2026-12-10/11 (liaison-12 uuids 3822ab60, cbab8746, a6381ff3, fb863981 Q2, ebb14898 + 5c0d5f63):
 * 1–6 groups, ↑ ↓ ← → moves, the close (×) on the tabs (hidden by default), Reset to the small default; one
 * arrangement for every mode; edited from the desktop too. It also switches the mini lines at the top (2026-12-24). The last panel of the small default's first column.
 */
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';
import { COMPONENT_TYPE, MODULE_ID, MobileLayoutUI } from './mobileLayoutUI.js';

export const moduleInfo = {
    name: MODULE_ID,
    title: 'Mobile Layout',
    componentType: COMPONENT_TYPE,
    icon: '📱',
    column: 1,
    category: 'Data and Configuration Panels',
    description: "Arrange the mobile layout's tabs: how many groups, which group each panel is in, and the order; and the mini panels at the top.",
    docs: 'docs/json/user/modules/mobileLayout.md',
    requires: [],
    // ⛓ A literal key (app/layout/mobileArrangement.js ARRANGEMENT_STORAGE_KEY): storageDeclarationPins reads these as text.
    storage: [
        { key: 'mobileLayout_arrangement', kind: STORAGE_KINDS.user, label: 'Mobile Layout: panel groups and order, close (×) on tabs, mini panels' },
    ],
};

export function register(registrationApi) {
    if (typeof document !== 'undefined') {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'modules/mobileLayout/mobileLayout.css';
        document.head.appendChild(link);
    }
    registrationApi.registerPanelComponent(moduleInfo.componentType, MobileLayoutUI);
}

export async function initialize() {}
