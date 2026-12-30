/**
 * menuPanelUI — the panel. DOM only; every decision it renders comes from
 * `menuPanelEngine.describeMenu` and every action it takes is a call into
 * `menuPanel/index.js`.
 *
 * What it shows (all of it derived from the loaded rules.json, per the user's
 * ruling that anything game-specific be sourced from the document):
 *   - the game name and seed (`game_name` / `seed_name`);
 *   - the declared start region(s) (`start_regions[<player>].default`, read
 *     through `procgenCore/rulesGraph.startRegionsOf`);
 *   - ONE BUTTON PER EXIT of the start region the player is standing in
 *     (`regions[<player>][start].exits[]`, labelled by the exit's own name) —
 *     alttp's three Save-and-Quit warps ARE that region's three exits, so
 *     "one button per exit" is also the multi-start UI, with no special case;
 *   - one line of instructions (no links: the help module does not exist yet);
 *   - the player's current position;
 *   - the "Skip the menu" checkbox.
 *
 * A world whose start is not called "Menu" has no menu (`content.hasMenu`, the
 * engine's): one sentence says so, in place of the instructions and the buttons.
 */

import {
    getMenuContent,
    getModuleEventBus,
    isSkipMenuEnabled,
    loopModeActive,
    setSkipMenuEnabled,
    takeExit,
    restart,
} from './index.js';
import {
    getSlotRulesPending, showRulesPendingNotice, clearRulesPendingNotice, RULES_PENDING_EVENTS,
} from '../commonUI/rulesPendingNotice.js';

function log(level, message, ...data) {
    if (typeof window !== 'undefined' && window.logger) {
        window.logger[level]('menuPanelUI', message, ...data);
    } else {
        const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
        consoleMethod(`[menuPanelUI] ${message}`, ...data);
    }
}

/** How long the line on a press stands, as on the maps. */
const TOLD_MS = 2000;

export class MenuPanelUI {
    /**
     * @param {object} container GoldenLayout container
     * @param {object} componentState
     * @param {string} [componentType]
     */
    constructor(container, componentState, componentType) {
        this.container = container;
        this.componentState = componentState;
        this.componentType = componentType;
        this.eventBus = getModuleEventBus();

        this.rootElement = document.createElement('div');
        this.rootElement.classList.add('menu-panel-container', 'panel-container');

        // ⛔ No self-append: the GoldenLayout factory appends getRootElement()
        // itself after validating the class (a second append would double-mount).

        this._told = ''; // what the last press did to the Loops queue
        this._toldTimer = null;

        this._subscriptions = [];
        this._subscribe('stateManager:rawJsonDataLoaded', () => this.render());
        this._subscribe('stateManager:rulesLoaded', () => this.render());
        this._subscribe('gameState:regionChanged', () => this.render());
        this._subscribe('gameState:pathUpdated', () => this.render());
        this._subscribe('gameState:loopModeChanged', () => this.render());
        // The waiting state set or cleared (commonUI/rulesPendingNotice.js, sdc-waiting-screen-3).
        for (const event of RULES_PENDING_EVENTS) this._subscribe(event, () => this.render());

        this.container?.on?.('destroy', () => this._onDestroy());

        this.render();
        log('info', 'MenuPanelUI constructed');
    }

    getRootElement() {
        return this.rootElement;
    }

    _subscribe(eventName, handler) {
        const unsub = this.eventBus?.subscribe?.(eventName, handler);
        this._subscriptions.push(
            typeof unsub === 'function'
                ? unsub
                : () => this.eventBus?.unsubscribe?.(eventName, handler),
        );
    }

    _onDestroy() {
        for (const unsub of this._subscriptions) {
            try { unsub(); } catch (error) { log('warn', 'unsubscribe failed', error); }
        }
        this._subscriptions = [];
        clearTimeout(this._toldTimer);
    }

    /** Say `text` under the buttons for a while. */
    _tell(text) {
        const say = (told) => { this._told = told; this.render(); };
        clearTimeout(this._toldTimer);
        this._toldTimer = setTimeout(() => say(''), TOLD_MS);
        say(text);
    }

