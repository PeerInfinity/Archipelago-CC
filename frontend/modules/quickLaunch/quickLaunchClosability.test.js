/**
 * S2 (⚖ the maintainer 2026-12-09): Quick Launch's three-state dot (Q1 "Three states",
 * uuid 4fd6bb0a), its missing close control (Q3, uuid de1838e2) and its greyed
 * Modules checkbox (Q4 "Lock it", uuid 1d16b061). The in-app rows
 * (quickLaunchTests.js) drive the live layout; these pin the pure parts.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOT_STATES, dotState } from './quickLaunchUI.js';
import { moduleInfo } from './index.js';
import {
    installClosabilityGuard, lockUnclosable, unclosableComponentTypes,
} from '../../app/layout/closability.js';

const source = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

describe('⚖ Q1: the dot has three states', () => {
    it('an enabled module with a tab is "open"', () => {
        expect(dotState(true, true)).toBe(DOT_STATES.open);
        expect(DOT_STATES.open).toEqual({ className: 'ql-open', title: 'open' });
    });
    it('an enabled module without a tab is "running (no tab)"', () => {
        expect(dotState(true, false)).toBe(DOT_STATES.running);
        expect(DOT_STATES.running).toEqual({ className: 'ql-running', title: 'running (no tab)' });
    });
    it('a switched-off module is "off", tab or not', () => {
        expect(dotState(false, false)).toBe(DOT_STATES.off);
        expect(dotState(false, true)).toBe(DOT_STATES.off);
        expect(DOT_STATES.off).toEqual({ className: 'ql-off', title: 'off' });
    });
    it('the panel redraws on a tab closing or opening, not only on a state change', () => {
        const ui = source('modules/quickLaunch/quickLaunchUI.js');
        const events = ui.match(/const REFRESH_EVENTS = \[([^\]]*)\]/)?.[1] ?? '';
        for (const e of ['module:stateChanged', 'ui:panelManuallyClosed', 'ui:panelReady']) {
            expect(events).toContain(`'${e}'`);
        }
    });
});

describe('⚖ Q3: Quick Launch cannot be closed', () => {
    const types = new Set(['quickLaunchPanel']);
    const layout = {
        settings: { showPopoutIcon: false },
        root: {
            type: 'row',
            content: [
                { type: 'stack', content: [
                    { type: 'component', componentType: 'quickLaunchPanel', title: 'Quick Launch' },
                    { type: 'component', componentType: 'eventsPanel', title: 'Events' },
                ] },
                { type: 'column', content: [{ type: 'stack', content: [
                    { type: 'component', componentType: 'modulesPanel', title: 'Modules' },
                ] }] },
            ],
        },
    };

    it('its module says closable: false, and only modules that say so are unclosable', () => {
        expect(moduleInfo.closable).toBe(false);
        const registry = new Map([
            ['quickLaunchPanel', { moduleInfo }],
            ['modulesPanel', { moduleInfo: { name: 'modules' } }],
            ['bare', {}],
        ]);
        expect([...unclosableComponentTypes(registry)]).toEqual(['quickLaunchPanel']);
    });

    it('lockUnclosable marks it at any depth, leaves the others, and copies', () => {
        const before = JSON.stringify(layout);
        const out = lockUnclosable(layout, types);
        expect(JSON.stringify(layout)).toBe(before);
        const [stack, column] = out.root.content;
        expect(stack.content[0].isClosable).toBe(false);
        expect(stack.content[1]).not.toHaveProperty('isClosable');
        expect(column.content[0].content[0]).not.toHaveProperty('isClosable');
        expect(out.settings).toEqual(layout.settings);
        // A bare item, and an array of them (GL's content-array form).
        expect(lockUnclosable({ type: 'component', componentType: 'quickLaunchPanel' }, types).isClosable).toBe(false);
        expect(lockUnclosable([stack], types)[0].content[0].isClosable).toBe(false);
    });

    it('the guard routes loadLayout and addItemAtLocation through it, once', () => {
        const seen = [];
        const gl = {
            loadLayout(config) { seen.push(['load', config]); },
            addItemAtLocation(config, where) { seen.push(['add', config, where]); },
        };
        installClosabilityGuard(gl, () => types);
        installClosabilityGuard(gl, () => types); // idempotent: not wrapped twice
        gl.loadLayout(layout);
        gl.addItemAtLocation({ type: 'component', componentType: 'quickLaunchPanel' }, ['sel']);
        gl.addItemAtLocation({ type: 'component', componentType: 'eventsPanel' });
        expect(seen[0][1].root.content[0].content[0].isClosable).toBe(false);
        expect(seen[1]).toEqual(['add', { type: 'component', componentType: 'quickLaunchPanel', isClosable: false }, ['sel']]);
        expect(seen[2][1]).not.toHaveProperty('isClosable');
    });

    it('the app installs the guard on its Golden Layout and locks a stack reopen', () => {
        expect(source('app/layout/desktopLayout.js'))
            .toMatch(/installClosabilityGuard\(goldenLayoutInstance,[\s\S]{0,80}unclosableComponentTypes\(centralRegistry\.getAllPanelComponents\(\)\)/);
        expect(source('app/core/panelManager.js'))
            .toMatch(/targetStack\.addItem\(lockUnclosable\(/);
    });
});

describe('⚖ Q4: its Modules checkbox is greyed while it is on', () => {
    it('quickLaunch is locked while enabled, by its own rule, not the core list', () => {
        const ui = source('modules/modules/modulesUI.js');
        const set = (name) => (ui.match(new RegExp(`export const ${name} = Object\\.freeze\\(new Set\\(\\[([^\\]]*)\\]\\)\\)`))?.[1] ?? '')
            .split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean).sort();
        // ⚖ 512327e7: a mode may leave Quick Launch off, so it must NOT be core (always greyed).
        // ⚖ the maintainer 2026-12-14 (9ad7ee2c): the shared Procgen Labs module is always on too.
        expect(set('CORE_MODULES')).toEqual(['modules', 'procgenLab', 'stateManager']);
        expect(set('LOCKED_WHILE_ENABLED')).toEqual(['quickLaunch']);
        expect(ui).toMatch(/CORE_MODULES\.has\(moduleId\) \|\| \(LOCKED_WHILE_ENABLED\.has\(moduleId\) && enabled\)/);
        expect(ui).toMatch(/enableCheckbox\.disabled = enableBoxLocked\(moduleId, isEnabled\);/);
        // …and a state change re-greys it, not only the first draw.
        expect(ui).toMatch(/checkbox\.checked = isChecked;\s*\n(?:\s*\/\/.*\n)*\s*checkbox\.disabled = enableBoxLocked\(moduleId, isChecked\);/);
    });
});

describe('⚖ 512327e7: a mode may leave Quick Launch out at launch', () => {
    it('test-spoilers leaves it off, and nothing in the boot path forces it on', () => {
        const cfg = JSON.parse(source('module-configs/modules-test-spoilers.json'));
        const find = (o) => (o && typeof o === 'object')
            ? (o.quickLaunch ?? Object.values(o).map(find).find((v) => v !== undefined)) : undefined;
        expect(find(cfg)?.enabled).toBe(false);
        for (const f of ['app/initialization/index.js', 'app/initialization/moduleInitializer.js',
            'app/layout/desktopLayout.js', 'app/layout/closability.js']) {
            expect(source(f)).not.toMatch(/enableModule\(\s*['"]quickLaunch['"]/);
        }
    });
});

describe('⚖ fbd8c274: modes that had Modules but not Quick Launch now open Quick Launch in its place', () => {
    const presets = JSON.parse(source('layout-configs/layout_presets.json'));
    const types = (o) => (Array.isArray(o) ? o.flatMap(types)
        : (o && typeof o === 'object')
            ? [...(o.type === 'component' ? [o.componentType] : []), ...Object.values(o).flatMap(types)] : []);
    const SWAPPED = ['metamath', 'depgraph', 'textadventure', 'vibecoding', 'apcalc'];
    it.each(SWAPPED)('%s has a Quick Launch tab, no Modules tab, and its Quick Launch is unclosable', (name) => {
        const t = types(presets[name]);
        expect(t.filter((x) => x === 'quickLaunchPanel')).toHaveLength(1);
        expect(t).not.toContain('modulesPanel');
        expect(types(lockUnclosable(presets[name], new Set(['quickLaunchPanel'])))).toEqual(t);
        const locked = JSON.stringify(lockUnclosable(presets[name], new Set(['quickLaunchPanel'])));
        expect(locked).toMatch(/"componentType":"quickLaunchPanel","title":"Quick Launch","isClosable":false/);
    });
    /** The front tab of the left column, by preset: the tab that was in front before Quick Launch joined that column. */
    const LEFT_FRONT = {
        default: 'quickLaunchPanel', 'default+loops': 'quickLaunchPanel', 'default+flash': 'quickLaunchPanel', full: 'quickLaunchPanel',
        metamath: 'proofQueuePanel', depgraph: 'proofQueuePanel', compact: 'clientPanel', textadventure: 'inventoryPanel',
        mystery: 'inventoryPanel', vibecoding: 'regionGraphPanel', apcalc: 'regionGraphPanel',
    };
    it('⚖ the maintainer 2026-12-24 (4f1617a6, f8b7a02b): every preset has Quick Launch in the left column, second where it is not first', () => {
        expect(Object.keys(presets).sort()).toEqual(Object.keys(LEFT_FRONT).sort());
        for (const [name, front] of Object.entries(LEFT_FRONT)) {
            const [left, ...others] = presets[name].root.content;
            expect([name, left.activeItemIndex ?? 0, left.content[0].componentType]).toEqual([name, 0, front]);
            expect([name, types(left).indexOf('quickLaunchPanel')]).toEqual([name, front === 'quickLaunchPanel' ? 0 : 1]);
            expect([name, types(others).includes('quickLaunchPanel')]).toEqual([name, false]);
        }
    });
    it('every mode but test-spoilers has the module on, so the layout filter keeps the tab', () => {
        const modes = JSON.parse(source('modes.json'));
        const off = Object.entries(modes)
            .filter(([, m]) => m.moduleConfig?.path
                && !JSON.parse(source(m.moduleConfig.path.replace(/^\.\//, ''))).moduleDefinitions.quickLaunch?.enabled)
            .map(([name]) => name);
        expect(off).toEqual(['test-spoilers']);
    });
    it('no preset opens Modules without Quick Launch', () => {
        for (const [name, cfg] of Object.entries(presets)) {
            const t = types(cfg);
            if (t.includes('modulesPanel')) expect([name, t.includes('quickLaunchPanel')]).toEqual([name, true]);
        }
    });
});
