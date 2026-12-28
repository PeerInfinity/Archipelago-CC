/**
 * S1 open-on-demand (frontend first load) — `panelManager.ensurePanel` and the
 * upgraded `ui:activatePanel` handler: a panel that is asked for opens if it is
 * closed.
 *
 * ⚖ the maintainer 2026-12-08: "All in order, tests full" (liaison-12 uuid d25ebfe1);
 * "Yes, respect Modules off" (uuid e82a9cbf): a module switched off in the
 * Modules panel stays off when another panel asks for it. js-36's ruling on the
 * §4.3 measurement: the BACKGROUND publishers (substrate self-raise on a region
 * load, the Loops queue, a world load) stay focus-only (`ensure: false`), so a
 * tab the user closed is never reopened behind their back — pinned by the
 * census below.
 *
 * The rows drive the REAL PanelManager class, the real event bus and the real
 * central registry over a fake Golden Layout (stacks of component items, with
 * GL's `addChild` behaviour: a new item becomes the stack's active one) and a
 * fake module manager whose `panelOpenRefusal` is the real
 * `panelOpenRefusalFor`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import eventBus from './eventBus.js';
import { centralRegistry } from './centralRegistry.js';
import EventDispatcher from './eventDispatcher.js';
import {
    PanelManager,
    PANEL_MANUALLY_CLOSED_EVENT,
    PANEL_OPEN_REFUSALS,
    PANEL_READY_EVENT,
    afterPanelOpen,
    announcePanelReady,
    panelOpenRefusalFor,
} from './panelManager.js';

const FRONTEND = new URL('../../', import.meta.url);
const source = (rel) => readFileSync(fileURLToPath(new URL(rel, FRONTEND)), 'latin1');
const tick = () => new Promise((r) => setTimeout(r, 0));

// ── a Golden Layout as far as PanelManager touches it ─────────────────────
function fakeGoldenLayout(stackCount = 2) {
    const stacks = [];
    const makeStack = (id) => {
        const stack = {
            id, isStack: true, contentItems: [], _active: null,
            getActiveComponentItem() { return this._active; },
            setActiveComponentItem(item) { this._active = item; },
        };
        stacks.push(stack);
        return stack;
    };
    for (let i = 0; i < stackCount; i++) makeStack(`stack${i}`);
    return {
        isInitialised: true,
        root: {},
        stacks,
        listeners: {},
        /** PanelManager.initialize attaches its `itemDestroyed` listener here. */
        on(name, fn) { (this.listeners[name] ??= []).push(fn); },
        registerComponentFactoryFunction() {},
        loadLayout() {},
        getAllContentItems() {
            return stacks.flatMap((s) => [s, ...s.contentItems]);
        },
        /** GL's Stack.addChild: append, make ACTIVE, build the component synchronously. */
        /** The tab's ×: GL removes the item and fires `itemDestroyed` (a BubblingEvent, `target` = the item). */
        close(componentType) {
            const gone = this.remove(componentType);
            if (!gone) return;
            const target = { isComponent: true, componentType, id: `${componentType}-id` };
            for (const fn of this.listeners.itemDestroyed ?? []) fn({ target });
        },
        add(stackIndex, componentType) {
            const stack = stacks[stackIndex];
            const item = { isComponent: true, parent: stack, container: { componentType } };
            stack.contentItems.push(item);
            stack.setActiveComponentItem(item);
            announcePanelReady(componentType);
            return item;
        },
        remove(componentType) {
            for (const s of stacks) {
                const i = s.contentItems.findIndex((it) => it.container.componentType === componentType);
                if (i >= 0) {
                    const [gone] = s.contentItems.splice(i, 1);
                    if (s._active === gone) s._active = s.contentItems[0] ?? null;
                    return gone;
                }
            }
        },
        count(componentType) {
            return stacks.flatMap((s) => s.contentItems)
                .filter((it) => it.container.componentType === componentType).length;
        },
    };
}

