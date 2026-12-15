import { describe, it, expect, vi } from 'vitest';
import { whenPanelsCanOpen } from './panelOpener.js';

describe('whenPanelsCanOpen', () => {
    it('runs at once when the boot is over (moduleManagerApi set) or with no window', () => {
        const fn = vi.fn();
        const sub = vi.fn();
        whenPanelsCanOpen(fn, sub, { moduleManagerApi: {} });
        whenPanelsCanOpen(fn, sub, null);
        expect(fn).toHaveBeenCalledTimes(2);
        expect(sub).not.toHaveBeenCalled();
    });

    it('before the boot is over: one tick after app:readyForUiDataLoad, once, and unsubscribes', async () => {
        vi.useFakeTimers();
        try {
            const fn = vi.fn();
            let handler = null;
            const unsubscribe = vi.fn();
            whenPanelsCanOpen(fn, (h) => { handler = h; return unsubscribe; }, {});
            expect(fn).not.toHaveBeenCalled();
            handler();
            handler();
            expect(unsubscribe).toHaveBeenCalledTimes(1);
            expect(fn).not.toHaveBeenCalled(); // moduleManagerApi is assigned right after the publish
            vi.runAllTimers();
            expect(fn).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('a sticky replay during the subscribe still unsubscribes', () => {
        vi.useFakeTimers();
        try {
            const fn = vi.fn();
            const unsubscribe = vi.fn();
            whenPanelsCanOpen(fn, (h) => { h(); return unsubscribe; }, {});
            expect(unsubscribe).toHaveBeenCalledTimes(1);
            vi.runAllTimers();
            expect(fn).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });
});
