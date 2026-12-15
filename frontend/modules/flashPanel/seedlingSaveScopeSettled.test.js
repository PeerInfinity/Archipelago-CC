/**
 * ⛓ SAVE SCOPE SETTLED (slice `seedling-clear-save-settle`) — the Flash panel's root says when the save buttons'
 * `data-applies` is final (`data-save-scope`). On a wasm build the Clear button applies only on a build that declares
 * `sosave`, which is known only once `builds.json` is read; until then the flag says `pending`, so a tutorial step that
 * presses "whichever clear applies" waits instead of finding nothing (the clear-save race: a faster rules load reached
 * the step before the manifest render, and the button appeared mid-step). A bare panel: the prototype's own methods.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FlashPanelUI } from './flashPanelUI.js';

const MANIFEST = {
    builds: [
        { name: 'seedling_bot_ap_p4g', capabilities: ['apitem', 'arm', 'hold', 'tag', 'freeze', 'sincebegin', 'bossreport'] },
        { name: 'seedling_bot_ap_p4h', capabilities: ['apitem', 'arm', 'hold', 'tag', 'freeze', 'sincebegin', 'bossreport', 'sosave'] },
    ],
};

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

function barePanel({ build = 'seedling_bot_ap_p4h', runtime = 'wasm' } = {}) {
    const manifest = deferred();
    const fetches = [];
    const row = () => ({ style: {} });
    const panel = Object.create(FlashPanelUI.prototype);
    Object.assign(panel, {
        rootElement: { dataset: {} },
        componentState: build ? { wasmPath: `${build}/game.html` } : {},
        configPath: './modules/flashPanel/seedling.json',
        isInitialized: false,
        _settingsControls: [{ prop: 'runtime', when: 'always', row: row(), input: { value: runtime, options: [] } }],
        _jsSaveClearRow: row(), _jsSaveClearButton: { dataset: {} },
        _ruffleSaveClearRow: row(), _ruffleSaveClearButton: { dataset: {} },
        _loadConfig: (path) => { fetches.push(path); return manifest.promise; },
    });
    return { panel, manifest, fetches, scope: () => panel.rootElement.dataset.saveScope,
        applies: () => panel._jsSaveClearButton.dataset.applies };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('⛓ SAVE SCOPE SETTLED — data-save-scope on the Flash panel root', () => {
    it('a `sosave` build: PENDING until the manifest is read (the button does not apply yet), then SETTLED with it applying', async () => {
        const { panel, manifest, fetches, scope, applies } = barePanel();
        panel._renderGameScope();
        expect(fetches).toEqual(['./modules/flashPanel/wasm/builds.json']);
        expect(scope()).toBe('pending');
        expect(applies()).toBe('false');
        panel._renderGameScope();                       // another render while the read is in flight: still pending
        expect(scope()).toBe('pending');
        expect(fetches.length).toBe(1);
        manifest.resolve(MANIFEST);
        await settle();
        expect(scope()).toBe('settled');
        expect(applies()).toBe('true');
    });

    it('a build without `sosave`: SETTLED once the read says so, and the button never applies', async () => {
        const { panel, manifest, scope, applies } = barePanel({ build: 'seedling_bot_ap_p4g' });
        panel._renderGameScope();
        expect(scope()).toBe('pending');
        manifest.resolve(MANIFEST);
        await settle();
        expect(scope()).toBe('settled');
        expect(applies()).toBe('false');
    });

    it('a manifest that cannot be read: SETTLED (no wasm save is offered, and that answer is final)', async () => {
        const { panel, manifest, scope, applies } = barePanel();
        panel._renderGameScope();
        expect(scope()).toBe('pending');
        manifest.reject(new Error('404'));
        await settle();
        expect(scope()).toBe('settled');
        expect(applies()).toBe('false');
    });

    it('no wasm save can apply: SETTLED at once, with no manifest read (the JS or Flash runtime, or no build known)', () => {
        for (const [opts, applies] of [[{ runtime: 'js' }, 'true'], [{ runtime: 'flash' }, 'false'], [{ build: null }, 'false']]) {
            const t = barePanel(opts);
            t.panel._renderGameScope();
            expect(t.scope(), JSON.stringify(opts)).toBe('settled');
            expect(t.applies(), JSON.stringify(opts)).toBe(applies);
            expect(t.fetches, JSON.stringify(opts)).toEqual([]);
        }
    });

    it('a rules load renders the scope first (so the flag answers for the loaded rules and the read starts early)', () => {
        const ui = readFileSync(new URL('./flashPanelUI.js', import.meta.url), 'utf8');
        expect(ui).toMatch(/_onRulesLoaded\(\) \{\s*(\/\/[^\n]*\n\s*)*this\._renderGameScope\?\.\(\);/);
    });

    it('the tutorial\'s clear-save steps: the step BEFORE the clicks waits for data-save-scope="settled"', () => {
        const src = readFileSync(new URL('../tutorials/content/steps/procgen.js', import.meta.url), 'utf8');
        const at = src.indexOf('id: `${id}-panel`');
        const panelStep = src.slice(at, src.indexOf('doneTimeoutMs:', at));
        expect(at).toBeGreaterThan(0);
        expect(panelStep).toMatch(/root\(ctx\)\.saveScope === 'settled'/);
    });
});
