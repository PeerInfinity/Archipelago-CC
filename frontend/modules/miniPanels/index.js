/**
 * miniPanels — panels in a MINI view, in a row above the layout's middle column, and the Mana line above its right
 * one (miniRow.js).
 *
 * Mini-capable panels: the Playback Bot (its five buttons, its status line and ⤢ to expand, on as few rows
 * as fit) and Checks (the "Checked: …" line). Checks follows planChecks (⚖ the user, 2026-10-20): its own
 * mini row when the bot is not mini; inside the bot's mini row, with the Checks panel taken out, when it is.
 * The Tutorial is listed beside them in Quick Launch, but keeps its place: its compact state is its own
 * split (tutorials/tutorialLayout.js), toggled through the panel's own toggleLayout.
 *
 * Mana (⚖ the maintainer 2026-12-24) is one line above the right column, on by default. It shows while the world has
 * mana costs or Loop mode is on. ⛓ It is put in place at every start and only its height changes after that: moving
 * the right column's stack in the page reloads a game page in it. So it is there, without size, when it is off too.
 *
 * A mini-capable panel UI implements `setMiniMode(on, { onExpand })` and `getMiniContentElement()`; the bot's
 * also `setMiniChecks(on)`.
 *
 * On the phone (the mobile layout) the same three are lines at the top of the screen: phoneLines.js, with switches of
 * their own in the Mobile Layout panel. Everything else in this file is the desktop's.
 *
 * State (localStorage `miniPanels_state`, applied again at boot): which panels are mini, whether Checks is
 * on, whether Mana is on (nothing stored = never switched: the default), and whether the row is locked (a fixed
 * strip) or draggable. The app does not save the layout itself,
 * so this is what brings the mini row back after a reload.
 */
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { STORAGE_KINDS } from '../../app/core/storageKinds.js';
import { getLiveMobileLayout } from '../../app/layout/mobileArrangement.js';
import {
    columnActiveItem, componentItem, createInMiniRow, fitColumn, fitRightColumnWidth, inMiniRow, isDesktopLayout,
    moveToFull, moveToMiniRow, panelOf, planChecks, reactivate, relock,
} from './miniRow.js';
import { PHONE_LINE_EVENTS, PhoneLines, phoneLineStates } from './phoneLines.js';

export const MODULE_ID = 'miniPanels';
export const CHANGED_EVENT = 'miniPanels:changed';
export const STATE_KEY = 'miniPanels_state';
export const BOT = Object.freeze({ moduleId: 'playbackBot', componentType: 'playbackBotPanel' });
export const CHECKS = Object.freeze({ moduleId: 'checksPanel', componentType: 'checksPanel' });
export const TUTORIAL = Object.freeze({ moduleId: 'tutorials', componentType: 'tutorialPanel' });
export const MANA = Object.freeze({ moduleId: 'manaPanel', componentType: 'manaPanel', title: 'Mana' });
/** `manaOn: null` = the player never switched it: manaOnByDefault. */
const DEFAULT_STATE = Object.freeze({ botMini: false, checksOn: false, locked: true, manaOn: null });
const FIT_DEBOUNCE_MS = 50;
/** While a column has no height yet (the page is still loading) the fit is tried again, this often and this long. */
const FIT_RETRY_MS = 100;
const FIT_RETRIES = 100;
/** The boots that swap the small layout for `full` (app/layout/layoutPresetChoice.js): tests and automation. */
const AUTOMATED_BOOTS = Object.freeze(['test-mode', 'automation']);

export const moduleInfo = {
    name: MODULE_ID,
    title: 'Mini Panels',
    description: 'Shows panels in a mini view, in a row above the middle column (the Quick Launch panel\'s Mini panels section).',
    requires: [],
    // ⛓ A literal key, not STATE_KEY: storageDeclarationPins reads these entries as text.
    storage: [
        { key: 'miniPanels_state', kind: STORAGE_KINDS.state, label: 'Mini panels: which are mini, Checks on, Mana on, row locked' },
    ],
};

let api = null;
let bus = null;
let state = loadState();
let observer = null;
let fitTimer = null;
let applying = false;
let rerun = false;
/** Its tab was closed with ×: not put back until it is switched on again, or the next start. */
let manaClosed = false;
/** The lines at the top of the phone's screen; null on the desktop. */
let phone = null;

function loadState() {
    try {
        const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STATE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return {
            botMini: parsed.botMini === true,
            checksOn: parsed.checksOn === true,
            locked: parsed.locked !== false,
            manaOn: typeof parsed.manaOn === 'boolean' ? parsed.manaOn : null,
        };
    } catch (_e) {
        return { ...DEFAULT_STATE };
    }
}

function saveState() {
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(STATE_KEY, JSON.stringify(state));
    } catch (_e) { /* storage unavailable */ }
}

