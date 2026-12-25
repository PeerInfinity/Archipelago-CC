import { describe, it, expect } from 'vitest';
import { shouldAutoEnterLoopMode, LOOP_MODE_URL_MODE } from './loopModeEntry.js';

describe('shouldAutoEnterLoopMode', () => {
    it('enters on ?mode=loops, whatever else the address holds', () => {
        expect(LOOP_MODE_URL_MODE).toBe('loops');
        expect(shouldAutoEnterLoopMode({ search: '?mode=loops' })).toBe(true);
        expect(shouldAutoEnterLoopMode({ search: '?layoutPreset=default&mode=loops' })).toBe(true);
    });

    it('enters on the loopModeEnabled setting', () => {
        expect(shouldAutoEnterLoopMode({ search: '', loopModeEnabled: true })).toBe(true);
    });

    it('does not enter otherwise', () => {
        expect(shouldAutoEnterLoopMode()).toBe(false);
        expect(shouldAutoEnterLoopMode({ search: '?mode=default' })).toBe(false);
        expect(shouldAutoEnterLoopMode({ search: '?mode=loopsx' })).toBe(false);
        expect(shouldAutoEnterLoopMode({ search: '?mode=test-loops-only' })).toBe(false);
        expect(shouldAutoEnterLoopMode({ search: '?mode=loops', loopModeEnabled: 'yes' })).toBe(true);
        expect(shouldAutoEnterLoopMode({ search: '', loopModeEnabled: 'yes' })).toBe(false);
    });
});

describe('openLoopsPanelForLoopMode', async () => {
    const { openLoopsPanelForLoopMode, LOOPS_PANEL } = await import('./loopModeEntry.js');
    const opener = (open) => {
        const o = { open, calls: [], hasPanel: (id) => { expect(id).toBe(LOOPS_PANEL); return o.open; },
            ensurePanel: async (id, opts) => { o.calls.push([id, opts]); o.open = true; } };
        return o;
    };

    it('opens the Loops tab, without focus, when ?mode=loops has none', async () => {
        const o = opener(false);
        expect(await openLoopsPanelForLoopMode({ search: '?layoutPreset=default&mode=loops', opener: o })).toBe('opened');
        expect(o.calls).toEqual([[LOOPS_PANEL, { focus: false }]]);
    });

    it('leaves a layout that has the tab, an address that does not ask, and no layout alone', async () => {
        const has = opener(true);
        expect(await openLoopsPanelForLoopMode({ search: '?mode=loops', opener: has })).toBe('has-tab');
        const not = opener(false);
        expect(await openLoopsPanelForLoopMode({ search: '', opener: not })).toBe('not-asked');
        expect(await openLoopsPanelForLoopMode({ search: '?mode=loops', opener: null })).toBe('no-layout');
        expect(has.calls).toEqual([]);
        expect(not.calls).toEqual([]);
    });
});

describe('startLoopModeForWorld', async () => {
    const { startLoopModeForWorld } = await import('./loopModeEntry.js');

    it('a world that is replaced before the boot is over opens no tab', async () => {
        let bootIsOver;
        const opened = [];
        const world = { current: true };
        const outcome = startLoopModeForWorld({
            request() {}, isLoopModeOn: () => false, isCurrent: () => world.current,
            whenPanelsCanOpen: (fn) => { bootIsOver = fn; },
            getOpener: () => ({ hasPanel: () => false, ensurePanel: async (id) => { opened.push(id); } }),
        });
        world.current = false;
        bootIsOver();
        expect(await outcome).toBe('newer-world');
        expect(opened).toEqual([]);
    });
});
