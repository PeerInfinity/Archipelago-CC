/**
 * ManaPanelUI — one line: `Mana [bar 63/100] Loop 1`. Reads the pool and the loop number from gameState, and the
 * pool's name from the loaded world (resourceChannels/poolName.js), as the Loops panel does.
 *
 * ⛓ A mana change redraws THIS line only, at most once a frame, by changing its own elements. Mana can change at
 * every step of a walk, and the keys then go to the maze or the NES picture: nothing here is focusable, and nothing
 * here touches another panel.
 */
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { poolOfWorld } from '../resourceChannels/poolName.js';

const MODULE_NAME = 'manaPanel';
/** How long the loop's number stays yellow after a new loop (⚖ the maintainer 2026-12-24). */
export const NEW_LOOP_MS = 3000;

export const MANA_TEXT = Object.freeze({
    loop: (n) => `Loop ${n}`,
    loopModeOff: 'Loop mode off',
});

/**
 * What the line shows. A full bar above the maximum. In debt the bar is as wide as the debt (red), the number negative.
 * @param {{current: number, max: number, loopMode: boolean, resetCount: number}} now
 */
export function manaView({ current, max, loopMode, resetCount }) {
    const share = max > 0 ? Math.abs(current) / max : 0;
    return {
        text: `${Math.floor(current)}/${Math.floor(max)}`,
        width: Math.min(100, share * 100),
        debt: current < 0,
        off: !loopMode,
        right: loopMode ? MANA_TEXT.loop(resetCount + 1) : MANA_TEXT.loopModeOff,
    };
}

function liveGameState() {
    return centralRegistry.getPublicFunction?.('gameState', 'getState')?.() ?? null;
}

function el(className) {
    const node = document.createElement('span');
    node.className = className;
    return node;
}

function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
}

export class ManaPanelUI {
    /** `deps` is for the unit tests; the app gives only the container. */
    constructor(container, _state, _type, deps = {}) {
        this._bus = deps.bus ?? eventBus;
        this._gameState = deps.gameState ?? liveGameState;
        this._poolName = deps.poolName ?? (() => poolOfWorld().name);
        this._frame = 0;
        this._newLoopTimer = null;
        /** Redraws so far (read by the tests). */
        this.draws = 0;

        this.rootElement = document.createElement('div');
        this.rootElement.className = 'mana-panel';
        this._line = document.createElement('div');
        this._line.className = 'mana-line';
        this._name = el('mana-line-name');
        const bar = el('mana-line-bar');
        this._fill = el('mana-line-fill');
        this._text = el('mana-line-text');
        bar.append(this._fill, this._text);
        this._right = el('mana-line-loop');
        this._line.append(this._name, bar, this._right);
        this.rootElement.appendChild(this._line);

        const ask = () => this._askDraw();
        this._subs = [
            ['gameState:manaChanged', ask],
            ['gameState:loopModeChanged', ask],
            ['gameState:loopReset', () => this._newLoop()],
            ['stateManager:rulesLoaded', ask],
        ].map(([event, handler]) => this._bus.subscribe(event, handler, MODULE_NAME));
        container?.on?.('destroy', () => this.destroy());
        this.draw();
    }

    getRootElement() { return this.rootElement; }

    /** The mini row measures this (its natural height) to size the strip. */
    getMiniContentElement() { return this._line; }

    isMiniMode() { return true; }

    _askDraw() {
        if (!this._frame) this._frame = requestAnimationFrame(() => { this._frame = 0; this.draw(); });
    }

    draw() {
        const gs = this._gameState();
        if (!gs) return;
        this.draws += 1;
        const view = manaView({
            current: gs.currentMana, max: gs.maxMana,
            loopMode: gs.isLoopModeActive === true, resetCount: gs.loopResetCount ?? 0,
        });
        setText(this._name, this._poolName());
        setText(this._text, view.text);
        setText(this._right, view.right);
        this._fill.style.width = `${view.width}%`;
        this._line.classList.toggle('is-debt', view.debt);
        this._line.classList.toggle('is-off', view.off);
    }

    /** A new loop: the bar flashes once, the number is yellow for NEW_LOOP_MS. A second one starts both again. */
    _newLoop() {
        this._line.classList.remove('is-new-loop');
        void this._line.offsetWidth;   // restarts the css animation
        this._line.classList.add('is-new-loop');
        clearTimeout(this._newLoopTimer);
        this._newLoopTimer = setTimeout(() => this._line.classList.remove('is-new-loop'), NEW_LOOP_MS);
        this._askDraw();
    }

    destroy() {
        this._subs.forEach((off) => off?.());
        this._subs = [];
        cancelAnimationFrame(this._frame);
        clearTimeout(this._newLoopTimer);
    }
}
