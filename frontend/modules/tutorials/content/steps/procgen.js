/**
 * Shared step groups for the procgen tutorials — ONE copy of the text for the
 * steps several tutorials take (the catalogue plan's "shared step groups").
 * Each function returns BLOCKS, to spread into a section's `blocks`; `id`
 * arguments keep step ids unique within the tutorial that uses them.
 *
 * ⛓ EVERY `done` HERE ASKS WHAT HAPPENED SINCE THE STEP BEGAN (ctx.markStep,
 * tutorialContext.js; ⚖ the user, 2026-10-10). The panel polls `done` from the
 * moment a step is entered, so a check on the app's state alone passes on the
 * last run's leftovers: a pipeline that is still "complete", a bot that still
 * says "finished", a world that is still loaded.
 *
 * ⛔ Imports nothing from the app (the guide generator imports it in node).
 */

export const PIPELINE = Object.freeze({ panel: 'procgenPipelinePanel' });
export const BOT = Object.freeze({ panel: 'playbackBotPanel' });
export const MAZE = Object.freeze({ panel: 'mazeRoomPanel' });
export const REGION_GRAPH = Object.freeze({ panel: 'regionGraphPanel' });

const botStatus = { ...BOT, selector: '.playback-bot .playback-bot-status' };
const botButton = (name) => ({ ...BOT, selector: `.playback-bot .playback-control-bar-button-${name}` });
const pipelineMessage = { ...PIPELINE, selector: '.procgen-pipeline-message' };
const modeRadio = (mode) => ({ ...PIPELINE, selector: `input[name="procgen-pipeline-mode"][value="${mode}"]` });

/** The pipeline modes, as the Mode section labels them. */
export const MODE_LABELS = Object.freeze({
    sphereGrowth: 'Sphere growth',
    shuffledSpiral: 'Shuffled spiral',
    gridGrowth: 'Grid growth',
    topDown: 'Top-down',
});

/** Is a Procgen Pipeline section (`data-section-id`) unfolded? */
const sectionOpen = (ctx, sectionId) => ctx.exists({
    ...PIPELINE, selector: `.procgen-pipeline-collapsible.is-expanded[data-section-id="${sectionId}"]`,
});

/** How long the bot's status may stay the same before a walk calls it stalled. */
export const BOT_STALL_MS = 60000;
// The whole-game walk instrument's knob (tutorialTests.js § The walk instrument): null unless the URL sets it.
const MEASURE_BOT_STALL_MS = (() => {
    try { return Number(new URLSearchParams(globalThis.location?.search ?? '').get('measureBotStallMs')) || null; } catch { return null; }
})();

/**
 * The bot cannot finish: its status is an error — a substrate whose walk
 * stuck says so through `playback:walkFailed` (the Maze Room's "no path …
 * under current inventory" included), so this is the one place to read — or
 * it has said the same thing for BOT_STALL_MS. → the app's own words.
 */
export function botCannotFinish(ctx) {
    const status = ctx.text(botStatus);
    if (status.startsWith('error')) return `the Playback Bot says "${status}"`;
    // The whole-game walk instrument's ?measureBotStallMs= lifts the stall window (inert when unset).
    const stallMs = MEASURE_BOT_STALL_MS ?? BOT_STALL_MS;
    if (ctx.unchangedFor('bot-status', status, stallMs)) {
        return `the Playback Bot has said "${status}" for ${stallMs / 1000} s`;
    }
    return null;
}

/** Did a pipeline run produce a loadable world since the step began, and is nothing running? */
export const generatedSinceStep = (ctx) => ctx.sinceStep(ctx.query({ ...PIPELINE, selector: '.procgen-pipeline-actions' })?.dataset.generatedAt)
    && ctx.exists({ ...PIPELINE, selector: 'button.procgen-pipeline-btn', text: 'Load into frontend' })
    && !ctx.exists({ ...PIPELINE, selector: 'button.procgen-pipeline-btn-primary', text: 'Working…' });

/** Reset the Procgen Pipeline to a fresh panel's setup (its Reset panel button). */
export function resetPipeline(id, text) {
    return [{
        step: {
            id,
            text: text ?? 'In the **Procgen Pipeline** tab, press **Reset panel** (beside the Preset drop-down): the whole setup goes back to a fresh panel\'s — Sphere growth, default parameters, no substrates chosen. Your saved presets are kept.',
            actions: [{ click: { ...PIPELINE, selector: 'button.procgen-pipeline-reset-panel' } }],
            done: (ctx) => ctx.seenSinceStep('reset', () => ctx.text(pipelineMessage) === 'Panel reset to its defaults.')
                && ctx.query(modeRadio('sphereGrowth'))?.checked === true,
        },
    }];
}

