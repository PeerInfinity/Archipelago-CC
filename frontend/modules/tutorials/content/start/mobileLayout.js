/**
 * Getting started: the Mobile Layout panel (frontend-mobile-layout-tutorial, ⚖ the maintainer 2026-12-13: one
 * tutorial and its walk row). Every step acts on the panel itself, which works the same on the desktop (it edits the
 * arrangement saved in this browser) and on a phone (a change re-groups the tabs at once). The done checks read the
 * panel's own list, so they hold on both layouts. Written for the default groups (every default* preset has three,
 * Inventory in the first); the walk row starts from them. Shape: ../../tutorialShape.js.
 *
 * ⛔ Imports nothing from the app (the guide generator imports it in node).
 */

const PANEL = { panel: 'mobileLayoutPanel' };
const INVENTORY = 'inventoryPanel';
const STORAGE_KEY = 'mobileLayout_arrangement';

const enabled = (move) => ({ ...PANEL, selector: `button.mlp-move-${move}:not(:disabled)` });
const showClose = { ...PANEL, selector: 'input.mlp-show-close-input' };

/** The panel's groups, as lists of componentTypes (what it shows). */
function groups(ctx) {
    const root = ctx.query({ ...PANEL, selector: '.mlp-groups' });
    return root ? [...root.querySelectorAll('.mlp-group')].map((g) => [...g.querySelectorAll('li.mlp-item')]
        .map((li) => li.dataset.componentType)) : [];
}
/** [group, index] of Inventory in the panel's list, or null. */
function inventoryAt(ctx) {
    const gs = groups(ctx);
    for (let g = 0; g < gs.length; g++) {
        const i = gs[g].indexOf(INVENTORY);
        if (i !== -1) return { g, i, groups: gs };
    }
    return null;
}
function savedGroups() {
    try { return JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? 'null')?.groups; } catch { return undefined; }
}

export const START_MOBILE_LAYOUT = Object.freeze({
    id: 'start-mobile-layout',
    title: 'Arranging the mobile layout',
    summary: 'Choose how the mobile layout groups its tabs: how many groups, which group each panel is in, its place there, and whether the tabs have a close (×).',
    track: 'start',
    status: 'ready',
    doc: 'docs/json/user/tutorials/start-mobile-layout.md',
    intro: [
        { prose: 'On a phone (or with `?layout=mobile`) the app shows one panel at a time, with its tabs in groups; ◀ and ▶ step between the groups. The **Mobile Layout** panel chooses those groups. On a phone each change moves the tabs at once. On the desktop the panel edits the arrangement saved in this browser, and its **Open mobile view** link shows the result. The arrangement is kept in this browser only: it does not reach your phone or any other device.' },
    ],
    sections: [
        {
            id: 'groups',
            title: 'The groups',
            blocks: [
                {
                    step: {
                        id: 'open-panel',
                        text: 'Open the **Mobile Layout** tab (Quick Launch lists it under *Data and Configuration Panels*). It lists each group and the panels in it, in their tab order.',
                        actions: [{ activate: PANEL }],
                        // ⛓ Until its presets have loaded the panel draws one empty group; a Groups change made then would
                        // save empty groups. Done once the list shows a panel.
                        done: (ctx) => ctx.isPanelShowing(PANEL) && groups(ctx).some((g) => g.length > 0),
                    },
                },
                {
                    step: {
                        id: 'four-groups',
                        text: 'Set **Groups** to *4*. The new group is added at the end, empty for now. (With fewer groups, the panels of the groups removed go to the end of the last group.)',
                        actions: [{ select: { ...PANEL, selector: 'select.mlp-count-select', value: '4' } }],
                        done: (ctx) => groups(ctx).length === 4,
                    },
                },
            ],
        },
        {
            id: 'move',
            title: 'Moving a panel',
            blocks: [
                {
                    step: {
                        id: 'select-inventory',
                        text: 'Click **Inventory** in the list to select it. The arrows now move it.',
                        actions: [{ click: { ...PANEL, selector: `li.mlp-item[data-component-type="${INVENTORY}"]:not(.selected)`, optional: true } }],
                        done: (ctx) => ctx.exists({ ...PANEL, selector: `li.mlp-item.selected[data-component-type="${INVENTORY}"]` }),
                    },
                },
                {
                    step: {
                        id: 'to-last-group',
                        text: 'Press **→** until Inventory is in *Group 4*. → moves a panel to the end of the next group, and ← to the end of the previous one.',
                        // At most three presses from Group 1; a → that is off (the last group) is skipped.
                        actions: [
                            { click: { ...enabled('right'), optional: true } },
                            { click: { ...enabled('right'), optional: true } },
                            { click: { ...enabled('right'), optional: true } },
                        ],
                        done: (ctx) => {
                            const at = inventoryAt(ctx);
                            return Boolean(at) && at.g === at.groups.length - 1;
                        },
                    },
                },
                {
                    step: {
                        id: 'back-one-group',
                        text: 'Press **←** once: Inventory goes to the end of *Group 3*.',
                        actions: [{ click: enabled('left') }],
                        done: (ctx) => {
                            const at = inventoryAt(ctx);
                            return Boolean(at) && at.g === at.groups.length - 2 && at.i === at.groups[at.g].length - 1;
                        },
                    },
                },
                {
                    step: {
                        id: 'move-up',
                        text: 'Press **↑**: Inventory moves up one place in its group. **↓** moves it down.',
                        actions: [{ click: enabled('up') }],
                        done: (ctx) => {
                            const at = inventoryAt(ctx);
                            return Boolean(at) && at.i < at.groups[at.g].length - 1;
                        },
                    },
                },
            ],
        },
        {
            id: 'close',
            title: 'The close (×) on tabs',
            blocks: [
                {
                    step: {
                        id: 'show-close',
                        text: 'Tick **Show close (×) on tabs**. On a phone each tab then has a ×, which closes that panel; Quick Launch opens it again. It is off by default.',
                        actions: [{ click: { ...PANEL, selector: 'input.mlp-show-close-input:not(:checked)', optional: true } }],
                        done: (ctx) => ctx.query(showClose)?.checked === true,
                    },
                },
                {
                    step: {
                        id: 'hide-close',
                        text: 'Untick it again to hide the ×.',
                        actions: [{ click: { ...PANEL, selector: 'input.mlp-show-close-input:checked', optional: true } }],
                        done: (ctx) => ctx.query(showClose)?.checked === false,
                    },
                },
            ],
        },
        {
            id: 'reset',
            title: 'Back to the default',
            blocks: [
                {
                    step: {
                        id: 'ask-reset',
                        text: 'Press **Reset to default**. The panel asks first, because your changes will be lost.',
                        actions: [{ click: { ...PANEL, selector: 'button.mlp-reset' } }],
                        done: (ctx) => ctx.query({ ...PANEL, selector: '.mlp-reset-confirm' })?.hidden === false,
                    },
                },
                {
                    step: {
                        id: 'confirm-reset',
                        text: 'Press **Reset** in the question. The groups, their order and the mini panels go back to the default; the close (×) setting is kept.',
                        actions: [{ click: { ...PANEL, selector: 'button.mlp-reset-yes' } }],
                        done: (ctx) => savedGroups() === null
                            && ctx.query({ ...PANEL, selector: '.mlp-reset-confirm' })?.hidden === true,
                    },
                },
            ],
        },
    ],
    outro: null,
});
