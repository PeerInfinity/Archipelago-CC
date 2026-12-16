/**
 * S3 welcome card (frontend first load, design check §3 A1): the show condition as a table, each
 * button's path (with fakes), the setting in the schema, and the module's registration (modules.json,
 * the bundled map). The card's DOM, focus and Esc are pinned by the in-app rows
 * (tests/testCases/welcomeTests.js); the vitest environment has no DOM.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
    REASONS, RESTORED_RULES_SOURCES, SHOW_WELCOME_DEFAULT, SHOW_WELCOME_SETTING, SUPPRESSING_PARAMS,
    shouldShowWelcome, welcomeDecision,
} from './showCondition.js';
import {
    CHOICES, CONNECT_INPUT_SELECTOR, DEFAULT_CHOICE, FIRST_TUTORIAL_CARD_SELECTOR, FIRST_TUTORIAL_ID, PANELS,
    RULES_FILE_INPUT_SELECTOR, createWelcomeActions,
} from './welcomeActions.js';
import { BACKDROP_CLICK_CLOSES } from './welcomeOverlay.js';
import { CORE_SETTINGS_SCHEMAS } from '../../app/core/coreSettingsSchemas.js';

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A first visit to a plain address: the card shows. */
const PLAIN = Object.freeze({ search: '', activeMode: 'default', rulesSource: 'file', showWelcome: true, framed: false, webdriver: false });

describe('welcomeDecision: the show condition', () => {
    it('a plain address, default mode, the boot\'s own world, setting on → shown', () => {
        expect(welcomeDecision(PLAIN)).toEqual({ shown: true, reason: REASONS.SHOWN });
        expect(shouldShowWelcome(PLAIN)).toBe(true);
    });

    it('no inputs at all reads as a plain first visit (the setting defaults to on)', () => {
        expect(welcomeDecision({})).toEqual({ shown: true, reason: REASONS.SHOWN });
        expect(welcomeDecision({ ...PLAIN, showWelcome: undefined }).shown).toBe(true);
    });

    // [what, input overrides, expected reason]
    const SUPPRESSED = [
        ['?welcome=0', { search: '?welcome=0' }, REASONS.PARAM_OFF],
        ['automation (navigator.webdriver)', { webdriver: true }, REASONS.AUTOMATION],
        ['inside another page\'s frame', { framed: true }, REASONS.FRAMED],
        ['a test mode', { activeMode: 'test-substrates' }, REASONS.MODE],
        ['the last active mode (not default)', { activeMode: 'loops' }, REASONS.MODE],
        ['a restored last world', { rulesSource: 'sessionRestore' }, REASONS.RESTORED],
        ['mode-blob rules', { rulesSource: 'localStorage' }, REASONS.RESTORED],
        ['"Don\'t show this again"', { showWelcome: false }, REASONS.SETTING_OFF],
        ...SUPPRESSING_PARAMS.map((p) => [`?${p}=`, { search: `?${p}=x` }, REASONS.PARAM]),
    ];
    it.each(SUPPRESSED)('%s → not shown', (_what, overrides, reason) => {
        const d = welcomeDecision({ ...PLAIN, ...overrides });
        expect(d.shown).toBe(false);
        expect(d.reason).toBe(reason);
    });

    it('the suppressing params are exactly the handshake list', () => {
        expect([...SUPPRESSING_PARAMS].sort()).toEqual(
            ['autoConnect', 'focusPanel', 'game', 'iframe', 'metagame', 'mode', 'playerName', 'rules', 'server', 'tutorial'].sort());
    });

    it('a param names which one suppressed it, and needs no value (?autoConnect alone)', () => {
        expect(welcomeDecision({ ...PLAIN, search: '?autoConnect' })).toEqual({ shown: false, reason: REASONS.PARAM, param: 'autoConnect' });
        expect(welcomeDecision({ ...PLAIN, search: '?mode=default' }).param).toBe('mode');
        expect(welcomeDecision({ ...PLAIN, search: '?mode=reset' }).param).toBe('mode');
    });

    it('?reset=true alone, ?seed= alone and unrelated params do not suppress', () => {
        for (const search of ['?reset=true', '?seed=3', '?nocache=1', '?bundled=true', '?welcome=2']) {
            expect(welcomeDecision({ ...PLAIN, search }).shown, search).toBe(true);
        }
    });

    it('every non-restore rules source shows the card; only the restore sources suppress', () => {
        for (const rulesSource of ['file', 'fallback', 'alphabeticalFallback', 'hardcodedFallback', 'urlOverride', null]) {
            expect(welcomeDecision({ ...PLAIN, rulesSource }).shown, String(rulesSource)).toBe(true);
        }
        expect([...RESTORED_RULES_SOURCES].sort()).toEqual(['localStorage', 'sessionRestore']);
    });

    it('?welcome=1 forces the card over every other clause', () => {
        const everythingOff = {
            search: '?welcome=1&mode=test&rules=x&tutorial=t', activeMode: 'test', rulesSource: 'localStorage',
            showWelcome: false, framed: true, webdriver: true,
        };
        expect(welcomeDecision(everythingOff)).toEqual({ shown: true, reason: REASONS.FORCED });
    });

    it('under automation (navigator.webdriver) a plain address shows no card, and ?welcome=1 still forces it', () => {
        expect(welcomeDecision({ ...PLAIN, webdriver: true })).toEqual({ shown: false, reason: REASONS.AUTOMATION });
        expect(welcomeDecision({ ...PLAIN, webdriver: true, search: '?welcome=1' })).toEqual({ shown: true, reason: REASONS.FORCED });
    });

    it('?welcome=0 suppresses even a plain first visit', () => {
        expect(welcomeDecision({ ...PLAIN, search: '?welcome=0' }).shown).toBe(false);
    });
});