/** Choose a shipped preset from the Preset drop-down. */
export function choosePreset(id, presetId, label) {
    const select = { ...PIPELINE, selector: 'select.procgen-pipeline-preset-select' };
    return [{
        step: {
            id,
            text: `Open the **Preset** drop-down at the top of the **Procgen Pipeline** and choose **${label}**. A preset fills in the whole setup: the mode, the scenario pool and the parameters.`,
            actions: [{ select: { ...select, value: presetId } }],
            done: (ctx) => ctx.query(select)?.value === presetId
                && ctx.seenSinceStep('applied', () => ctx.text(pipelineMessage) === `Preset "${label}" applied.`),
        },
    }];
}

/** Choose a pipeline mode in the Mode section. */
export function chooseMode(id, mode, text) {
    return [{
        step: {
            id,
            text: text ?? `In the **Mode** section, choose **${MODE_LABELS[mode]}**.`,
            actions: [{ click: modeRadio(mode) }],
            done: (ctx) => ctx.query(modeRadio(mode))?.checked === true,
        },
    }];
}

/** Unfold a pipeline section if it is folded (its heading toggles it). */
export function openSection(id, sectionId, title) {
    return [{
        step: {
            id,
            text: `Make sure the **${title}** section is unfolded — if its heading shows ▶, click it.`,
            actions: [{
                click: {
                    ...PIPELINE,
                    selector: `.procgen-pipeline-collapsible.is-collapsed[data-section-id="${sectionId}"] .procgen-pipeline-collapsible-header`,
                    optional: true,
                },
            }],
            done: (ctx) => sectionOpen(ctx, sectionId),
        },
    }];
}

/**
 * Add a substrate in the Scenario Pool (click its row under "Substrates (click
 * to add)"), then — when `count` is given — type its count (a quota, or a mix
 * weight in the modes that use a mix).
 */
export function addSubstrate(id, substrate, label, count = null) {
    const row = { ...PIPELINE, selector: `.procgen-pipeline-library-row-substrate[data-substrate-id="${substrate}"]` };
    const input = { ...PIPELINE, selector: `.procgen-pipeline-selected-row[data-substrate-id="${substrate}"] .procgen-pipeline-count-input` };
    const blocks = [{
        step: {
            id,
            text: `Under **Substrates (click to add)**, click **${label}**. It moves to the selected list on the right, with a count of 1.`,
            actions: [{ click: row }],
            done: (ctx) => ctx.exists(input),
        },
    }];
    if (count !== null) {
        blocks.push({
            step: {
                id: `${id}-count`,
                text: `Set its count to **${count}**.`,
                actions: [{ fill: { ...input, value: String(count) } }],
                done: (ctx) => ctx.query(input)?.value === String(count),
            },
        });
    }
    return blocks;
}

/** Type a value into one of the Parameters section's number boxes. */
export function setParam(id, key, label, value) {
    const input = { ...PIPELINE, selector: `.procgen-pipeline-params input[data-param-key="${key}"]` };
    return [{
        step: {
            id,
            text: `In **Parameters**, set **${label}** to **${value}**.`,
            actions: [{ fill: { ...input, value: String(value) } }],
            done: (ctx) => ctx.query(input)?.value === String(value),
        },
    }];
}

/** Press the primary button (Run all / Generate) and wait for a world. */
export function runAll(id, label = 'Run all') {
    return [{
        step: {
            id,
            text: `Press **${label}**. The pipeline runs its steps in order; when it has a world, the **Load into frontend** button appears.`,
            actions: [{ click: { ...PIPELINE, selector: 'button.procgen-pipeline-btn-primary' } }],
            done: generatedSinceStep,
            doneTimeoutMs: 120000,
        },
    }];
}

/** Load the pipeline's world into the app. */
export function loadIntoFrontend(id) {
    return [{
        step: {
            id,
            text: 'Press **Load into frontend**: the world you generated becomes the loaded game — the Maze Room, the Region Graph and the Playback Bot all switch to it.',
            actions: [{ click: { ...PIPELINE, selector: 'button.procgen-pipeline-btn', text: 'Load into frontend' } }],
            done: (ctx) => ctx.rulesLoadedSinceStep() && ctx.rulesSource() === 'procgenPipeline',
            doneTimeoutMs: 30000,
        },
    }];
}

