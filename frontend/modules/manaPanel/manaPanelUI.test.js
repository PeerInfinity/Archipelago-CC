import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakePage } from '../miniPanels/fakePage.js';
import { ManaPanelUI, NEW_LOOP_MS, manaView } from './manaPanelUI.js';

const now = (over) => ({ current: 63, max: 100, loopMode: true, resetCount: 0, ...over });

describe('manaView', () => {
    it('the number, the bar and the loop', () => {
        expect(manaView(now())).toEqual({ text: '63/100', width: 63, debt: false, off: false, right: 'Loop 1' });
        expect(manaView(now({ resetCount: 1 })).right).toBe('Loop 2');
    });
    it('below zero: a negative number and a bar as wide as the debt, at most full', () => {
        expect(manaView(now({ current: -20 }))).toMatchObject({ text: '-20/100', width: 20, debt: true });
        expect(manaView(now({ current: -250 })).width).toBe(100);
    });
    it('above the maximum: a full bar and the real number', () => {
        expect(manaView(now({ current: 160 }))).toMatchObject({ text: '160/100', width: 100, debt: false });
    });
    it('Loop mode off says so; no maximum is an empty bar', () => {
        expect(manaView(now({ loopMode: false }))).toMatchObject({ off: true, right: 'Loop mode off' });
        expect(manaView(now({ max: 0 })).width).toBe(0);
    });
});

describe('ManaPanelUI', () => {
    let subs; let gs; let ui; let pool; let frames;
    const send = (event) => (subs[event] ?? []).forEach((h) => h({}));
    const runFrames = () => { const run = frames; frames = []; run.forEach((f) => f()); };
    const line = () => ui.getMiniContentElement();
    const part = (name) => line().querySelector(`.mana-line-${name}`);
    let restore;
    beforeEach(() => {
        restore = installFakePage();
        vi.useFakeTimers();
        frames = [];
        vi.stubGlobal('requestAnimationFrame', (f) => frames.push(f));
        vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
        subs = {};
        const bus = { subscribe: (e, h) => { (subs[e] ??= []).push(h); return () => { subs[e] = subs[e].filter((x) => x !== h); }; } };
        gs = { currentMana: 100, maxMana: 100, isLoopModeActive: true, loopResetCount: 0 };
        pool = 'Mana';
        ui = new ManaPanelUI(null, null, null, { bus, gameState: () => gs, poolName: () => pool });
    });
    afterEach(() => { ui.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); restore(); });

    it('many mana changes in one frame are one redraw, in the same elements', () => {
        const fill = part('fill');
        const before = ui.draws;
        for (let i = 0; i < 200; i += 1) { gs.currentMana -= 0.5; send('gameState:manaChanged'); }
        runFrames();
        expect(ui.draws).toBe(before + 1);
        expect(part('text').textContent).toBe('0/100');
        expect(part('fill')).toBe(fill);
    });
    it('a new loop: the next number, marked for the 3 seconds', () => {
        expect(part('loop').textContent).toBe('Loop 1');
        gs.loopResetCount = 1;
        send('gameState:loopReset');
        runFrames();
        expect(part('loop').textContent).toBe('Loop 2');
        vi.advanceTimersByTime(NEW_LOOP_MS - 1);
        expect(line().classList.contains('is-new-loop')).toBe(true);
        vi.advanceTimersByTime(1);
        expect(line().classList.contains('is-new-loop')).toBe(false);
        expect(part('loop').textContent).toBe('Loop 2');
    });
    it('a world with its own name for the pool shows that name', () => {
        pool = 'Time';
        send('stateManager:rulesLoaded');
        runFrames();
        expect(part('name').textContent).toBe('Time');
    });
    it('has nothing that can take the keyboard focus', () => {
        const all = [ui.getRootElement(), ...ui.getRootElement().all()];
        expect(all.length).toBeGreaterThan(4);
        expect(all.map((e) => e.tagName).filter((t) => !['DIV', 'SPAN'].includes(t))).toEqual([]);
        expect(all.some((e) => 'tabIndex' in e || 'tabindex' in e)).toBe(false);
    });
    it('destroyed, it listens to nothing', () => {
        ui.destroy();
        expect(Object.values(subs).flat()).toEqual([]);
    });
});