/** The module manager surface ensurePanel uses; the refusal rule is the real one. */
function fakeModuleManager(gl, definitions) {
    const states = new Map();
    const calls = [];
    return {
        states,
        calls,
        definitions,
        panelOpenRefusal: (moduleId) => panelOpenRefusalFor(definitions[moduleId], states.get(moduleId)),
        async enableModule(moduleId) {
            calls.push(moduleId);
            // As the app's: the "is it in the layout" read happens BEFORE the
            // async import/init, so two overlapping calls both create a tab.
            const type = centralRegistry.getComponentTypeForModule(moduleId);
            const inLayout = gl.count(type) > 0;
            await Promise.resolve(); // enableModule is async in the app
            const state = states.get(moduleId) ?? {};
            state.enabled = true;
            states.set(moduleId, state);
            if (!inLayout) gl.add(definitions[moduleId]?.stack ?? 0, type);
        },
        /**
         * The tab's × (⚖ S2): the tab goes, through the REAL PanelManager's
         * itemDestroyed handler. The module's state is NOT touched — closing a
         * tab only hides it.
         */
        closeTab(moduleId) {
            gl.close(centralRegistry.getComponentTypeForModule(moduleId));
        },
        /** What the Modules checkbox does (`disableModule(id)`): the only disable. */
        switchOff(moduleId) {
            gl.remove(centralRegistry.getComponentTypeForModule(moduleId));
            states.set(moduleId, { enabled: false });
        },
    };
}

class Stub { getRootElement() { return null; } }
const MODULES = ['s1Alpha', 's1Beta', 's1Gamma', 's1Delta'];
const typeOf = (m) => `${m}Panel`;

let gl;
let mm;
let pm;

beforeAll(() => {
    eventBus.registerPublisher(PANEL_READY_EVENT, 'panelManager');
    eventBus.registerPublisher('ui:activatePanel', 's1Test');
    eventBus.registerPublisher(PANEL_MANUALLY_CLOSED_EVENT, 'panelManager');
    for (const m of MODULES) centralRegistry.registerPanelComponent(m, typeOf(m), Stub);
    // One manager for the file: initialize() subscribes on the shared bus.
    pm = new PanelManager();
    gl = fakeGoldenLayout();
    pm.initialize(gl, null);
});

afterAll(() => {
    for (const m of MODULES) {
        centralRegistry.panelComponents.delete(typeOf(m));
        centralRegistry.moduleIdToComponentType.delete(m);
    }
    centralRegistry.publicFunctions.get('loops')?.delete('isFocusLocked');
});

beforeEach(() => {
    for (const s of gl.stacks) { s.contentItems.length = 0; s._active = null; }
    // stack 0 holds an unrelated "front" tab, so focus changes are observable.
    gl.add(0, 'frontPanel');
    mm = fakeModuleManager(gl, Object.fromEntries(MODULES.map((m) => [m, { enabled: true, stack: 0 }])));
    pm.moduleManager = mm;
    centralRegistry.publicFunctions.get('loops')?.delete('isFocusLocked');
});

const activeType = (i = 0) => gl.stacks[i].getActiveComponentItem()?.container.componentType ?? null;
const activate = (panelId, extra = {}) => eventBus.publish('ui:activatePanel', { panelId, ...extra }, 's1Test');
const settle = async () => { for (let i = 0; i < 5; i++) await tick(); };

