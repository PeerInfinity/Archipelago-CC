/**
 * The tutorials in the modes that have a module set of their own (in-app rows).
 *
 * ⚖ the maintainer 2026-12-24 (5c7d3f79; bbe28e9c "Only modes with their own set"; 82e29475 "Yes, as they stand"): in
 * those modes Tutorial is the tab after Quick Launch, and the panel lists only that mode's tutorials, with a link to the
 * full list in the default mode.
 *
 * Each row boots the app in an off-screen iframe with empty storages (`withChildApps`), reads the list off the framed
 * page and walks every tutorial on it: Do it on each step, graded by the tutorial's record, as the walk rows of
 * tutorialTests.js do in the default mode. Which tutorials a mode has is read off the tutorial data. Afterwards the
 * mode's tabs must be the ones it opened with: a tutorial closes no panel you play with. Storages and the host layout
 * are put back.
 */
import { registerTest } from '../testRegistry.js';
import { recordedStepWaitMs } from '../tutorialRecordedWaits.js';
import { TUTORIALS } from '../../tutorials/content/index.js';
import { DEFAULT_DONE_TIMEOUT_MS, tutorialsOfMode } from '../../tutorials/tutorialShape.js';
import { ratchetVerdict, walkTutorial } from '../../tutorials/tutorialWalk.js';
import { COMPONENT_TYPE, CONTROLS, FULL_LIST_URL, MODULE_ID, TEXT } from '../../tutorials/tutorialUI.js';
import { waitFor } from '../../tutorials/tutorialExecutor.js';
import { ROOT_CLASS as WELCOME_ROOT_CLASS } from '../../welcome/welcomeOverlay.js';
import { withChildApps } from './mysteryModeTests.js';
import { layoutShape } from './panelOpenOnDemandTests.js';

const SETTLE_TIMEOUT_MS = 20000;
const POLL_MS = 100;
const ALL = TUTORIALS.map((e) => e.tutorial);

/**
 * The modes, with what their address needs and the category (so the batch) of their row. Flash names its layout: a page
 * driven by a script gets the full one otherwise. Its tutorials start the original game, which needs a WebGPU browser.
 */
const MODES = Object.freeze({
    metamath: {},
    depgraph: {},
    apcalc: {},
    vibecoding: {},
    textadventure: {},
    mystery: {},
    flash: { query: '&layoutPreset=default%2Bflash', category: 'Tutorial walks: seedling' },
});

const shape = (w) => layoutShape(w.goldenLayoutInstance);
const tabs = (w) => shape(w).stacks.flat().sort().join(', ');
const panelOf = (w) => w.document.querySelector('.tutorial-panel')?.tutorialUI ?? null;
const cardIds = (ui) => [...ui.root.querySelectorAll('.tut-card')].map((c) => c.dataset.tutorialId);

/** The framed app's Tutorial panel, in front, on its list; null when it does not come. */
async function openPanel(tc, w) {
    await w.panelManager.ensurePanel(COMPONENT_TYPE);
    const front = await tc.pollForCondition(() => shape(w).front.includes(COMPONENT_TYPE) && !!panelOf(w)?.root.offsetParent,
        'the Tutorial panel to be in front', SETTLE_TIMEOUT_MS, POLL_MS);
    tc.reportCondition('the Tutorial panel comes to the front', front);
    const ui = front ? panelOf(w) : null;
    await ui?.ready;
    return ui;
}

/** Walk `tutorial` in the framed panel `ui` and grade it over the steps it has there. */
async function walkHere(tc, ui, tutorial) {
    ui.start(tutorial.id);
    const steps = ui.steps;
    const outcome = await walkTutorial(ui.tutorial, {
        onStep: ({ index }) => ui._goTo(index),
        perform: async () => { if (!(await ui.doIt())) throw new Error(ui.lastError?.message ?? ui.status); },
        standIn: ({ step }) => step.standIn(ui.ctx), // outside and by-hand steps
        waitDone: async ({ step }) => {
            if (!step.done || ui.doneSteps.has(step.id)) return true;
            let failed = null;
            const ok = await waitFor(async () => {
                if (ui.doneSteps.has(step.id) || await step.done(ui.ctx)) return true;
                failed = step.failed ? (await step.failed(ui.ctx)) || null : null;
                return Boolean(failed);
            }, recordedStepWaitMs(tutorial, step, step.doneTimeoutMs ?? DEFAULT_DONE_TIMEOUT_MS), 250);
            if (failed) throw new Error(`the app shows it cannot finish: ${failed}`);
            return Boolean(ok);
        },
    }, steps);
    const verdict = ratchetVerdict(ui.tutorial, outcome, steps);
    tc.reportCondition(`${tutorial.id}, ${steps.length} steps here: ${verdict.message}`, verdict.ok);
    ui.exit();
}

