/**
 * Frontend first load S4 (⚖ the maintainer 2026-12-08, liaison-12 uuid d25ebfe1, "All in order, tests full"): the `default`
 * layout preset opens 11 panels; test modes keep the full layout (`full` = the old `default` list, unchanged).
 *
 * Pinned here: the two presets' contents, that every listed panel type is a real one and survives the boot's layout
 * filter, and the preset each boot resolves (every `test*` mode in modes.json → `full`).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepMerge } from '../../utils/settingsMerger.js';
import { filterLayoutContent } from './layoutFilter.js';
import {
    DEFAULT_LAYOUT_PRESET, FULL_LAYOUT_PRESET, LAYOUT_PRESET_PARAM, LAYOUT_PRESET_REASONS,
    MODE_PRESET_PREFIX, isSmallPreset, isTestMode, resolveLayoutPresetId,
} from './layoutPresetChoice.js';

const FRONTEND = fileURLToPath(new URL('../..', import.meta.url));
const json = (rel) => JSON.parse(readFileSync(join(FRONTEND, rel), 'utf8'));
const presets = json('layout-configs/layout_presets.json');
const modes = json('modes.json');
const modules = json('module-configs/modules.json');
const modulesFlash = json('module-configs/modules-flash.json');

/** [stack width, stack id, [componentType, title]…] per stack of a preset. */
const stacks = (preset) => preset.root.content.map((s) => [s.width, s.id, s.content.map((c) => [c.componentType, c.title])]);
const types = (preset) => preset.root.content.flatMap((s) => s.content.map((c) => c.componentType));

// The ruling's list names 10 panels (the design check's 11th, Dungeons "only if the game has dungeons", is a later
// slice). ⛓ frontend-mobile-layout-panel (⚖ the maintainer 3822ab60: "the last panel in the first column, in the default
// layout"): Mobile Layout makes 11. It is not in `full` (the pre-S4 list, unchanged).
const DEFAULT_TAB_COUNT = 11;
const NOT_IN_FULL = ['mobileLayoutPanel'];
// The ruling's panels, in its own order (Left: QL, Inventory, Tutorial, then Mobile Layout; Middle: Console, Region
// Graph, Presets, Options; Right: Regions, Locations, Exits). The first tab of each column is the one visible today.
const DEFAULT_PANELS = [
    [20, 'left-stack', [['quickLaunchPanel', 'Quick Launch'], ['inventoryPanel', 'Inventory'], ['tutorialPanel', 'Tutorial'],
        ['mobileLayoutPanel', 'Mobile Layout']]],
    [35, 'middle-stack', [['clientPanel', 'Console'], ['regionGraphPanel', 'Region Graph'], ['presetsPanel', 'Presets'],
        ['optionsPanel', 'Options']]],
    [45, 'right-stack', [['regionsPanel', 'Regions'], ['locationsPanel', 'Locations'], ['exitsPanel', 'Exits']]],
];

