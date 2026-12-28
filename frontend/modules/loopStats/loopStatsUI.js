/**
 * Loop Stats Panel UI
 *
 * Displays detailed action queue analysis, showing mana costs
 * and predicted remaining mana for each action.
 */

import { getModuleEventBus } from './index.js';
import { queueAnalyzer } from './queueAnalyzer.js';
import { placeEntries, statsRows } from './statsRows.js';
import loopStateSingleton from '../loops/loopStateSingleton.js';
import { SavedQueueView } from '../loops/savedQueueView.js';
import { ShownNames } from '../loops/shownNames.js';
import { getDiscoverySettings } from '../discovery/index.js';
import { HELD_NAME, toldPlaceName } from '../discovery/nameGate.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('loopStatsUI', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[loopStatsUI] ${message}`, ...data);
  }
}

/** A number of a row, or "–" for an Explore whose cost isn't known beforehand (`loopState.hasNoPrice`). */
const numberOf = (entry, n, sign = '') => (entry.unpriced ? '–' : `${sign}${n.toFixed(1)}`);
/** "<" (HTML) before the mana left where the cost of an Explore is not in it (⚖ the maintainer 2026-12-27, ea6068ff). */
const atMost = ({ costLeftOut }) => (costLeftOut ? '&lt;&nbsp;' : '');

/** A text as HTML. */
const esc = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The names of the Loops panel, and none that the world still holds back, whatever the discovery settings say. */
class StatsNames extends ShownNames {
  blockName(region, instance) {
    const { displayName, showAsPlaceholder } = super.blockName(region, instance);
    const held = toldPlaceName(region) !== region;
    return { displayName: held ? `${HELD_NAME}${instance > 1 ? ` (${instance})` : ''}` : displayName, showAsPlaceholder: showAsPlaceholder || held };
  }
}

/**
 * LoopStatsUI class
 * GoldenLayout panel component for displaying loop statistics
 */
export class LoopStatsUI {
  constructor(container, componentState) {
    this.container = container;
    this.componentState = componentState;
    Object.defineProperty(this, 'eventBus', { get: () => getModuleEventBus(), configurable: true });

    // Display settings
    this.showManaCost = false;
    this.showRemainingMana = true;
    this.showHeadings = true;
    this.showExtraLines = true; // the lines under a row, and the entries the queue passes over

    // Expansion state for action rows
    this.expandedRows = new Set();

    // Clean analysis from the start of the current loop (before mana is spent)
    this._loopStartAnalysis = null;

    // Reference to loopState singleton
    this.loopState = loopStateSingleton;

    // Names as the player may read them
    const names = new StatsNames(() => {
      const settings = getDiscoverySettings();
      return { active: settings.enableDiscoveryMode, settings };
    });
    const saved = new SavedQueueView(names);
    this.view = {
      blockName: (region, instance) => names.blockName(region, instance).displayName,
      exitText: (region, exit) => saved.exitText(region, exit),
    };

    // Event subscriptions
    this.subscriptions = [];

    // Create root element
    this.rootElement = this._createRootElement();
    this.container.element.appendChild(this.rootElement);

    // Subscribe to events
    this._subscribeToEvents();

    // The queue may be there already: no event tells of it again
    if (this._isReady()) this._renderPanel();

    // Set up container destroy handler
    this.container.on('destroy', () => {
      this._onDestroy();
    });

    log('info', 'LoopStatsUI initialized');
  }

  getRootElement() {
    return this.rootElement;
  }

  /**
   * Set the loopState reference
   * @param {Object} loopState - The loopState singleton
   */
  setLoopState(loopState) {
    this.loopState = loopState;
    log('info', 'LoopStatsUI: loopState set');
    this._renderPanel();
  }

