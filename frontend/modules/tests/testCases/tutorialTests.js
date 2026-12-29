/**
 * In-app tests for the Tutorial panel (enrolled in the test-substrates roster:
 * the guided tour needs the Region Graph, which test-regression's
 * modules-nograph.json does not load).
 *
 * ⛓ Expectations are read off the tutorial DATA (content/index.js) and the
 * live layout, never typed: a new step in a tutorial is a new condition here.
 *
 * ⚖ RULED (the user, 2026-09-26): every row SETS the state it expects at its
 * start and cleans up after itself — the panel back on its list, merged, the
 * settings and the layout's active tabs as they were, and (the tour row) the
 * world that was loaded before it.
 */
import { registerTest as registerRow } from '../testRegistry.js';
// ⛓ RE2 — every row here starts with no Seedling JS save and leaves the saves as it found them (`jsSaveIsolation.js`).
import { isolatesJsSaves } from '../jsSaveIsolation.js';

const registerTest = (def) => registerRow({ ...def, testFunction: isolatesJsSaves(def.testFunction) });
import { startAppBotTestSpeed } from '../botTestSpeed.js';
import settingsManager from '../../../app/core/settingsManager.js';
import eventBus from '../../../app/core/eventBus.js';
import { TUTORIALS } from '../../tutorials/content/index.js';
import { FEATURE_CHECKS } from '../../tutorials/content/checks/index.js';
import { DEFAULT_DONE_TIMEOUT_MS, TRACKS, panelSteps, terminalStep, validateTutorial } from '../../tutorials/tutorialShape.js';
import { ratchetVerdict, walkTutorial } from '../../tutorials/tutorialWalk.js';
import {
    COMPONENT_TYPE, CONTROLS, DEFAULTS, MODULE_ID, TEXT, TutorialUI, sectionPath,
} from '../../tutorials/tutorialUI.js';
import { TUTORIAL_STACK_ID, componentItems, isSplit, mergeBack } from '../../tutorials/tutorialLayout.js';
import { COMPACT_EXIT_LABEL } from '../../tutorials/tutorialHeader.js';
import {
    CURSOR_CLASS, OUTLINE_CLASS, hideCursor, performAction, setOutline, waitFor,
} from '../../tutorials/tutorialExecutor.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { REGION_MAP_WALK } from '../../tutorials/content/tracker/regionMap.js';
import { REGION_MAP_CLICK_ACTIONS_KEY } from '../../regionMap/regionMapClickActions.js';
import { panelInstances as regionMapPanels } from '../../regionMap/regionMapSettings.js';
import { LOCATION_CLICKED, REGION_CLICKED, defaultClickActions, withInitialValues } from '../../regionView/clickActions.js';
import { ensureCloudberryTestBuild } from '../cloudberryTestBuild.js';
import { SPEED_SETTING_KEY } from '../../flashPanel/seedlingGameSpeedSettings.js';
import { recordedStepWaitMs } from '../tutorialRecordedWaits.js';
import { ARRANGEMENT_STORAGE_KEY, getLiveMobileLayout, loadArrangement } from '../../../app/layout/mobileArrangement.js';

const CATEGORY = 'Tutorials';
const WALK_CATEGORY = 'Tutorial walks';
/**
 * A track whose walk rows run in a batch of their own (testBatches.js): the
 * procgen walks generate worlds and play them to the end, and together they
 * outgrew the tutorials batch's budget (81 % of it on 2026-10-10).
 */
const WALK_CATEGORY_BY_TRACK = Object.freeze({
    procgen: 'Tutorial walks: procgen',
    // 2026-10-10: the tracker walks took the tutorials batch to 88 % of its budget.
    tracker: 'Tutorial walks: tracker',
    // The Seedling walks boot the wasm game (WebGPU) — a batch of their own.
    seedling: 'Tutorial walks: seedling',
});
/**
 * Walks that play long enough to need a batch of their own, whatever their
 * track. 2026-10-12: the procgen walks reached 96 % of their batch's budget,
 * and the loop-mode ones play the longest (loops restart).
 */
const WALK_CATEGORY_BY_TUTORIAL = Object.freeze({
    'procgen-loop-mode-jta': 'Tutorial walks: procgen loops',
    'procgen-loop-mode-everything': 'Tutorial walks: procgen loops',
    // ⚖ The user, 2026-10-15: S4 plays to its 180 s bot-plays timeout every run, and
    // beside seedling-bot's 420 s first-checks worst case it overran tutorials-seedling's budget.
    'seedling-whole-game': 'Tutorial walks: seedling whole game',
    // The Flash mode's own tutorial, beside its mode row (tutorialModeTests.js).
    'seedling-start': 'Tutorial walks: flash',
    // Cloudberry plays the build the run is given (--cloudberry-zip, ⚖ 2026-12-01), which only the
    // manual, local cloudberry batches have: its walks run in `cloudberry-walks`.
    'procgen-cloudberry': 'Tutorial walks: cloudberry',
    // P4a: the Cloudberry loop-mode walk runs there too (not in tutorials-procgen-loops, which has no build).
    'procgen-loop-mode-cloudberry': 'Tutorial walks: cloudberry',
});
/**
 * A walk that needs something set up first, per tutorial (⚖ rows set their own state): the Cloudberry
 * walks need the run's build stored and chosen — dropped on the panel (cloudberryTestBuild.js), or a
 * refusal by name when the run has none.
 */
const WALK_SETUP_BY_TUTORIAL = Object.freeze({
    'procgen-cloudberry': ensureCloudberryTestBuild,
    'procgen-loop-mode-cloudberry': ensureCloudberryTestBuild,
});
const walkCategory = (tutorial) => WALK_CATEGORY_BY_TUTORIAL[tutorial.id] ?? WALK_CATEGORY_BY_TRACK[tutorial.track] ?? WALK_CATEGORY;
const walkId = (id) => `tutorial-walk-${id}`;
/** ⚖ 2026-10-15: feature checks (content/checks/index.js) walk in a manual batch of their own, feature-checks. */
const CHECK_CATEGORY = 'Feature checks';
const checkId = (id) => `feature-check-${id}`;
const MOUNT_TIMEOUT_MS = 10000;
const POLL_MS = 100;
const TOUR_ID = 'guided-tour';
/** The retired Resume record (⚖ 2026-10-19). */
const PROGRESS_SETTING = `moduleSettings.${MODULE_ID}.progress`;
/** The Flash Panel's runtime setting (`auto` / `wasm` / `js`), which a runtime-variant walk row overrides for its session. */
const RUNTIME_SETTING = 'moduleSettings.flashPanel.runtime';

/** The live panel, opened if it is closed, back on its list and merged, its settings at `settings`. */
async function freshPanel(tc, settings) {
    if (!TutorialUI.instance) {
        try { await performAction({ activate: { panel: COMPONENT_TYPE } }, { eventBus }); } catch { /* reported below */ }
    }
    const ok = await tc.pollForCondition(() => TutorialUI.instance, 'the Tutorial panel to be mounted', MOUNT_TIMEOUT_MS, POLL_MS);
    tc.reportCondition('the Tutorial panel is mounted', Boolean(ok));
    if (!ok) return null;
    const ui = TutorialUI.instance;
    // ⛓ The instance exists even when the layout factory REFUSED it (the
    // constructor ran first), so a row that drove `ui.root` passed against a
    // detached panel. Assert it is the element its tab shows.
    tc.reportCondition('the panel is mounted in its Golden Layout tab',
        Boolean(ui.root.isConnected && ui.item()?.container?.element?.contains(ui.root)));
    await ui.ready;
    if (ui.tutorial) ui.exit();
    mergeBack(ui.item());
    for (const [k, v] of Object.entries(settings)) await settingsManager.updateModuleSetting(MODULE_ID, k, v);
    await ui._loadSettings();
    ui.render();
    return ui;
}

