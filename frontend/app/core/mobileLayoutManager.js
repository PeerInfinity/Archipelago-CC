// frontend/app/core/mobileLayoutManager.js
// Mobile-specific layout manager for touch-friendly panel navigation

import eventBus from './eventBus.js';
import { centralRegistry } from './centralRegistry.js';
import panelManager, { announcePanelReady } from './panelManager.js';
import { isSmallPreset } from '../layout/layoutPresetChoice.js';
import {
  declaredGroupIndex, defaultArrangement, insertAtSavedPlace, liveGroupsChanged, loadArrangement, middleGroupIndex,
  onArrangementSaved, setLiveMobileLayout,
} from '../layout/mobileArrangement.js';

/**
 * ⛓ frontend-mobile-basics (⚖ the maintainer 2026-12-10, liaison-12 uuids cbab8746, fb863981): the close control on a mobile
 * tab. ⛓ frontend-mobile-layout-panel (⚖ the maintainer ebb14898 + 5c0d5f63, reversing 457ffd2f): rendered only when the
 * Mobile Layout panel's "Show close (×) on tabs" is on; HIDDEN by default.
 */
export const MOBILE_TAB_CLOSE_CLASS = 'mobile-tab-close';
/** The close control's tooltip and accessible name (`title` / `aria-label`), with the panel's title. */
export const mobileTabCloseTitle = (title) => `Close ${title}`;