  /**
   * Create the root DOM element
   * @returns {HTMLElement} Root element
   */
  _createRootElement() {
    const element = document.createElement('div');
    element.classList.add('loop-stats-panel-container', 'panel-container');
    element.style.cssText = 'display: flex; flex-direction: column; height: 100%; overflow: hidden;';

    element.innerHTML = `
      <div class="loop-stats-tabs" style="display: flex; border-bottom: 1px solid #666; padding: 0.5rem; flex-shrink: 0;">
        <button class="loop-stats-tab active" data-tab="mana-costs">Mana Costs</button>
        <button class="loop-stats-tab" data-tab="inventory" disabled>Inventory</button>
      </div>
      <div class="loop-stats-options" style="padding: 0.5rem; border-bottom: 1px solid #444; flex-shrink: 0;">
        <label>
          <input type="checkbox" id="loop-stats-show-cost" ${this.showManaCost ? 'checked' : ''}>
          Show mana cost
        </label>
        <label>
          <input type="checkbox" id="loop-stats-show-remaining" ${this.showRemainingMana ? 'checked' : ''}>
          Show remaining mana
        </label>
        <label>
          <input type="checkbox" id="loop-stats-show-headings" ${this.showHeadings ? 'checked' : ''}>
          Show headings
        </label>
        <label>
          <input type="checkbox" id="loop-stats-show-extra" ${this.showExtraLines ? 'checked' : ''}>
          Show extra lines
        </label>
      </div>
      <div class="loop-stats-header" style="display: grid; grid-template-columns: 1fr 60px 60px; padding: 0.5rem; background: #333; border-bottom: 1px solid #666; flex-shrink: 0;">
        <span style="font-weight: bold;">Action</span>
        <span style="font-weight: bold; text-align: right;">Prev</span>
        <span style="font-weight: bold; text-align: right;">Curr</span>
      </div>
      <div class="loop-stats-content" style="flex: 1; overflow-y: auto; min-height: 0;">
        <div class="loop-stats-list" id="loop-stats-list">
          <div class="loop-stats-empty" style="padding: 1rem; text-align: center; color: #888;">
            No actions in queue
          </div>
        </div>
      </div>
      <div class="loop-stats-summary" style="padding: 0.5rem; border-top: 1px solid #666; background: #2a2a2a; flex-shrink: 0;">
        <div style="display: flex; justify-content: space-between;">
          <span>Total Cost:</span>
          <span id="loop-stats-total-cost">0</span>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span>Final Mana:</span>
          <span id="loop-stats-final-mana">0 / 0</span>
        </div>
      </div>
    `;

    // Attach option listeners
    this._attachOptionListeners(element);

    // Attach tab listeners
    this._attachTabListeners(element);

    return element;
  }

  /**
   * Attach event listeners for display options
   * @param {HTMLElement} element - Root element
   */
  _attachOptionListeners(element) {
    for (const [id, option] of [['cost', 'showManaCost'], ['remaining', 'showRemainingMana'], ['headings', 'showHeadings'], ['extra', 'showExtraLines']]) {
      element.querySelector(`#loop-stats-show-${id}`)?.addEventListener('change', (e) => {
        this[option] = e.target.checked;
        this._renderPanel();
      });
    }
  }

  /**
   * Attach event listeners for tabs
   * @param {HTMLElement} element - Root element
   */
  _attachTabListeners(element) {
    const tabs = element.querySelectorAll('.loop-stats-tab');
    tabs.forEach(tab => {
      tab.addEventListener('click', (e) => {
        if (e.target.disabled) return;

        tabs.forEach(t => t.classList.remove('active'));
        e.target.classList.add('active');

        // Future: Switch tab content
        log('info', 'Tab clicked:', e.target.dataset.tab);
      });
    });
  }

  /**
   * Subscribe to eventBus events
   */
  _subscribeToEvents() {
    const subscribe = (eventName, handler) => {
      const unsubscribe = this.eventBus.subscribe(eventName, handler.bind(this));
      this.subscriptions.push(unsubscribe);
    };

    // Re-analyze when queue updates
    subscribe('loopState:queueUpdated', this._handleQueueUpdated);

    // Re-analyze when mana changes (gameState owns mana)
    subscribe('gameState:manaChanged', this._handleManaChanged);

    // Archive analysis on loop reset
    subscribe('loopState:loopReset', this._handleLoopReset);

    // Re-analyze when XP changes (affects costs; gameState owns XP)
    subscribe('gameState:xpChanged', this._handleXPChanged);

    // Handle action progress for real-time updates
    subscribe('loopState:progressUpdated', this._handleProgressUpdated);

    // An entry is added or taken out; entries turn grey, or normal again; a recording begins to play; a name may be told, or no more
    for (const event of ['gameState:pathUpdated', 'loopState:blockModeChanged', 'loopState:queueLeftPlan', 'loopState:pauseStateChanged', 'discovery:changed', 'discovery:modeChanged', 'discovery:settingsChanged']) subscribe(event, this._scheduleRender);

    log('info', 'LoopStatsUI: Subscribed to events');
  }