/** Load a committed preset world (`?game=<game>&seed=<seed>`), as the Presets panel does. */
export function loadPresetWorld(id, game, seed, title) {
    return [{
        step: {
            id,
            text: `Load **${title}** (seed ${seed}) — in the **Presets** panel, or by opening the page with \`?game=${game}&seed=${seed}\`. **Do it** loads it for you.`,
            run: (ctx) => ctx.loadPreset(game, seed),
            done: async (ctx) => ctx.rulesLoadedSinceStep() && ctx.isPresetLoaded(game, seed),
            doneTimeoutMs: 30000,
        },
    }];
}

/**
 * Put the Playback Bot in its mini view (its ⤡ Mini button: one row above the middle column) and show the Region
 * Graph in the middle column. ⚖ the maintainer 2026-12-14: the playback tutorials put the bot in mini mode so the
 * middle column can show another panel — the Region Graph in every one of them — and the bot stays mini at the end.
 * The mobile layout has no mini row: there the click is skipped (the ⤡ button is hidden) and the step needs only
 * the Region Graph in front.
 */
export function botGoesMini(id) {
    const miniButton = { ...BOT, selector: '.pb-mini-collapse' };
    return [{
        step: {
            id,
            text: 'Press **⤡ Mini** at the top of the Playback Bot: it shrinks to one row above the middle column — its buttons and status line — and the middle column shows the **Region Graph** again. **⤢** at the end of that row brings the full panel back.',
            actions: [{ click: { ...miniButton, optional: true } }, { activate: REGION_GRAPH }],
            done: (ctx) => {
                const button = ctx.query(miniButton);
                const miniAvailable = Boolean(button) && !button.closest('.mobile-layout-container');
                return (!miniAvailable || ctx.exists({ ...BOT, selector: '.playback-bot-panel.pb-mini' }))
                    && ctx.isPanelShowing(REGION_GRAPH);
            },
        },
    }];
}

/**
 * Watch the Playback Bot play the loaded world to the end, in the Maze Room — its mini view first (botGoesMini).
 * `doneTimeoutMs`: how long the play may take (a loop-mode world restarts its
 * loops, so it plays longer than a plain one).
 */
export function botPlaysToTheEnd(id, { watch = MAZE, watchName = 'Maze Room', how = 'walk the world', doneTimeoutMs = 180000 } = {}) {
    const finished = (ctx) => ctx.text(botStatus).startsWith('finished');
    return [
        {
            step: {
                id: `${id}-open`,
                text: 'Open the **Playback Bot** tab. It says "Sphere log loaded" — it has the world\'s solution path, sphere by sphere.',
                actions: [{ activate: BOT }],
                done: (ctx) => ctx.isPanelShowing(BOT) && ctx.text(botStatus).startsWith('Sphere log loaded'),
            },
        },
        ...botGoesMini(`${id}-mini`),
        {
            step: {
                id,
                text: `Press **▶** (Play) in the bot's mini row, then open the **${watchName}** tab to watch the bot ${how}, collect each sphere's items and finish.`,
                actions: [{ click: botButton('play') }, { activate: watch }],
                done: (ctx) => ctx.seenSinceStep('running', () => !finished(ctx)) && finished(ctx),
                failed: botCannotFinish,
                doneTimeoutMs,
            },
        },
    ];
}

/** Bring a panel forward and say what it shows (a "look" step). */
export function look(id, target, text, extraDone = null) {
    return [{
        step: {
            id,
            text,
            actions: [{ activate: target }],
            done: (ctx) => ctx.isPanelShowing(target) && (!extraDone || extraDone(ctx)),
        },
    }];
}

/** Tick one of the Parameters section's checkboxes (e.g. Enable loop mode). */
export function tickParam(id, key, label) {
    const box = { ...PIPELINE, selector: `.procgen-pipeline-params input[type="checkbox"][data-param-key="${key}"]` };
    return [{
        step: {
            id,
            text: `In **Parameters**, tick **${label}**.`,
            actions: [{ click: box }],
            done: (ctx) => ctx.query(box)?.checked === true,
        },
    }];
}

/** The Flash runtime note every Seedling-carrying tutorial gives (⚖ the user, 2026-10-10: wasm, mention the switch). */
export const FLASH = Object.freeze({ panel: 'flashPanel' });
export const flashStatus = { ...FLASH, selector: '.flash-panel-status' };
const WASM_START_PROMPT = 'click ▶ Start in the game';
/**
 * The panel's statuses once its game page is up (`flashPanelUI`): the wasm page waits on its ▶ Start; the JS page
 * reads *JS runtime loaded* and goes straight on to *configured*.
 */
