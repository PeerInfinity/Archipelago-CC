/** Row 2 of the Mana line: its words, what is grey, and what each press asks for. The app around it is a stand-in. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakePage } from '../miniPanels/fakePage.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import settingsManager from '../../app/core/settingsManager.js';
import { GameState } from '../gameState/state.js';
import { setPanelOpener } from '../../app/core/panelOpener.js';
import { AUTO_OPEN_SETTING, ManaRow2, ROW2_EVENTS } from './manaRow2.js';

const LOOPS = ['queueButtons', 'pressPause', 'pressStep', 'autoOpenGames'];
let restore, row, subs, game, on, pressed, opened, queue;
const set = (module, name, fn) => { centralRegistry.publicFunctions.get(module)?.delete(name); if (fn) centralRegistry.registerPublicFunction(module, name, fn); };
const send = (event) => { subs[event].forEach((h) => h({})); vi.runAllTimers(); };
const words = () => row.element.children.map((b) => b.textContent + (b.disabled ? ' (grey)' : ''));
const press = (name) => row[name].listeners.click.forEach((h) => h());

beforeEach(() => {
    restore = installFakePage();
    vi.useFakeTimers();
    [subs, game, on, pressed, opened] = [{}, { componentType: 'aPanel' }, true, [], []];
    queue = { pause: { text: 'Pause', title: 'p', disabled: false }, step: { text: 'Step', title: 's', disabled: true } };
    centralRegistry.panelComponents.set('aPanel', { moduleId: 'a', moduleInfo: { title: 'A Game' } });
    set('procgenPlayer', 'getActiveSubstrate', () => game);
    set('loops', 'queueButtons', () => queue);
    set('loops', 'pressPause', () => pressed.push('pause'));
    set('loops', 'pressStep', () => pressed.push('step'));
    set('loops', 'autoOpenGames', () => on);
    setPanelOpener({ ensurePanel: async (type, options) => { opened.push([type, options]); } });
    vi.spyOn(settingsManager, 'updateSetting').mockResolvedValue(true);
    row = new ManaRow2({ subscribe: (e, h) => { (subs[e] ??= []).push(h); return () => { subs[e] = subs[e].filter((x) => x !== h); }; } });
});
afterEach(() => {
    row.destroy();
    setPanelOpener(null);
    centralRegistry.panelComponents.delete('aPanel');
    set('procgenPlayer', 'getActiveSubstrate');
    LOOPS.forEach((name) => set('loops', name));
    vi.useRealTimers();
    vi.restoreAllMocks();
    restore();
});

describe('row 2 of the Mana line', () => {
    it('the queue\'s two buttons as Loops gives them, Loops, the game by its panel\'s title, auto-open', () => {
        expect(words()).toEqual(['Pause', 'Step (grey)', 'Loops', 'A Game', 'Auto-open: on']);
        expect(row.element.children.map((b) => b.title)).toEqual(['p', 's', 'Open the Loops panel', 'Open the A Game panel',
            'When you enter a room, its game comes to the front. Press to keep the panel you are looking at.']);
    });
    it.each(ROW2_EVENTS)('%s: it is drawn again', (event) => {
        queue = { pause: { text: 'Resume', title: 'r', disabled: false }, step: { text: 'Step', title: 's', disabled: false } };
        [game, on] = [null, false];
        send(event);
        expect(words()).toEqual(['Resume', 'Step', 'Loops', 'No game (grey)', 'Auto-open: off']);
        expect([row.game.title, row.auto.title]).toEqual(['There is no game in this room', 'Entering a room leaves the panel you are looking at in front. Press to have games come to the front.']);
    });
    it('a new entry in the queue draws it again: Step is no longer grey', () => {
        const gs = new GameState({ publish: (event) => (subs[event] ?? []).forEach((h) => h({})) });
        queue = { ...queue, step: { text: 'Step', title: 's', disabled: false } };
        gs.emitPathUpdated();
        vi.runAllTimers();
        expect(words()[1]).toBe('Step');
    });
    it('a game whose panel nobody registered is no game', () => {
        game = { componentType: 'unknownPanel' };
        send('gameState:regionChanged');
        expect(words()[3]).toBe('No game (grey)');
    });
    it('the presses: the queue through Loops; the panels are asked for as the player\'s own wish, also with auto-open off', () => {
        on = false;
        for (const name of ['pause', 'step', 'loops', 'game']) press(name);
        expect(pressed).toEqual(['pause', 'step']);
        expect(opened).toEqual([['loopsPanel', { moduleId: 'loops', allowDisabled: true }], ['aPanel', { moduleId: 'a', allowDisabled: true }]]);
    });
    it('auto-open turns the one setting round', () => {
        press('auto');
        on = false;
        press('auto');
        expect(settingsManager.updateSetting.mock.calls).toEqual([[AUTO_OPEN_SETTING, false], [AUTO_OPEN_SETTING, true]]);
    });
    it('destroyed, it listens to nothing', () => {
        row.destroy();
        expect(Object.values(subs).flat()).toEqual([]);
    });
});