describe('the setting', () => {
    const spec = CORE_SETTINGS_SCHEMAS.generalSettings.properties.showWelcome;

    it('generalSettings.showWelcome is declared in the core settings schema, boolean, default true', () => {
        expect(SHOW_WELCOME_SETTING).toBe('generalSettings.showWelcome');
        expect(spec).toBeTruthy();
        expect(spec.type).toBe('boolean');
        expect(spec.default).toBe(true);
        expect(typeof spec.label).toBe('string');
        expect(typeof spec.description).toBe('string');
    });

    it('the schema default and the show condition\'s default are the same value', () => {
        expect(SHOW_WELCOME_DEFAULT).toBe(spec.default);
    });
});

describe('the module is registered', () => {
    it('modules.json declares it enabled, and it is in the load order', () => {
        const modules = JSON.parse(readFileSync(join(FRONTEND, 'module-configs/modules.json'), 'utf8'));
        expect(modules.moduleDefinitions.welcome).toEqual({ path: './modules/welcome/index.js', enabled: true });
        expect(modules.loadPriority).toContain('welcome');
    });

    it('the bundled boot imports it and maps it (no duplicate singletons on the deployed site)', () => {
        const src = readFileSync(join(FRONTEND, 'init-bundled.js'), 'utf8');
        expect(src).toContain("import * as welcomeModule from './modules/welcome/index.js';");
        expect(src).toMatch(/^\s*welcome: welcomeModule,$/m);
    });

    it('the module publishes nothing on the bus (its buttons call ensurePanel and public functions)', () => {
        for (const file of ['index.js', 'welcomeActions.js', 'welcomeOverlay.js', 'showCondition.js']) {
            const src = readFileSync(join(FRONTEND, 'modules/welcome', file), 'utf8');
            expect(src, file).not.toMatch(/\.publish\(/);
            expect(src, file).not.toMatch(/from ['"][^'"]*panelManager\.js['"]/);
        }
    });
});

describe('the six buttons', () => {
    function fakes({ refuse = new Set(), elements = {} } = {}) {
        const opened = [];
        const opener = {
            ensurePanel: vi.fn(async (type) => {
                opened.push(type);
                if (refuse.has(type)) throw Object.assign(new Error('refused'), { code: 'MODULE_DISABLED' });
                return { type };
            }),
        };
        const doc = { querySelector: vi.fn((sel) => elements[sel] ?? null) };
        const actions = createWelcomeActions({ getOpener: () => opener, doc, sleep: async () => {} });
        return { actions, opened, opener, doc };
    }

    it('the card lists exactly the six choices, Explore first and default', () => {
        expect(CHOICES.map((c) => c.id)).toEqual(['explore', 'preset', 'connect', 'procgen', 'tutorial', 'rulesFile']);
        expect(DEFAULT_CHOICE).toBe('explore');
        expect(CHOICES.every((c) => c.label && c.blurb)).toBe(true);
    });

    it.each([
        ['explore', PANELS.regions, 'regionsPanel'],
        ['preset', PANELS.presets, 'presetsPanel'],
        ['procgen', PANELS.procgen, 'procgenPipelinePanel'],
    ])('%s opens %s through ensurePanel', async (id, panel, literal) => {
        expect(panel).toBe(literal);
        const { actions, opened } = fakes();
        expect(await actions[id]()).toBe(true);
        expect(opened).toEqual([literal]);
    });

    it('connect opens the Console and focuses its server address box', async () => {
        const input = { focus: vi.fn(), select: vi.fn() };
        const { actions, opened } = fakes({ elements: { [CONNECT_INPUT_SELECTOR]: input } });
        expect(await actions.connect()).toBe(true);
        expect(opened).toEqual(['clientPanel']);
        expect(CONNECT_INPUT_SELECTOR).toBe('#server-address');
        expect(input.focus).toHaveBeenCalledTimes(1);
    });

    it('rulesFile opens Presets and clicks its own Load File input', async () => {
        const input = { click: vi.fn() };
        const { actions, opened } = fakes({ elements: { [RULES_FILE_INPUT_SELECTOR]: input } });
        expect(await actions.rulesFile()).toBe(true);
        expect(opened).toEqual(['presetsPanel']);
        expect(RULES_FILE_INPUT_SELECTOR).toBe('#json-file-input');
        expect(input.click).toHaveBeenCalledTimes(1);
    });

    /** A guided-tour card nested in two closed `<details>` sections (the Tutorial list's shape). */
    function tourCard() {
        const outer = { open: false, parentElement: null };
        const inner = { open: false, parentElement: { closest: () => outer } };
        const card = { closest: (sel) => (sel === 'details' ? inner : null), scrollIntoView: vi.fn() };
        return { card, inner, outer };
    }

    it('tutorial opens the Tutorial panel on its list and opens every section holding the guided tour', async () => {
        const { card, inner, outer } = tourCard();
        const { actions, opened } = fakes({ elements: { [FIRST_TUTORIAL_CARD_SELECTOR]: card } });
        expect(await actions.tutorial()).toBe(true);
        expect(opened).toEqual(['tutorialPanel']);
        expect(FIRST_TUTORIAL_ID).toBe('guided-tour');
        expect(FIRST_TUTORIAL_CARD_SELECTOR).toContain('[data-tutorial-id="guided-tour"]');
        expect([inner.open, outer.open]).toEqual([true, true]);
        expect(card.scrollIntoView).toHaveBeenCalled();
    });

    it('tutorial starts nothing: the module asks for no start function', () => {
        const src = readFileSync(join(FRONTEND, 'modules/welcome/welcomeActions.js'), 'utf8');
        expect(src).not.toMatch(/startTutorial|startRequest|\.start\(/);
    });

    it('tutorial with no guided-tour card in view (a tour already running) answers false after the wait', async () => {
        const { actions, opened } = fakes();
        expect(await actions.tutorial()).toBe(false);
        expect(opened).toEqual(['tutorialPanel']);
    });

    it('a click on the dimmed backdrop closes the card (the maintainer bac6b7b0)', () => {
        expect(BACKDROP_CLICK_CLOSES).toBe(true);
    });

    it('a refused open, or a missing element, answers false and never throws', async () => {
        const { actions } = fakes({ refuse: new Set(Object.values(PANELS)) });
        for (const c of CHOICES) {
            await expect(actions[c.id](), c.id).resolves.toBe(false);
        }
        const none = fakes(); // panels open, but neither element exists
        await expect(none.actions.connect()).resolves.toBe(false);
        await expect(none.actions.rulesFile()).resolves.toBe(false);
    });

    it('with no panel manager (a CLI, a unit test) every open answers false', async () => {
        const actions = createWelcomeActions({ getOpener: () => null, doc: { querySelector: () => null } });
        await expect(actions.explore()).resolves.toBe(false);
    });
});
