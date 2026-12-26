import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakePage } from '../miniPanels/fakePage.js';
import { ManaPanelUI, NEW_LOOP_MS, ROW2_SETTING, manaView } from './manaPanelUI.js';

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
    const send = (event, data = {}) => (subs[event] ?? []).forEach((h) => h(data));
    const runFrames = () => { const run = frames; frames = []; run.forEach((f) => f()); };
    const line = () => ui.getRootElement().querySelector('.mana-line');
    const row2 = () => ui.getRootElement().querySelector('.mana-row2');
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
    // That a press on a button leaves the keys where they are is the strip's (miniPanels, both layouts): in-app rows.
    it('only its buttons could take the keyboard focus: the arrow, and those of row 2', () => {
        const all = [ui.getRootElement(), ...ui.getRootElement().all()];
        const buttons = all.filter((e) => !['DIV', 'SPAN'].includes(e.tagName));
        expect(buttons.map((e) => e.tagName)).toEqual(Array(6).fill('BUTTON'));
        expect(buttons.filter((e) => !row2().contains(e)).map((e) => e.className)).toEqual(['mana-line-arrow']);
        expect(all.some((e) => 'tabIndex' in e || 'tabindex' in e)).toBe(false);
    });
    it('row 2 is open before the setting has answered: the strip does not grow under the player', () => {
        const fresh = new ManaPanelUI(null, null, null, { bus: { subscribe: () => () => {} }, gameState: () => gs, poolName: () => pool });
        expect(fresh.getMiniContentElement().querySelector('.mana-row2').hidden).toBe(false);
        fresh.destroy();
    });
    it('row 2 is there from the start; the setting hides and shows it, and the strip is measured with it', () => {
        const setTo = (secondRow, key = ROW2_SETTING) => send('settings:changed', { key, settings: { moduleSettings: { manaPanel: { secondRow } } } });
        const seen = () => [row2().hidden, part('arrow').title];
        expect(ui.getMiniContentElement().contains(line()) && ui.getMiniContentElement().contains(row2())).toBe(true);
        expect(seen()).toEqual([false, 'Hide the buttons']);
        setTo(false);
        expect(seen()).toEqual([true, 'Show the buttons']);
        setTo(true, 'moduleSettings.other');
        expect(seen()[0]).toBe(true);
        setTo(true, '*'); // all settings reset, or written as JSON
        expect(seen()).toEqual([false, 'Hide the buttons']);
    });
    it('destroyed, it listens to nothing', () => {
        ui.destroy();
        expect(Object.values(subs).flat()).toEqual([]);
    });
});