export const PAGE_UP = Object.freeze([WASM_START_PROMPT, 'JS runtime loaded', 'configured', 'ready']);

/**
 * ⛓ USE THE SAVE / CLEAR (slice `js-save-toggle-clear`, ⚖ the maintainer 2026-11-19: "update the tutorials to clear the save
 * first") — start from NO Seedling JS save, so a second run starts as fresh as the first. Two steps, right after the
 * world is loaded (the room is known then) and before the game page loads it: bring the Flash Panel forward (and note
 * whether its **Settings** section is open), then open that section, press **Clear this room's save** and close the
 * section again if it was closed. The button is shown only when the JS runtime is selected, or a wasm build that
 * declares `sosave` (RE3 (i), `data-applies`): on any other wasm build there is no save, so both clicks are skipped (`optional`, and the section is opened only when the button is in
 * it, `:has`). Done = the panel's root says a clear happened since the step began (`data-js-save-cleared-at`), or the
 * button does not apply. `required` (a feature check that sets the JS runtime itself): the button must be there and
 * be pressed. ⛔ It does not rewind a game already running with a restored save (the button's log says so).
 */
const FLASH_ROOT = { ...FLASH, selector: '.flash-panel-container' };
const SETTINGS_SECTION = { ...FLASH, selector: '.flash-panel-section-settings' };
const CLEAR_SAVE_SELECTOR = '.flash-panel-js-save-clear[data-applies="true"]';
const OPEN_SETTINGS_FOR_CLEAR = {
    ...FLASH, selector: `.flash-panel-section-settings:not([open]):has(${CLEAR_SAVE_SELECTOR}) > summary`, optional: true,
};
const CLEAR_SAVE = { ...FLASH, selector: CLEAR_SAVE_SELECTOR, optional: true };
// ⛓ USE THE SAVE / CLEAR (Flash) — slice `ruffle-save-toggle-clear` (⚖ the maintainer 2026-11-19: "tutorials that use Ruffle
// clear it first"): the Flash (Ruffle) runtime's "Clear the Flash save", shown only when that runtime is selected.
const CLEAR_RUFFLE_SAVE_SELECTOR = '.flash-panel-ruffle-save-clear[data-applies="true"]';
const OPEN_SETTINGS_FOR_ANY_CLEAR = {
    ...FLASH,
    selector: `.flash-panel-section-settings:not([open]):has(${CLEAR_SAVE_SELECTOR}, ${CLEAR_RUFFLE_SAVE_SELECTOR}) > summary`,
    optional: true,
};
const CLEAR_RUFFLE_SAVE = { ...FLASH, selector: CLEAR_RUFFLE_SAVE_SELECTOR, optional: true };
// the panel's runtime control has its value once the panel's settings are read (the button's `data-applies` follows it)
const RUNTIME_CONTROL = { ...FLASH, selector: '.flash-panel-setting[data-setting="runtime"] .flash-panel-setting-input' };
let settingsWasOpen = null;

export function clearSeedlingJsSave(id, { required = false } = {}) {
    return clearSeedlingSaveSteps(id, { required, ruffle: false });
}

/**
 * ⛓ USE THE SAVE / CLEAR, BOTH RUNTIMES THAT KEEP ONE — `clearSeedlingJsSave`'s two steps, whose press step also
 * presses the Flash (Ruffle) runtime's **Clear the Flash save** when that runtime is selected. Every click is
 * optional: on wasm neither button is shown and nothing is pressed. Used by `startSeedlingGame` (a tutorial runs
 * whichever runtime the person has set).
 */
export function clearSeedlingSaves(id) {
    return clearSeedlingSaveSteps(id, { required: false, ruffle: true });
}