// Helper function for logging
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('mobileLayoutManager', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[mobileLayoutManager] ${message}`, ...data);
  }
}

class MobileLayoutManager {
  constructor() {
    this.panels = new Map(); // Map<componentType, { factory, instance, title, element, open }>
    // ⛓ frontend-mobile-basics: `open` on an entry = it has a tab. `columnPanels` holds every registered panel's PLACE
    // (the preset's columns, unlisted ones placed as determinePanelOrder places them); only the open ones get a tab.
    this.startsSmall = false; // the boot's preset is a small set: only its panels open at boot
    this.activePanel = null;
    this.container = null;
    this.tabBar = null;
    this.contentArea = null;
    this.isInitialized = false;
    this.appIsReady = false; // Track if app is ready for UI data load
    this.stateManagerReady = false; // Track if state manager is ready
    this.rulesLoaded = false; // Track if rules are loaded
    this.layoutPresets = null; // Store layout presets for panel ordering
    this.panelOrder = []; // Store the desired panel order

    // Dynamic column system properties
    this.currentColumn = 0; // Current active column index
    this.columnPanels = []; // Panels for each column (dynamically sized)
    this.columnActivePanels = []; // Remember active panel for each column
    this.navigationButtons = null; // Container for left/right navigation buttons
    this.columnCount = 0; // Number of columns (determined from layout)
    // ⛓ frontend-mobile-layout-panel: the saved arrangement (app/layout/mobileArrangement.js). Its groups replace the
    // preset's columns on a SMALL preset only (tests and automation boot `full` and ignore them); its × option holds
    // on every preset.
    this.arrangement = defaultArrangement();

    log('info', 'MobileLayoutManager instance created');

    // Listen for app ready event
    eventBus.subscribe('app:readyForUiDataLoad', () => {
      this.appIsReady = true;
      log('info', 'MobileLayoutManager: App is ready for UI data load');
    }, 'mobileLayoutManager');

    // Listen for stateManager ready event
    eventBus.subscribe('stateManager:ready', () => {
      this.stateManagerReady = true;
      log('info', 'MobileLayoutManager: StateManager is ready');
    }, 'mobileLayoutManager');

    // Listen for rules loaded event
    eventBus.subscribe('stateManager:rulesLoaded', () => {
      this.rulesLoaded = true;
      log('info', 'MobileLayoutManager: Rules loaded');
    }, 'mobileLayoutManager');
  }

  /**
   * Initialize the mobile layout manager
   * @param {HTMLElement} container - The container element for mobile layout
   * @param {Object} layoutPresets - Layout presets configuration
   * @param {string} activeLayoutId - Which layout preset to use (e.g. "default", "metamath")
   */
  initialize(container, layoutPresets = null, activeLayoutId = 'default') {
    if (this.isInitialized) {
      log('warn', 'MobileLayoutManager already initialized');
      return;
    }

    this.container = container;
    this.layoutPresets = layoutPresets;
    this.activeLayoutId = activeLayoutId;
    // ⛓ frontend-mobile-basics (⚖ the maintainer fb863981 Q1): a small preset (`default`, `default+<mode>`) opens only its own
    // panels; every other panel opens on demand (addPanel). Any other preset (`full` — tests, automation — or a
    // named one) opens every registered panel, as before.
    this.startsSmall = isSmallPreset(activeLayoutId);
    this.arrangement = loadArrangement();
    setLiveMobileLayout(this);
    this.unsubscribeArrangement?.();
    this.unsubscribeArrangement = onArrangementSaved((arrangement) => this.applyArrangement(arrangement));
    this.setupMobileLayout();
    this.attachEventListeners();
    this.isInitialized = true;
    eventBus.publish('panelManager:initialized', {}, 'mobileLayoutManager');

    log('info', 'MobileLayoutManager initialized');

    // Determine panel order from layout presets
    this.determinePanelOrder();

    // Don't set column yet - let createAllPanelsSync determine it based on which panel will be shown
    // Initially set to 0, will be updated when first panel is shown
    this.currentColumn = 0;

    // Create all panels immediately to match desktop behavior
    // Panels will subscribe to events in their constructors
    this.createAllPanelsSync();
  }


  /**
   * Determine panel order from layout presets and organize by column
   */
  determinePanelOrder() {
    const orderedPanels = [];
    this.columnPanels = []; // Reset column panels
    this.columnActivePanels = []; // Reset active panels

    // Get panel order from the active layout preset in layout-configs/layout_presets.json
    const layoutId = this.activeLayoutId || 'default';
    const activeLayout = this.layoutPresets && (this.layoutPresets[layoutId] || this.layoutPresets.default);
    const savedGroups = this.savedGroups();
    if (savedGroups) {
      // ⛓ frontend-mobile-layout-panel: the saved groups, each in its saved order. A panel this page does not register
      // (a mode without it) is skipped; it keeps its saved place (placeUnlistedPanel puts it back there if it comes).
      this.columnCount = savedGroups.length;
      savedGroups.forEach((group, columnIndex) => {
        this.columnPanels[columnIndex] = group.filter((t) => this.panels.has(t));
        this.columnActivePanels[columnIndex] = null;
        orderedPanels.push(...this.columnPanels[columnIndex]);
      });
    } else if (activeLayout) {
      const defaultLayout = activeLayout;
      if (defaultLayout.root && defaultLayout.root.content) {
        // Determine number of columns from the layout
        this.columnCount = defaultLayout.root.content.length;

        // Initialize arrays for the detected number of columns
        for (let i = 0; i < this.columnCount; i++) {
          this.columnPanels[i] = [];
          this.columnActivePanels[i] = null;
        }

        // Extract panels from each column
        defaultLayout.root.content.forEach((column, columnIndex) => {
          if (column.content && Array.isArray(column.content)) {
            column.content.forEach(panel => {
              if (panel.componentType) {
                orderedPanels.push(panel.componentType);
                this.columnPanels[columnIndex].push(panel.componentType);
              }
            });
          }
        });
      }
    }

    // If no columns were detected, create a default single column
    if (this.columnCount === 0) {
      this.columnCount = 1;
      this.columnPanels = [[]];
      this.columnActivePanels = [null];
    }

    // Add any panels not in the layout presets to the column their moduleInfo declares (placeUnlistedPanel).
    // ⛓ region-map-link-ends: an unlisted panel whose moduleInfo names `mobileAfter` (a componentType) goes right
    // after that panel, in that panel's column, when the preset lists it; otherwise its declared column's tail.
    // Mobile only: the presets (and so every desktop layout) are untouched.
    this.panelOrder = orderedPanels;
    // The anchored ones are placed last, so an unlisted anchor is already in its column whatever the registration order.
    const unlisted = [...this.panels.keys()].filter((componentType) => !orderedPanels.includes(componentType));
    const anchored = (t) => !!this.panels.get(t)?.mobileAfter;
    for (const componentType of [...unlisted.filter((t) => !anchored(t)), ...unlisted.filter(anchored)]) {
      this.placeUnlistedPanel(componentType);
    }

    log('info', `Detected ${this.columnCount} columns from layout`);
    log('info', 'Panel order determined:', this.panelOrder);
    log('info', 'Column panels:', this.columnPanels);
  }

  /**
   * Give a panel the preset does not list its place: right after its `mobileAfter` anchor (and any panel already
   * placed after it the same way), in the anchor's column, when that column has the anchor; otherwise the tail of
   * the column its moduleInfo declares (declaredGroupIndex: left → first, right → last, else the middle). Used at
   * boot (determinePanelOrder) and for a panel registered after boot (a module imported late).
   * @param {string} componentType
   */
  placeUnlistedPanel(componentType) {
    if (this.panelOrder.includes(componentType)) return;
    // ⛓ frontend-mobile-layout-panel: a panel the saved arrangement lists goes back to its saved place.
    if (insertAtSavedPlace(this.columnPanels, this.savedGroups(), componentType)) {
      this.panelOrder.push(componentType);
      return;
    }
    const after = this.panels.get(componentType)?.mobileAfter;
    const column = after ? this.columnPanels.findIndex((c) => c.includes(after)) : -1;
    if (column !== -1) {
      const list = this.columnPanels[column];
      // After the anchor and any panel already placed after it the same way, so several keep their order.
      let at = list.indexOf(after) + 1;
      while (at < list.length && this.panels.get(list[at])?.mobileAfter === after) at += 1;
      list.splice(at, 0, componentType);
      this.panelOrder.splice(this.panelOrder.indexOf(after) + 1, 0, componentType);
    } else {
      this.panelOrder.push(componentType);
      const declared = this.panels.get(componentType)?.column;
      this.columnPanels[declaredGroupIndex(declared, this.columnCount)].push(componentType);
    }
  }

  /** The saved groups when they apply (a small preset), else null. */
  savedGroups() {
    return this.startsSmall && Array.isArray(this.arrangement?.groups) ? this.arrangement.groups : null;
  }

  /**
   * ⛓ frontend-mobile-layout-panel (⚖ the maintainer a6381ff3: on a phone, changes apply right away): re-group the live tabs
   * from `arrangement` without a reload. No instance is created or destroyed and nothing opens or closes; the panel
   * showing stays shown (the tab bar follows it to its new group); each group keeps its remembered tab when that tab
   * is still in it, else its first open one. The × option is re-read on any preset; the groups apply on a small one.
   * `mini` (the lines at the top) is only kept here for miniPanels/phoneLines.js.
   * @param {{groups: string[][]|null, showClose: boolean, mini?: object|null}} arrangement
   */
  applyArrangement(arrangement) {
    this.arrangement = {
      groups: arrangement?.groups ?? null, showClose: arrangement?.showClose === true, mini: arrangement?.mini ?? null,
    };
    if (!this.isInitialized) return;
    const remembered = this.columnActivePanels.filter(Boolean);
    this.determinePanelOrder();
    for (let i = 0; i < this.columnCount; i++) {
      const open = this.openPanelsOf(i);
      this.columnActivePanels[i] = remembered.find((t) => open.includes(t)) ?? open[0] ?? null;
    }
    const column = this.activePanel ? this.columnOf(this.activePanel) : -1;
    if (column !== -1) {
      this.currentColumn = column;
      this.columnActivePanels[column] = this.activePanel;
    } else if (this.currentColumn >= this.columnCount) {
      this.currentColumn = Math.max(0, this.columnCount - 1);
    }
    this.createAllTabs();
    this.updateTabBarState();
  }

  /** The panels the preset's columns list (the boot's start set when the preset is small). */
  presetPanelTypes() {
    const layout = this.layoutPresets && (this.layoutPresets[this.activeLayoutId || 'default'] || this.layoutPresets.default);
    const types = new Set();
    for (const column of layout?.root?.content ?? []) {
      for (const panel of column?.content ?? []) {
        if (panel?.componentType) types.add(panel.componentType);
      }
    }
    return types;
  }

  /** True when `componentType` has a tab (it is open). */
  isPanelOpen(componentType) {
    return this.panels.get(componentType)?.open === true;
  }

  /** The open panels of column `index`, in tab order. */
  openPanelsOf(index) {
    return (this.columnPanels[index] ?? []).filter((t) => this.isPanelOpen(t));
  }

  /**
   * Create tabs for all registered panels
   */
  createAllTabs() {
    log('info', 'Creating tabs for current column panels...');

    // Clear existing tabs
    if (this.tabBar) {
      this.tabBar.innerHTML = '';
    }

    // Make sure we have valid column panels
    if (!this.columnPanels[this.currentColumn]) {
      log('warn', `No panels found for column ${this.currentColumn}`);
      return;
    }

    // Create tabs only for the open panels in the current column
    const currentColumnPanels = this.openPanelsOf(this.currentColumn);
    for (const componentType of currentColumnPanels) {
      this.createTab(componentType);
    }

    log('info', `Created ${currentColumnPanels.length} tabs for column ${this.currentColumn}`);

    // Update navigation button states
    this.updateNavigationButtons();
  }

  /**
   * Setup the mobile layout structure
   */
  setupMobileLayout() {
    // Clear existing content
    this.container.innerHTML = '';
    this.container.className = 'mobile-layout-container';

    // Create content area
    this.contentArea = document.createElement('div');
    this.contentArea.className = 'mobile-panel-content';
    this.container.appendChild(this.contentArea);

    // Create navigation and tab bar container
    const bottomBar = document.createElement('div');
    bottomBar.className = 'mobile-bottom-bar';

    // Create left navigation button
    const leftNavBtn = document.createElement('button');
    leftNavBtn.className = 'mobile-nav-btn mobile-nav-left';
    leftNavBtn.innerHTML = '◀';
    leftNavBtn.addEventListener('click', () => this.navigateColumn(-1));

    // Create tab bar
    this.tabBar = document.createElement('div');
    this.tabBar.className = 'mobile-tab-bar';

    // Create right navigation button
    const rightNavBtn = document.createElement('button');
    rightNavBtn.className = 'mobile-nav-btn mobile-nav-right';
    rightNavBtn.innerHTML = '▶';
    rightNavBtn.addEventListener('click', () => this.navigateColumn(1));

    // Append elements to bottom bar
    bottomBar.appendChild(leftNavBtn);
    bottomBar.appendChild(this.tabBar);
    bottomBar.appendChild(rightNavBtn);

    this.container.appendChild(bottomBar);

    // Store navigation buttons reference
    this.navigationButtons = { left: leftNavBtn, right: rightNavBtn };
    this.bottomBar = bottomBar;
    this.watchBarReserve();
  }

  /**
   * ⛓ THE BAR'S RESERVE (slice `seedling-js-mobile-polish`, ⚖ the user 2026-10-27: *"On mobile, the bottom of the
   * Seedling panel is covered by the panel select bar at the bottom of the screen."*). The panels stop where the bar
   * ACTUALLY starts, measured, not where the CSS says it should: `--mobile-bar-reserve` (on the container) is how much
   * of the content area the fixed bar covers — the content's bottom minus the bar's top. The CSS height alone
   * (`--mobile-bar-h`) missed the bar's 1 px border, and it cannot see a container taller than the visible screen
   * (a browser without `dvh`, a bottom toolbar): the bar is fixed to the visible bottom, the container is not, and the
   * difference was covered. Re-measured on every resize of the window, the visual viewport, the container or the bar.
   */
  watchBarReserve() {
    const measure = () => {
      if (!this.bottomBar || !this.contentArea || !this.container) return;
      const bar = this.bottomBar.getBoundingClientRect();
      const content = this.contentArea.getBoundingClientRect();
      if (!(bar.height > 0) || !(content.height > 0)) return;
      const reserve = Math.max(0, Math.ceil(content.bottom - bar.top));
      const value = `${reserve}px`;
      if (this.container.style.getPropertyValue('--mobile-bar-reserve') !== value) {
        this.container.style.setProperty('--mobile-bar-reserve', value);
      }
      this.barReserve = reserve;
    };
    this.measureBarReserve = measure;
    measure();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener?.('resize', measure);
    if (typeof ResizeObserver === 'function') {
      this.barReserveObserver = new ResizeObserver(measure);
      this.barReserveObserver.observe(this.container);
      this.barReserveObserver.observe(this.bottomBar);
    }
  }

  /**
   * Create all registered panels synchronously
   * This matches desktop behavior where panels are created during layout loading
   */
  createAllPanelsSync() {
    log('info', 'Creating all panels synchronously to match desktop loading sequence...');

    // ⛓ frontend-mobile-basics: a small preset opens only the panels it lists; any other opens them all.
    const startSet = this.startsSmall ? this.presetPanelTypes() : null;
    for (const [componentType, panel] of this.panels) {
      panel.open = !startSet || startSet.has(componentType);
    }

    // Create the open panels immediately, matching Golden Layout's behavior
    for (const [componentType, panel] of this.panels) {
      if (panel.open && !panel.instance) {
        this.createPanelInstance(componentType);
      }
    }

    // Set initial active panels for each column (first open panel in each column)
    for (let i = 0; i < this.columnCount; i++) {
      this.columnActivePanels[i] = this.openPanelsOf(i)[0] ?? null;
    }

    // Show the first panel from the middle column by default
    const firstMiddlePanel = this.getFirstMiddleColumnPanel();
    if (firstMiddlePanel) {
      this.showPanel(firstMiddlePanel);
    } else {
      // Fallback to the first open panel if no middle column panels found
      const firstPanel = this.panelOrder.find((t) => this.isPanelOpen(t))
        ?? [...this.panels.keys()].find((t) => this.isPanelOpen(t));
      if (firstPanel) {
        this.showPanel(firstPanel);
      }
    }

    log('info', `${[...this.panels.values()].filter((p) => p.open).length} of ${this.panels.size} panels created (preset "${this.activeLayoutId}")`);
  }

  /**
   * Get the first panel from the middle column based on layout presets
   * @returns {string|null} The componentType of the first middle column panel
   */
  getFirstMiddleColumnPanel() {
    // ⛓ frontend-mobile-basics: the ACTIVE preset (it read `layoutPresets.default` whatever the boot loaded), and its
    // first OPEN panel there.
    // ⛓ frontend-mobile-layout-panel: with saved groups, the middle group's first open panel.
    if (this.savedGroups()) {
      return this.openPanelsOf(middleGroupIndex(this.columnCount))[0] ?? null;
    }
    const layout = this.layoutPresets && (this.layoutPresets[this.activeLayoutId || 'default'] || this.layoutPresets.default);
    const columns = layout?.root?.content;
    if (Array.isArray(columns) && columns.length > 0) {
      const middleColumn = columns[Math.floor(columns.length / 2)];
      for (const panel of middleColumn?.content ?? []) {
        if (panel?.componentType && this.isPanelOpen(panel.componentType)) {
          return panel.componentType;
        }
      }
    }
    return null;
  }

  /**
   * Legacy async method kept for compatibility
   * @deprecated Use createAllPanelsSync instead
   */
  async createAllPanels() {
    log('warn', 'createAllPanels (async) called - this is deprecated, panels should already be created');
    // Panels should already be created by createAllPanelsSync in initialize()
    // This method is kept for compatibility but shouldn't be needed
    return Promise.resolve();
  }

  /**
   * Register a panel component
   * @param {string} componentType - The component type identifier
   * @param {Function} componentFactory - The component factory function
   * @param {string} title - Display title for the panel
   * @param {Object} moduleInfo - Additional module information (icon, column, etc.)
   */
  registerPanel(componentType, componentFactory, title, moduleInfo = {}) {
    log('info', `Registering panel: ${componentType} (${title})`);

    const existing = this.panels.get(componentType);
    this.panels.set(componentType, {
      factory: componentFactory,
      instance: existing?.instance ?? null,
      element: existing?.element ?? null,
      title: title || componentType,
      icon: moduleInfo.icon,
      column: moduleInfo.column || 0,
      mobileAfter: typeof moduleInfo.mobileAfter === 'string' ? moduleInfo.mobileAfter : null,
      tabElement: existing?.tabElement ?? null,
      open: existing?.open ?? false,
      onTakenBack: existing?.onTakenBack ?? null,
    });

    // Before initialize(): tabs and places come later. After it (a module imported late): its place now; it opens
    // on demand (addPanel).
    if (this.isInitialized) this.placeUnlistedPanel(componentType);
  }

  /**
   * ⛓ frontend-mobile-basics: open a panel that has no tab — its place in its column (placeUnlistedPanel already
   * gave an unlisted one the end of its declared column, or the spot after its `mobileAfter` anchor), its instance
   * (created now if it has none: a late panel catches up on the boot events through subscribeWithReplay), its tab,
   * and, with `focus`, shown at once. An open panel is just shown (with `focus`).
   * @param {string} componentType
   * @param {{focus?: boolean}} [opts]
   * @returns {boolean} whether the panel is open and has an instance
   */
  addPanel(componentType, { focus = true } = {}) {
    const panel = this.panels.get(componentType);
    if (!panel) {
      log('warn', `addPanel: ${componentType} is not registered`);
      return false;
    }
    this.takeBackPanel(componentType);
    if (!this.panelOrder.includes(componentType)) this.placeUnlistedPanel(componentType);
    const wasOpen = panel.open === true;
    panel.open = true;
    if (!panel.instance) this.createPanelInstance(componentType);
    if (!panel.instance) {
      panel.open = wasOpen;
      return false;
    }
    if (!wasOpen) {
      const column = this.columnOf(componentType);
      if (column !== -1 && !this.columnActivePanels[column]) this.columnActivePanels[column] = componentType;
      if (column === this.currentColumn || !this.tabBar?.children.length) this.createAllTabs();
      this.updateNavigationButtons();
      if (!focus) this.updateTabBarState();
    }
    if (focus) this.showPanel(componentType);
    return true;
  }

  /**
   * ⛓ mini-panels-phone1: lend a panel's running instance to a mini line. Its tab goes, without the "closed by hand"
   * event: nobody closed it. Opening the panel from anywhere (addPanel) or switching its module off
   * (destroyPanelInstance) takes it back: `onTakenBack` puts its content back into the panel first.
   * @param {string} componentType
   * @param {() => void} onTakenBack
   * @returns {{instance: object, element: HTMLElement}|null}
   */
  lendPanel(componentType, onTakenBack) {
    const panel = this.panels.get(componentType);
    if (panel && !panel.instance) this.createPanelInstance(componentType);
    if (!panel?.instance) return null;
    panel.onTakenBack = onTakenBack;
    if (panel.open) this.takePanelOff(componentType);
    return { instance: panel.instance, element: panel.element };
  }

  /** End a loan (lendPanel), if there is one. @private */
  takeBackPanel(componentType) {
    const panel = this.panels.get(componentType);
    const onTakenBack = panel?.onTakenBack;
    if (!onTakenBack) return;
    panel.onTakenBack = null;
    onTakenBack();
  }

  /** Put a strip above the panels. The panels' own element is not moved: that would reload a game page in it. */
  addTopStrip(strip) {
    this.container.insertBefore(strip, this.contentArea);
  }

  /**
   * ⛓ frontend-mobile-basics: the tab's ×. Hides the panel and takes its tab away; the instance and the module keep
   * running (⚖ S2: closing a tab is not switching the module off). Quick Launch (ensurePanel) opens it again: the same
   * instance, so nothing subscribes twice. Publishes `ui:panelManuallyClosed`, as a desktop tab close does.
   * @param {string} componentType
   * @returns {boolean} whether a tab was closed
   */
  closePanel(componentType) {
    const panel = this.panels.get(componentType);
    if (!panel || panel.open !== true) return false;
    this.takePanelOff(componentType);
    panelManager.publishPanelClosed(componentType);
    return true;
  }

  /**
   * ⛓ frontend-mobile-basics: the Modules checkbox switched the module off. As the desktop does, the panel is
   * DESTROYED, not hidden: its container's 'destroy' fires (the panels' own `container.on('destroy', …)` teardown),
   * its element leaves the page and the entry forgets the instance. Switched on again, addPanel builds a new one,
   * which catches up through the late-panel replay.
   * @param {string} componentType
   * @returns {boolean} whether there was an instance to destroy
   */
  destroyPanelInstance(componentType) {
    const panel = this.panels.get(componentType);
    if (!panel) return false;
    this.takeBackPanel(componentType);
    const hadTab = panel.open === true;
    if (hadTab) this.takePanelOff(componentType);
    const element = panel.element;
    const hadInstance = !!panel.instance;
    if (element) {
      try {
        element.dispatchEvent(new CustomEvent('destroy'));
      } catch (error) {
        log('error', `Error destroying panel ${componentType}:`, error);
      }
      element.remove?.();
    }
    panel.instance = null;
    panel.element = null;
    if (hadTab) panelManager.publishPanelClosed(componentType);
    return hadInstance;
  }

  /** The column `componentType` has its place in, or -1. */
  columnOf(componentType) {
    return this.columnPanels.findIndex((c) => c.includes(componentType));
  }

  /** Take a panel's tab away and hide it; show a neighbour in its place if it was the one showing. @private */
  takePanelOff(componentType) {
    const panel = this.panels.get(componentType);
    panel.open = false;
    if (panel.element) panel.element.style.display = 'none';
    if (panel.tabElement) {
      panel.tabElement.remove?.();
      panel.tabElement = null;
    }
    const column = this.columnOf(componentType);
    const remaining = column === -1 ? [] : this.openPanelsOf(column);
    if (column !== -1 && this.columnActivePanels[column] === componentType) {
      const list = this.columnPanels[column];
      const at = list.indexOf(componentType);
      // The tab before it, else the one after it.
      const before = list.slice(0, at).reverse().find((t) => this.isPanelOpen(t));
      this.columnActivePanels[column] = before ?? remaining[0] ?? null;
    }
    if (this.activePanel === componentType) {
      this.activePanel = null;
      const next = column !== -1 ? this.columnActivePanels[column] : null;
      if (next) {
        this.showPanel(next);
      } else {
        // Its column has no tab left: the nearest column that has one.
        const columns = [...Array(this.columnCount).keys()]
          .sort((a, b) => Math.abs(a - column) - Math.abs(b - column) || a - b);
        const other = columns.find((i) => this.openPanelsOf(i).length > 0);
        if (other !== undefined) {
          this.showPanel(this.columnActivePanels[other] ?? this.openPanelsOf(other)[0]);
        } else {
          this.createAllTabs();
        }
      }
    } else if (column === this.currentColumn) {
      this.createAllTabs();
      this.updateTabBarState();
    } else {
      this.updateNavigationButtons();
    }
  }

  /**
   * Create a tab for a panel
   * @param {string} componentType - The component type identifier
   */
  createTab(componentType) {
    const panel = this.panels.get(componentType);
    if (!panel || !this.tabBar) return;

    const tab = document.createElement('div');
    tab.className = 'mobile-tab';
    tab.dataset.componentType = componentType;

    // Create tab content with icon and label
    tab.innerHTML = `
      <div class="mobile-tab-icon">${this.getIconForPanel(componentType)}</div>
      <div class="mobile-tab-label">${panel.title}</div>
    `;

    tab.addEventListener('click', () => {
      this.showPanel(componentType);
    });

    // ⛓ frontend-mobile-basics: the close control. ⛓ frontend-mobile-layout-panel (⚖ the maintainer ebb14898 + 5c0d5f63):
    // only when "Show close (×) on tabs" is on.
    if (this.arrangement?.showClose === true) this.appendCloseControl(tab, componentType, panel);

    panel.tabElement = tab;
    this.tabBar.appendChild(tab);
  }

  /** The tab's × (title and aria-label "Close <panel title>"). @private */
  appendCloseControl(tab, componentType, panel) {
    const close = document.createElement('button');
    close.type = 'button';
    close.className = MOBILE_TAB_CLOSE_CLASS;
    close.textContent = '×';
    close.title = mobileTabCloseTitle(panel.title);
    close.setAttribute('aria-label', mobileTabCloseTitle(panel.title));
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      this.closePanel(componentType);
    });
    tab.appendChild(close);
  }

  /**
   * Get icon for panel type
   * @param {string} componentType - The component type
   * @returns {string} Icon HTML or emoji
   */
  getIconForPanel(componentType) {
    const panel = this.panels.get(componentType);

    // First priority: use icon from moduleInfo if provided
    if (panel && panel.icon) {
      return panel.icon;
    }

    // Second priority: use first letter of title
    if (panel && panel.title) {
      const firstLetter = panel.title.charAt(0).toUpperCase();
      return `<span style="font-weight: bold; font-size: 1.2em;">${firstLetter}</span>`;
    }

    // Fallback: generic icon
    return '📱';
  }

  /**
   * Navigate to a different column
   * @param {number} direction - Direction to navigate (-1 for left, 1 for right)
   */
  navigateColumn(direction) {
    // ⛓ frontend-mobile-layout-panel: the nearest column that way with an open panel (a group may be empty now).
    const newColumn = this.nextColumnWithTabs(direction);
    if (newColumn === -1) {
      return;
    }

    // Switch to the new column
    this.currentColumn = newColumn;

    // Refresh tabs for the new column
    this.createAllTabs();

    // Show the remembered active panel for this column
    const activePanelForColumn = this.columnActivePanels[this.currentColumn];
    if (activePanelForColumn) {
      this.showPanel(activePanelForColumn);
    } else {
      // If no active panel remembered, show the first open panel in the column
      const firstPanelInColumn = this.openPanelsOf(this.currentColumn)[0];
      if (firstPanelInColumn) {
        this.showPanel(firstPanelInColumn);
      }
    }

    log('info', `Navigated to column ${this.currentColumn}`);
  }

  /**
   * Update navigation button states based on current column
   */
  /** The nearest column from the current one in `direction` (-1 / 1) that has an open panel, or -1. */
  nextColumnWithTabs(direction) {
    for (let i = this.currentColumn + direction; i >= 0 && i < this.columnCount; i += direction) {
      if (this.openPanelsOf(i).length > 0) return i;
    }
    return -1;
  }

  updateNavigationButtons() {
    if (!this.navigationButtons) return;
    // Every change of the groups, the tabs or the group in view comes through here: the mini lines hear it.
    liveGroupsChanged();

    // Disable a button when no column that way has an open panel
    const canGoLeft = this.nextColumnWithTabs(-1) !== -1;
    this.navigationButtons.left.disabled = !canGoLeft;
    this.navigationButtons.left.style.opacity = canGoLeft ? '1' : '0.3';

    const canGoRight = this.nextColumnWithTabs(1) !== -1;
    this.navigationButtons.right.disabled = !canGoRight;
    this.navigationButtons.right.style.opacity = canGoRight ? '1' : '0.3';
  }

  /**
   * Show a specific panel
   * @param {string} componentType - The component type to show
   */
  showPanel(componentType) {
    const panel = this.panels.get(componentType);
    if (!panel) {
      log('warn', `Panel not found: ${componentType}`);
      return;
    }
    // ⛓ frontend-mobile-basics: a panel with no tab is opened by addPanel (ensurePanel), never just shown.
    if (panel.open !== true) {
      log('warn', `Panel ${componentType} has no tab; not showing it (open it with ensurePanel)`);
      return;
    }

    // Determine which column this panel belongs to
    let panelColumn = -1;
    for (let i = 0; i < this.columnCount; i++) {
      if (this.columnPanels[i].includes(componentType)) {
        panelColumn = i;
        break;
      }
    }

    // ALWAYS update to the panel's column to keep selector in sync
    if (panelColumn !== -1) {
      const columnChanged = (panelColumn !== this.currentColumn);
      this.currentColumn = panelColumn;

      // Create or refresh tabs if needed
      // Check if tabs exist at all (first time) or if column changed
      const needsTabUpdate = !this.tabBar.children.length || columnChanged;
      if (needsTabUpdate) {
        this.createAllTabs();
      }
    }

    // Hide all panels
    this.panels.forEach((p, type) => {
      if (p.element) {
        p.element.style.display = 'none';
      }
    });

    // Show the selected panel
    if (panel.element) {
      panel.element.style.display = 'block';

      // Emit 'show' on the mock container element so panels using
      // container.on('show', ...) (e.g. proofGraph) get notified
      panel.element.dispatchEvent(new CustomEvent('show'));

      // Notify the panel it's being shown (some panels might need to refresh)
      if (panel.instance) {
        if (typeof panel.instance.onShow === 'function') {
          panel.instance.onShow();
        }

        // If panel has a refresh method, call it
        if (typeof panel.instance.refresh === 'function') {
          panel.instance.refresh();
        }
      }
    } else if (!panel.instance) {
      // Fallback: Create panel if it wasn't created yet (shouldn't happen with createAllPanels)
      log('warn', `Panel ${componentType} not pre-created, creating now...`);
      this.createPanelInstance(componentType);
      if (panel.element) {
        panel.element.style.display = 'block';
      }
    }

    // Update active state
    this.activePanel = componentType;

    // Remember the active panel for this column
    if (panelColumn !== -1) {
      this.columnActivePanels[panelColumn] = componentType;
    }

    // Update tab bar active state
    this.updateTabBarState();

    // Emit panel activation event
    eventBus.publish('ui:panelActivated', {
      componentType,
      isMobile: true
    }, 'mobileLayoutManager');
  }

  /**
   * Create a single panel instance (helper method)
   * @param {string} componentType - The component type to create
   */
  createPanelInstance(componentType) {
    const panel = this.panels.get(componentType);
    if (!panel || panel.instance) return;

    try {
      const panelContainer = document.createElement('div');
      panelContainer.className = 'mobile-panel-instance';
      panelContainer.style.display = 'none';
      panelContainer.dataset.componentType = componentType;

      const mockContainer = {
        element: panelContainer,
        width: this.contentArea.clientWidth,
        height: this.contentArea.clientHeight,
        on: (event, handler) => {
          panelContainer.addEventListener(event, handler);
        },
        emit: (event) => {
          panelContainer.dispatchEvent(new CustomEvent(event));
        }
      };

      const componentState = {
        isMobile: true,
        componentType: componentType
      };

      // Create the panel instance - this matches Golden Layout's behavior
      // The panel constructor will set up event subscriptions
      const uiProvider = new panel.factory(mockContainer, componentState, componentType);

      if (uiProvider && typeof uiProvider.getRootElement === 'function') {
        const rootElement = uiProvider.getRootElement();
        if (rootElement instanceof HTMLElement) {
          panelContainer.appendChild(rootElement);
          this.contentArea.appendChild(panelContainer);

          panel.instance = uiProvider;
          panel.element = panelContainer;

          // Call onMount if it exists - this matches Golden Layout behavior
          if (typeof uiProvider.onMount === 'function') {
            uiProvider.onMount(mockContainer, componentState);
          }
          // ⛓ S1: mounted — ensurePanel / ui:panelReady listeners.
          announcePanelReady(componentType);

          // Panels will initialize themselves when they receive app:readyForUiDataLoad event

          log('info', `Panel created and ready for events: ${componentType}`);
        }
      }
    } catch (error) {
      log('error', `Error creating panel ${componentType}:`, error);
    }
  }

  /**
   * Update tab bar to show active panel
   */
  updateTabBarState() {
    this.panels.forEach((panel, type) => {
      if (panel.tabElement) {
        if (type === this.activePanel) {
          panel.tabElement.classList.add('active');
          // Scroll the active tab into view
          this.scrollTabIntoView(panel.tabElement);
        } else {
          panel.tabElement.classList.remove('active');
        }
      }
    });
  }

  /**
   * Scroll a tab element into view smoothly
   * @param {HTMLElement} tabElement - The tab element to scroll into view
   */
  scrollTabIntoView(tabElement) {
    if (!tabElement || !this.tabBar) return;

    const tabBarRect = this.tabBar.getBoundingClientRect();
    const tabRect = tabElement.getBoundingClientRect();

    // Check if tab is fully visible
    const isFullyVisible =
      tabRect.left >= tabBarRect.left &&
      tabRect.right <= tabBarRect.right;

    if (!isFullyVisible) {
      // Calculate scroll position to center the tab if possible
      const scrollLeft = tabElement.offsetLeft - (tabBarRect.width / 2) + (tabRect.width / 2);

      this.tabBar.scrollTo({
        left: Math.max(0, scrollLeft),
        behavior: 'smooth'
      });
    }
  }

  /**
   * Attach event listeners
   */
  attachEventListeners() {
    // Listen for panel activation requests
    // ⛓ S1: one ensure path (panelManager.ensurePanel → _ensureMobilePanel,
    // which creates the instance if needed and shows it). `ensure: false`
    // keeps the plain show.
    panelManager.attachMobileLayout(this);
    eventBus.subscribe('ui:activatePanel', (payload) => {
      if (payload && payload.panelId) {
        if (payload.ensure === false) {
          // Focus only, as on the desktop: a panel with no tab is not opened behind the user's back.
          if (this.isPanelOpen(payload.panelId)) this.showPanel(payload.panelId);
          return;
        }
        panelManager.ensurePanel(payload.panelId).catch((err) => {
          log('warn', `Panel not opened: ${payload.panelId} (${err?.code ?? err?.message ?? err})`);
        });
      }
    }, 'mobileLayoutManager');

    // Listen for orientation changes
    window.addEventListener('orientationchange', () => {
      this.handleOrientationChange();
    });
  }

  /**
   * Handle device orientation changes
   */
  handleOrientationChange() {
    this.measureBarReserve?.();
    // Refresh current panel layout if needed
    if (this.activePanel) {
      const panel = this.panels.get(this.activePanel);
      if (panel && panel.instance && typeof panel.instance.onResize === 'function') {
        setTimeout(() => {
          panel.instance.onResize();
        }, 100);
      }
    }
  }

  /**
   * Activate a specific panel by type
   * @param {string} componentType - The component type to activate
   */
  activatePanel(componentType) {
    this.showPanel(componentType);
  }

  /**
   * Get all registered panels
   * @returns {Array} Array of panel info objects
   */
  getAllPanels() {
    return Array.from(this.panels.entries()).map(([type, panel]) => ({
      componentType: type,
      title: panel.title,
      hasInstance: !!panel.instance,
      isOpen: panel.open === true,
      isActive: type === this.activePanel
    }));
  }

  /**
   * Check if layout manager is in mobile mode
   * @returns {boolean} Always true for mobile layout manager
   */
  isMobile() {
    return true;
  }
}

// Export singleton instance
const mobileLayoutManager = new MobileLayoutManager();
export default mobileLayoutManager;