describe('ui:activatePanel → ensurePanel (the handler)', () => {
    it('a CLOSED tab (closed by the user) reopens, mounts and takes focus', async () => {
        mm.closeTab('s1Alpha');
        const ready = [];
        const off = eventBus.subscribe(PANEL_READY_EVENT, (p) => ready.push(p.panelId), 's1Test');
        activate(typeOf('s1Alpha'));
        await settle();
        off();
        expect(gl.count(typeOf('s1Alpha'))).toBe(1);
        expect(ready).toContain(typeOf('s1Alpha'));
        expect(activeType()).toBe(typeOf('s1Alpha'));
    });

    it('`ensure: false` is focus-only: a missing tab stays missing', async () => {
        mm.closeTab('s1Alpha');
        activate(typeOf('s1Alpha'), { ensure: false });
        await settle();
        expect(gl.count(typeOf('s1Alpha'))).toBe(0);
        expect(mm.calls).toEqual([]);
        expect(activeType()).toBe('frontPanel');
    });

    it('`ensure: false` still focuses an OPEN tab (today\'s behaviour)', async () => {
        gl.add(0, typeOf('s1Beta'));
        gl.stacks[0].setActiveComponentItem(gl.stacks[0].contentItems[0]);
        activate(typeOf('s1Beta'), { ensure: false });
        expect(activeType()).toBe(typeOf('s1Beta'));
    });

    it('⚖ a module switched OFF in Modules is NOT re-enabled (no enableModule, no tab)', async () => {
        mm.switchOff('s1Gamma');
        activate(typeOf('s1Gamma'));
        await settle();
        expect(mm.calls).toEqual([]);
        expect(gl.count(typeOf('s1Gamma'))).toBe(0);
        expect(mm.states.get('s1Gamma').enabled).toBe(false);
    });

    it('idempotent: two publishes for a closed panel make ONE tab', async () => {
        mm.closeTab('s1Delta');
        activate(typeOf('s1Delta'));
        activate(typeOf('s1Delta'));
        await settle();
        expect(gl.count(typeOf('s1Delta'))).toBe(1);
        expect(mm.calls).toEqual(['s1Delta']);
    });

    it('an unregistered panel (module not loaded) is refused, not created', async () => {
        await expect(pm.ensurePanel('noSuchPanel')).rejects.toMatchObject({ code: PANEL_OPEN_REFUSALS.NOT_REGISTERED });
        expect(mm.calls).toEqual([]);
    });
});

describe('ensurePanel', () => {
    it('resolves with the container of an OPEN tab, never adding one', async () => {
        const item = gl.add(1, typeOf('s1Beta'));
        const container = await pm.ensurePanel('s1Beta'); // by moduleId
        expect(container).toBe(item.container);
        expect(gl.count(typeOf('s1Beta'))).toBe(1);
        expect(mm.calls).toEqual([]);
    });

    it('a never-opened, enabled module: created in its column, resolved on mount', async () => {
        const container = await pm.ensurePanel(typeOf('s1Alpha'));
        expect(container.componentType).toBe(typeOf('s1Alpha'));
        expect(mm.calls).toEqual(['s1Alpha']);
    });

    it('`focus: false` creates WITHOUT focusing — the stack\'s front tab stays in front', async () => {
        await pm.ensurePanel(typeOf('s1Alpha'), { focus: false });
        expect(gl.count(typeOf('s1Alpha'))).toBe(1);
        expect(activeType()).toBe('frontPanel');
    });

    it('"Auto-open games" off (Loops\' isFocusLocked) is no lock on a panel that is asked for: it comes to the front', async () => {
        centralRegistry.registerPublicFunction('loops', 'isFocusLocked', () => true);
        await pm.ensurePanel(typeOf('s1Alpha'));
        expect(gl.count(typeOf('s1Alpha'))).toBe(1);
        expect(activeType()).toBe(typeOf('s1Alpha'));
    });

    it('…nor is it one on a panel that is open behind another, or still being opened', async () => {
        centralRegistry.registerPublicFunction('loops', 'isFocusLocked', () => true);
        const behind = () => gl.stacks[0].setActiveComponentItem(gl.stacks[0].contentItems[0]);
        gl.add(0, typeOf('s1Beta'));
        behind();
        await pm.ensurePanel(typeOf('s1Beta'));
        expect(activeType()).toBe(typeOf('s1Beta'));
        behind();
        const quietly = pm.ensurePanel(typeOf('s1Alpha'), { focus: false });
        await Promise.all([quietly, pm.ensurePanel(typeOf('s1Alpha'))]);
        expect(activeType()).toBe(typeOf('s1Alpha'));
    });

    it('isPanelBehind: a tab with another in front of it; not one in front, and not a closed one', () => {
        expect(pm.isPanelBehind(typeOf('s1Beta'))).toBe(false);
        gl.add(0, typeOf('s1Beta'));
        expect([pm.isPanelBehind(typeOf('s1Beta')), pm.isPanelBehind('frontPanel')]).toEqual([activeType() !== typeOf('s1Beta'), activeType() !== 'frontPanel']);
        gl.stacks[0].setActiveComponentItem(gl.stacks[0].contentItems[0]);
        expect([pm.isPanelBehind(typeOf('s1Beta')), pm.isPanelBehind('frontPanel')]).toEqual([true, false]);
    });

    it('a module switched off in Modules rejects with MODULE_DISABLED', async () => {
        mm.switchOff('s1Gamma');
        await expect(pm.ensurePanel(typeOf('s1Gamma'))).rejects.toMatchObject({
            name: 'PanelOpenRefused', code: PANEL_OPEN_REFUSALS.MODULE_DISABLED, moduleId: 's1Gamma',
        });
    });

    it('`allowDisabled` (Quick Launch, an explicit user opener) does switch it back on', async () => {
        mm.switchOff('s1Gamma');
        await pm.ensurePanel(typeOf('s1Gamma'), { allowDisabled: true });
        expect(gl.count(typeOf('s1Gamma'))).toBe(1);
        expect(mm.states.get('s1Gamma').enabled).toBe(true);
    });
});

