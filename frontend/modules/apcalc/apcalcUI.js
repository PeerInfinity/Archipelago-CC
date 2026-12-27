/**
 * APCalc v2 — Calculator panel UI
 *
 * Calculator with multi-digit input, button-press tracking,
 * discovered paths list, remaining-buttons sidebar, and difficulty selector.
 */

import { setPanelInstance, getModuleApis } from './index.js';
import eventBus from '../../app/core/eventBus.js';
import { centralRegistry } from '../../app/core/centralRegistry.js';
import { getSlotRulesPending, showRulesPendingNotice, clearRulesPendingNotice, RULES_PENDING_EVENTS, RULES_PENDING_NOTICE_CLASS } from '../commonUI/rulesPendingNotice.js';

/** "Clear" takes the whole Loops queue out: Loops asks first when the way here goes with it. */
function mayClear() {
    const entries = centralRegistry.getPublicFunction('gameState', 'trimmedBy')?.() ?? [];
    return centralRegistry.getPublicFunction('loops', 'confirmNewLoop')?.(entries) ?? true;
}

export class APCalcUI {
    static moduleApis = null;
    static setModuleApis(apis) { APCalcUI.moduleApis = apis; }

    constructor(container, componentState) {
        this.container = container;
        this.apis = APCalcUI.moduleApis || getModuleApis();
        this.showRemainingList = true;
        this.pathFilter = null;
        this._boundKeyDown = this._handleKeyDown.bind(this);
        this.rootElement = document.createElement('div');
        this.rootElement.className = 'apcalc-panel';
        this.rootElement.tabIndex = 0;
        this.rootElement.innerHTML = '<div class="apcalc-empty">Waiting for game data...</div>';
        this.rootElement.addEventListener('keydown', this._boundKeyDown);
        setPanelInstance(this);
        this._subscribeToRulesPending();
    }

    /**
     * sdc-waiting-screen-3: while this slot's rules are pending, the game (built from slot_data) is hidden under the
     * rules-pending notice, in the flow (the panel has no positioned parent to lay it over); cleared, it shows again.
     * `render()` rebuilds the content, so it re-applies after every render: the hide follows the live elements, and a
     * clear restores every element it ever hid.
     */
    _subscribeToRulesPending() {
        if (!eventBus?.subscribe) return;
        const handler = () => this._applyRulesPending();
        for (const ev of RULES_PENDING_EVENTS) eventBus.subscribe(ev, handler, 'apcalc');
        this._unsubRulesPending = () => {
            for (const ev of RULES_PENDING_EVENTS) eventBus.unsubscribe?.(ev, handler, 'apcalc');
        };
        this._applyRulesPending();
    }

    _applyRulesPending() {
        const root = this.rootElement;
        if (!root) return;
        if (getSlotRulesPending()) {
            const body = Array.from(root.children ?? []).filter((el) => el.className !== RULES_PENDING_NOTICE_CLASS);
            showRulesPendingNotice(root, { hide: body });
        } else {
            clearRulesPendingNotice(root);
        }
    }

    getRootElement() { return this.rootElement; }

    onMount() {
        // Delay focus to ensure GoldenLayout has finished rendering
        setTimeout(() => this.rootElement.focus(), 500);
    }

    destroy() {
        if (this._unsubRulesPending) { this._unsubRulesPending(); this._unsubRulesPending = null; }
        clearRulesPendingNotice(this.rootElement);
        this.rootElement.removeEventListener('keydown', this._boundKeyDown);
        setPanelInstance(null);
    }

    onPanelShow() { this.render(); }
    onPanelResize() {}
    get gameState() { return this.apis?.getGameState?.(); }

    render() {
        this._renderBody();
        // The content above is new: the pending hide follows it.
        this._applyRulesPending();
    }