/** The module's settings as they are now, to put back in `finally`. */
async function savedSettings() {
    const out = {};
    for (const k of Object.keys(DEFAULTS)) {
        out[k] = await settingsManager.getSetting(`moduleSettings.${MODULE_ID}.${k}`, DEFAULTS[k] ?? null);
    }
    return out;
}

async function restore(ui, settings) {
    if (ui?.tutorial) ui.exit();
    if (ui) mergeBack(ui.item());
    setOutline(null);
    hideCursor();
    for (const [k, v] of Object.entries(settings)) await settingsManager.updateModuleSetting(MODULE_ID, k, v);
    await ui?._loadSettings?.();
    ui?.render?.();
}

/** Every stack's active component, to put back afterwards. */
function activeTabs() {
    const items = window.goldenLayoutInstance?.getAllContentItems?.() ?? [];
    return items.filter((it) => it.isStack).map((stack) => [stack, stack.getActiveComponentItem?.()]);
}

function restoreActiveTabs(saved) {
    for (const [stack, item] of saved) {
        if (item && item.parentItem === stack && stack.getActiveComponentItem?.() !== item) stack.setActiveComponentItem(item, false);
    }
}

// ── rows ─────────────────────────────────────────────────────────────────

async function tutorialPanelListsEveryTutorial(tc) {
    const settings = await savedSettings();
    const ui = await freshPanel(tc, {});
    if (!ui) return tc.getOverallResult();
    try {
        for (const { tutorial } of TUTORIALS) {
            let valid = true;
            try { validateTutorial(tutorial); } catch (e) { valid = false; tc.log?.(e.message); }
            tc.reportCondition(`tutorial ${tutorial.id} has the tutorial shape`, valid);
        }
        for (const { tutorial } of FEATURE_CHECKS) {
            let valid = true;
            try { validateTutorial(tutorial, { check: true }); } catch (e) { valid = false; tc.log?.(e.message); }
            tc.reportCondition(`feature check ${tutorial.id} has the feature-check shape`, valid);
        }
        // Where each card belongs (⚖ 2026-10-10, 2026-10-14, 2026-10-15): ready
        // ones in a section per track, then Needs a terminal and In progress
        // (each a subsection per track), and the developer track — in that
        // order, every section collapsed as the panel loads.
        ui.collapseAll();
        const all = TUTORIALS.map((e) => e.tutorial);
        const order = Object.keys(TRACKS);
        const byTrack = (list) => order.flatMap((k) => list.filter((t) => t.track === k));
        const where = (t) => (TRACKS[t.track].collapsed ? 'developer' : t.status);
        const checks = FEATURE_CHECKS.map((e) => e.tutorial);
        const expected = [...['ready', 'terminal', 'in-progress', 'developer']
            .flatMap((w) => byTrack(all.filter((t) => where(t) === w))), ...checks].map((t) => t.id);
        const cards = [...ui.root.querySelectorAll('.tut-card')].map((c) => c.dataset.tutorialId);
        tc.reportCondition(`the list shows one card per tutorial, grouped by track, then the feature checks (${cards.join(', ')})`,
            JSON.stringify(cards) === JSON.stringify(expected));
        for (const t of [...all, ...checks]) {
            const card = ui.root.querySelector(`.tut-card[data-tutorial-id="${t.id}"]`);
            const chain = [];
            for (let d = card?.closest('details'); d; d = d.parentElement?.closest('details')) chain.unshift(d);
            const want = sectionPath(t);
            tc.reportCondition(`${t.id} (${t.status}, track ${t.track ?? 'none: a feature check'}) sits in ${want.join(' › ')}, collapsed`,
                JSON.stringify(chain.map((d) => d.dataset.section)) === JSON.stringify(want) && chain.every((d) => !d.open));
        }
        tc.reportCondition('a status section holds subsections, not cards',
            [`.${CONTROLS.terminal}`, `.${CONTROLS.drafts}`].every((sel) => {
                const box = ui.root.querySelector(sel);
                return !box || ![...box.children].some((c) => c.matches('.tut-card'));
            }));
        tc.reportCondition('every card has a Start button',
            [...ui.root.querySelectorAll('.tut-card')].every((c) => c.querySelector(`.${CONTROLS.start}`)));
        tc.reportCondition('the list links to Quick Launch', Boolean(ui.root.querySelector(`.${CONTROLS.quickLaunch}`)));
    } finally {
        await restore(ui, settings);
    }
    return tc.getOverallResult();
}

/**
 * ⚖ 2026-10-15: every section is collapsible and starts collapsed; one opened
 * stays open across re-renders; leaving a tutorial opens the sections that
 * hold it. ⚖ 2026-10-19: no Resume across a reload — nothing is recorded,
 * and a record stored before is deleted.
 */
async function tutorialSectionsCollapse(tc) {
    const settings = await savedSettings();
    const tabs = activeTabs();
    const ui = await freshPanel(tc, { autoAdvance: false, showOutline: false });
    if (!ui) return tc.getOverallResult();
    try {
        ui.collapseAll();
        const sections = () => [...ui.root.querySelectorAll('details[data-section]')];
        tc.reportCondition(`every section is collapsed (${sections().length} sections)`,
            sections().length > 0 && sections().every((d) => !d.open));
        const tour = TUTORIALS.find((e) => e.tutorial.id === TOUR_ID).tutorial;
        const [outer] = sectionPath(tour);
        const summary = () => ui.root.querySelector(`details[data-section="${outer}"] > summary`);
        summary()?.click();
        // `toggle` is dispatched as a task: wait for the panel to have heard it, not just for `open`.
        const isOpen = () => ui.root.querySelector(`details[data-section="${outer}"]`)?.open === true;
        tc.reportCondition(`clicking ${outer}'s heading opens it`,
            Boolean(await waitFor(() => isOpen() && ui.openSections.has(outer), 2000)));
        ui.render();
        tc.reportCondition('… and it stays open when the list redraws', isOpen());
        summary()?.click();
        tc.reportCondition('clicking it again closes it',
            Boolean(await waitFor(() => !isOpen() && !ui.openSections.has(outer), 2000)));

        // A subsection: the first status section that has one.
        const sub = ui.root.querySelector('details[data-section] details[data-section]');
        tc.reportCondition('a status section has track subsections', Boolean(sub));
        if (sub) {
            const key = sub.dataset.section;
            sub.parentElement.closest('details').querySelector(':scope > summary').click();
            sub.querySelector(':scope > summary').click();
            const subOpen = () => ui.root.querySelector(`details[data-section="${key}"]`)?.open === true;
            tc.reportCondition(`its subsection ${key} opens`,
                Boolean(await waitFor(() => subOpen() && ui.openSections.has(key), 2000)));
            ui.render();
            tc.reportCondition('… and stays open when the list redraws', subOpen());
            ui.collapseAll();
            tc.reportCondition('collapseAll closes every section', sections().every((d) => !d.open));
        }

        ui.start(TOUR_ID, 1);
        ui.exit();
        const path = sectionPath(tour);
        tc.reportCondition(`leaving ${TOUR_ID} opens ${path.join(' › ')}, and only that`, sections()
            .every((d) => d.open === path.includes(d.dataset.section)));
        ui.collapseAll();
        const stored = () => settingsManager.getSetting(PROGRESS_SETTING, undefined);
        tc.reportCondition('starting and leaving a tutorial records no progress', await stored() === undefined);
        tc.reportCondition('the toolbar holds only Quick Launch',
            ui.root.querySelectorAll('.tut-toolbar button').length === 1);
        await settingsManager.updateModuleSetting(MODULE_ID, 'progress', { id: TOUR_ID, index: 2 });
        await ui._deleteRetiredProgress();
        tc.reportCondition('a progress record stored before is deleted', await stored() === undefined);
    } finally {
        await restore(ui, settings);
        ui?.collapseAll();
        restoreActiveTabs(tabs);
    }
    return tc.getOverallResult();
}