describe('afterPanelOpen (the activate-then-navigate pairs)', () => {
    it('an OPEN panel: the navigate goes out synchronously, as before S1', () => {
        gl.add(0, typeOf('s1Beta'));
        const order = [];
        afterPanelOpen(typeOf('s1Beta'), () => order.push('navigate'), pm);
        order.push('after-call');
        expect(order).toEqual(['navigate', 'after-call']);
    });

    it('a CLOSED panel: the navigate waits for the freshly created panel', async () => {
        mm.closeTab('s1Alpha');
        let seenTabs = -1;
        await afterPanelOpen(typeOf('s1Alpha'), () => { seenTabs = gl.count(typeOf('s1Alpha')); }, pm);
        expect(seenTabs).toBe(1);
    });

    it('a REFUSED panel still runs the navigate (nobody hears it, as before S1)', async () => {
        mm.switchOff('s1Gamma');
        let ran = false;
        await afterPanelOpen(typeOf('s1Gamma'), () => { ran = true; }, pm);
        expect(ran).toBe(true);
        expect(gl.count(typeOf('s1Gamma'))).toBe(0);
    });
});

describe('panelOpenRefusalFor (⚖ the maintainer e82a9cbf: Modules off stays off)', () => {
    const def = { enabled: true };
    it.each([
        { label: 'enabled', definition: def, state: { enabled: true }, expected: null },
        { label: 'never loaded, definition enabled', definition: def, state: undefined, expected: null },
        { label: 'switched off in Modules', definition: def, state: { enabled: false }, expected: PANEL_OPEN_REFUSALS.MODULE_DISABLED },
        { label: 'disabled with no tag (mode config at boot)', definition: { enabled: false }, state: { enabled: false }, expected: PANEL_OPEN_REFUSALS.MODULE_DISABLED },
        { label: 'never loaded, definition disabled', definition: { enabled: false }, state: undefined, expected: PANEL_OPEN_REFUSALS.MODULE_DISABLED },
        { label: 'no definition', definition: undefined, state: undefined, expected: PANEL_OPEN_REFUSALS.NOT_REGISTERED },
    ])('$label → $expected', ({ definition, state, expected }) => {
        expect(panelOpenRefusalFor(definition, state)).toBe(expected);
    });
});