    /**
     * Rebuild the panel from the current document + position.
     *
     * Rendered wholesale rather than patched: the panel is small, and every
     * element in it (which exits exist, whether they are shown at all) is a
     * function of the same two inputs.
     */
    render() {
        const root = this.rootElement;
        // While this slot's rules are pending (sdc-waiting-screen-3) the loaded rules' title, seed and exit buttons
        // are not this slot's: the notice, and the skip-menu setting (not game data), only.
        if (getSlotRulesPending()) {
            root.replaceChildren(this._buildSkipRow());
            showRulesPendingNotice(root);
            return;
        }
        clearRulesPendingNotice(root);
        root.replaceChildren();

        const content = getMenuContent();
        if (!content) {
            const empty = document.createElement('p');
            empty.className = 'menu-panel-empty';
            empty.textContent = 'No game loaded.';
            root.appendChild(empty);
            root.appendChild(this._buildSkipRow());
            return;
        }

        const header = document.createElement('div');
        header.className = 'menu-panel-header';
        const title = document.createElement('h3');
        title.className = 'menu-panel-title';
        title.textContent = content.gameName ?? 'Unnamed game';
        header.appendChild(title);
        if (content.seedName) {
            const seed = document.createElement('div');
            seed.className = 'menu-panel-seed';
            seed.textContent = `Seed ${content.seedName}`;
            header.appendChild(seed);
        }
        root.appendChild(header);

        const instructions = document.createElement('p');
        instructions.className = 'menu-panel-instructions';
        const choose = loopModeActive()
            ? 'In Loop mode, each button adds the way there to the queue in the Loops panel. You go there when the queue runs.'
            : 'Choose where to begin — each button takes one exit out of the start region.';
        if (!content.hasMenu) {
            instructions.textContent = `This game has no menu. It begins in ${content.startRegions[0]}. Restart takes you back there.`;
        } else {
            instructions.textContent = content.atStartRegion ? choose : 'Restart to return to the start region and choose again.';
        }
        root.appendChild(instructions);

        if (content.hasMenu) root.appendChild(this._buildExits(content));
        root.appendChild(this._buildPosition(content));
        root.appendChild(this._buildControls());
        root.appendChild(this._buildSkipRow());
    }

    _buildExits(content) {
        const wrap = document.createElement('div');
        wrap.className = 'menu-panel-exits';

        if (!content.atStartRegion) {
            const note = document.createElement('p');
            note.className = 'menu-panel-note';
            note.textContent = content.startRegions.length
                ? `Start region: ${content.startRegions.join(', ')}`
                : 'This game declares no start region.';
            wrap.appendChild(note);
            return wrap;
        }

        if (content.exits.length === 0) {
            const note = document.createElement('p');
            note.className = 'menu-panel-note';
            note.textContent = `'${content.currentRegion}' has no exits to take.`;
            wrap.appendChild(note);
            return wrap;
        }

        for (const exit of content.exits) {
            const button = document.createElement('button');
            button.className = 'button menu-panel-exit-button';
            // The exit's own name is the label; the destination is the subtitle.
            // A world that leaves an exit unnamed falls back to the destination.
            button.textContent = exit.name ?? exit.targetRegion;
            button.title = loopModeActive() ? `Add the way to ${exit.targetRegion} to the Loops queue` : `Move to ${exit.targetRegion}`;
            button.dataset.targetRegion = exit.targetRegion;
            if (exit.name) button.dataset.exitName = exit.name;
            button.addEventListener('click', () => {
                takeExit(exit, (text) => this._tell(text));
            });
            wrap.appendChild(button);
        }
        if (this._told) {
            const told = document.createElement('p');
            told.className = 'menu-panel-note menu-panel-told';
            told.setAttribute('role', 'status');
            told.textContent = this._told;
            wrap.appendChild(told);
        }
        return wrap;
    }

    _buildPosition(content) {
        const el = document.createElement('div');
        el.className = 'menu-panel-position';
        el.textContent = content.currentRegion
            ? `You are in: ${content.currentRegion}`
            : 'Position unknown.';
        return el;
    }

    _buildControls() {
        const wrap = document.createElement('div');
        wrap.className = 'menu-panel-controls';

        const restartButton = document.createElement('button');
        restartButton.className = 'button menu-panel-restart-button';
        restartButton.id = 'menu-panel-restart';
        restartButton.textContent = 'Restart';
        restartButton.title = 'Clear the path and return to the start region';
        restartButton.addEventListener('click', () => {
            restart();
            this.render();
        });
        wrap.appendChild(restartButton);
        return wrap;
    }

    _buildSkipRow() {
        const label = document.createElement('label');
        label.className = 'menu-panel-skip';

        const box = document.createElement('input');
        box.type = 'checkbox';
        box.id = 'menu-panel-skip-menu';
        box.checked = isSkipMenuEnabled();
        box.addEventListener('change', () => {
            setSkipMenuEnabled(box.checked);
        });

        const text = document.createElement('span');
        text.textContent = 'Skip the menu';

        label.appendChild(box);
        label.appendChild(text);
        label.title = 'When on, loading a game takes the start region’s first exit automatically.';
        return label;
    }
}