    _renderBody() {
        const gs = this.gameState;
        if (!this.rootElement) return;
        this.rootElement.innerHTML = '';
        this.rootElement.className = 'apcalc-panel';
        if (!gs) {
            this.rootElement.innerHTML = '<div class="apcalc-empty">Waiting for game data...</div>';
            return;
        }

        // Difficulty selector + main layout
        this.rootElement.appendChild(this._renderDifficulty(gs));

        const main = document.createElement('div');
        main.className = 'apcalc-main';
        main.appendChild(this._renderCalculator(gs));
        if (this.showRemainingList) {
            main.appendChild(this._renderRemainingButtons(gs));
        }
        this.rootElement.appendChild(main);

        this.rootElement.appendChild(this._renderStatus(gs));
        this.rootElement.appendChild(this._renderPaths(gs));
    }

    _renderDifficulty(gs) {
        const bar = document.createElement('div');
        bar.className = 'apcalc-difficulty-bar';

        for (const mode of ['easy', 'medium', 'hard']) {
            const btn = document.createElement('button');
            btn.className = 'apcalc-difficulty-btn';
            btn.addEventListener('mousedown', (e) => e.preventDefault());
            if (gs.difficulty === mode) btn.classList.add('apcalc-difficulty-active');
            btn.textContent = mode.charAt(0).toUpperCase() + mode.slice(1);
            btn.title = {
                easy: 'Show all edges and accessibility colors',
                medium: 'Hide edges until discovered',
                hard: 'Hide edges and accessibility colors',
            }[mode];
            btn.addEventListener('click', () => {
                gs.difficulty = mode;
                this._notify();
                this.render();
            });
            bar.appendChild(btn);
        }

        return bar;
    }

    _renderCalculator(gs) {
        const calc = document.createElement('div');
        calc.className = 'apcalc-calculator';

        // Display
        const display = document.createElement('div');
        display.className = 'apcalc-display';
        const opIndicator = gs.getPendingOpText();
        const displayText = gs.getDisplayText();
        const nodeLabel = gs.currentNode || 'Start';
        const layerText = gs.currentNode ? ` (L${gs.currentLayer})` : '';
        display.innerHTML = `
            <div class="apcalc-display-node">${this._esc(nodeLabel)}${this._esc(layerText)}</div>
            <div class="apcalc-display-value">
                <span class="apcalc-display-op">${this._esc(opIndicator)}</span>
                ${this._esc(displayText) || '&nbsp;'}
            </div>
        `;
        calc.appendChild(display);

        // Number pad
        const pad = document.createElement('div');
        pad.className = 'apcalc-pad';

        const numRows = [[7, 8, 9], [4, 5, 6], [1, 2, 3], [0, '=', 'C']];
        for (const row of numRows) {
            const rowDiv = document.createElement('div');
            rowDiv.className = 'apcalc-row';
            for (const key of row) {
                rowDiv.appendChild(this._makeButton(gs, key));
            }
            pad.appendChild(rowDiv);
        }

        // Operation column
        const ops = document.createElement('div');
        ops.className = 'apcalc-ops';
        for (const op of gs.operations) {
            ops.appendChild(this._makeButton(gs, op));
        }

        const calcBody = document.createElement('div');
        calcBody.className = 'apcalc-calc-body';
        calcBody.appendChild(pad);
        calcBody.appendChild(ops);
        calc.appendChild(calcBody);

        return calc;
    }

    _makeButton(gs, key) {
        const btn = document.createElement('button');
        const label = String(key);
        btn.className = 'apcalc-btn';
        btn.textContent = label;
        btn.addEventListener('mousedown', (e) => e.preventDefault());

        if (key === '=' || key === 'C') {
            btn.classList.add(`apcalc-btn-${key === '=' ? 'eq' : 'clear'}`);
            btn.addEventListener('click', () => {
                if (key === '=') {
                    const result = gs.pressEquals();
                    if (result && !result.moved && result.success) {
                        this._flashResult(result.value);
                    }
                } else if (mayClear()) {
                    gs.reset();
                }
                this.render();
            });
        } else if (gs.operations.includes(label)) {
            const remaining = gs.remainingPresses[label] || 0;
            btn.dataset.remaining = remaining;
            if (remaining <= 0) btn.classList.add('apcalc-btn-disabled');
            btn.addEventListener('click', () => {
                if (gs.pressOperation(label)) this.render();
            });
        } else {
            const num = Number(key);
            const remaining = gs.remainingPresses[label] || 0;
            btn.dataset.remaining = remaining;
            if (remaining <= 0) btn.classList.add('apcalc-btn-disabled');
            btn.addEventListener('click', () => {
                if (gs.pressNumber(num)) this.render();
            });
        }

        return btn;
    }