function clearSeedlingSaveSteps(id, { required, ruffle }) {
    const clear = required ? { ...FLASH, selector: CLEAR_SAVE_SELECTOR } : CLEAR_SAVE;
    const text = ruffle
        ? "Start from no save: in the panel's **Settings** section, press **Clear this room's save** on the **JS** runtime (or a **wasm** build that keeps a save), or **Clear the Flash save** on the **Flash** (Ruffle) runtime (the panel's log says what it removed). On a wasm build that keeps no save there is nothing to press."
        : "On the **JS** runtime (or a **wasm** build that keeps a save), start from no save: in the panel's **Settings** section, press **Clear this room's save** (the panel's log says what it removed). On a wasm build that keeps no save there is nothing to press.";
    const actions = ruffle
        ? [{ click: OPEN_SETTINGS_FOR_ANY_CLEAR }, { click: clear }, { click: CLEAR_RUFFLE_SAVE }]
        : [{ click: OPEN_SETTINGS_FOR_CLEAR }, { click: clear }];
    const root = (ctx) => ctx.query(FLASH_ROOT)?.dataset ?? {};
    const done = ruffle
        ? (ctx) => (!ctx.query(CLEAR_SAVE) && !ctx.query(CLEAR_RUFFLE_SAVE)) || ctx.sinceStep(root(ctx).jsSaveClearedAt)
            || ctx.sinceStep(root(ctx).ruffleSaveClearedAt)
        : (ctx) => (!required && !ctx.query(CLEAR_SAVE)) || ctx.sinceStep(root(ctx).jsSaveClearedAt);
    return [
        {
            step: {
                id: `${id}-panel`,
                text: 'Open the **Flash Panel** tab.',
                actions: [{ activate: FLASH }],
                run: (ctx) => { settingsWasOpen = ctx.query(SETTINGS_SECTION)?.open === true; },
                // ⛓ SAVE SCOPE SETTLED — and the buttons' `data-applies` is final (`data-save-scope`): on a wasm build
                // the Clear button's scope waits for the build manifest, and the next step's clicks run only once
                done: (ctx) => !!ctx.query(FLASH_ROOT) && (ctx.query(RUNTIME_CONTROL)?.value ?? '') !== ''
                    && root(ctx).saveScope === 'settled',
                doneTimeoutMs: 30000,
            },
        },
        {
            step: {
                id,
                text,
                actions,
                run: (ctx) => {
                    const section = ctx.query(SETTINGS_SECTION);
                    if (settingsWasOpen === false && section?.open) section.querySelector('summary')?.click();
                },
                done,
                doneTimeoutMs: 10000,
            },
        },
    ];
}

/**
 * Start the Seedling game in the Flash Panel, in whichever runtime the person has set (⚖ the user, 2026-10-26:
 * "Work in both"; the setting is never changed). The wasm page waits for a click on its own ▶ Start (a browser lets
 * sound and graphics start only from one), and until then it has not loaded the world's rooms, so the Playback Bot
 * has nothing to walk ("no name → cell map for the generated rooms" — measured, tutorial-bugs 2026-10-10). Two
 * steps: wait for the page (the first load fetches the runtime), then press ▶ Start IF THE GAME SHOWS ONE. The
 * steps key on the page's status and its button, never on the runtime: the JS page shows a ▶ Start (its audio-unlock
 * gesture) only in click mode (`seedlingSoundSettings.startMode`, a person's run), and then it is pressed; in an
 * automated run it boots at once with no button in its DOM, so the optional click skips it.
 */
export function startSeedlingGame(id) {
    return [
        // ⛓ USE THE SAVE / CLEAR — first, no Seedling JS or Flash (Ruffle) save (a no-op on wasm)
        ...clearSeedlingSaves(`${id}-clear-save`),
        {
            step: {
                id: `${id}-page`,
                text: 'Open the **Flash Panel** tab and wait for the game page: the panel\'s status reads *click ▶ Start in the game*, or, on the JS runtime, *JS runtime loaded* or *configured* (the first time, the browser fetches the game\'s runtime).',
                actions: [{ activate: FLASH }],
                done: (ctx) => PAGE_UP.includes(ctx.text(flashStatus)),
                doneTimeoutMs: 120000,
            },
        },
        {
            step: {
                id,
                text: 'Press **▶ Start** in the game, if the game shows one. The panel\'s status moves on to *configured*, and it loads the world\'s Seedling rooms into the game.',
                // `optional`: a page with no ▶ Start (the JS runtime's) skips the click
                actions: [{ click: { ...FLASH, frame: 'iframe', selector: '#btn-start', optional: true } }],
                done: (ctx) => ['configured', 'ready'].includes(ctx.text(flashStatus)),
                doneTimeoutMs: 60000,
            },
        },
    ];
}

export const SEEDLING_RUNTIME_NOTE = 'Seedling rooms play in the **wasm** build of the original game by default. The **Settings** panel\'s Flash runtime setting (`moduleSettings.flashPanel.runtime`) can switch them to the **JS** runtime; this tutorial works in either, and uses whichever you have set.';