// `full` = the `default` preset as it was before S4 (origin/main 1799c45828), every tab in order.
const FULL_BEFORE_S4 = [
    [20, 'left-stack', [['quickLaunchPanel', 'Quick Launch'], ['tutorialPanel', 'Tutorial'], ['inventoryPanel', 'Inventory'],
        ['jsonPanel', 'JSON'], ['storagePanel', 'Storage'], ['modulesPanel', 'Modules'], ['loopStatsPanel', 'Loop Stats'],
        ['spoilerChecklistPanel', 'Spoiler Checklist'], ['testsPanel', 'Tests'], ['eventsPanel', 'Events']]],
    [35, 'middle-stack', [['clientPanel', 'Console'], ['regionGraphPanel', 'Region Graph'], ['playbackBotPanel', 'Playback Bot'],
        ['presetsPanel', 'Presets'], ['editorPanel', 'Editor'], ['editorCodeMirror6Panel', 'Editor'], ['optionsPanel', 'Options'],
        ['pathAnalyzerPanel', 'Path Analyzer'], ['spoilerTestPanel', 'Spoiler Test'], ['gameStatePanel', 'Game State'],
        ['iframeManagerPanel', 'Iframe Manager'], ['jtaGameDataPanel', 'JtA Game Data'], ['jtaActionQueue', 'JtA Action Queue'],
        ['jtaCostDebuggerPanel', 'JtA Cost Debugger'], ['windowManagerPanel', 'Window Manager'],
        ['ruleConverterPanel', 'Rule Converter']]],
    [45, 'right-stack', [['regionsPanel', 'Regions'], ['locationsPanel', 'Locations'], ['exitsPanel', 'Exits'],
        ['loopsCostDebuggerPanel', 'Cost Debugger'], ['loopsPanel', 'Loops'], ['menuPanel', 'Menu'], ['helpersPanel', 'Helpers'],
        ['dungeonsPanel', 'Dungeons'], ['iframePanel', 'Iframe Panel'], ['windowPanel', 'Window Panel'],
        ['proofGraphPanel', 'Proof Graph'], ['proofQueuePanel', 'Proof Queue'], ['flashPanel', 'Flash Panel'],
        ['tileMapAnalyzer', 'Tile Map Analyzer'], ['regionMarkingTool', 'Region Marking Tool'],
        ['apworldEditorPanel', 'APWorld Editor'], ['mazeRoomPanel', 'Maze Room'], ['mazeProcgenLabPanel', 'Maze Procgen Lab'],
        ['seedlingProcgenLabPanel', 'Seedling Procgen Lab'], ['substrateRegistryPanel', 'Substrate Registry'],
        ['textAdventureSubstrateWrapperPanel', 'Text Adventure Substrate'], ['jtaSubstrateWrapperPanel', 'JtA Substrate'],
        ['omsiSubstrateWrapperPanel', 'Idle Loops Substrate'], ['flashSubstratePanel', 'Flash Substrate'],
        ['bounceDemoPanel', 'Bounce Demo'], ['cloudberryDemoPanel', 'Cloudberry Kingdom'], ['noiz2saSubstratePanel', 'Noiz2sa'],
        ['procgenPipelinePanel', 'Procgen Pipeline'], ['bounceRegionEditorPanel', 'Bounce Region Editor']]],
];

// The module that owns each default panel (the boot maps componentType → moduleId through the registry).
const OWNER_OF_DEFAULT = {
    quickLaunchPanel: 'quickLaunch', inventoryPanel: 'inventory', tutorialPanel: 'tutorials', mobileLayoutPanel: 'mobileLayout',
    clientPanel: 'client', regionGraphPanel: 'regionGraph', presetsPanel: 'presets', optionsPanel: 'optionsPanel',
    regionsPanel: 'regions', locationsPanel: 'locations', exitsPanel: 'exits',
};