async function tutorialStartSplitsAndMergeRestores(tc) {
    const settings = await savedSettings();
    const tabs = activeTabs();
    const ui = await freshPanel(tc, { autoAdvance: false, showOutline: false });
    if (!ui) return tc.getOverallResult();
    try {
        const item = ui.item();
        tc.reportCondition('the Tutorial panel has a Golden Layout tab', Boolean(item));
        if (!item) return tc.getOverallResult();
        const home = item.parentItem;
        tc.reportCondition('before a tutorial starts, the panel shares its stack (the default layout is not split)',
            home.contentItems.length > 1);

        ui.root.querySelector(`.tut-card[data-tutorial-id="${TOUR_ID}"] .${CONTROLS.start}`)?.click();
        const split = await tc.pollForCondition(() => isSplit(ui.item()), 'Start to split the column', MOUNT_TIMEOUT_MS, POLL_MS);
        tc.reportCondition('Start moves the panel into a stack of its own', Boolean(split));
        const bottom = ui.item().parentItem;
        const column = bottom.parent;
        tc.reportCondition(`that stack is ${TUTORIAL_STACK_ID}, in a column, under the stack it came from`,
            bottom.id === TUTORIAL_STACK_ID && column?.isColumn
            && column.contentItems.indexOf(home) === column.contentItems.indexOf(bottom) - 1);
        tc.reportCondition('the stack it came from keeps its other tabs', home.contentItems.length >= 1 && !home.contentItems.includes(ui.item()));
        const run = () => ui.root.querySelector('.tut-run');
        tc.reportCondition('split, the header is compact: ✕, no Quick Launch button, two rows',
            run()?.classList.contains(CONTROLS.compact) && ui.root.querySelector(`.${CONTROLS.exit}`)?.textContent === COMPACT_EXIT_LABEL
            && !ui.root.querySelector(`.tut-run .${CONTROLS.quickLaunch}`) && ui.root.querySelectorAll('.tut-head .tut-toolbar').length === 2);

        ui.root.querySelector(`.${CONTROLS.layout}`)?.click();
        tc.reportCondition('Merge puts the panel back into the stack it came from', ui.item()?.parentItem === home);
        tc.reportCondition('… and the column is gone (that stack is a child of the row again)', home.parent?.isRow === true);
        tc.reportCondition('merged, the full header is back: All tutorials and Quick Launch',
            !run()?.classList.contains(CONTROLS.compact) && ui.root.querySelector(`.${CONTROLS.exit}`)?.textContent === TEXT.exit
            && Boolean(ui.root.querySelector(`.tut-run .${CONTROLS.quickLaunch}`)));

        ui.root.querySelector(`.${CONTROLS.layout}`)?.click();
        tc.reportCondition('Split splits it again', isSplit(ui.item()));

        ui.root.querySelector(`.${CONTROLS.exit}`)?.click();
        tc.reportCondition('✕ (All tutorials) goes back to the list and merges', ui.item()?.parentItem === home && !ui.tutorial
            && Boolean(ui.root.querySelector('.tut-card')));
    } finally {
        await restore(ui, settings);
        restoreActiveTabs(tabs);
    }
    return tc.getOverallResult();
}

async function tutorialCursorAndOutlineReachTabs(tc) {
    const tabs = activeTabs();
    let sawCursor = false;
    const observer = new MutationObserver(() => {
        if (document.querySelector(`.${CURSOR_CLASS}`)) sawCursor = true;
    });
    observer.observe(document.body, { childList: true });
    try {
        // A tab that has spilled into its stack's ▾ list — the path a person finds hardest.
        const items = window.goldenLayoutInstance?.getAllContentItems?.() ?? [];
        const hidden = items.find((it) => it.isComponent && it.tab?.element?.closest('.lm_tabdropdown_list')
            && it.parentItem.getActiveComponentItem() !== it);
        tc.reportCondition('some stack has a tab in its overflow list (the default layout overflows)', Boolean(hidden));
        if (hidden) {
            await performAction({ activate: { panel: hidden.componentType, title: hidden.title } },
                { animate: true, moveMs: 60, eventBus });
            tc.reportCondition(`the animated cursor appeared while reaching ${hidden.title}`, sawCursor);
            tc.reportCondition(`${hidden.title}, reached through the ▾ list, is its stack's active tab`,
                hidden.parentItem.getActiveComponentItem() === hidden);
            tc.reportCondition('the ▾ list is closed again', !hidden.parentItem.element
                .querySelector('.lm_tabdropdown_list')?.offsetParent);
        }
        hideCursor();

        // An ACTIVE tab is always drawn in its header (GL never moves it to the ▾ list).
        const shown = items.find((it) => it.isComponent && it.parentItem?.getActiveComponentItem?.() === it);
        const tab = shown?.tab?.element;
        setOutline(() => tab);
        const outline = document.querySelector(`.${OUTLINE_CLASS}`);
        const o = outline?.getBoundingClientRect();
        const t = tab?.getBoundingClientRect();
        tc.reportCondition('the outline is drawn around its target', Boolean(o && t && o.width > 0
            && o.left <= t.left && o.top <= t.top && o.right >= t.right && o.bottom >= t.bottom));
        setOutline(null);
        tc.reportCondition('setOutline(null) removes it', !document.querySelector(`.${OUTLINE_CLASS}`));
    } finally {
        observer.disconnect();
        setOutline(null);
        hideCursor();
        restoreActiveTabs(tabs);
    }
    return tc.getOverallResult();
}

async function tutorialGuidedTourPlaysEveryStep(tc) {
    const settings = await savedSettings();
    const tabs = activeTabs();
    const ctx = buildContext({ eventBus });
    const before = ctx.rulesSource();
    const ui = await freshPanel(tc, { autoAdvance: true, autoAdvanceDelayMs: 50, animateCursor: false, showOutline: false });
    if (!ui) return tc.getOverallResult();
    const tour = TUTORIALS.find((e) => e.tutorial.id === TOUR_ID).tutorial;
    const steps = panelSteps(tour);
    const budget = steps.reduce((n, { step }) => n + (step.doneTimeoutMs ?? DEFAULT_DONE_TIMEOUT_MS), 0);
    try {
        ui.start(TOUR_ID);
        ui.root.querySelector(`.${CONTROLS.play}`)?.click();
        tc.reportCondition('Play is running', ui.playing);
        const ended = await tc.pollForCondition(() => !ui.playing, 'Play to finish the tour', budget, 250);
        tc.reportCondition(`Play ended (status: "${ui.status}")`, Boolean(ended));
        for (const { step, index } of steps) {
            tc.reportCondition(`step ${index + 1} ${step.id} is done`, ui.doneSteps.has(step.id));
        }
        tc.reportCondition('the panel says Finished on the last step', ui.status === 'Finished.' && ui.isLast());
    } finally {
        await restore(ui, settings);
        restoreActiveTabs(tabs);
        if (typeof before === 'string' && before.startsWith('./presets/') && ctx.rulesSource() !== before) {
            try { await ctx.loadRulesPath(before); } catch (e) { tc.log?.(`could not reload ${before}: ${e.message}`); }
        }
    }
    return tc.getOverallResult();
}

