/**
 * welcomeActions.js — what each welcome-card button does. Each acts through a path that
 * already exists:
 *   - panels open through the panel manager's `ensurePanel` (S1), reached through
 *     app/core/panelOpener.js (⛔ never by importing panelManager.js: the procgen CLIs);
 *   - "Take a tutorial" opens the Tutorial panel on its list and opens the list section that holds
 *     the guided tour: it sets that `<details>` open, which is what a click on the section's heading
 *     does (the panel's own toggle listener remembers it). It does not start the tour;
 *   - the rules file goes through the Presets panel's own "Load File" input.
 *
 * `createWelcomeActions(deps)` takes everything it touches as arguments, so a vitest can hand
 * it fakes. Every action resolves to true when it did its thing and false when it could not
 * (a refused open, a missing element). It never throws.
 */

/** The panels the buttons open (componentTypes). */
export const PANELS = Object.freeze({
    regions: 'regionsPanel',
    presets: 'presetsPanel',
    console: 'clientPanel',
    procgen: 'procgenPipelinePanel',
    tutorial: 'tutorialPanel',
});

/** The Console's server address box (client/ui/mainContentUI.js). */
export const CONNECT_INPUT_SELECTOR = '#server-address';
/** The Presets panel's hidden file input behind its "Load File" button (presets/presetUI.js). */
export const RULES_FILE_INPUT_SELECTOR = '#json-file-input';
/** The tutorial whose list section "Take a tutorial" opens (tutorials/content/guidedTour.js). */
export const FIRST_TUTORIAL_ID = 'guided-tour';
/** Its card in the Tutorial panel's list (tutorials/tutorialUI.js `_card`). */
export const FIRST_TUTORIAL_CARD_SELECTOR = `.tutorial-panel [data-tutorial-id="${FIRST_TUTORIAL_ID}"]`;
/** How long to wait for a freshly opened Tutorial panel to draw its list. */
export const LIST_WAIT_MS = 5000;
const LIST_POLL_MS = 50;

/** The six choices, in the card's order. `id` is also the button's data-welcome-action. */
export const CHOICES = Object.freeze([
    { id: 'explore', label: 'Explore with Adventure', blurb: 'Look around with the Adventure world that is already loading behind this card.' },
    { id: 'preset', label: 'Load a preset', blurb: 'Pick a game and seed from the Presets panel.' },
    { id: 'connect', label: 'Connect to a server', blurb: 'Open the Console with the server address ready to type.' },
    { id: 'procgen', label: 'Generate a world (Procgen)', blurb: 'Build a new world in the Procgen Pipeline panel.' },
    { id: 'tutorial', label: 'Take a tutorial', blurb: 'Open the tutorial list, at the guided tour.' },
    { id: 'rulesFile', label: 'Load a rules file', blurb: 'Choose a rules JSON (or a bundle) from your computer.' },
]);

/** The choice the card focuses first, and the one Esc means. */
export const DEFAULT_CHOICE = 'explore';

/**
 * @param {object} deps
 * @param {() => object|null} deps.getOpener  the panel manager (panelOpener.getPanelOpener)
 * @param {Document} [deps.doc]
 * @param {(level: string, ...args: any[]) => void} [deps.log]
 * @param {(ms: number) => Promise<void>} [deps.sleep]
 */
export function createWelcomeActions({
    getOpener, doc = globalThis.document, log = () => {},
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
    async function open(componentType) {
        const opener = getOpener?.();
        if (!opener?.ensurePanel) {
            log('warn', `no panel manager: cannot open ${componentType}`);
            return false;
        }
        try {
            await opener.ensurePanel(componentType);
            return true;
        } catch (e) {
            log('warn', `could not open ${componentType}: ${e?.code ?? e?.message ?? e}`);
            return false;
        }
    }

    async function openThenElement(componentType, selector) {
        if (!(await open(componentType))) return null;
        return doc?.querySelector?.(selector) ?? null;
    }

    return {
        /** Adventure is already loading behind the card: bring Regions forward. */
        explore: () => open(PANELS.regions),
        preset: () => open(PANELS.presets),
        async connect() {
            const input = await openThenElement(PANELS.console, CONNECT_INPUT_SELECTOR);
            if (!input) return false;
            input.focus();
            input.select?.();
            return true;
        },
        procgen: () => open(PANELS.procgen),
        /**
         * Open the Tutorial panel on its list, with the guided tour's section open. True when the
         * guided tour's card is in the list and every section holding it is open. A tutorial already
         * running is left running: the panel shows it and this answers false.
         */
        async tutorial() {
            if (!(await open(PANELS.tutorial))) return false;
            let card = doc?.querySelector?.(FIRST_TUTORIAL_CARD_SELECTOR) ?? null;
            for (let waited = 0; !card && waited < LIST_WAIT_MS; waited += LIST_POLL_MS) {
                await sleep(LIST_POLL_MS);
                card = doc?.querySelector?.(FIRST_TUTORIAL_CARD_SELECTOR) ?? null;
            }
            if (!card) return false;
            for (let d = card.closest?.('details'); d; d = d.parentElement?.closest?.('details')) d.open = true;
            card.scrollIntoView?.({ block: 'nearest' });
            return true;
        },
        /** The Presets panel's own Load File input: the same file-load path its button takes. */
        async rulesFile() {
            const input = await openThenElement(PANELS.presets, RULES_FILE_INPUT_SELECTOR);
            if (!input) return false;
            input.click();
            return true;
        },
    };
}