function moduleEnabled(moduleId) {
    const states = api?.getModuleManager?.()?.getAllModuleStates?.() ?? {};
    return states[moduleId]?.enabled === true;
}

function moduleLoaded(moduleId) {
    const states = api?.getModuleManager?.()?.getAllModuleStates?.() ?? {};
    return states[moduleId] !== undefined;
}

/** The panel's component item, enabling its module first (that creates the panel) when it is closed. */
async function ensureItem({ moduleId, componentType }) {
    let item = componentItem(componentType);
    if (item) return item;
    if (!moduleLoaded(moduleId)) return null;
    await api?.getModuleManager?.()?.enableModule?.(moduleId);
    item = componentItem(componentType);
    return item;
}

let lastPublished = null;

/** Publish CHANGED_EVENT when what getState reports moved (Golden Layout's stateChanged fires on every resize). */
function changed() {
    const now = getState();
    const key = JSON.stringify(now);
    if (key === lastPublished) return;
    lastPublished = key;
    bus?.publish(CHANGED_EVENT, now, MODULE_ID);
}

// ── Mana: on, and shown ──────────────────────────────────────────────────

/** On, except where a test or automation boot loads the `full` layout; its rows switch it on themselves. */
export function manaOnByDefault(choice = typeof window !== 'undefined' ? window.G_layoutPresetChoice : null) {
    return !AUTOMATED_BOOTS.includes(choice?.reason);
}

const manaOn = () => state.manaOn ?? manaOnByDefault();

/** The world has mana costs, or Loop mode is on (⚖ the maintainer 2026-12-24). */
function worldHasMana() {
    const loops = (name) => centralRegistry.getPublicFunction?.('loops', name)?.();
    return loops('isLoopModeActive') === true || loops('getCostDataManager')?.isLoaded?.() === true;
}

const manaShown = () => manaOn() && worldHasMana();

/** Something that decides whether Mana shows has changed. */
function manaChanged() {
    phone?.refresh();
    scheduleFit();
    changed();
}

/** A press on the strip, or on the gap under it, leaves the keyboard focus where it is (the maze's or NES view's keys). */
function guardFocus(item) {
    const stack = item?.parentItem;
    if (!inMiniRow(item)) return;
    for (const node of [stack.element, stack.element?.nextElementSibling]) {
        if (!node || node.__manaFocusGuard) continue;
        node.__manaFocusGuard = true;
        node.addEventListener('mousedown', (event) => event.preventDefault(), true);
    }
}

async function reconcileMana() {
    if (!moduleLoaded(MANA.moduleId) || manaClosed) return;
    const where = { locked: state.locked, where: 'right' };
    let item = componentItem(MANA.componentType);
    if (!item && centralRegistry.getAllPanelComponents?.()?.has?.(MANA.componentType)) {
        item = createInMiniRow(MANA.componentType, MANA.title, where);
        // A layout without the strip was loaded: the module was switched off with its tab. It has one again.
        if (!moduleEnabled(MANA.moduleId)) api?.getModuleManager?.()?.syncModuleStatesToLayout?.();
    } else if (!item) {
        const front = columnActiveItem('right');
        item = await ensureItem(MANA);
        if (item) moveToMiniRow(item, where);
        if (front) reactivate(front);
    }
    relock([item], where);
}

// ── fitting ──────────────────────────────────────────────────────────────

/** A mini panel's content height (its mini content element's natural height), or null when it is not shown. */
function measure(item) {
    if (item?.componentType === MANA.componentType && !manaShown()) return null;
    const panel = panelOf(item);
    const el = panel?.getMiniContentElement?.() ?? item?.container?.element?.firstElementChild ?? null;
    return el ? el.offsetHeight : 0;
}

function fitAll(retriesLeft) {
    try {
        fitRightColumnWidth();
        guardFocus(componentItem(MANA.componentType)); // here: a column closed and opened again has a new gap under the strip
        const fitted = [fitColumn(measure), fitColumn(measure, 'right')];
        if (fitted.includes(false) && retriesLeft > 0) fitTimer = setTimeout(() => fitAll(retriesLeft - 1), FIT_RETRY_MS);
    } catch (e) { window.logger?.warn?.(MODULE_ID, 'fit threw', e); }
}

function scheduleFit() {
    clearTimeout(fitTimer);
    fitTimer = setTimeout(() => fitAll(FIT_RETRIES), FIT_DEBOUNCE_MS);
}

/** Watch the mini panels' content: a status that wraps to a second row re-fits the row. */
function observeMinis() {
    if (typeof ResizeObserver === 'undefined') return;
    observer?.disconnect();
    observer = new ResizeObserver(() => scheduleFit());
    for (const spec of [BOT, CHECKS, MANA]) {
        const item = componentItem(spec.componentType);
        const el = panelOf(item)?.getMiniContentElement?.();
        if (el && panelOf(item)?.isMiniMode?.()) observer.observe(el);
    }
}