async function tutorialUrlRequestStartsTheTutorial(tc) {
    const settings = await savedSettings();
    const tabs = activeTabs();
    const ui = await freshPanel(tc, { autoAdvance: false, showOutline: false });
    if (!ui) return tc.getOverallResult();
    try {
        const n = panelSteps(TUTORIALS.find((e) => e.tutorial.id === TOUR_ID).tutorial).length;
        const step = Math.min(4, n);
        // Another tab forward first, so "brought forward" is observable.
        const item = ui.item();
        const sibling = item?.parentItem?.contentItems.find((c) => c !== item);
        if (sibling) item.parentItem.setActiveComponentItem(sibling, false);
        const started = await ui.startRequest({ id: TOUR_ID, index: step - 1 });
        tc.reportCondition(`?tutorial=${TOUR_ID}&tutorialStep=${step} starts the tutorial`, started && ui.tutorial?.id === TOUR_ID);
        // Split, the header is compact (tutorialHeader.js): the counter reads "4/12", its tooltip "Step 4 of 12".
        const position = ui.root.querySelector(`.${CONTROLS.position}`);
        tc.reportCondition(`… at step ${step} (the split panel reads "${step}/${n}", tooltip "Step ${step} of ${n}")`,
            position?.textContent === `${step}/${n}` && position?.title === `Step ${step} of ${n}`);
        tc.reportCondition('… with the panel forward, in a stack of its own', isSplit(ui.item())
            && ui.item().parentItem.getActiveComponentItem() === ui.item());
        ui.exit();
        const unknown = await ui.startRequest({ id: 'no-such-tutorial', index: 0 });
        tc.reportCondition('an unknown id starts nothing and the list names it', !unknown && !ui.tutorial
            && (ui.root.querySelector(`.${CONTROLS.list} .${CONTROLS.status}`)?.textContent ?? '').includes('no-such-tutorial'));
    } finally {
        ui.notice = null;
        await restore(ui, settings);
        restoreActiveTabs(tabs);
    }
    return tc.getOverallResult();
}

/** A by-hand step (⚖ the maintainer 2026-12-24): Do it is off and says why, Play stops there, Next works; no world is needed. */
async function tutorialByHandStep(tc) {
    const settings = await savedSettings();
    const tabs = activeTabs();
    const ui = await freshPanel(tc, { autoAdvance: true, showOutline: false });
    if (!ui) return tc.getOverallResult();
    const at = (cls) => ui.root.querySelector(`.${cls}`);
    const outro = () => Boolean(ui.root.querySelector('.tut-outro'));
    try {
        const { tutorial } = TUTORIALS.find(({ tutorial: t }) => {
            const steps = panelSteps(t).map((x) => x.step);
            return steps.at(-1).byHand && steps.at(-2).byHand;
        });
        const last = panelSteps(tutorial).length - 1;
        ui.start(tutorial.id, last - 1);
        tc.assertEqual('Do it is off, and its tooltip says whose step it is', JSON.stringify([true, TEXT.byHandTitle]),
            JSON.stringify([at(CONTROLS.doIt).disabled, at(CONTROLS.doIt).title]));
        for (const time of ['first', 'second']) {
            at(CONTROLS.play).click();
            tc.assertEqual(`Play stops there, the ${time} time too`, JSON.stringify([false, TEXT.byHandStopped, TEXT.play, last - 1]),
                JSON.stringify([ui.playing, at(CONTROLS.status).textContent, at(CONTROLS.play).textContent, ui.index]));
        }
        tc.reportCondition('no closing text before the last step', !outro());
        at(CONTROLS.next).click();
        tc.assertEqual('Next goes on, with nothing done', last, ui.index);
        tc.reportCondition('on a by-hand last step the closing text shows at once', outro());
        at(CONTROLS.play).click();
        tc.assertEqual('… and Play stops there without asking for Next', JSON.stringify([false, '']),
            JSON.stringify([ui.playing, at(CONTROLS.status).textContent]));
    } finally {
        await restore(ui, settings);
        restoreActiveTabs(tabs);
    }
    return tc.getOverallResult();
}

/**
 * A tutorial's WALK row: every step performed with the panel's Do it (an
 * outside step: its stand-in), each `done` waited for, and the result graded
 * by the ratchet against the tutorial's record (tutorialWalk.js).
 */
/**
 * ⛓ PER-TUTORIAL ROW HOOKS — what one walk ROW does around its walk: `before(tc, ctx)` pins the start state (session
 * overrides through the row's own `ctx.setSetting`, put back by `ctx.restoreSettings()` however the walk ends) and
 * may subscribe to the bus; `after(tc, state)` asserts what only a row can hear, once the walk completed;
 * `state.dispose()` always runs. ⚖ In-app tests set their own initial state (the user, 2026-09-26).
 */
/** JSON with every object's keys sorted: two settings objects compare by content, not by key order. */
const canonical = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));

const WALK_HOOKS = Object.freeze({
    // frontend-mobile-layout-tutorial: the walk edits the saved mobile arrangement (one localStorage key). The row
    // starts it from the default (no key) and puts the person's value back however the walk ends; on a live phone
    // layout it re-applies it, so the tabs go back too.
    'start-mobile-layout': {
        async before() {
            const read = () => { try { return localStorage.getItem(ARRANGEMENT_STORAGE_KEY); } catch { return null; } };
            const saved = read();
            const applyLive = () => getLiveMobileLayout()?.applyArrangement?.(loadArrangement());
            try { localStorage.removeItem(ARRANGEMENT_STORAGE_KEY); } catch { /* no storage: the default already */ }
            applyLive();
            return {
                read,
                dispose: () => {
                    try {
                        if (saved === null) localStorage.removeItem(ARRANGEMENT_STORAGE_KEY);
                        else localStorage.setItem(ARRANGEMENT_STORAGE_KEY, saved);
                    } catch { /* nothing to put back */ }
                    applyLive();
                },
            };
        },
        async after(tc, { read }) {
            // ⛓ The tutorial's last steps put the arrangement back: no saved groups, the × hidden.
            const now = loadArrangement();
            tc.reportCondition(`the walk left the mobile arrangement at the default (saved ${read()})`,
                now.groups === null && now.showClose === false);
        },
    },
    'tracker-region-map': {
        async before(tc, ctx) {
            // The Map's click actions at their defaults (with the panel actions' first values, all off), and Follow on.
            const want = withInitialValues('regionMap', defaultClickActions()).settings;
            await ctx.setSetting(REGION_MAP_CLICK_ACTIONS_KEY, want);
            await ctx.setSetting('moduleSettings.regionMap.followPlayer', true);
            for (const p of regionMapPanels) {
                p.follow = true;
                if (p.controls?.follow) p.controls.follow.checked = true;
            }
            const heard = [];
            const unsubs = [REGION_CLICKED, LOCATION_CLICKED].map((name) => tc.eventBus.subscribe(name, (d) => {
                if (d?.panelId === 'regionMap') heard.push({ name, regionName: d.regionName, locationName: d.locationName });
            }, 'tests'));
            return { want: canonical(want), heard, dispose: () => unsubs.forEach((u) => u?.()) };
        },
        async after(tc, { want, heard }) {
            const { pathRegion, location, centreRegion } = REGION_MAP_WALK;
            const saw = (name, pred) => heard.some((h) => h.name === name && pred(h));
            tc.reportCondition(`the Map published ${REGION_CLICKED} {panelId: 'regionMap'} for ${pathRegion} and ${centreRegion} `
                + `(${JSON.stringify(heard)})`, saw(REGION_CLICKED, (h) => h.regionName === pathRegion)
                && saw(REGION_CLICKED, (h) => h.regionName === centreRegion));
            tc.reportCondition(`the Map published ${LOCATION_CLICKED} {panelId: 'regionMap'} for ${location}`,
                saw(LOCATION_CLICKED, (h) => h.locationName === location));
            // ⛓ The last step put every option back: the Map's click actions as the row set them, Follow on.
            // (The defaults with every panel action's first value, read now that every panel has registered its actions.)
            const held = canonical(await settingsManager.getSetting(REGION_MAP_CLICK_ACTIONS_KEY, null));
            const wantNow = canonical(withInitialValues('regionMap', defaultClickActions()).settings);
            tc.reportCondition(`the Map's click actions are back at the defaults (held ${held}; want ${wantNow}; the row set ${want})`,
                held === wantNow);
            const p = [...regionMapPanels][0];
            tc.reportCondition('the Map follows the player again', p?.follow === true && p?.controls?.follow?.checked === true);
        },
    },
});