  /**
   * Handle queue updated event
   * @param {Object} data - Event data with queue
   */
  _handleQueueUpdated(data) {
    log('info', 'LoopStatsUI: Queue updated, re-rendering');
    this._renderPanel();
    // The queue of a loop that has just begun, written after its `loopState:loopReset` (the Playback Bot's next plan)
    // or its walks' prices, which came after it began (`loopState.walkPrices`)
    const begun = queueAnalyzer.currentAnalysis?.entries.some((e) => e.isCompleted);
    if (data?.loopStart || (data?.walksPriced && !begun)) this._loopStartAnalysis = queueAnalyzer.currentAnalysis;
  }

  /**
   * Handle mana changed event
   * @param {Object} data - Event data with current/max mana
   */
  _handleManaChanged(data) {
    // Only re-render summary for mana changes
    this._updateSummary();
  }

  /**
   * Handle loop reset event
   */
  _handleLoopReset() {
    log('info', 'LoopStatsUI: Loop reset, archiving start-of-loop analysis');
    // Archive the start-of-loop snapshot as "previous" for comparison.
    // This has clean predictions (full mana, no completed actions) rather than
    // the end-of-loop state where mana is depleted and all values are near zero.
    if (this._loopStartAnalysis) {
      queueAnalyzer.previousAnalysis = this._loopStartAnalysis;
    }
    // Re-render with the freshly reset state
    this._renderPanel();
    // Capture this fresh analysis as the start of the new loop
    this._loopStartAnalysis = queueAnalyzer.currentAnalysis;
  }

  /**
   * Handle XP changed event
   * @param {Object} data - Event data with region and xpData
   */
  _handleXPChanged(data) {
    // XP changes affect cost calculations, re-render
    this._renderPanel();
  }

  /**
   * Handle progress updated event
   * @param {Object} data - Event data with action progress
   */
  _handleProgressUpdated(data) {
    // Update progress display without full re-render
    if (data.action) {
      this._updateActionProgress(data.action);
    }
  }

  /** Whether Loops has its game state. A panel of the page's first layout is made before that, and events come before it. */
  _isReady() { return !!this.loopState?.actionQueueManager; }

  /** Render soon: once for many events, a world tells of each room and exit it reveals. */
  _scheduleRender() {
    this._renderFrame ??= requestAnimationFrame(() => {
      this._renderFrame = null;
      if (this._isReady()) this._renderPanel();
    });
  }

  /**
   * Render the full panel
   */
  _renderPanel() {
    if (!this.loopState) {
      log('warn', 'LoopStatsUI: Cannot render - loopState not set');
      return;
    }

    const actionQueue = this.loopState.getActionQueue();
    const gs = window.centralRegistry?.getPublicFunction?.('gameState', 'getState')?.();
    const analysis = placeEntries(queueAnalyzer.analyze(actionQueue, this.loopState, gs), actionQueue, this.loopState);
    const previousAnalysis = queueAnalyzer.getPreviousAnalysis();

    // Capture start-of-loop analysis on first render with actions; opened in the middle of a loop, the numbers are no longer the start's
    if (!this._loopStartAnalysis && analysis.entries.length > 0 && !analysis.entries.some((e) => e.isCompleted)) {
      this._loopStartAnalysis = analysis;
    }

    this._renderActionList(analysis, previousAnalysis);
    this._updateSummary(analysis);
  }

  /**
   * Render the action list
   * @param {Object} analysis - Current analysis
   * @param {Object} previousAnalysis - Previous loop analysis
   */
  _renderActionList(analysis, previousAnalysis) {
    const listContainer = this.rootElement.querySelector('#loop-stats-list');
    if (!listContainer) return;

    const rows = analysis ? statsRows(analysis, previousAnalysis, this.loopState, this.view, { headings: this.showHeadings, passed: this.showExtraLines }) : [];
    if (rows.length === 0) {
      listContainer.innerHTML = `
        <div class="loop-stats-empty" style="padding: 1rem; text-align: center; color: #888;">
          No actions in queue
        </div>
      `;
      return;
    }

    const html = rows.map((row) => {
      switch (row.kind) {
        case 'heading': return `<div class="loop-stats-room">${esc(row.text)}</div>`;
        case 'saved': return this._renderSavedRow(row);
        case 'passed': return this._renderPassedRow(row);
        default: return this._renderActionRow(row.entry, row.before, this.expandedRows.has(row.index));
      }
    }).join('');

    listContainer.innerHTML = html;

    // Attach click handlers for expansion
    this._attachRowClickHandlers(listContainer);
  }

