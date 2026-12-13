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