function setPanelMini(item, on) {
    const panel = panelOf(item);
    panel?.setMiniMode?.(on, { onExpand: () => setBotMini(false) });
}

/**
 * Make the layout match `state`. Idempotent; every public setter ends here. A call made while one runs is not
 * lost: the running one goes round again with the newer state.
 */
async function apply() {
    if (!isDesktopLayout()) return;
    if (applying) { rerun = true; return; }
    applying = true;
    try {
        do {
            rerun = false;
            await reconcile();
        } while (rerun);
    } finally {
        applying = false;
    }
    changed();
}

async function reconcile() {
    await reconcileMana();
    const plan = planChecks(state);
    // The tab the user had in front in the middle column: a panel opened to go mini passes through it.
    const front = columnActiveItem();
    const frontIsMini = front && [BOT.componentType, CHECKS.componentType].includes(front.componentType)
        && panelOf(front)?.isMiniMode?.();

    let bot = componentItem(BOT.componentType);
    if (state.botMini) {
        bot = await ensureItem(BOT);
        if (bot) {
            moveToMiniRow(bot, { locked: state.locked });
            setPanelMini(bot, true);
        } else {
            state.botMini = false;   // no Playback Bot in this mode
        }
    } else if (bot && panelOf(bot)?.isMiniMode?.()) {
        moveToFull(bot);
        setPanelMini(bot, false);
    }
    bot = componentItem(BOT.componentType);
    panelOf(bot)?.setMiniChecks?.(plan.botShowsChecks);

    let checks = componentItem(CHECKS.componentType);
    if (plan.checksPanelInRow) {
        checks = await ensureItem(CHECKS);
        if (checks) {
            moveToMiniRow(checks, { locked: state.locked });
            setPanelMini(checks, true);
        } else if (!bot) {
            state.checksOn = false;  // no Checks panel in this mode
        }
    } else if (checks && (inMiniRow(checks) || panelOf(checks)?.isMiniMode?.())) {
        // Taken out: the bot's mini row shows the text, or Checks is off. Closing the tab disables the module.
        await api?.getModuleManager?.()?.disableModule?.(CHECKS.moduleId);
    }

    relock([componentItem(BOT.componentType), componentItem(CHECKS.componentType)]
        .filter((it) => it && panelOf(it)?.isMiniMode?.()), { locked: state.locked });
    if (front && !frontIsMini) reactivate(front);
    saveState();
    observeMinis();
    scheduleFit();
}

// ── public API (registered as public functions; Quick Launch and the tests call these) ──

/**
 * The wishes (`botMini`, `checksOn`, `locked`) and what the layout shows: `mana` off | mini | waiting (on, in a world
 * without mana), `bot` closed | full | mini, `checks`
 * off | own-row | in-bot, `tutorial` closed | merged | split; `desktop`; `available` = which modules this mode loads.
 */
export function getState() {
    const bot = componentItem(BOT.componentType);
    const checks = componentItem(CHECKS.componentType);
    const tutorial = componentItem(TUTORIAL.componentType);
    const tutorialSplit = Boolean(tutorial?.parentItem?.isStack) && tutorial.parentItem.contentItems.length === 1;
    return {
        botMini: state.botMini,
        checksOn: state.checksOn,
        locked: state.locked,
        mana: !manaOn() ? 'off' : (worldHasMana() ? 'mini' : 'waiting'),
        desktop: isDesktopLayout(),
        bot: !bot ? 'closed' : (panelOf(bot)?.isMiniMode?.() ? 'mini' : 'full'),
        checks: !state.checksOn ? 'off' : (planChecks(state).botShowsChecks ? 'in-bot' : (checks ? 'own-row' : 'off')),
        tutorial: !tutorial ? 'closed' : (tutorialSplit ? 'split' : 'merged'),
        available: { mana: moduleLoaded(MANA.moduleId), bot: moduleLoaded(BOT.moduleId), checks: moduleLoaded(CHECKS.moduleId), tutorial: moduleLoaded(TUTORIAL.moduleId) },
    };
}

export async function setBotMini(on) {
    state.botMini = !!on;
    await apply();
}

export async function setChecksOn(on) {
    state.checksOn = !!on;
    await apply();
}

/** `null` = as if never switched (the default); the in-app rows end with it where they began with it. */
export async function setManaOn(on) {
    state.manaOn = on === null ? null : !!on;
    if (on) manaClosed = false;
    await apply();
    manaChanged();
}

export async function setLocked(on) {
    state.locked = !!on;
    await apply();
}

/** Split or merge the Tutorial panel through its own toggle (it re-renders its Split/Merge button). */
export async function toggleTutorial() {
    let item = componentItem(TUTORIAL.componentType);
    if (!item) item = await ensureItem(TUTORIAL);
    panelOf(item)?.toggleLayout?.();
    changed();
}