describe('wiring in the app (source rows on the real files)', () => {
    it('`ui:panelReady` is REGISTERED as a panelManager publish in both boots', () => {
        for (const boot of ['init.js', 'init-bundled.js']) {
            expect(source(boot)).toContain(`registerEventBusPublisher('panelManager', '${PANEL_READY_EVENT}')`);
        }
    });

    it('every panel factory announces the mount', () => {
        expect(source('app/layout/desktopLayout.js')).toMatch(/wirePanelLifecycle\(container, uiProvider\);\s*\/\/[^\n]*\n\s*announcePanelReady\(componentType\);/);
        expect(source('app/initialization/index.js')).toMatch(/wirePanelLifecycle\(container, uiProvider\);\s*\/\/[^\n]*\n\s*announcePanelReady\(componentType\);/);
        expect(source('app/core/mobileLayoutManager.js')).toMatch(/uiProvider\.onMount\(mockContainer, componentState\);\s*\}\s*\/\/[^\n]*\n\s*announcePanelReady\(componentType\);/);
    });

    it('⚖ S2: nothing that hears a TAB close disables a module (the Modules checkbox is the only disable)', () => {
        const root = fileURLToPath(FRONTEND);
        const files = execFileSync('git', ['ls-files', '--', '*.js', '*.mjs'], { cwd: root, encoding: 'utf8' })
            .split('\n')
            .filter((f) => f && !/node_modules|^dist\/|^libs\/|testCases\/|\/tests\/|\.test\.|Tests\.js$/.test(f));
        const hears = /subscribe\??\.?\(\s*(?:PANEL_MANUALLY_CLOSED_EVENT|'ui:panelManuallyClosed'|"ui:panelManuallyClosed")/;
        const offenders = files.filter((f) => {
            const text = readFileSync(`${root}/${f}`, 'latin1');
            return hears.test(text) && /\bdisableModule\s*\(/.test(text);
        });
        expect(offenders).toEqual([]);
        // The Modules checkbox's call still disables and destroys the panel.
        expect(source('modules/modules/modulesUI.js')).toMatch(/\.disableModule\(\s*moduleId\s*\)/);
        expect(source('app/initialization/index.js')).toContain(
            'api.disableModule = async (moduleId, { skipPanelDestroy = false } = {}) => {');
    });

    it('⚖ S2: S1\'s `disabledBy` / `panelClose` tag is gone from the production sources', () => {
        const root = fileURLToPath(FRONTEND);
        const files = execFileSync('git', ['ls-files', '--', '*.js', '*.mjs'], { cwd: root, encoding: 'utf8' })
            .split('\n')
            .filter((f) => f && !/node_modules|^dist\/|^libs\/|testCases\/|\/tests\/|\.test\./.test(f));
        const hits = files.filter((f) => /disabledBy|'panelClose'/.test(readFileSync(`${root}/${f}`, 'latin1')));
        expect(hits).toEqual([]);
    });

    it('⛔ the callers the procgen CLIs also import reach the panel manager through panelOpener.js, which imports nothing', () => {
        // CI 48192941074: importing panelManager.js constructs its singleton (stdout log, Golden Layout),
        // which turned the procgen-help gate and cliContract's empty-stdout rows red.
        expect(source('app/core/panelOpener.js')).not.toMatch(/^\s*import\b/m);
        for (const rel of [
            'modules/regions/regionBlockBuilder.js', 'modules/regions/regionsClickActions.js',
            'modules/regionView/regionActions.js', 'modules/commonUI/commonUI.js', 'modules/locations/locationUI.js',
            'modules/presets/presetUI.js', 'modules/quickLaunch/quickLaunchUI.js',
        ]) {
            const text = source(rel);
            expect(text, rel).not.toMatch(/from '[^']*app\/core\/panelManager\.js'/);
            expect(text, rel).toMatch(/from '\.\.\/\.\.\/app\/core\/panelOpener\.js'/);
        }
        expect(source('modules/regions/index.js')).not.toMatch(/from '[^']*app\/core\/panelManager\.js'/); // opens no panel
    });

    it('the module manager\'s refusal is the shared rule', () => {
        expect(source('app/initialization/index.js')).toMatch(/api\.panelOpenRefusal = \(moduleId\) => panelOpenRefusalFor\(/);
    });
});

/**
 * ⚖ the maintainer 2026-12-08 (S2, liaison-12 uuid d25ebfe1): closing a tab only hides
 * it; ONLY the Modules checkbox disables a module. The real PanelManager hears
 * the fake GL's itemDestroyed and publishes ui:panelManuallyClosed on the real
 * bus; the real EventDispatcher reads the same module states the app's does.
 */
describe('⚖ S2: closing a tab only hides it', () => {
    const handled = [];
    const handlers = new Map([['s2Probe:check', [{ moduleId: 's1Alpha', handlerFunction: (d) => handled.push(d) }]]]);
    const dispatcher = () => new EventDispatcher(() => handlers, () => MODULES,
        (moduleId) => mm.states.get(moduleId)?.enabled === true);

    it('the × publishes ui:panelManuallyClosed, the module stays ENABLED, and the dispatcher still delivers to it', async () => {
        gl.add(0, typeOf('s1Alpha'));
        mm.states.set('s1Alpha', { enabled: true });
        const closes = [];
        const off = eventBus.subscribe(PANEL_MANUALLY_CLOSED_EVENT, (p) => closes.push(p.moduleId), 's1Test');
        mm.closeTab('s1Alpha');
        await settle();
        off();
        expect(closes).toEqual(['s1Alpha']);
        expect(gl.count(typeOf('s1Alpha'))).toBe(0);
        expect(mm.states.get('s1Alpha').enabled).toBe(true);
        handled.length = 0;
        dispatcher().publish('s2Test', 's2Probe:check', { n: 1 });
        expect(handled).toEqual([{ n: 1 }]);
    });

    it('the Modules checkbox still disables: the dispatcher skips the module, and ensurePanel refuses it', async () => {
        gl.add(0, typeOf('s1Alpha'));
        mm.states.set('s1Alpha', { enabled: true });
        mm.switchOff('s1Alpha');
        handled.length = 0;
        dispatcher().publish('s2Test', 's2Probe:check', { n: 2 });
        expect(handled).toEqual([]);
        await expect(pm.ensurePanel(typeOf('s1Alpha'))).rejects.toMatchObject({ code: PANEL_OPEN_REFUSALS.MODULE_DISABLED });
        expect(gl.count(typeOf('s1Alpha'))).toBe(0);
        expect(mm.calls).toEqual([]);
    });

    it('a closed (still enabled) tab reopens on ui:activatePanel', async () => {
        gl.add(0, typeOf('s1Alpha'));
        mm.states.set('s1Alpha', { enabled: true });
        mm.closeTab('s1Alpha');
        activate(typeOf('s1Alpha'));
        await settle();
        expect(gl.count(typeOf('s1Alpha'))).toBe(1);
        expect(mm.states.get('s1Alpha').enabled).toBe(true);
    });
});

/**
 * ⚖ js-36 (S1 §4.3): every production `ui:activatePanel` publish is CLASSIFIED.
 * `focusOnly` = publishes `ensure: false` (a background raise: a region load,
 * the Loops queue, a world load — it must never reopen a tab the user closed);
 * `ensure` = user-initiated (a click, a door, a URL parameter) and opens a
 * closed panel. A new publish site, or one that moves between the two, turns
 * this red: decide which it is and update the table.
 */
const CENSUS = {
    // background — focus only
    'modules/bounceDemo/index.js': { focusOnly: 1, ensure: 0 },
    'modules/cloudberryDemo/index.js': { focusOnly: 1, ensure: 0 },
    'modules/editorCore/editorDataService.js': { focusOnly: 1, ensure: 0 },
    'modules/flashPanel/index.js': { focusOnly: 1, ensure: 0 },
    'modules/flashSubstrate/index.js': { focusOnly: 1, ensure: 0 },
    'modules/jtaSubstrateWrapper/index.js': { focusOnly: 1, ensure: 0 },
    'modules/loops/loopState.js': { focusOnly: 1, ensure: 0 },
    'modules/mazeRoom/index.js': { focusOnly: 1, ensure: 0 },
    'modules/menuPanel/index.js': { focusOnly: 1, ensure: 0 },
    'modules/noiz2saSubstrate/index.js': { focusOnly: 1, ensure: 0 },
    'modules/omsiSubstrateWrapper/index.js': { focusOnly: 1, ensure: 0 },
    'modules/textAdventureSubstrateWrapper/index.js': { focusOnly: 1, ensure: 0 },
    // user-initiated — open on demand
    'app/initialization/index.js': { focusOnly: 0, ensure: 2 },
    'modules/apworldEditor/apworldEditorUI.js': { focusOnly: 0, ensure: 2 },
    'modules/apworldEditor/documentKeys.js': { focusOnly: 0, ensure: 5 },
    'modules/bounceRegionEditor/index.js': { focusOnly: 0, ensure: 2 },
    'modules/commonUI/commonUI.js': { focusOnly: 0, ensure: 2 },
    'modules/flashPanel/flashPanelUI.js': { focusOnly: 0, ensure: 1 },
    'modules/flashSubstrate/flashSubstratePanel.js': { focusOnly: 0, ensure: 2 },
    'modules/json/jsonUI.js': { focusOnly: 0, ensure: 1 },
    'modules/jtaSubstrateWrapper/jtaSubstrateWrapperPanel.js': { focusOnly: 0, ensure: 2 },
    'modules/locations/locationUI.js': { focusOnly: 0, ensure: 1 },
    'modules/mazeRoom/mazeRoomUI.js': { focusOnly: 0, ensure: 4 },
    'modules/metaGame/configs/progressBarTest.js': { focusOnly: 0, ensure: 1 },
    'modules/mysteryArchipelago/index.js': { focusOnly: 0, ensure: 1 },
    'modules/omsiSubstrateWrapper/omsiSubstrateWrapperPanel.js': { focusOnly: 0, ensure: 2 },
    'modules/optionsPanel/optionsPanelUI.js': { focusOnly: 0, ensure: 1 },
    'modules/presets/presetUI.js': { focusOnly: 0, ensure: 1 },
    'modules/procgenLab/procgenLabPanelUI.js': { focusOnly: 0, ensure: 2 },
    'modules/procgenPipeline/procgenPipelineUI.js': { focusOnly: 0, ensure: 1 },
    'modules/regionMarkingTool/index.js': { focusOnly: 0, ensure: 1 },
    'modules/regionMarkingTool/regionMarkingToolUI.js': { focusOnly: 0, ensure: 1 },
    'modules/regionView/regionActions.js': { focusOnly: 0, ensure: 1 },
    'modules/regions/regionBlockBuilder.js': { focusOnly: 0, ensure: 3 },
    'modules/regions/regionsClickActions.js': { focusOnly: 0, ensure: 1 },
    'modules/storagePanel/index.js': { focusOnly: 0, ensure: 1 },
    'modules/textAdventureSubstrateWrapper/textAdventureSubstrateWrapperPanel.js': { focusOnly: 0, ensure: 2 },
    'modules/tutorials/tutorialExecutor.js': { focusOnly: 0, ensure: 1 },
    'modules/tutorials/tutorialUI.js': { focusOnly: 0, ensure: 1 },
};

describe('census: every production ui:activatePanel publish is classified', () => {
    it('matches the table (a new site must choose focus-only or ensure)', () => {
        const root = fileURLToPath(FRONTEND);
        const files = execFileSync('git', ['ls-files', '--', '*.js', '*.mjs'], { cwd: root, encoding: 'utf8' })
            .split('\n')
            .filter((f) => f && !/node_modules|^dist\/|^libs\/|testCases\/|\/tests\/|\.test\.|Tests\.js$/.test(f));
        const site = /publish\??\.?\(\s*(?:'ui:activatePanel'|"ui:activatePanel"|EDITOR_EVENTS\.ACTIVATE_PANEL)/g;
        const found = {};
        for (const file of files) {
            const text = readFileSync(`${root}/${file}`, 'latin1'); // latin1: NUL-bearing files read whole
            for (const m of text.matchAll(site)) {
                const call = text.slice(m.index, text.indexOf(';', m.index));
                const kind = /ensure:\s*false/.test(call) ? 'focusOnly' : 'ensure';
                found[file] ??= { focusOnly: 0, ensure: 0 };
                found[file][kind] += 1;
            }
        }
        expect(found).toEqual(CENSUS);
    });
});