async function tutorialWalkRow(tc, tutorial, { runtime = null } = {}) {
    // ⛓ A RUNTIME VARIANT (`runtime`: the Flash runtime the walk plays in) is a SESSION override, put back in `finally`:
    // the tutorial itself uses whichever runtime is set and never changes it (⚖ the user, 2026-10-26: "Work in both").
    const runtimeBefore = runtime ? await settingsManager.getSetting(RUNTIME_SETTING, 'auto') : null;
    if (runtime) {
        await settingsManager.updateSetting(RUNTIME_SETTING, runtime, { persist: false });
        tc.log?.(`${tutorial.id}: walked with ${RUNTIME_SETTING} = ${runtime} (session override; was ${runtimeBefore})`);
    }
    // The walk instrument's ?measureJsSpeed=: a session override too, set before the page mounts, cleared in `finally`.
    const jsSpeed = runtime === 'js' ? MEASURE_JS_SPEED : null;
    if (jsSpeed) await settingsManager.updateSetting(SPEED_SETTING_KEY, jsSpeed, { persist: false });
    const settings = await savedSettings();
    const tabs = activeTabs();
    const ctx = buildContext({ eventBus });
    const before = ctx.rulesSource();
    const pipelineSetup = readPipelineSetup();
    const modulesBefore = moduleStates();
    const loopModeBefore = loopModeActive();
    const botMiniBefore = botMiniWish();
    const ui = await freshPanel(tc, { autoAdvance: false, animateCursor: false, showOutline: false });
    if (!ui) return tc.getOverallResult();
    const hook = WALK_HOOKS[tutorial.id] ?? null;
    const hookState = hook ? await hook.before(tc, ctx) : null;
    // A bot step plays at test speed (botTestSpeed.js); the person's saved settings are untouched.
    const restoreSpeed = await startAppBotTestSpeed();
    let measure = null;
    let walkOutcome = null;
    try {
        ui.start(tutorial.id);
        // Each step's own time (its action + its done wait), so a doneTimeoutMs margin is measured, not assumed.
        const stepStarts = [];
        // The walk instrument (below): null, and no await, unless a ?measure* param is set.
        measure = MEASURE_ACTIVE ? await startMeasureSampler(tutorial, stepStarts, ui) : null;
        const outcome = await walkTutorial(tutorial, {
            onStep: ({ index, step }) => { stepStarts.push({ id: step.id, at: performance.now() }); ui._goTo(index); },
            perform: async () => {
                if (!(await ui.doIt())) throw new Error(ui.lastError?.message ?? ui.status);
            },
            standIn: ({ step }) => step.standIn(ui.ctx),
            waitDone: async ({ step }) => {
                if (!step.done || ui.doneSteps.has(step.id)) return true;
                // A `failed` state ends the wait at once, with the app's own words.
                let failed = null;
                const ok = await waitFor(async () => {
                    if (ui.doneSteps.has(step.id) || await step.done(ui.ctx)) return true;
                    failed = step.failed ? (await step.failed(ui.ctx)) || null : null;
                    // The walk instrument's skip probe (?measureSkipRefusals=N) takes a bot error itself, N times.
                    if (failed && measure?.skipsLeft?.() > 0 && /Playback Bot says "error/.test(failed)) failed = null;
                    return Boolean(failed);
                    // ⚖ test audit a3 (the maintainer, 2026-12-03): a listed recorded step is waited RECORDED_STEP_WAIT_MS, not its
                    // full doneTimeoutMs (tutorialRecordedWaits.js says how a step that becomes walkable is still noticed).
                }, measureStepTimeout(recordedStepWaitMs(tutorial, step, step.doneTimeoutMs ?? DEFAULT_DONE_TIMEOUT_MS)), 250);
                if (failed) throw new Error(`the app shows it cannot finish: ${failed}`);
                return Boolean(ok);
            },
        });
        walkOutcome = outcome;
        if (outcome.end !== 'complete') {
            // What the app showed when the walk ended, so a red row needs no rerun to read.
            const bot = document.querySelector('.playback-bot .playback-bot-status')?.textContent.trim();
            tc.log?.(`walk ended at ${outcome.stepId}: panel status "${ui.status}"; rulesSource ${JSON.stringify(ui.ctx.rulesSource())}`
                + (bot ? `; Playback Bot status "${bot}"` : ''));
        }
        const walkEnd = performance.now();
        const timings = stepStarts.map(({ id, at }, i) => `${id} ${(((stepStarts[i + 1]?.at ?? walkEnd) - at) / 1000).toFixed(1)}s`);
        const timingLine = `[tutorial-walk-timing] ${tutorial.id}: ${timings.join(', ')}`;
        tc.log?.(timingLine);
        console.log(timingLine);
        const verdict = ratchetVerdict(tutorial, outcome);
        tc.log?.(`${tutorial.id}: ${verdict.message}`);
        tc.reportCondition(`${tutorial.id} — ${verdict.message}`, verdict.ok);
        if (hook && outcome.end === 'complete') await hook.after(tc, hookState);
    } finally {
        hookState?.dispose?.();
        if (hook) {
            try { await ctx.restoreSettings(); } catch (e) { tc.log?.(`could not restore the row's settings: ${e.message}`); }
        }
        // MEASUREMENT-ONLY (remeasure-6): the request capture's stop drains its last rows (a promise only when capture is on).
        const measureStopped = measure?.stop(walkOutcome);
        if (measureStopped) await measureStopped;
        await restoreSpeed();
        // A walk that ended early never reached its own restore step (a feature check's ctx.setSetting).
        try { await ui.ctx.restoreSettings(); } catch (e) { tc.log?.(`could not restore the step settings: ${e.message}`); }
        await restore(ui, settings);
        restoreActiveTabs(tabs);
        restorePipelineSetup(pipelineSetup, tc);
        await restoreBotMini(botMiniBefore, tc);
        await restoreModules(modulesBefore, tc);
        await restoreLoopMode(loopModeBefore, tc);
        if (typeof before === 'string' && before.startsWith('./presets/') && ctx.rulesSource() !== before) {
            try { await ctx.loadRulesPath(before); } catch (e) { tc.log?.(`could not reload ${before}: ${e.message}`); }
        }
        ctx.dispose();
        if (runtime) {
            if (jsSpeed) {
                try { await settingsManager.clearOverride(SPEED_SETTING_KEY); } catch (e) {
                    tc.log?.(`could not clear ${SPEED_SETTING_KEY}: ${e.message}`);
                }
            }
            try { await settingsManager.updateSetting(RUNTIME_SETTING, runtimeBefore, { persist: false }); } catch (e) {
                tc.log?.(`could not put ${RUNTIME_SETTING} back: ${e.message}`);
            }
        }
    }
    return tc.getOverallResult();
}

// ── The walk instrument (whole-game walk measure) ─────────────────────────────
// INERT unless one of its URL params is set; app.spec.js passes each from a
// TEST_MEASURE_* env var, and scripts/procgen/walk-seedling-whole-game.mjs sets
// them (docs: procgen/seedling-bot.md § Running the whole-game walk). With no
// param set: no sampler, no import, no timer, every timeout and runtime as before.
//   ?measureStepTimeoutMs=  raises every walk step's done-wait to at least that
//   ?measureBotStallMs=     lifts botCannotFinish's stall window (procgen.js reads it)
//   ?measureFlashRuntime=   js|wasm: plain walk rows play under that Flash runtime
//   ?measureJsSpeed=        with runtime js: the game speed of the JS page, and the speed it reached on each line
//   ?measureSkipRefusals=N  on a bot error, count the head as seen and play on, N times
//                           (a probe of what lies past a stop; it fixes nothing)
// With any of them set, a `[MEASURE tick]` line is logged every 15 s and a
// `[MEASURE end]` line once, carrying the walk's end and its `why`.
const MEASURE_PARAMS = (() => {
    try { return new URLSearchParams(globalThis.location?.search ?? ''); } catch { return new URLSearchParams(); }
})();
const MEASURE_STEP_MS = Number(MEASURE_PARAMS.get('measureStepTimeoutMs')) || 0;
const MEASURE_STALL_MS = Number(MEASURE_PARAMS.get('measureBotStallMs')) || 0;
const MEASURE_RUNTIME = MEASURE_PARAMS.get('measureFlashRuntime') || null;
const MEASURE_JS_SPEED = Number(MEASURE_PARAMS.get('measureJsSpeed')) || null;
const MEASURE_SKIPS = Number(MEASURE_PARAMS.get('measureSkipRefusals')) || 0;
// MEASUREMENT-ONLY (remeasure-6): ?measureCaptureRequests=1 records every solve request the wasm engine's WORKER got,
// with the page's answer, through the `__measureCaptureAppend` binding app.spec.js exposes (TEST_MEASURE_CAPTURE_REQUESTS).
const MEASURE_CAPTURE = MEASURE_PARAMS.get('measureCaptureRequests') === '1';
const MEASURE_ACTIVE = MEASURE_STEP_MS > 0 || MEASURE_STALL_MS > 0 || MEASURE_SKIPS > 0 || MEASURE_RUNTIME !== null || MEASURE_CAPTURE;
const measureStepTimeout = (ms) => (MEASURE_STEP_MS > 0 ? Math.max(ms, MEASURE_STEP_MS) : ms);

function wasmMemoryBytes() {
    let best = null;
    for (const f of document.querySelectorAll('iframe')) {
        try {
            const w = f.contentWindow;
            const n = w?.HEAPU8?.byteLength ?? w?.Module?.HEAPU8?.byteLength ?? w?.wasmMemory?.buffer?.byteLength ?? null;
            if (Number.isFinite(n)) best = Math.max(best ?? 0, n);
        } catch { /* cross-origin or torn down */ }
    }
    return best;
}

/** `?measureJsSpeed=` only: the speed the JS page reached over its last second (its rate meter), for the end of a line. */
function jsSpeedReached(flashPanel) {
    if (!MEASURE_JS_SPEED) return '';
    let reached = null;
    try { reached = flashPanel?.adapter?._getWin?.()?.__seedlingJsClock?.achievedSpeed ?? null; } catch { /* torn down */ }
    return ` jsSpeed=${MEASURE_JS_SPEED} jsSpeedReached=${reached === null ? '?' : reached.toFixed(2)}`;
}

async function startMeasureSampler(tutorial, stepStarts, ui) {
    // Imported here, not at the top: an inert run loads nothing it did not load before.
    const [{ getActivePanel: getActiveBotPanel }, { getActivePanelInstance: getActiveFlashPanel }, { measureEndExtra, measureLine }] = await Promise.all([
        import('../../playbackBot/index.js'),
        import('../../flashPanel/index.js'),
        import('../walkMeasureLine.js'),
    ]);
    const t0 = performance.now();
    let regionChanges = 0;
    let lastRegion = null;
    const unsub = eventBus.subscribe('gameState:regionChanged', (d) => {
        regionChanges += 1;
        lastRegion = d?.newRegion ?? d?.region ?? d?.to ?? lastRegion;
    }, 'tests');
    const botStatusText = () => document.querySelector('.playback-bot .playback-bot-status')?.textContent.trim() ?? null;
    const sample = (tag, extra = '') => {
        try {
            const bot = getActiveBotPanel()?.getBot?.() ?? getActiveBotPanel()?.bot ?? null;
            const snap = ui.ctx.snapshot();
            const checked = (snap?.checkedLocations ?? []).length;
            const fp = getActiveFlashPanel();
            const mem = wasmMemoryBytes();
            const heap = performance.memory?.usedJSHeapSize ?? null;
            const head = bot?._queue?.[bot?._cursor] ?? null;
            // ONE line (`walkMeasureLine.js`): a multi-line status (a ladder refusal's rung lines) rides whole, escaped.
            const line = measureLine(tag, tutorial.id, {
                t: ((performance.now() - t0) / 1000).toFixed(0), step: stepStarts.at(-1)?.id ?? '?', checked,
                botQueue: bot?._queue?.length ?? '?', botCursor: bot?._cursor ?? '?', botChecked: bot?._checkedSoFar?.size ?? '?',
                botHead: head?.locationName ?? null, botRegion: bot?._currentRegion ?? null, lastRegionEvent: lastRegion,
                regionChanges, wasmPushes: fp?.adapter?.invocationPushes ?? '?', transport: fp?.transport ?? '?',
                wasmMemMB: mem == null ? '?' : (mem / 1048576).toFixed(0), jsHeapMB: heap == null ? '?' : (heap / 1048576).toFixed(0),
                status: botStatusText(), extra: extra + jsSpeedReached(fp),
            });
            console.log(line);
        } catch (e) {
            console.log(`[MEASURE ${tag}] sampler threw: ${e?.message ?? e}`);
        }
    };
    const timer = setInterval(() => sample('tick'), 15000);
    // The skip probe: on a bot error, log it, count the refused head as seen and play on from the next entry.
    // It FIXES nothing; an entry after a skipped item may refuse only because that item was never collected.
    let skips = 0;
    let skipping = false;
    const skipTimer = MEASURE_SKIPS > 0 ? setInterval(async () => {
        if (skipping || skips >= MEASURE_SKIPS) return;
        if (!(botStatusText() ?? '').startsWith('error')) return;
        const bot = getActiveBotPanel()?.getBot?.();
        const head = bot?._queue?.[bot._cursor];
        if (!bot || !head) return;
        skipping = true;
        skips += 1;
        sample(`skip ${skips}`);
        console.log(`[MEASURE skip ${skips}] t=${((performance.now() - t0) / 1000).toFixed(0)}s skipping entry ${bot._cursor + 1}/${bot._queue.length} "${head.locationName}" (sphere ${head.sphereIndex}${head.fractionalIndex != null ? '.' + head.fractionalIndex : ''})`);
        try {
            bot.stop();
            bot._checkedSoFar.add(head.locationName);
            await bot.play();
        } catch (e) {
            console.log(`[MEASURE skip ${skips}] play threw: ${e?.message ?? e}`);
        } finally {
            skipping = false;
        }
    }, 1000) : null;
    const capture = MEASURE_CAPTURE ? await startRequestCapture(() => getActiveBotPanel()?.getBot?.() ?? getActiveBotPanel()?.bot ?? null) : null;
    return {
        skipsLeft: () => MEASURE_SKIPS - skips,
        // `outcome` is walkTutorial's: { end: 'complete' } | { end, stepId, why }; null when the walk threw.
        stop: (outcome) => {
            clearInterval(timer);
            if (skipTimer) clearInterval(skipTimer);
            sample('end', measureEndExtra(outcome));
            try { unsub?.(); } catch { /* */ }
            return capture?.stop();
        },
    };
}

// MEASUREMENT-ONLY (remeasure-6) — REQUEST CAPTURE for the walk. Every 25 ms it finds the wasm engines' solve services
// (`getSeedlingWasmSolveServices`) and wraps each one's `start` ONCE: the request is kept as the lab keeps it
// (`stampHooks({...request})`, serialized later by `captureRequest`, the divergence sweep's codec), and when its handle
// settles the request and the page's answer are queued under the walk entry that was the bot's head at the start.
// An entry's row `{id, key, requests: [{i, goal, retry, request, passes, result}]}` (the replay's input) is sent to
// the binding once the cursor has left it and its solves have settled, and every open row is sent at the stop.
// `result.answer` is the sha1[0:12] of the text `replay-seedling-solve-request.mjs` hashes, so the two compare.
// A service that had already started solves before it was wrapped says so (`[MEASURE capture] MISSED`).
async function startRequestCapture(getBot) {
    const append = globalThis.__measureCaptureAppend;
    if (typeof append !== 'function') { console.log('[MEASURE capture] no __measureCaptureAppend binding: nothing is captured'); return null; }
    const [{ getSeedlingWasmSolveServices, getSeedlingSolveServices }, { stampHooks }, { captureRequest }] = await Promise.all([
        import('../../flashPanel/index.js'),
        import('../../seedlingDemo/jsRuntimeSolveService.js'),
        import('../../../../scripts/procgen/seedlingSolveRequestCodec.js'),
    ]);
    const sha12 = async (text) => {
        const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
        return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
    };
    const wrapped = new WeakSet();
    const pending = []; // {id, key, goal, retry, posted, handle}
    const rows = new Map(); // id -> {key, requests: []}
    let total = 0;
    let busy = false;
    const entryOf = () => {
        const bot = getBot();
        const head = bot?._queue?.[bot?._cursor] ?? null;
        return { id: Number.isFinite(bot?._cursor) ? bot._cursor + 1 : 0, key: head?.locationName ?? null, cursor: bot?._cursor ?? null };
    };
    const wrap = () => {
        // The JS runtime page's services (live + ahead) as well as the wasm engines' (seedling-hammer-l12-dash):
        // `getSeedlingSolveServices` is every route the page can reach now, the wasm ones included.
        const svcs = MEASURE_RUNTIME === 'js' ? getSeedlingSolveServices() : getSeedlingWasmSolveServices();
        for (const svc of svcs) {
            if (wrapped.has(svc)) continue;
            wrapped.add(svc);
            const before = svc.stats?.solves ?? 0;
            if (before > 0) console.log(`[MEASURE capture] MISSED ${before} solve(s) started before this service was wrapped`);
            const start = svc.start.bind(svc);
            svc.start = (request, opts) => {
                // Serialized NOW, not at settle: the JS page appends to the request's own `perTick` after posting.
                const posted = captureRequest(stampHooks({ ...request }));
                const handle = start(request, opts);
                const e = entryOf();
                pending.push({ id: e.id, key: e.key, ...(svc.isAhead ? { ahead: true } : {}), goal: request?.name ?? request?.solverGoal?.name ?? null, retry: opts?.attempt?.retry ?? null, posted, handle });
                return handle;
            };
        }
    };
    const flush = (id) => {
        const row = rows.get(id);
        if (!row) return;
        rows.delete(id);
        try { append(JSON.stringify({ id, key: row.key, requests: row.requests })); } catch (e) { console.log(`[MEASURE capture] append threw: ${e?.message ?? e}`); }
        console.log(`[MEASURE capture] entry ${id} ${JSON.stringify(row.key)}: ${row.requests.length} request(s) written`);
    };
    const drain = async (all) => {
        if (busy) return;
        busy = true;
        try {
            while (pending.length && (all || pending[0].handle.settled)) {
                const p = pending.shift();
                const r = p.handle.result;
                let result = null;
                if (r) {
                    const text = r.ok ? JSON.stringify((r.plan?.solution ?? []).map((k) => [...k])) : String(r.message ?? '');
                    // eslint-disable-next-line no-await-in-loop
                    result = { ok: r.ok ?? null, kind: r.kind ?? null, work: r.work ?? r.plan?.work ?? null, passes: r.passes ?? r.plan?.passes ?? null,
                        answer: await sha12(text), message: r.ok ? null : text.slice(0, 300),
                        // remeasure-7: the switches the WORKER installed (its own stamp, `stampSolverEnv`; null at defaults)
                        solverEnv: r.solverEnv ?? r.plan?.solverEnv ?? null };
                    if (total === 0) console.log(`[MEASURE capture] first answer's worker solverEnv=${JSON.stringify(result.solverEnv)}`);
                }
                const row = rows.get(p.id) ?? { key: p.key, requests: [] };
                rows.set(p.id, row);
                row.requests.push({ i: row.requests.length, ...(p.ahead ? { ahead: true } : {}), goal: p.goal, retry: p.retry, request: p.posted, passes: p.handle.passes ?? null, result });
                total += 1;
            }
            const cur = entryOf().id;
            for (const id of [...rows.keys()]) if (all || (id !== cur && !pending.some((p) => p.id === id))) flush(id);
        } catch (e) {
            console.log(`[MEASURE capture] drain threw: ${e?.message ?? e}`);
        } finally {
            busy = false;
        }
    };
    const timer = setInterval(() => { wrap(); drain(false); }, 25);
    wrap();
    return {
        stop: () => {
            clearInterval(timer);
            const finish = async () => {
                while (busy) await new Promise((r) => { setTimeout(r, 10); }); // eslint-disable-line no-await-in-loop
                await drain(true);
                console.log(`[MEASURE capture] stopped: ${total} request(s) captured`);
            };
            return finish();
        },
    };
}

// The generator games' tutorials switch modules on in the Modules panel and
// off again at their end — but a walk that stops early never reaches the end.
// A row switches off what it found off.
function moduleStates() {
    const all = window.moduleManagerApi?.getAllModuleStates?.() ?? {};
    return Object.fromEntries(Object.entries(all).map(([id, st]) => [id, st?.enabled === true]));
}

async function restoreModules(before, tc) {
    for (const [id, on] of Object.entries(moduleStates())) {
        if (on && before[id] === false) {
            try { await window.moduleManagerApi.disableModule(id); } catch (e) { tc.log?.(`could not switch ${id} off: ${e.message}`); }
        }
    }
}

// The playback tutorials put the Playback Bot in its mini view and leave it there (⚖ the maintainer 2026-12-14):
// a row puts the miniPanels wish back as it found it, before restoreModules closes a bot it opened.
function botMiniWish() {
    try { return centralRegistry.getPublicFunction('miniPanels', 'getState')?.()?.botMini ?? null; } catch { return null; }
}

async function restoreBotMini(before, tc) {
    if (before === null || botMiniWish() === before) return;
    try {
        await centralRegistry.getPublicFunction('miniPanels', 'setBotMini')?.(before);
    } catch (e) {
        tc.log?.(`could not put the Playback Bot's mini view back: ${e.message}`);
    }
}

// The Loop-mode tutorial enters Loop mode and leaves it at its end — a walk
// that stops early leaves it on, and the next row's world plays under it.
function loopModeActive() {
    try { return centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true; } catch { return false; }
}

async function restoreLoopMode(before, tc) {
    if (before || !loopModeActive()) return;
    eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
    if (!await waitFor(() => !loopModeActive(), 5000)) tc.log?.('could not leave Loop mode');
}

// The Procgen Pipeline auto-saves its setup, and the procgen tutorials change
// it (and end with its Reset panel). A row puts back what the page had.
const PIPELINE_SETUP_KEY = 'procgenPipeline_params';

function readPipelineSetup() {
    try { return localStorage.getItem(PIPELINE_SETUP_KEY); } catch { return null; }
}

function restorePipelineSetup(saved, tc) {
    try {
        if (readPipelineSetup() === saved) return;
        if (saved === null) localStorage.removeItem(PIPELINE_SETUP_KEY);
        else localStorage.setItem(PIPELINE_SETUP_KEY, saved);
        const panel = document.querySelector('.procgen-pipeline-panel')?.__panel;
        if (panel) {
            panel._loadFromLocalStorage();
            panel.render();
        }
    } catch (e) {
        tc.log?.(`could not restore the Procgen Pipeline's setup: ${e.message}`);
    }
}

const TESTS = [
    ['tutorial-panel-lists-every-tutorial', 'Tutorial: the list shows every tutorial',
        'Every tutorial in content/index.js passes the shape validator and has a card, in order, inside the collapsed '
        + 'sections sectionPath names, with a Start button; the list links to Quick Launch.',
        tutorialPanelListsEveryTutorial],
    ['tutorial-sections-collapse', 'Tutorial: every list section is collapsible and starts collapsed',
        'Every section and subsection is closed; a heading click opens one and it stays open across a redraw (a track '
        + 'subsection too); leaving a tutorial opens just the sections that hold it; no progress is recorded (no '
        + 'Resume across a reload), and a record stored before is deleted.',
        tutorialSectionsCollapse],
    ['tutorial-start-splits-and-merge-restores', 'Tutorial: Start splits the column, Merge restores it',
        'The panel shares its stack until a tutorial starts; Start moves it into tutorial-stack under the stack it came '
        + 'from, with the compact header (✕, no Quick Launch, two rows); Merge puts it back, the column collapses and the full '
        + 'header returns; Split splits again; ✕ merges and shows the list.',
        tutorialStartSplitsAndMergeRestores],
    ['tutorial-cursor-and-outline-reach-tabs', 'Tutorial: the cursor reaches an overflowed tab; the outline follows its target',
        'Activates a tab that sits in its stack\'s ▾ overflow list with the animated cursor (the cursor appears, the tab '
        + 'becomes active, the list closes); the outline is drawn around a tab and removed.',
        tutorialCursorAndOutlineReachTabs],
    ['tutorial-url-request-starts-the-tutorial', 'Tutorial: ?tutorial=<id>&tutorialStep=<n> starts it',
        'The request a ?tutorial= URL makes (startRequest; the parser is a unit row) brings the panel forward, starts the '
        + 'tutorial at the 1-based step and splits; an unknown id starts nothing and the list names it.',
        tutorialUrlRequestStartsTheTutorial],
    ['tutorial-by-hand-step', 'Tutorial: a step that is yours to do stops Play and leaves Next on',
        'Starts a tutorial at a by-hand step (read off the tutorial data): Do it is off with its tooltip, Play stops there every '
        + 'time with the line to do it yourself, Next goes on; at a by-hand last step the closing text shows at once.',
        tutorialByHandStep],
    ['tutorial-guided-tour-plays-every-step', 'Tutorial: Play performs every step of the Guided Tour',
        'Starts the Guided Tour and presses Play (auto-advance, no animation): every step the panel walks (read off the '
        + 'tutorial data) is performed and its done check turns true, ending on "Finished.". Reloads the world loaded before.',
        tutorialGuidedTourPlaysEveryStep],
];

for (const [id, name, description, testFunction] of TESTS) {
    registerTest({
        id,
        name,
        description,
        testFunction,
        category: CATEGORY,
        enabled: false, // runs where a roster enrols it (the substrates config)
    });
}

// One walk row per tutorial, and per feature check (tutorials.test.js checks the roster enrols each).
const walkRows = [
    ...TUTORIALS.map(({ tutorial }) => ({ tutorial, id: walkId(tutorial.id), kind: 'Tutorial walk', category: walkCategory(tutorial) })),
    ...FEATURE_CHECKS.map(({ tutorial }) => ({ tutorial, id: checkId(tutorial.id), kind: 'Feature check', category: CHECK_CATEGORY })),
];
for (const { tutorial, id, kind, category } of walkRows) {
    const fn = `walk_${tutorial.id.replace(/-/g, '_')}`;
    registerTest({
        id,
        name: `${kind}: ${tutorial.title}`,
        description: `Performs every step of "${tutorial.title}" with Do it (outside and by-hand steps: their stand-in) and grades `
            + `the result by its record (${tutorial.status === 'ready' ? 'ready: every step must work'
                : tutorial.status === 'terminal' ? `needs a terminal: it must stop at ${terminalStep(tutorial)?.step.id}`
                    : `in progress: firstFailingStep ${tutorial.firstFailingStep ?? 'null'}`}). Reloads the world loaded before.`,
        // Named per row: the registry tells test functions apart by name.
        testFunction: { [fn]: async (tc) => {
            const setup = WALK_SETUP_BY_TUTORIAL[tutorial.id];
            if (setup && !(await setup(tc))) return tc.getOverallResult();
            return tutorialWalkRow(tc, tutorial, { runtime: MEASURE_RUNTIME });
        } }[fn],
        category,
        enabled: false,
    });
}

/**
 * ⛓ RUNTIME VARIANTS — a walk row that plays a Seedling tutorial in the OTHER Flash runtime (⚖ the user,
 * 2026-10-26: "Work in both"). The tutorial's own row plays the default (wasm); this one plays it with the runtime
 * set to `js` for the row's session: its ▶ Start step must complete with no Start to press, and the bot must take
 * its checks on the JS page. Same record, same ratchet.
 */
const RUNTIME_VARIANTS = Object.freeze([{ tutorialId: 'seedling-bot', runtime: 'js' }]);
for (const { tutorialId, runtime } of RUNTIME_VARIANTS) {
    const tutorial = TUTORIALS.find((t) => t.tutorial.id === tutorialId)?.tutorial;
    if (!tutorial) continue;
    const fn = `walk_${tutorial.id.replace(/-/g, '_')}_${runtime}`;
    registerTest({
        id: `${walkId(tutorial.id)}-${runtime}`,
        name: `Tutorial walk (${runtime} runtime): ${tutorial.title}`,
        description: `Performs every step of "${tutorial.title}" with Do it, with the Flash runtime set to ${runtime} for the `
            + 'row\'s session (put back after), and grades the result by its record. Reloads the world loaded before.',
        testFunction: { [fn]: (tc) => tutorialWalkRow(tc, tutorial, { runtime }) }[fn],
        category: walkCategory(tutorial),
        enabled: false,
    });
}