  /** `cost / left`, as the options have it. */
  _numbers(cost, left) {
    return [this.showManaCost ? cost : null, this.showRemainingMana ? left : null].filter((x) => x !== null).join(' / ') || '—';
  }

  /** A row without details. `action`: HTML. */
  _renderPlainRow(classes, action, prev, curr, more = '') {
    return `
      <div class="loop-stats-row ${classes}" ${more}
           style="display: grid; grid-template-columns: 1fr 60px 60px; padding: 0.5rem; border-bottom: 1px solid #333;">
        <span class="loop-stats-action">${action}</span>
        <span class="loop-stats-prev" style="text-align: right;">${prev}</span>
        <span class="loop-stats-curr" style="text-align: right;">${curr}</span>
      </div>
    `;
  }

  /** What the queue passes over: it is not in the sums, so it has no numbers. */
  _renderPassedRow({ text, word }) { return this._renderPlainRow('loop-stats-passed', esc(`${text} (${word})`), '–', '–'); }

  /** The row of a room that plays a saved queue: what the queue really cost, and what else it changes. It has no details: nothing is priced. */
  _renderSavedRow({ text, items, needs, paths, before, ...now }) {
    const numbers = (n) => this._numbers(n.cost.toFixed(1), `${atMost(n)}${n.left.toFixed(1)}`);
    const more = this.showExtraLines ? [needs && ['needs', needs], ...items.map((t) => ['items', t])].filter(Boolean) : [];
    const status = now.hasInsufficientMana ? 'insufficient-mana' : now.isCompleted ? 'completed' : '';
    const lines = more.map(([what, t]) => `<span class="loop-stats-more loop-stats-${what}">${esc(t)}</span>`).join('');
    return this._renderPlainRow(`loop-stats-saved ${status} ${now.isRunning ? 'in-progress' : ''}`, esc(text) + lines,
      before ? numbers(before) : '—', numbers(now), `data-paths="${paths.join(' ')}"`);
  }

  /**
   * Render a single action row
   * @param {Object} entry - Current analysis entry
   * @param {Object} prevEntry - Previous analysis entry (optional)
   * @param {boolean} isExpanded - Whether row is expanded
   * @returns {string} HTML string
   */
  _renderActionRow(entry, prevEntry, isExpanded) {
    // Format data columns based on display options
    let prevValue = '—';
    let currValue = '—';
    const cost = (e) => numberOf(e, e.finalCost), left = (e) => numberOf(e, e.manaAfterAction, atMost(e));

    if (this.showManaCost && this.showRemainingMana) {
      prevValue = prevEntry ? `${cost(prevEntry)} / ${left(prevEntry)}` : '—';
      currValue = `${cost(entry)} / ${left(entry)}`;
    } else if (this.showManaCost) {
      prevValue = prevEntry ? cost(prevEntry) : '—';
      currValue = cost(entry);
    } else if (this.showRemainingMana) {
      prevValue = prevEntry ? left(prevEntry) : '—';
      currValue = left(entry);
    }

    // Status classes
    const statusClass = entry.hasInsufficientMana ? 'insufficient-mana' :
                       entry.isDoubledCost ? 'doubled-cost' :
                       entry.isCompleted ? 'completed' : '';

    const progressClass = entry.progress > 0 && entry.progress < 100 ? 'in-progress' : '';

    // Expansion indicator
    const expandIndicator = isExpanded ? '▾' : '▸';

    // Build row HTML
    let html = `
      <div class="loop-stats-row ${statusClass} ${progressClass}"
           data-index="${entry.index}"
           style="display: grid; grid-template-columns: 1fr 60px 60px; padding: 0.5rem; border-bottom: 1px solid #333; cursor: pointer;">
        <span class="loop-stats-action" title="${esc(entry.description)}">
          <span class="expand-indicator">${expandIndicator}</span>
          ${esc(entry.description)}
        </span>
        <span class="loop-stats-prev" style="text-align: right;">${prevValue}</span>
        <span class="loop-stats-curr" style="text-align: right;">${currValue}</span>
      </div>
    `;

    // Add expanded details if expanded
    if (isExpanded) {
      html += `
        <div class="loop-stats-details" style="padding: 0.5rem 1rem; background: #1a1a1a; border-bottom: 1px solid #333;">
          <div style="display: grid; grid-template-columns: 1fr auto; gap: 0.25rem;">
            <span>Base cost:</span>
            <span>${numberOf(entry, entry.baseCost)}</span>
            <span>Level ${entry.level} discount:</span>
            <span>${numberOf(entry, entry.levelDiscount, '-')}</span>
            ${entry.itemPenalties.length > 0 ? entry.itemPenalties.map(p => `
              <span>Missing ${p.item} (L${p.level}):</span>
              <span>+${p.penalty.toFixed(1)}</span>
            `).join('') : ''}
            <span style="font-weight: bold;">Final cost:</span>
            <span style="font-weight: bold;">${cost(entry)}</span>
            <span style="border-top: 1px solid #444; padding-top: 0.25rem;">Remaining:</span>
            <span style="border-top: 1px solid #444; padding-top: 0.25rem; ${entry.hasInsufficientMana ? 'color: #ff6666;' : ''}">${left(entry)}</span>
          </div>
        </div>
      `;
    }

    return html;
  }