    _renderRemainingButtons(gs) {
        const sidebar = document.createElement('div');
        sidebar.className = 'apcalc-sidebar';

        const header = document.createElement('div');
        header.className = 'apcalc-sidebar-header';
        header.innerHTML = '<span>Buttons</span>';
        const hideBtn = document.createElement('button');
        hideBtn.className = 'apcalc-hide-btn';
        hideBtn.textContent = 'Hide';
        hideBtn.addEventListener('click', () => {
            this.showRemainingList = false;
            this.render();
        });
        header.appendChild(hideBtn);
        sidebar.appendChild(header);

        const allLabels = Object.keys(gs.totalPresses).sort((a, b) => {
            const aIsOp = gs.operations.includes(a);
            const bIsOp = gs.operations.includes(b);
            if (aIsOp && !bIsOp) return -1;
            if (!aIsOp && bIsOp) return 1;
            return a.localeCompare(b, undefined, { numeric: true });
        });

        for (const label of allLabels) {
            const total = gs.totalPresses[label] || 0;
            const remaining = gs.remainingPresses[label] || 0;
            if (total <= 0) continue;

            const row = document.createElement('div');
            row.className = 'apcalc-btn-row';
            if (remaining <= 0) row.classList.add('apcalc-btn-row-empty');

            const nameSpan = document.createElement('span');
            nameSpan.className = 'apcalc-btn-label';
            nameSpan.textContent = label;

            const bar = document.createElement('span');
            bar.className = 'apcalc-btn-bar';
            let pips = '';
            for (let i = 0; i < total; i++) {
                pips += i < remaining ? '\u2588' : '\u2591';
            }
            bar.textContent = `${pips} (${remaining}/${total})`;

            row.appendChild(nameSpan);
            row.appendChild(bar);
            sidebar.appendChild(row);
        }

        return sidebar;
    }

    _renderStatus(gs) {
        const status = document.createElement('div');
        status.className = 'apcalc-status';

        // In medium/hard modes, don't show neighbor values (player must discover)
        let neighborText;
        if (gs.difficulty === 'easy') {
            const neighbors = gs.getNeighbors();
            neighborText = neighbors.length > 0
                ? `Targets: ${neighbors.map(n => n.value).join(', ')}`
                : 'No targets from here';
        } else {
            const neighbors = gs.getNeighbors();
            neighborText = `${neighbors.length} target${neighbors.length !== 1 ? 's' : ''} at layer ${gs.currentLayer + 1}`;
        }

        const checkedCount = gs.checkedLocations.size;
        const totalNodes = Object.keys(gs.nodes).length;

        status.innerHTML = `
            <span class="apcalc-status-pos">${this._esc(gs.currentNode || 'Start')}</span>
            <span class="apcalc-status-neighbors">${this._esc(neighborText)}</span>
            <span class="apcalc-status-progress">${checkedCount}/${totalNodes} checked</span>
        `;
        return status;
    }