/** The phone's lines this mode has: `[{ line, title, on }]`, for the Mobile Layout panel (also on the desktop). */
export function getPhoneLines() {
    const { available } = getState();
    return phoneLineStates(getLiveMobileLayout()?.arrangement, manaOnByDefault()).filter(({ line }) => available[line]);
}

/** The phone's lines, once its layout is there. */
function startPhone() {
    if (phone) return;
    phone = new PhoneLines({
        layout: getLiveMobileLayout(), bus, manaOnByDefault,
        worldHasMana: () => worldHasMana() && moduleEnabled(MANA.moduleId),
        hasModule: moduleLoaded,
        enableModule: async (moduleId) => { if (!moduleEnabled(moduleId)) await api?.getModuleManager?.()?.enableModule?.(moduleId); },
    });
    phone.refresh();
}

// ── module lifecycle ─────────────────────────────────────────────────────

/** What can change whether Mana shows. */
const MANA_EVENTS = Object.freeze(['gameState:loopModeChanged', 'costDataManager:loaded', 'costDataManager:cleared',
    'stateManager:rulesLoaded']);

export function register(registrationApi) {
    registrationApi.registerEventBusPublisher(CHANGED_EVENT);
    registrationApi.registerEventBusSubscriberIntent('app:readyForUiDataLoad');
    registrationApi.registerEventBusSubscriberIntent('module:stateChanged');
    registrationApi.registerEventBusSubscriberIntent('ui:panelManuallyClosed');
    for (const event of new Set([...MANA_EVENTS, ...PHONE_LINE_EVENTS])) registrationApi.registerEventBusSubscriberIntent(event);
    registrationApi.registerPublicFunction(MODULE_ID, 'getState', getState);
    registrationApi.registerPublicFunction(MODULE_ID, 'setBotMini', setBotMini);
    registrationApi.registerPublicFunction(MODULE_ID, 'setChecksOn', setChecksOn);
    registrationApi.registerPublicFunction(MODULE_ID, 'setManaOn', setManaOn);
    registrationApi.registerPublicFunction(MODULE_ID, 'setLocked', setLocked);
    registrationApi.registerPublicFunction(MODULE_ID, 'toggleTutorial', toggleTutorial);
    registrationApi.registerPublicFunction(MODULE_ID, 'getPhoneLines', getPhoneLines);
}

export async function initialize(moduleId, priorityIndex, initializationApi) {
    api = initializationApi;
    bus = initializationApi.getEventBus();
    // Boot: the panels exist once the UI is told to load its data, and the layout instance right after
    // (initialization sets window.goldenLayoutInstance after publishing): re-apply the saved state then.
    bus.subscribe('app:readyForUiDataLoad', () => setTimeout(() => {
        const lm = typeof window !== 'undefined' ? window.goldenLayoutInstance : null;
        if (lm && !lm.__miniPanelsWired) {
            lm.__miniPanelsWired = true;
            lm.on?.('stateChanged', () => { if (!applying) { scheduleFit(); changed(); } });
        }
        if (getLiveMobileLayout()) startPhone();
        apply();
    }, 0), MODULE_ID);
    // A mini panel closed by hand leaves the mini row: drop its wish so it does not come back.
    bus.subscribe('module:stateChanged', ({ moduleId: id, enabled } = {}) => {
        if (phone) { phone.refresh(); return; }   // the desktop's switches are not the phone's
        if (applying || enabled !== false) return;
        if (id === BOT.moduleId && state.botMini) { state.botMini = false; saveState(); }
        if (id === CHECKS.moduleId && state.checksOn && !planChecks(state).botShowsChecks) { state.checksOn = false; saveState(); }
        changed();
    }, MODULE_ID);
    // The Mana strip's tab closed with ×, or its module switched off in the Modules panel (which closes the tab too): the
    // switch goes off. A layout swap publishes nothing here, and the strip is put back after it.
    bus.subscribe('ui:panelManuallyClosed', ({ moduleId: id } = {}) => {
        if (id !== MANA.moduleId) return;
        manaClosed = true;
        state.manaOn = false;
        saveState();
        changed();
    }, MODULE_ID);
    // Its module switched on in the Modules panel: that opened it as a tab, and it belongs in its strip.
    bus.subscribe('module:stateChanged', ({ moduleId: id, enabled } = {}) => {
        if (!applying && enabled === true && id === MANA.moduleId && manaClosed) setManaOn(true);
    }, MODULE_ID);
    // After the publisher's own work (the costs are marked loaded, Loop mode is written).
    for (const event of MANA_EVENTS) bus.subscribe(event, () => setTimeout(manaChanged, 0), MODULE_ID);
    if (typeof window !== 'undefined') window.addEventListener('resize', scheduleFit);
}
