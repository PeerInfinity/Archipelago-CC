/**
 * welcomeActions.js — what each welcome-card button does. Each acts through a path that
 * already exists:
 *   - panels open through the panel manager's `ensurePanel` (S1), reached through
 *     app/core/panelOpener.js (⛔ never by importing panelManager.js: the procgen CLIs);
 *   - the tutorial starts through the tutorials module's public `startTutorial`;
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
/** The tutorial "Take a tutorial" starts (tutorials/content/guidedTour.js). */
export const FIRST_TUTORIAL_ID = 'guided-tour';

/**
 * ⚑ Q-T (held for Robert): true = "Take a tutorial" STARTS the guided tour (T1, recommended);
 * false = it only opens the Tutorial panel on its list (T2).
 */
export const START_FIRST_TUTORIAL = true;

/** The six choices, in the card's order. `id` is also the button's data-welcome-action. */
export const CHOICES = Object.freeze([
    { id: 'explore', label: 'Explore with Adventure', blurb: 'Look around with the Adventure world that is already loading behind this card.' },
    { id: 'preset', label: 'Load a preset', blurb: 'Pick a game and seed from the Presets panel.' },
    { id: 'connect', label: 'Connect to a server', blurb: 'Open the Console with the server address ready to type.' },
    { id: 'procgen', label: 'Generate a world (Procgen)', blurb: 'Build a new world in the Procgen Pipeline panel.' },
    { id: 'tutorial', label: 'Take a tutorial', blurb: 'Start the guided tour of the app.' },
    { id: 'rulesFile', label: 'Load a rules file', blurb: 'Choose a rules JSON (or a bundle) from your computer.' },
]);

/** The choice the card focuses first, and the one Esc means. */
export const DEFAULT_CHOICE = 'explore';

/**
 * @param {object} deps
 * @param {() => object|null} deps.getOpener  the panel manager (panelOpener.getPanelOpener)
 * @param {(moduleId: string, name: string) => Function|null} deps.getPublicFunction
 * @param {Document} [deps.doc]
 * @param {(level: string, ...args: any[]) => void} [deps.log]
 */
export function createWelcomeActions({ getOpener, getPublicFunction, doc = globalThis.document, log = () => {} }) {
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
        async tutorial() {
            const start = START_FIRST_TUTORIAL ? getPublicFunction?.('tutorials', 'startTutorial') : null;
            if (!start) return open(PANELS.tutorial);
            try {
                return (await start(FIRST_TUTORIAL_ID)) === true;
            } catch (e) {
                log('warn', `could not start ${FIRST_TUTORIAL_ID}: ${e?.message ?? e}`);
                return false;
            }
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