async function modeRow(tc, mode) {
    await withChildApps(tc, async (boot) => {
        localStorage.clear();
        sessionStorage.clear();
        const w = await boot(`mode=${mode}${MODES[mode].query ?? ''}`);
        if (!w) return;
        tc.assertEqual('the mode', mode, w.G_currentActiveMode);
        const column = shape(w).stacks.find((s) => s.includes('quickLaunchPanel')) ?? [];
        tc.assertEqual('the tab after Quick Launch', COMPONENT_TYPE, column[column.indexOf('quickLaunchPanel') + 1]);
        const before = tabs(w);
        const ui = await openPanel(tc, w);
        if (!ui) return;

        const own = tutorialsOfMode(ALL, mode);
        tc.assertEqual('the list', own.map((t) => t.id).join(', '), cardIds(ui).join(', '));
        tc.reportCondition('plain cards, in no folded section', own.length > 0 && !ui.root.querySelector('details'));
        const link = ui.root.querySelector(`.${CONTROLS.more}`);
        tc.assertEqual('the link below them', JSON.stringify([TEXT.more, TEXT.moreTitle, FULL_LIST_URL, '_blank']),
            JSON.stringify([link?.textContent, link?.title, link?.getAttribute('href'), link?.target]));
        tc.reportCondition('it stands under the last card',
            link?.getBoundingClientRect().top >= [...ui.root.querySelectorAll('.tut-card')].at(-1)?.getBoundingClientRect().bottom);

        for (const [k, v] of Object.entries({ autoAdvance: false, animateCursor: false, showOutline: false })) {
            await w.settingsManager.updateModuleSetting(MODULE_ID, k, v);
        }
        await ui._loadSettings();
        for (const t of own) await walkHere(tc, ui, t);
        tc.assertEqual('after its tutorials the mode has the tabs it opened with', before, tabs(w));
    });
    return tc.getOverallResult();
}

/** The link's address opens the default mode with the full list in front, and no welcome card over it. */
async function linkOpensFullList(tc) {
    await withChildApps(tc, async (boot) => {
        localStorage.clear();
        sessionStorage.clear();
        const w = await boot(FULL_LIST_URL.slice(1));
        if (!w) return;
        tc.assertEqual('the mode', 'default', w.G_currentActiveMode);
        const front = await tc.pollForCondition(() => shape(w).front.includes(COMPONENT_TYPE) && !!panelOf(w),
            'the Tutorial panel to be in front', SETTLE_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the Tutorial panel is in front', front);
        if (!front) return;
        const ui = panelOf(w);
        await ui.ready;
        const shown = cardIds(ui);
        tc.reportCondition(`it lists every tutorial (${ALL.length}), in sections`, ALL.every((t) => shown.includes(t.id))
            && !!ui.root.querySelector('details'));
        tc.reportCondition('without the link to itself', !ui.root.querySelector(`.${CONTROLS.more}`));
        tc.reportCondition('no welcome card', !w.document.querySelector(`.${WELCOME_ROOT_CLASS}`));
    });
    return tc.getOverallResult();
}

for (const mode of Object.keys(MODES)) {
    const fn = `tutorial_mode_${mode}`;
    registerTest({
        id: `tutorial-mode-${mode}`,
        name: `Tutorial: the ${mode} mode lists its own tutorials, and they work there`,
        description: `Opens ?mode=${mode} with empty storages: Tutorial is the tab after Quick Launch and lists only that mode's `
            + 'tutorials, with the link to the full list. Each is walked with Do it and graded by its record; the mode keeps '
            + 'its tabs. Storages and host layout put back.',
        testFunction: { [fn]: (tc) => modeRow(tc, mode) }[fn],
        category: MODES[mode].category ?? 'Tutorials',
        enabled: false, // runs where a roster enrols it (the substrates config)
    });
}
registerTest({
    id: 'tutorial-mode-link-opens-full-list',
    name: 'Tutorial: the link to more tutorials opens the full list in the default mode',
    description: 'Opens the address behind "More tutorials in the default mode" with empty storages: the default mode, the Tutorial panel '
        + 'in front with every tutorial, no welcome card. Storages and host layout put back.',
    testFunction: linkOpensFullList,
    category: 'Tutorials',
    enabled: false,
});