  /**
   * Attach click handlers for row expansion
   * @param {HTMLElement} listContainer - List container element
   */
  _attachRowClickHandlers(listContainer) {
    const rows = listContainer.querySelectorAll('.loop-stats-row[data-index]');
    rows.forEach(row => {
      row.addEventListener('click', () => {
        const index = parseInt(row.dataset.index, 10);
        if (this.expandedRows.has(index)) {
          this.expandedRows.delete(index);
        } else {
          this.expandedRows.add(index);
        }
        this._renderPanel();
      });
    });
  }

  /**
   * Update the summary section
   * @param {Object} analysis - Analysis data (optional, will fetch if not provided)
   */
  _updateSummary(analysis) {
    if (!analysis && this.loopState) {
      const actionQueue = this.loopState.getActionQueue();
      const gs = window.centralRegistry?.getPublicFunction?.('gameState', 'getState')?.();
      analysis = queueAnalyzer.analyze(actionQueue, this.loopState, gs);
    }

    if (!analysis) return;

    const totalCostEl = this.rootElement.querySelector('#loop-stats-total-cost');
    const finalManaEl = this.rootElement.querySelector('#loop-stats-final-mana');

    if (totalCostEl) {
      totalCostEl.textContent = `${analysis.costLeftOut ? '> ' : ''}${analysis.totalCost.toFixed(1)}`;
    }

    if (finalManaEl) {
      const manaColor = analysis.finalMana < 0 ? '#ff6666' : '#66ff66';
      finalManaEl.innerHTML = `<span style="color: ${manaColor}">${atMost(analysis)}${analysis.finalMana.toFixed(1)}</span> / ${analysis.maxMana.toFixed(1)}`;
    }
  }

  /**
   * Update progress for a specific action
   * @param {Object} action - Action with progress
   */
  _updateActionProgress(action) {
    for (const saved of this.rootElement.querySelectorAll('.loop-stats-saved')) {
      saved.classList.toggle('in-progress', !action.completed && saved.dataset.paths.split(' ').includes(String(action.pathIndex)));
    }
    // Find the row for this action and update its visual progress
    const row = this.rootElement.querySelector(`.loop-stats-row[data-index="${action.pathIndex}"]`);
    if (row) {
      if (action.progress > 0 && action.progress < 100) {
        row.classList.add('in-progress');
      } else {
        row.classList.remove('in-progress');
      }
    }
  }

  /**
   * Get the current analysis data (for testing)
   * @returns {Object} Current analysis
   */
  getAnalysis() {
    return queueAnalyzer.getCurrentAnalysis();
  }

  /**
   * Get the queue analyzer instance (for testing)
   * @returns {QueueAnalyzer} Queue analyzer
   */
  getQueueAnalyzer() {
    return queueAnalyzer;
  }

  /**
   * Cleanup on destroy
   */
  _onDestroy() {
    log('info', 'LoopStatsUI: Destroying');

    // Unsubscribe from all events
    this.subscriptions.forEach(unsubscribe => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    });
    this.subscriptions = [];
    if (this._renderFrame != null) cancelAnimationFrame(this._renderFrame);
    this._renderFrame = null;

    // Clear state
    this.expandedRows.clear();
    this.loopState = null;
  }
}

export default LoopStatsUI;