    _renderPaths(gs) {
        const section = document.createElement('div');
        section.className = 'apcalc-paths';

        const header = document.createElement('div');
        header.className = 'apcalc-paths-header';
        header.textContent = 'Discovered Paths';
        if (this.pathFilter) {
            const clearBtn = document.createElement('button');
            clearBtn.className = 'apcalc-filter-clear';
            clearBtn.textContent = `\u2715 ${this.pathFilter}`;
            clearBtn.addEventListener('click', () => {
                this.pathFilter = null;
                this.render();
            });
            header.appendChild(clearBtn);
        }
        if (!this.showRemainingList) {
            const showBtn = document.createElement('button');
            showBtn.className = 'apcalc-show-sidebar-btn';
            showBtn.textContent = 'Show Buttons';
            showBtn.addEventListener('click', () => {
                this.showRemainingList = true;
                this.render();
            });
            header.appendChild(showBtn);
        }
        section.appendChild(header);

        const list = document.createElement('div');
        list.className = 'apcalc-paths-list';

        let paths = gs.discoveredPaths;
        if (this.pathFilter) {
            paths = paths.filter(p => p.node === this.pathFilter);
        }

        if (paths.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'apcalc-paths-empty';
            empty.textContent = this.pathFilter ? 'No paths to this node' : 'No paths discovered yet';
            list.appendChild(empty);
        }

        for (const path of paths) {
            const row = document.createElement('div');
            row.className = 'apcalc-path-row';
            row.addEventListener('click', () => this._loadPath(gs, path));

            const nodeInfo = gs.nodes[path.node];
            const label = document.createElement('span');
            label.className = 'apcalc-path-label';
            label.textContent = nodeInfo ? `${nodeInfo.value}` : path.node;
            if (nodeInfo && nodeInfo.layer > 0) {
                label.textContent += ` L${nodeInfo.layer}`;
            }

            const seq = document.createElement('span');
            seq.className = 'apcalc-path-seq';
            seq.textContent = path.sequence.map(s => s === '=' ? '=' : `[${s}]`).join(' ');

            row.appendChild(label);
            row.appendChild(seq);
            list.appendChild(row);
        }

        section.appendChild(list);
        return section;
    }

    _loadPath(gs, path) {
        if (!mayClear()) return;
        gs.reset();
        for (const label of path.sequence) {
            if (label === '=') {
                gs.pressEquals();
            } else if (gs.operations.includes(label)) {
                gs.pressOperation(label);
            } else {
                gs.pressNumber(Number(label));
            }
        }
        this.render();
    }

    _flashResult(value) {
        const display = this.rootElement.querySelector('.apcalc-display-value');
        if (!display) return;
        display.textContent = String(value);
        display.classList.add('apcalc-flash');
        setTimeout(() => {
            display.classList.remove('apcalc-flash');
            this.render();
        }, 800);
    }

    setPathFilter(regionName) {
        this.pathFilter = regionName;
        this._loadFilteredPath(regionName);
        this.render();
    }

    _loadFilteredPath(regionName) {
        const gs = this.gameState;
        if (!gs) return;

        const paths = gs.discoveredPaths.filter(p => p.node === regionName);
        if (paths.length === 0) return;

        // If clicking the same node again, cycle to the next path
        let index = 0;
        if (regionName === this._lastFilterNode) {
            this._lastFilterIndex = ((this._lastFilterIndex ?? -1) + 1) % paths.length;
            index = this._lastFilterIndex;
        } else {
            this._lastFilterIndex = 0;
        }
        this._lastFilterNode = regionName;

        this._loadPath(gs, paths[index]);
    }

    _notify() {
        const gs = this.gameState;
        if (gs?.onStateChanged) gs.onStateChanged();
    }

    _esc(text) {
        const div = document.createElement('div');
        div.textContent = text || '';
        return div.innerHTML;
    }

    // --- Keyboard shortcuts ---

    _handleKeyDown(event) {
        const gs = this.gameState;
        if (!gs) return;

        // Don't capture modified keys (Ctrl+C, Alt+Tab, etc.)
        if (event.ctrlKey || event.altKey || event.metaKey) return;

        const key = event.key;
        let handled = false;

        // Digit buttons: 0-9
        if (key >= '0' && key <= '9') {
            handled = gs.pressNumber(Number(key));
        }
        // Operation buttons
        else if (key === '+' || key === '-' || key === '*' || key === '/') {
            handled = gs.pressOperation(key);
        }
        // Equals: Enter or =
        else if (key === 'Enter' || key === '=') {
            const result = gs.pressEquals();
            if (result && !result.moved && result.success) {
                this._flashResult(result.value);
            }
            handled = true;
        }
        // Clear: Escape or c
        else if (key === 'Escape' || key === 'c' || key === 'C') {
            if (mayClear()) gs.reset();
            handled = true;
        }

        if (handled) {
            event.preventDefault();
            this.render();
        }
    }
}