/** Every non-test .js file under a directory (one level of subdirectories is enough for the module folders). */
function jsSources(dir, depth = 2) {
    const out = [];
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        const st = statSync(p);
        if (st.isDirectory()) {
            if (depth > 0 && name !== 'node_modules') out.push(...jsSources(p, depth - 1));
        } else if (name.endsWith('.js') && !name.endsWith('.test.js')) {
            out.push(p);
        }
    }
    return out;
}
const moduleDir = (moduleId) => join(FRONTEND, modules.moduleDefinitions[moduleId].path.replace(/^\.\//, '').replace(/\/index\.js$/, ''));
const mentions = (files, type) => files.some((f) => {
    const src = readFileSync(f, 'utf8');
    return src.includes(`'${type}'`) || src.includes(`"${type}"`);
});

describe('S4 layout presets', () => {
    it('`default` is the ruling\'s 11 panels, in three columns, first tabs Quick Launch / Console / Regions', () => {
        expect(stacks(presets[DEFAULT_LAYOUT_PRESET])).toEqual(DEFAULT_PANELS);
        expect(types(presets[DEFAULT_LAYOUT_PRESET])).toHaveLength(DEFAULT_TAB_COUNT);
        expect(presets[DEFAULT_LAYOUT_PRESET].root.content.map((s) => s.content[0].componentType))
            .toEqual(['quickLaunchPanel', 'clientPanel', 'regionsPanel']);
        // No stack picks a different visible tab.
        for (const s of presets[DEFAULT_LAYOUT_PRESET].root.content) expect(s.activeItemIndex ?? 0).toBe(0);
    });

    it('`full` is the pre-S4 `default` list exactly (55 components, widths and stack ids)', () => {
        expect(stacks(presets[FULL_LAYOUT_PRESET])).toEqual(FULL_BEFORE_S4);
        expect(types(presets[FULL_LAYOUT_PRESET])).toHaveLength(55);
        expect(presets[FULL_LAYOUT_PRESET].settings).toEqual(presets[DEFAULT_LAYOUT_PRESET].settings);
        expect(presets[FULL_LAYOUT_PRESET].root.type).toBe('row');
    });

    it('`default` is a subset of `full`, in the same columns (but Mobile Layout, which `full` does not list)', () => {
        const full = presets[FULL_LAYOUT_PRESET].root.content;
        presets[DEFAULT_LAYOUT_PRESET].root.content.forEach((s, i) => {
            const fullTypes = full[i].content.map((c) => c.componentType);
            for (const c of s.content) {
                if (NOT_IN_FULL.includes(c.componentType)) expect(fullTypes).not.toContain(c.componentType);
                else expect(fullTypes).toContain(c.componentType);
            }
        });
        expect(types(presets[DEFAULT_LAYOUT_PRESET])).toEqual(expect.arrayContaining(NOT_IN_FULL));
    });

    it('every panel type in either preset is one a module in the frontend registers', () => {
        const all = jsSources(join(FRONTEND, 'modules'));
        const small = Object.keys(presets).filter(isSmallPreset);
        const missing = [...new Set([...small.flatMap((id) => types(presets[id])), ...types(presets.full)])].filter((t) => !mentions(all, t));
        expect(missing).toEqual([]);
    });

    it('each default panel belongs to a module enabled in modules.json, and the boot\'s layout filter keeps all of them', () => {
        for (const [type, moduleId] of Object.entries(OWNER_OF_DEFAULT)) {
            expect([type, modules.moduleDefinitions[moduleId]?.enabled]).toEqual([type, true]);
            expect([type, mentions(jsSources(moduleDir(moduleId)), type)]).toEqual([type, true]);
        }
        const preset = structuredClone(presets[DEFAULT_LAYOUT_PRESET]);
        const quiet = { info() {}, debug() {}, warn() {}, error() {} };
        const kept = filterLayoutContent(preset.root.content, (id) => modules.moduleDefinitions[id]?.enabled !== false,
            (type) => OWNER_OF_DEFAULT[type] ?? null, quiet);
        expect(kept.flatMap((s) => s.content.map((c) => c.componentType))).toEqual(types(presets[DEFAULT_LAYOUT_PRESET]));
        expect(kept.flatMap((s) => s.content)).toHaveLength(DEFAULT_TAB_COUNT);
    });
});

/** The activeLayout a mode's boot reads from files: its userSettings path(s) merged, else the default mode's. */
function fileSettingFor(modeName) {
    const entry = modes[modeName]?.userSettings ?? modes.default.userSettings;
    const paths = entry.paths ?? (entry.path ? [entry.path] : []);
    const merged = paths.reduce((acc, p) => deepMerge(acc, json(p.replace(/^\.\//, ''))), {});
    return merged.activeLayout;
}

describe('S4 the preset each boot resolves', () => {
    const TEST_MODES = Object.keys(modes).filter(isTestMode);

    it('modes.json has test modes, and every one starts with "test"', () => {
        expect(TEST_MODES.length).toBeGreaterThanOrEqual(10);
        expect(TEST_MODES).toContain('test');
        expect(TEST_MODES).toContain('test-substrates');
        expect(TEST_MODES).toContain('test-regression');
        expect(TEST_MODES).toContain('test-spoilers');
    });

    it.each(TEST_MODES)('test mode %s resolves to `full`', (mode) => {
        const settingId = fileSettingFor(mode);
        expect(resolveLayoutPresetId({ settingId, activeMode: mode, search: `?mode=${mode}`, presets }))
            .toEqual({ id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.TEST_MODE });
    });

    it('the plain address (mode default, settings.json) resolves to the small `default`', () => {
        expect(fileSettingFor('default')).toBe(DEFAULT_LAYOUT_PRESET);
        expect(resolveLayoutPresetId({ settingId: fileSettingFor('default'), activeMode: 'default', search: '', presets }))
            .toEqual({ id: DEFAULT_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.SETTING });
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'default', search: '?mode=reset', presets }).id)
            .toBe(DEFAULT_LAYOUT_PRESET);
    });

    it('an explicit non-default activeLayout is never replaced, test mode or not', () => {
        for (const settingId of ['metamath', 'depgraph', 'compact', 'textadventure', 'vibecoding', 'apcalc', 'custom']) {
            expect(resolveLayoutPresetId({ settingId, activeMode: 'test', presets: null }).id).toBe(settingId);
            expect(resolveLayoutPresetId({ settingId, activeMode: 'default', presets: null }).id).toBe(settingId);
        }
        expect(fileSettingFor('metamath')).toBe('metamath');
    });

    it(`?${LAYOUT_PRESET_PARAM}=<id> forces that preset, in a test mode too; an unknown id is ignored`, () => {
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'test-substrates', search: `?mode=test-substrates&${LAYOUT_PRESET_PARAM}=default`, presets }))
            .toEqual({ id: DEFAULT_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.PARAM });
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'default', search: `?${LAYOUT_PRESET_PARAM}=full`, presets }).id)
            .toBe(FULL_LAYOUT_PRESET);
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'default', search: `?${LAYOUT_PRESET_PARAM}=nope`, presets }))
            .toEqual({ id: DEFAULT_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.SETTING });
    });

    it('⚖ the mobile layout resolves exactly as the desktop (frontend-mobile-basics: the small set + mode extras; tests and automation keep `full`)', () => {
        expect(LAYOUT_PRESET_REASONS.MOBILE).toBeUndefined();
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'default', mobile: true, presets }))
            .toEqual({ id: DEFAULT_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.SETTING });
        expect(resolveLayoutPresetId({ settingId: 'metamath', activeMode: 'default', mobile: true, presets: null }).id).toBe('metamath');
        expect(resolveLayoutPresetId({ settingId: 'default', mobile: true, search: `?${LAYOUT_PRESET_PARAM}=default`, presets }).id)
            .toBe(DEFAULT_LAYOUT_PRESET);
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'test', mobile: true, presets }))
            .toEqual({ id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.TEST_MODE });
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'default', webdriver: true, mobile: true, presets }))
            .toEqual({ id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.AUTOMATION });
        // Every input: the mobile flag never changes the answer.
        for (const mode of ['default', 'test', 'test-substrates', ...Object.keys(MODE_EXTRAS)]) {
            for (const webdriver of [false, true]) {
                for (const settingId of ['default', 'full', 'metamath']) {
                    const input = { settingId, activeMode: mode, webdriver, presets };
                    expect(resolveLayoutPresetId({ ...input, mobile: true })).toEqual(resolveLayoutPresetId({ ...input, mobile: false }));
                }
            }
        }
    });

    it('⚖ automation (navigator.webdriver) keeps `full` on the plain address; ?layoutPreset=default still shows the small set', () => {
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'default', webdriver: true, presets }))
            .toEqual({ id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.AUTOMATION });
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'default', webdriver: true, search: '?game=seedling_atlas&seed=1', presets }).id)
            .toBe(FULL_LAYOUT_PRESET);
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'default', webdriver: true, search: `?${LAYOUT_PRESET_PARAM}=default`, presets }))
            .toEqual({ id: DEFAULT_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.PARAM });
        expect(resolveLayoutPresetId({ settingId: 'compact', activeMode: 'default', webdriver: true, presets }).id).toBe('compact');
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'default', webdriver: false, presets }).id).toBe(DEFAULT_LAYOUT_PRESET);
        const src = readFileSync(join(FRONTEND, 'app/initialization/layoutManager.js'), 'utf8');
        expect(src).toContain("navigator.webdriver === true");
    });

    it('presets with no `full` (a stored single layout) keep the setting', () => {
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'test', presets: { default: {} } }).id)
            .toBe(DEFAULT_LAYOUT_PRESET);
    });

    it('the boot resolves the preset once, through the resolver, for desktop and mobile alike', () => {
        const src = readFileSync(join(FRONTEND, 'app/initialization/layoutManager.js'), 'utf8');
        expect(src).toContain('resolveLayoutPresetId(');
        expect(src).not.toMatch(/getSetting\('activeLayout'[^)]*\);\s*\n\s*logger\.info\('init', `Mobile/);
        expect(readFileSync(join(FRONTEND, 'app/initialization/index.js'), 'utf8')).toContain('activeMode: validatedMode,');
        expect(readFileSync(join(FRONTEND, 'app/layout/desktopLayout.js'), 'utf8')).toContain('activeLayoutId ?? await settingsManager.getSetting(');
    });
});

// ⚖ the maintainer 2026-12-10 (relayed by js-38): "Check each individually. Give them the 11 plus whatever else they need".
// Measured per mode (the land ask carries the table): loops needs Loops (loop mode is entered only from the Loops
// panel's UI, loopUI.js; ?mode=loops on the plain set never entered it), Menu (the start region's substrate) and Loop
// Stats; flash needs Flash Panel, Tile Map Analyzer and Region Marking Tool (the last two are enabled only there);
// discovery-entrance, discovery-fog and check-all-from-graph need nothing beyond the set.
const MODE_EXTRAS = {
    loops: [[['loopStatsPanel', 'Loop Stats']], [], [['loopsPanel', 'Loops'], ['menuPanel', 'Menu']]],
    flash: [[], [], [['flashPanel', 'Flash Panel'], ['tileMapAnalyzer', 'Tile Map Analyzer'],
        ['regionMarkingTool', 'Region Marking Tool']]],
};
const PLAIN_SET_MODES = ['discovery-entrance', 'discovery-fog', 'check-all-from-graph'];
const OWNER_OF_EXTRA = { loopStatsPanel: 'loopStats', loopsPanel: 'loops', menuPanel: 'menuPanel', flashPanel: 'flashPanel',
    tileMapAnalyzer: 'tileMapAnalyzer', regionMarkingTool: 'regionMarkingTool' };

describe('S4 the named modes: the small set plus what each mode needs', () => {
    it('the only `default+<mode>` presets are loops and flash, and each names a mode in modes.json', () => {
        const ids = Object.keys(presets).filter((id) => id.startsWith(MODE_PRESET_PREFIX));
        expect(ids.sort()).toEqual(['default+flash', 'default+loops']);
        for (const id of ids) expect(modes).toHaveProperty(id.slice(MODE_PRESET_PREFIX.length));
    });

    // ⚖ the maintainer 2026-12-24 (5c7d3f79): in Flash, Tutorial is the next tab after Quick Launch.
    const tutorialSecond = ([w, id, items], i) => [w, id, i === 0
        ? [items[0], ...items.filter(([t]) => t === 'tutorialPanel'), ...items.slice(1).filter(([t]) => t !== 'tutorialPanel')] : items];
    it.each(Object.keys(MODE_EXTRAS))('default+%s = the small set with the mode\'s extras at each column\'s end', (mode) => {
        const base = mode === 'flash' ? DEFAULT_PANELS.map(tutorialSecond) : DEFAULT_PANELS;
        const expected = base.map(([w, id, items], i) => [w, id, [...items, ...MODE_EXTRAS[mode][i]]]);
        expect(stacks(presets[`${MODE_PRESET_PREFIX}${mode}`])).toEqual(expected);
        expect(presets[`${MODE_PRESET_PREFIX}${mode}`].settings).toEqual(presets.default.settings);
        for (const s of presets[`${MODE_PRESET_PREFIX}${mode}`].root.content) expect(s.activeItemIndex ?? 0).toBe(0);
    });

    it('the boot filter keeps each mode\'s extras under that mode\'s module config', () => {
        const quiet = { info() {}, debug() {}, warn() {}, error() {} };
        const keptUnder = (id, defs) => filterLayoutContent(structuredClone(presets[id]).root.content,
            (m) => defs[m]?.enabled === true, (type) => OWNER_OF_DEFAULT[type] ?? OWNER_OF_EXTRA[type] ?? null, quiet)
            .flatMap((s) => s.content.map((c) => c.componentType));
        expect(keptUnder('default+loops', modules.moduleDefinitions)).toEqual(expect.arrayContaining(['loopsPanel', 'menuPanel', 'loopStatsPanel']));
        expect(keptUnder('default+flash', modulesFlash.moduleDefinitions))
            .toEqual(expect.arrayContaining(['flashPanel', 'tileMapAnalyzer', 'regionMarkingTool']));
    });

    it.each(Object.keys(MODE_EXTRAS))('?mode=%s on the plain address resolves to its own preset (a stored "default" too)', (mode) => {
        expect(fileSettingFor(mode)).toBe(DEFAULT_LAYOUT_PRESET);
        expect(resolveLayoutPresetId({ settingId: fileSettingFor(mode), activeMode: mode, search: `?mode=${mode}`, presets }))
            .toEqual({ id: `${MODE_PRESET_PREFIX}${mode}`, reason: LAYOUT_PRESET_REASONS.MODE });
    });

    it.each(PLAIN_SET_MODES)('?mode=%s resolves to the plain small set', (mode) => {
        expect(resolveLayoutPresetId({ settingId: fileSettingFor(mode), activeMode: mode, search: `?mode=${mode}`, presets }))
            .toEqual({ id: DEFAULT_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.SETTING });
    });

    it('a mode preset is a small set: automation and a test mode replace it with `full`; mobile keeps it', () => {
        for (const mode of Object.keys(MODE_EXTRAS)) {
            expect(resolveLayoutPresetId({ settingId: 'default', activeMode: mode, webdriver: true, presets }).id).toBe(FULL_LAYOUT_PRESET);
            expect(resolveLayoutPresetId({ settingId: 'default', activeMode: mode, mobile: true, presets }))
                .toEqual({ id: `${MODE_PRESET_PREFIX}${mode}`, reason: LAYOUT_PRESET_REASONS.MODE });
            const id = `${MODE_PRESET_PREFIX}${mode}`;
            expect(isSmallPreset(id)).toBe(true);
            expect(resolveLayoutPresetId({ settingId: id, activeMode: mode, webdriver: true, presets }))
                .toEqual({ id: FULL_LAYOUT_PRESET, reason: LAYOUT_PRESET_REASONS.AUTOMATION });
            expect(resolveLayoutPresetId({ settingId: id, activeMode: 'test', presets }).id).toBe(FULL_LAYOUT_PRESET);
            expect(resolveLayoutPresetId({ settingId: id, activeMode: mode, mobile: true, presets }).id).toBe(id);
        }
        expect(isSmallPreset('full')).toBe(false);
        expect(isSmallPreset('metamath')).toBe(false);
    });

    it('?layoutPreset=default+loops forces it under automation (what the in-app/box checks use)', () => {
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'loops', webdriver: true,
            search: `?mode=loops&${LAYOUT_PRESET_PARAM}=${encodeURIComponent('default+loops')}`, presets }))
            .toEqual({ id: 'default+loops', reason: LAYOUT_PRESET_REASONS.PARAM });
        expect(resolveLayoutPresetId({ settingId: 'default', activeMode: 'loops', webdriver: true,
            search: `?mode=loops&${LAYOUT_PRESET_PARAM}=default+loops`, presets }).id).toBe('default+loops');
    });
});
