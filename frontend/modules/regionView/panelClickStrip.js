/**
 * ⛓ PANEL-CLICKS-1 (⚖ the maintainer 488d067e: a panel's click settings are its own) — the "On click" strip of a LIST panel
 * (Locations, Exits, Regions): its stored `moduleSettings.<panelId>.clickActions`, the strip at the top of the panel, and the run of
 * one click. The map panels keep their own loaders (they migrate and copy each other's first value).
 *
 * Until the stored value is read the defaults hold, and the defaults are what a click did before the strip existed.
 */
import settingsManager from '../../app/core/settingsManager.js';
import { BUILT_IN_IDS, activeActions, runClickActions } from './clickActions.js';
import { mountClickActionsStrip } from './clickActionsUI.js';

/** The list panels: the list each shows, and its default. */
export const LIST_PANELS = Object.freeze({
    locations: Object.freeze({ target: 'location', action: BUILT_IN_IDS.check }),
    exits: Object.freeze({ target: 'exit', action: BUILT_IN_IDS.takeExit }),
    regions: Object.freeze({ target: 'location', action: BUILT_IN_IDS.check }),
});

export const clickActionsKeyOf = (panelId) => `moduleSettings.${panelId}.clickActions`;

/** A fresh default: a click does the panel's own thing at once. */
export function defaultListClickActions(panelId) {
    const { target, action } = LIST_PANELS[panelId];
    return { enabled: true, [target]: { [action]: 'now' } };
}

/** The settings-schema entry (the panel's `index.js`). */
export function listClickActionsSchemaEntry(panelId) {
    return {
        type: 'object',
        default: defaultListClickActions(panelId),
        label: 'On click (the click actions strip)',
        description: 'What a click in this panel runs. Edited by the "On click" strip at the top of the panel.',
    };
}

const usable = (v) => v && typeof v === 'object' && !Array.isArray(v);

/**
 * @param {object} deps
 * @param {'locations'|'exits'|'regions'} deps.panelId
 * @param {HTMLElement} deps.host - the panel's root; the strip becomes its first child
 * @param {object} deps.eventBus - the panel's bus
 * @param {object} [deps.settings] - the settings manager
 * @param {() => void} [deps.onChange] - told after a change of this panel's choices
 * @returns {{ strip, ready: Promise<void>, getSettings(): object, run(ctx: object, handles: object): object, putsChecksInQueue(): boolean, destroy(): void }}
 */
export function mountPanelClickStrip({ panelId, host, eventBus, settings = settingsManager, ask = undefined,
    onChange = null, doc = globalThis.document }) {
    const { target } = LIST_PANELS[panelId];
    const key = clickActionsKeyOf(panelId);
    let current = defaultListClickActions(panelId);
    let destroyed = false;

    const holder = doc.createElement('div');
    holder.style.flexShrink = '0';
    const strip = mountClickActionsStrip({
        panelId, container: holder, targets: [target], ask, doc,
        getSettings: () => current,
        saveSettings: (next, { seeded = false } = {}) => {
            current = next;
            // A seeded save keeps a session override session-only (as the maps' strips do).
            const persist = !(seeded && settings.hasOverride?.(key));
            Promise.resolve(settings.updateSetting(key, next, { persist }))
                .catch((e) => console.warn(`${panelId}: could not save the click settings`, e));
            if (!seeded) onChange?.();
        },
    });
    strip.element.style.maxWidth = 'none';   // a list panel's strip is as wide as the panel
    if (host.firstChild) host.insertBefore(holder, host.firstChild);
    else host.appendChild(holder);

    async function load() {
        try {
            const stored = await settings.getSetting(key, defaultListClickActions(panelId));
            if (destroyed) return;
            current = usable(stored) ? stored : defaultListClickActions(panelId);
        } catch (e) {
            console.warn(`${panelId}: could not read the click settings; using the defaults`, e);
        }
        if (destroyed) return;
        strip.seed();
        strip.render();
    }
    const off = eventBus.subscribe('settings:changed', ({ key: changed } = {}) => { if (changed === '*' || changed === key) load(); });

    return {
        strip,
        ready: load(),
        getSettings: () => current,
        run: (ctx, handles) => runClickActions(panelId, target, ctx, current, handles),
        /** Does a click on a location put its check into the path or the Loops queue now? */
        putsChecksInQueue: () => current.enabled !== false && activeActions(target, panelId, current[target])
            .some(({ desc, value }) => (desc.id === BUILT_IN_IDS.check ? value === 'addToPath' : desc.replaces === BUILT_IN_IDS.check)),
        destroy() {
            destroyed = true;
            if (typeof off === 'function') off();
            strip.destroy();
        },
    };
}
