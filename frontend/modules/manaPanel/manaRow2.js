/**
 * manaRow2.js — row 2 of the Mana line: the queue's Start/Pause and Step, a button to the Loops panel, one to the panel
 * of the game the player stands in, and the switch for games coming to the front by themselves.
 *
 * ⛓ The queue's two buttons are the Loops module's (loops/queueButtons.js): word, greying and action. This file only draws.
 */
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import settingsManager from '../../app/core/settingsManager.js';
import { getPanelOpener } from '../../app/core/panelOpener.js';

export const AUTO_OPEN_SETTING = 'moduleSettings.loops.autoOpenGames';
export const ROW2_TEXT = Object.freeze({
    loops: 'Loops', loopsTitle: 'Open the Loops panel',
    game: (title) => `Open the ${title} panel`,
    noGame: 'No game', noGameTitle: 'There is no game in this room',
    autoOn: 'Auto-open: on', autoOff: 'Auto-open: off',
    autoOnTitle: 'When you enter a room, its game comes to the front. Press to keep the panel you are looking at.',
    autoOffTitle: 'Entering a room leaves the panel you are looking at in front. Press to have games come to the front.',
});
/** What can change a button. A new entry in the queue says `gameState:pathUpdated`; Loops' own changes say `queueUpdated`. */
export const ROW2_EVENTS = Object.freeze(['loopState:pauseStateChanged', 'loopState:queueUpdated', 'loopState:queueCompleted',
    'loopState:loopReset', 'gameState:loopModeChanged', 'gameState:regionChanged', 'gameState:pathUpdated', 'procgen:activeSubstrateChanged',
    'stateManager:rulesLoaded', 'settings:changed']);

const publicFn = (module, name) => (centralRegistry.publicFunctions?.get?.(module)?.has?.(name)
    ? centralRegistry.getPublicFunction(module, name) : null);

/** The panel of the game in the player's room: `{type, moduleId, title}`, or null. */
function gameHere() {
    const type = publicFn('procgenPlayer', 'getActiveSubstrate')?.()?.componentType;
    const entry = type && centralRegistry.getAllPanelComponents().get(type);
    return entry ? { type, moduleId: entry.moduleId, title: entry.moduleInfo?.title ?? type } : null;
}

const open = (componentType, moduleId) => getPanelOpener()?.ensurePanel(componentType, { moduleId, allowDisabled: true })
    .catch((e) => window.logger?.warn?.('manaPanel', `${componentType} not opened`, e));

export class ManaRow2 {
    constructor(bus = eventBus) {
        this.element = document.createElement('div');
        this.element.className = 'mana-row2';
        const button = (name, press) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `mana-row2-button mana-row2-${name}`;
            // The word in an element of its own: it is cut there, and the button's larger touch area is not.
            b.appendChild(document.createElement('span')).className = 'mana-row2-word';
            b.addEventListener('click', press);
            this.element.appendChild(b);
            return b;
        };
        this.pause = button('pause', () => publicFn('loops', 'pressPause')?.());
        this.step = button('step', () => publicFn('loops', 'pressStep')?.());
        this.loops = button('loops', () => open('loopsPanel', 'loops'));
        this.game = button('game', () => { const g = gameHere(); if (g) open(g.type, g.moduleId); });
        this.auto = button('auto', () => settingsManager.updateSetting(AUTO_OPEN_SETTING, !(publicFn('loops', 'autoOpenGames')?.() ?? true)));
        // After the publisher's own work.
        const ask = () => { this._t ??= setTimeout(() => { this._t = null; this.draw(); }, 0); };
        this._subs = ROW2_EVENTS.map((e) => bus.subscribe(e, ask, 'manaPanel'));
        this.draw();
    }

    draw() {
        const set = (b, { text, title, disabled = false }) => {
            if (b.textContent !== text) b.firstChild.textContent = text;
            if (b.title !== title) b.title = title;
            if (b.disabled !== disabled) b.disabled = disabled;
        };
        const queue = publicFn('loops', 'queueButtons')?.();
        if (queue) { set(this.pause, queue.pause); set(this.step, queue.step); }
        set(this.loops, { text: ROW2_TEXT.loops, title: ROW2_TEXT.loopsTitle });
        const g = gameHere();
        set(this.game, g ? { text: g.title, title: ROW2_TEXT.game(g.title) } : { text: ROW2_TEXT.noGame, title: ROW2_TEXT.noGameTitle, disabled: true });
        const on = publicFn('loops', 'autoOpenGames')?.() ?? true;
        set(this.auto, on ? { text: ROW2_TEXT.autoOn, title: ROW2_TEXT.autoOnTitle } : { text: ROW2_TEXT.autoOff, title: ROW2_TEXT.autoOffTitle });
        this.auto.setAttribute('aria-pressed', String(on));
    }

    destroy() { this._subs.forEach((off) => off?.()); clearTimeout(this._t); }
}
