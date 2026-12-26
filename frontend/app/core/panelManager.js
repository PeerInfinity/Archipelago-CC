// frontend/app/core/panelManager.js
import { recordPanelUi } from './panelUiRegistry.js';
import eventBus from './eventBus.js';
import { GoldenLayout } from '../../libs/golden-layout/js/esm/golden-layout.js';
import { centralRegistry } from './centralRegistry.js'; // Corrected import
import { afterPanelOpen, setPanelOpener } from './panelOpener.js';
import { addFullStackUnderMinis, columnIndex, firstFullStack, isMiniStack } from './miniStacks.js';
import { lockUnclosable, unclosableComponentTypes } from '../layout/closability.js';

// Helper function for logging with fallback
/** Published when a panel's tab is closed (not when a layout swap destroys it). */
export const PANEL_MANUALLY_CLOSED_EVENT = 'ui:panelManuallyClosed';

/**
 * Published by `applyLayoutConfig` (utils/dataApplicator.js) once a live layout
 * import has rebuilt the layout; payload `{ previousComponentTypes }`. The
 * initializer reconciles module states on it (syncModuleStatesToLayout).
 */
export const LAYOUT_REPLACED_EVENT = 'layout:replaced';

/**
 * Published by every panel factory once a panel's UI has MOUNTED (root element
 * in the container, `onMount` called); payload `{ panelId }` = the
 * componentType. `ensurePanel` waits on it before resolving, so a caller can
 * await a panel before it sends a navigate event. Registered as a `panelManager`
 * publish in init.js / init-bundled.js (⛔ the app bus drops an unregistered
 * publish).
 */
export const PANEL_READY_EVENT = 'ui:panelReady';

/** How long `ensurePanel` waits for a created panel's `ui:panelReady`. */
export const PANEL_READY_TIMEOUT_MS = 10000;

/**
 * Why `ensurePanel` would not open a panel. ⚖ the maintainer 2026-12-08 (S1): a module
 * switched off in the Modules panel stays off when another panel asks for it;
 * on-demand opening applies to closed tabs and never-opened panels only.
 */
export const PANEL_OPEN_REFUSALS = Object.freeze({
  /** No registered panel component (the module is not loaded: disabled in its mode config, or unknown). */
  NOT_REGISTERED: 'PANEL_NOT_REGISTERED',
  /** The module is disabled (the Modules checkbox, or its mode config). Closing a tab never disables (S2). */
  MODULE_DISABLED: 'MODULE_DISABLED',
  /** No layout (desktop or mobile) and no module manager to open it with. */
  NO_LAYOUT: 'NO_LAYOUT',
  /** The module was enabled but no tab of the type appeared. */
  NOT_CREATED: 'PANEL_NOT_CREATED',
  /** The tab appeared but its factory never announced a mount (it threw). */
  NOT_MOUNTED: 'PANEL_NOT_MOUNTED',
});

/**
 * The open-on-demand rule for one module (the module manager's
 * `panelOpenRefusal` applies it to its own state). Opens: an enabled module
 * (closing its tab leaves it enabled, S2); one never loaded whose definition
 * is enabled. Refuses everything else.
 *
 * @param {object|undefined} definition  the module's mode-config definition
 * @param {object|undefined} state       its runtime state `{ enabled }`
 * @returns {string|null} a PANEL_OPEN_REFUSALS code, or null to open
 */
export function panelOpenRefusalFor(definition, state) {
  if (!definition) return PANEL_OPEN_REFUSALS.NOT_REGISTERED;
  if (!state) return definition.enabled === false ? PANEL_OPEN_REFUSALS.MODULE_DISABLED : null;
  if (state.enabled === true) return null;
  return PANEL_OPEN_REFUSALS.MODULE_DISABLED;
}

/** The rejection `ensurePanel` gives; `code` is one of PANEL_OPEN_REFUSALS. */
export class PanelOpenRefused extends Error {
  constructor(code, componentType, moduleId) {
    super(`ensurePanel: ${componentType ?? moduleId ?? '?'} not opened (${code})`);
    this.name = 'PanelOpenRefused';
    this.code = code;
    this.componentType = componentType ?? null;
    this.moduleId = moduleId ?? null;
  }
}

/**
 * Announce a mounted panel. ⛔ Every factory that builds a panel calls this
 * after `onMount` (desktopLayout.js, the dynamic-enable factory in
 * initialization/index.js, mobileLayoutManager.createPanelInstance).
 */
export function announcePanelReady(componentType, bus = eventBus) {
  try {
    bus?.publish?.(PANEL_READY_EVENT, { panelId: componentType }, 'panelManager');
  } catch (err) {
    log('error', `${PANEL_READY_EVENT} for ${componentType} threw:`, err);
  }
}

/** Loops' "Keep this panel focused" lock (false when Loops is absent). */
function isLoopsFocusLocked() {
  try {
    // Probe first: getPublicFunction logs an error when Loops is absent.
    if (!centralRegistry.publicFunctions?.get?.('loops')?.has?.('isFocusLocked')) return false;
    return centralRegistry.getPublicFunction('loops', 'isFocusLocked')?.() === true;
  } catch {
    return false;
  }
}

function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('panelManager', message, ...data);
  } else {
    const consoleMethod =
      console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[panelManager] ${message}`, ...data);
  }
}

/**
 * Wire a panel provider's lifecycle methods onto its Golden Layout container:
 * `onShow` on 'show', `onHide` on 'hide', `onResize` on 'resize' — each only
 * when the provider has it.
 *
 * ⛔ EVERY FACTORY GOLDEN LAYOUT BUILDS PANELS WITH MUST CALL THIS
 * (slice T4, trap 1404). The panels are built by
 * `desktopLayout.js`'s factory and the dynamic-enable one in
 * `initialization/index.js`, not by `registerPanelComponent`'s wrapper below.
 * Until T4 only that unused wrapper wired these, so a provider's `onShow`
 * never ran on a tab switch (measured: the container emitted 'show' 3 times,
 * the provider heard 0). Being on every path, it also records the panel in
 * panelUiRegistry.js (container → UI instance), for the mini row.
 *
 * @param {object} container  the Golden Layout ComponentContainer
 * @param {object} uiProvider the panel's UI instance
 * @returns {string[]} the events wired, in order
 */
export function wirePanelLifecycle(container, uiProvider) {
  const wired = [];
  recordPanelUi(container, uiProvider);
  if (!container || typeof container.on !== 'function' || !uiProvider) return wired;
  for (const [event, method] of [['show', 'onShow'], ['hide', 'onHide'], ['resize', 'onResize']]) {
    if (typeof uiProvider[method] === 'function') {
      // ⛔ A THROW HERE WOULD ABORT GOLDEN LAYOUT'S OWN EMIT, mid layout
      // update (T4 measured one: a panel's never-before-called onShow threw on
      // every show once this wiring reached it). Logged by name instead.
      container.on(event, () => {
        try {
          uiProvider[method]();
        } catch (err) {
          log('error', `${uiProvider.constructor?.name ?? 'panel'}.${method} threw on '${event}':`, err);
        }
      });
      wired.push(event);
    }
  }
  return wired;
}

class PanelManager {
  constructor() {
    log('info', '[PanelManager CONSTRUCTOR CALLED]', new Date().toISOString());
    this.layout = null; // Golden Layout instance
    this.gameUI = null; // GameUI instance
    this.panelMap = new Map(); // Map<GoldenLayoutContainer, { uiInstance: object, container: GoldenLayoutContainer, componentType: string }>
    this.panelMapById = new Map(); // Map<string, { componentType: string, panelInstance: object }>
    this.isInitialized = false; // Add initialization flag
    this.layoutSwapDepth = 0; // > 0 while withLayoutSwap() runs
    this._ensuring = new Map(); // componentType → the in-flight ensurePanel creation (one per type)
    this.mobileLayout = null; // set by mobileLayoutManager.attachEventListeners
    this.moduleManager = null; // tests inject one; the app's is window.moduleManagerApi
    log('info', 'PanelManager instance created');
  }

  /**
   * Run `fn` (a synchronous `goldenLayout.loadLayout(...)`) as a LAYOUT SWAP:
   * the items Golden Layout destroys meanwhile are still unmapped, but they do
   * NOT publish PANEL_MANUALLY_CLOSED_EVENT — nobody closed them (before S2,
   * publishing disabled every module whose tab the new layout rebuilds, trap
   * 1424). The
   * caller reconciles module states afterwards (LAYOUT_REPLACED_EVENT).
   * Synchronous is enough: measured, every itemDestroyed of a loadLayout has
   * fired by the time it returns, and none after the next tick.
   * @param {() => *} fn
   * @returns {*} fn's result
   */
  withLayoutSwap(fn) {
    this.layoutSwapDepth++;
    try {
      return fn();
    } finally {
      this.layoutSwapDepth--;
    }
  }

  /** @returns {boolean} whether a withLayoutSwap() is running. */
  isLayoutSwapInProgress() {
    return this.layoutSwapDepth > 0;
  }

  /**
   * Initialize the PanelManager with required instances.
   * @param {GoldenLayout} goldenLayout - The Golden Layout instance.
   * @param {GameUI} gameUIInstance - The main GameUI instance.
   */
  initialize(goldenLayout, gameUIInstance) {
    // Log entry and the passed goldenLayout object immediately
    // log('info',
    //   '[PanelManager.initialize DEBUG] Method Entered. GoldenLayout object is:',
    //   goldenLayout
    // );
    // Check if goldenLayout looks like a valid GoldenLayout instance
    if (
      !goldenLayout ||
      typeof goldenLayout.registerComponentFactoryFunction !== 'function' ||
      typeof goldenLayout.loadLayout !== 'function'
    ) {
      log(
        'error',
        '[PanelManager.initialize] CRITICAL: Passed goldenLayout object does NOT appear to be a valid GoldenLayout instance.', // Kept as error
        goldenLayout
      );
      this.isInitialized = false;
      return; // Stop if GL instance is bad
    }

    try {
      // log('info', '[PanelManager.initialize DEBUG] Inside main try block.');
      if (this.isInitialized) {
        log('warn', '[PanelManager.initialize] Already initialized. Skipping.');
        return;
      }

      this.goldenLayout = goldenLayout; // Use this.goldenLayout consistently
      this.gameUI = gameUIInstance;
      // log('info',
      //   '[PanelManager.initialize DEBUG] this.goldenLayout has been assigned.'
      // );

      this.panelMap.clear();
      this.panelMapById.clear();
      // log('info',
      //   '[PanelManager.initialize DEBUG] panelMap and panelMapById cleared.'
      // );

      // Subscribe to ui:activatePanel event
      // ⛓ S1 open-on-demand: a panel that is asked for opens if it is closed
      // (ensurePanel). `ensure: false` keeps the old focus-only behaviour —
      // the background publishers (substrate self-raise on a region load, the
      // Loops queue, a world load) use it, so a tab the user closed is not
      // reopened behind their back (pinned in panelOpenOnDemand.test.js).
      eventBus.subscribe('ui:activatePanel', (payload) => {
        if (payload && payload.panelId) {
          log(
            'info',
            `[PanelManager] Received ui:activatePanel for ${payload.panelId}${payload.ensure === false ? ' (focus only)' : ''}.`
          );
          if (payload.ensure === false) {
            this.activatePanel(payload.panelId);
            return;
          }
          this.ensurePanel(payload.panelId).catch((err) => {
            log('info', `[PanelManager] ui:activatePanel ${payload.panelId}: ${err?.code ?? err?.message ?? err}`);
          });
        }
      }, 'panelManager');

      // Subscribe to ui:movePanel event
      eventBus.subscribe('ui:movePanel', (payload) => {
        if (payload && payload.componentType && payload.targetStackId) {
          log(
            'info',
            `[PanelManager] Received ui:movePanel for ${payload.componentType} -> ${payload.targetStackId}`
          );
          this.movePanel(payload.componentType, payload.targetStackId);
        }
      }, 'panelManager');

      // Attempt to populate panelMap from existing items
      if (
        this.goldenLayout &&
        typeof this.goldenLayout.getAllContentItems === 'function'
      ) {
        // log('info',
        //   '[PanelManager.initialize DEBUG] Attempting to get all content items...'
        // );
        const allItems = this.goldenLayout.getAllContentItems(); // Get items
        // log('info',
        //   `[PanelManager.initialize DEBUG] Found ${allItems.length} existing content items.`
        // );
        allItems.forEach((item) => {
          if (item.isComponent && item.componentType && item.id) {
            // For initial population, we don't have the UI instance,
            // so the mapping might be less complete or handled differently.
            // The current addMapping expects (container, uiInstance).
            // For now, let's skip adding to panelMap here as it's primarily populated
            // when components are constructed by GL via registerPanelComponent.
            // The main goal is to get GL initialized.
            // log('info',
            //   `[PanelManager.initialize DEBUG] Existing component found: Type: ${item.componentType}, ID: ${item.id}`
            // );
          }
        });
      } else {
        log(
          'warn',
          '[PanelManager.initialize] this.goldenLayout.getAllContentItems is not a function or goldenLayout not set.' // Kept as warn
        );
      }

      // Attempt to attach event listener
      if (this.goldenLayout && typeof this.goldenLayout.on === 'function') {
        // log('info',
        //   "[PanelManager.initialize DEBUG] Attempting to attach 'itemDestroyed' listener..."
        // );
        this.goldenLayout.on('itemDestroyed', (item) => {
          // Ensure this part is also robust
          try {
            // GL fires itemDestroyed with a BubblingEvent; the actual content item is in item.target
            const contentItem = item.target || item;
            if (contentItem.isComponent) {
              const componentType = contentItem.componentType;
              const panelId = contentItem.id;
              log(
                'info',
                `[PanelManager itemDestroyed Event] Component Type: ${componentType}, Panel ID: ${panelId}`
              );
              if (this.panelMapById.has(panelId)) {
                this.removeMappingByPanelId(panelId);
              } else if (this.panelMap.has(componentType)) {
                log(
                  'warn',
                  `[PanelManager itemDestroyed Event] panelId ${panelId} not in panelMapById. ComponentType ${componentType} might be in panelMap, but not removing by type to avoid ambiguity.`
                );
              }

              // Publish ui:panelManuallyClosed centrally for whoever follows
              // tab closes. It does NOT disable the module (⚖ S2: closing a
              // tab only hides it). Not during a layout swap: the layout is being replaced, not
              // closed by anyone (see withLayoutSwap).
              const componentEntry = centralRegistry.panelComponents.get(componentType);
              if (this.isLayoutSwapInProgress()) {
                log('debug', `[PanelManager itemDestroyed Event] ${componentType} destroyed by a layout swap; not publishing ${PANEL_MANUALLY_CLOSED_EVENT}.`);
              } else if (componentEntry && componentEntry.moduleId) {
                eventBus.publish(PANEL_MANUALLY_CLOSED_EVENT, {
                  moduleId: componentEntry.moduleId,
                }, 'panelManager');
              }
            }
          } catch (e) {
            log(
              'error',
              '[PanelManager itemDestroyed Event] Error in handler:',
              e
            );
          }
        });
        // log('info',
        //   "[PanelManager.initialize DEBUG] 'itemDestroyed' listener attached."
        // );
      } else {
        log(
          'warn',
          '[PanelManager.initialize] this.goldenLayout.on is not a function or goldenLayout not set.' // Kept as warn
        );
      }

      this.isInitialized = true;
      eventBus.publish('panelManager:initialized', {}, 'panelManager');
      // log('info',
      //   '[PanelManager.initialize DEBUG] Initialization COMPLETE. isInitialized set to true.'
      // );
    } catch (error) {
      log(
        'error',
        '[PanelManager.initialize] CRITICAL ERROR during initialization:', // Kept as error
        error,
        error.stack
      );
      this.isInitialized = false; // Ensure it reflects failure
    }
    // log('info',
    //   '[PanelManager.initialize DEBUG] Method Exiting. isInitialized =',
    //   this.isInitialized
    // );
  }

  /**
   * Registers a UI component type with Golden Layout using a wrapper class.
   * @param {string} componentTypeName - The name used in Golden Layout config (e.g., 'inventoryPanel').
   * @param {Function} uiInstanceGetter - A function that returns the specific UI instance or provider object.
   */
  registerPanelComponent(componentTypeName, uiInstanceGetter) {
    if (!this.goldenLayout) {
      log(
        'error',
        `Cannot register component '${componentTypeName}': PanelManager not initialized (goldenLayout instance missing).`
      );
      return;
    }
    if (typeof uiInstanceGetter !== 'function') {
      log(
        'error',
        `Cannot register component '${componentTypeName}': uiInstanceGetter must be a function.`
      );
      return;
    }

    log(
      'info',
      `Registering Golden Layout component constructor for: ${componentTypeName}`
    );

    const self = this; // Capture the PanelManager instance ('this')

    // Define the Wrapper Class Constructor Golden Layout will use
    const WrapperComponent = function (container, componentState) {
      // 'this' refers to the instance of WrapperComponent created by Golden Layout
      log(
        'info',
        `--- WrapperComponent constructor executing for: ${componentTypeName} ---`
      );
      try {
        this.unsubscribeHandles = []; // For eventBus subscriptions specific to this panel instance

        const uiProvider = uiInstanceGetter(container, componentState);
        if (!uiProvider) throw new Error('Could not get UI instance/provider');

        const rootElement = uiProvider.getRootElement();
        if (!rootElement || !(rootElement instanceof HTMLElement)) {
          log(
            'error',
            `[WrapperComponent for ${componentTypeName}] uiProvider.getRootElement() invalid. Got:`,
            rootElement
          );
          throw new Error('UI did not return a valid root DOM element.');
        }

        // THE CRITICAL LINE:
        container.element.append(rootElement);
        // GoldenLayout expects `container.element` to be the direct child it manages for its layout.
        // The UI's content should go *inside* `container.element`.

        log(
          'info',
          `   [${componentTypeName}] Root element appended to container.element.`
        );

        this.uiProvider = uiProvider;
        this.glContainer = container; // Store GL container

        // Call onMount on the uiProvider, now that its element is in the DOM
        if (typeof uiProvider.onMount === 'function') {
          log(
            'info',
            `   [${componentTypeName}] Calling uiProvider.onMount...`
          );
          uiProvider.onMount(container, componentState); // Pass GL container and state
        }

        // Add mapping to PanelManager for its tracking
        if (self) {
          // 'self' is the PanelManager instance from outer scope
          self.addMapping(container, uiProvider);
        }
      } catch (error) {
        log(
          'error',
          `Error in WrapperComponent constructor for ${componentTypeName}:`,
          error
        );
        container.element.innerHTML = `<div style="padding: 10px; color: red;">Error initializing panel ${componentTypeName}: ${error.message}</div>`;
      }

      // GoldenLayout V2 component lifecycle methods
      // GL will call this.destroy() when the component item is destroyed
      this.destroy = () => {
        log(
          'info',
          `--- WrapperComponent.destroy executing for: ${componentTypeName} ---`
        );
        if (
          this.uiProvider &&
          typeof this.uiProvider.onUnmount === 'function'
        ) {
          try {
            this.uiProvider.onUnmount();
          } catch (unmountError) {
            log(
              'error',
              `Error during ${componentTypeName}.onUnmount:`,
              unmountError
            );
          }
        }
        this.unsubscribeHandles.forEach((unsub) => unsub()); // Clean up any eventBus subscriptions made by this wrapper
        this.unsubscribeHandles = [];

        if (self && this.glContainer) {
          // Use stored GL container for removal
          self.removeMapping(this.glContainer);
        }
        log(
          'info',
          `   [${componentTypeName}] WrapperComponent destroy completed.`
        );
      };

      // Optional: handle show/hide/resize if your UI components need them
      wirePanelLifecycle(container, this.uiProvider);
    };

    // Register the component type with Golden Layout
    try {
      this.goldenLayout.registerComponentFactoryFunction(
        componentTypeName,
        WrapperComponent
      );
      log(
        'info',
        `Successfully registered component factory for ${componentTypeName} with GoldenLayout.`
      );
    } catch (e) {
      log(
        'error',
        `Failed to register component factory for ${componentTypeName} with GoldenLayout:`,
        e
      );
    }
  }

  /**
   * Adds a mapping between a Golden Layout container and a UI instance.
   * @param {GoldenLayoutContainer} container - The Golden Layout container instance.
   * @param {object} uiInstance - The UI component instance.
   */
  addMapping(container, uiInstance) {
    const componentType =
      container.componentType ||
      (uiInstance && uiInstance.constructor
        ? uiInstance.constructor.name
        : 'UnknownType');
    const moduleId =
      uiInstance && uiInstance.moduleId ? uiInstance.moduleId : 'UnknownModule';
    log(
      'info',
      `[PanelManager DEBUG] addMapping: Attempting to ADD componentType '${componentType}' (Module: '${moduleId}'). Current panelMap size BEFORE add: ${this.panelMap.size}. Container componentType: ${container.componentType}`
    );
    if (this.panelMap.has(container)) {
      log(
        'warn',
        '[PanelManager DEBUG] addMapping: Container already mapped. Overwriting.',
        container
      );
    }
    this.panelMap.set(container, { uiInstance, container });
    log(
      'info',
      `[PanelManager DEBUG] addMapping: Successfully ADDED componentType '${componentType}' (Module: '${moduleId}'). New panelMap size AFTER add: ${this.panelMap.size}.`
    );
  }

  /**
   * Removes the mapping for a Golden Layout container.
   * @param {GoldenLayoutContainer} container - The Golden Layout container instance.
   */
  removeMapping(container) {
    if (this.panelMap.has(container)) {
      const { uiInstance } = this.panelMap.get(container);
      // Log before deletion
      const componentType =
        container.componentType ||
        (uiInstance && uiInstance.constructor
          ? uiInstance.constructor.name
          : 'UnknownType');
      const moduleId =
        uiInstance && uiInstance.moduleId
          ? uiInstance.moduleId
          : 'UnknownModule';
      log(
        'info',
        `[PanelManager DEBUG] removeMapping: Attempting to remove componentType '${componentType}' (Module: '${moduleId}') from panelMap. Current size: ${this.panelMap.size}. Container:`,
        container
      );
      this.panelMap.delete(container);
      log(
        'info',
        `[PanelManager DEBUG] removeMapping: Successfully removed. New panelMap size: ${this.panelMap.size}.`
      );
      // Original console log for non-found was empty, let's keep it that way or add a specific one if needed
    } else {
      // log('warn', '[PanelManager] Attempted to remove a container not in panelMap:', container);
    }
  }

  /**
   * Retrieves the UI instance associated with a given Golden Layout container.
   * @param {GoldenLayoutContainer} container - The Golden Layout container instance.
   * @returns {object | null} The UI instance or null if not found.
   */
  getUiInstanceForContainer(container) {
    return this.panelMap.get(container)?.uiInstance || null;
  }

  /**
   * Retrieves the Golden Layout container associated with a given UI instance.
   * @param {object} uiInstance - The UI component instance.
   * @returns {GoldenLayoutContainer | null} The container or null if not found.
   */
  getContainerForUiInstance(uiInstance) {
    for (const [container, mapping] of this.panelMap.entries()) {
      if (mapping.uiInstance === uiInstance) {
        return container;
      }
    }
    return null;
  }

  /**
   * Clears all mappings. Useful during layout reinitialization or major state changes.
   */
  clearAllMappings() {
    log(
      'error',
      '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!'
    );
    log(
      'error',
      '[PanelManager CRITICAL DEBUG] clearAllMappings CALLED - THIS IS LIKELY THE CULPRIT!',
      new Date().toISOString()
    );
    log(
      'error',
      '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!'
    );
    this.panelMap.clear();
    log(
      'error',
      '[PanelManager CRITICAL DEBUG] panelMap has been cleared via clearAllMappings.',
      new Date().toISOString()
    );
    log('info', 'Cleared all panel mappings.'); // Original log
  }

  /**
   * Finds and removes the first panel instance corresponding to the given component type.
   * @param {string} componentType - The component type name (e.g., 'filesPanel').
   */
  async destroyPanelByComponentType(componentType) {
    // ⛓ frontend-mobile-basics: the mobile layout (no Golden Layout) destroys its panel too — the Modules checkbox
    // switching a module off took nothing away on mobile before (this bailed with an error).
    if (!this.goldenLayout && this.mobileLayout?.destroyPanelInstance) {
      this.mobileLayout.destroyPanelInstance(componentType);
      return;
    }
    // log('info',
    //   '[PanelManager DEBUG] destroyPanelByComponentType ENTERED. ComponentType:',
    //   componentType
    // );
    // log('info', '[PanelManager DEBUG] `this` context:', this); // Check `this.goldenLayout` and `this.isInitialized` here

    if (!this.isInitialized || !this.goldenLayout || !this.goldenLayout.root) {
      log(
        'error',
        // Kept as error
        '[PanelManager destroy] PanelManager not initialized or GoldenLayout instance/root not available. Cannot destroy panel.',
        {
          isInitialized: this.isInitialized,
          hasGoldenLayout: !!this.goldenLayout,
          hasRoot: !!this.goldenLayout?.root,
        }
      );
      return;
    }

    try {
      log(
        'info',
        // Kept this log as it seems generally useful
        `[PanelManager destroy] Attempting to destroy panel for componentType: ${componentType}`
      );
      let itemToDestroy = null;

      // Use GoldenLayout's API to find the component item(s)
      const components = [];
      // Iterate through all items to find matching componentTypes
      // GoldenLayout V2 does not have a direct getItemsByComponentType on root.
      // We need to traverse the layout.
      function findComponents(item) {
        if (item.isComponent && item.componentType === componentType) {
          components.push(item);
        } else if (item.contentItems && item.contentItems.length > 0) {
          // For Rows, Columns, Stacks
          item.contentItems.forEach(findComponents);
        }
      }

      if (this.goldenLayout.root && this.goldenLayout.root.contentItems) {
        findComponents(this.goldenLayout.root);
      } else {
        log(
          'warn',
          // Kept as warn
          '[PanelManager destroy] GoldenLayout root or root.contentItems is not available for traversal.'
        );
      }

      if (components.length > 0) {
        itemToDestroy = components[0]; // Destroy the first one found, or add more sophisticated logic
        log(
          'info',
          // Kept this log as it seems generally useful
          `[PanelManager destroy] Found panel to destroy via traversal. ComponentType: ${itemToDestroy.componentType}, Title: ${itemToDestroy.title}, ID: ${itemToDestroy.id}`
        );
      } else {
        log(
          'info',
          // Kept this log as it seems generally useful
          `[PanelManager destroy] No panel found with componentType '${componentType}' during layout traversal.`
        );
      }

      // Fallback or alternative: Check panelMapById if traversal fails or as a primary lookup if preferred
      // This assumes panelMapById is correctly populated with component items or their IDs.
      if (!itemToDestroy) {
        log(
          'info',
          // Kept this log as it seems generally useful
          `[PanelManager destroy] Traversal did not find '${componentType}'. Checking panelMapById and panelMap.`
        );
        // Attempt to find via panelMap (which might store component instances or GL containers)
        const panelInfoFromMap = this.getPanelByComponentType(componentType); // Assuming this returns { panelInstance, container, ... }
        if (
          panelInfoFromMap &&
          panelInfoFromMap.container &&
          typeof panelInfoFromMap.container.remove === 'function'
        ) {
          // If panelInfoFromMap.container is the GL ContentItem
          itemToDestroy = panelInfoFromMap.container;
          log(
            'info',
            // Kept this log as it seems generally useful
            `[PanelManager destroy] Found panel to destroy via panelMap/getPanelByComponentType. Type: ${itemToDestroy.componentType}, ID: ${itemToDestroy.id}`
          );
        } else if (
          panelInfoFromMap &&
          panelInfoFromMap.panelInstance &&
          typeof panelInfoFromMap.panelInstance.remove === 'function'
        ) {
          // If panelInfoFromMap.panelInstance is the GL ContentItem (older mapping style)
          itemToDestroy = panelInfoFromMap.panelInstance;
          log(
            'info',
            // Kept this log as it seems generally useful
            `[PanelManager destroy] Found panel to destroy via panelMap (panelInstance). Type: ${itemToDestroy.componentType}, ID: ${itemToDestroy.id}`
          );
        }
      }

      if (itemToDestroy && typeof itemToDestroy.remove === 'function') {
        log(
          'info',
          // Kept this log as it seems generally useful
          `[PanelManager destroy] Calling .remove() on item:`,
          itemToDestroy
        );
        itemToDestroy.remove(); // This should trigger the 'itemDestroyed' event handled in initialize()
        log(
          'info',
          // Kept this log as it seems generally useful
          `[PanelManager destroy] Called .remove() for ${componentType}. Panel should be closing.`
        );
      } else {
        log(
          'warn',
          // Kept as warn
          `[PanelManager destroy] No panel found with componentType '${componentType}' or item is not removable after all checks.`
        );
      }
    } catch (error) {
      log(
        'error',
        '[PanelManager DEBUG] UNCAUGHT ERROR in destroyPanelByComponentType:', // This was important, changed to non-debug
        error,
        error.stack
      );
    }
  }

  /**
   * Destroys ALL panel instances matching the given component type.
   * Used when disabling a module that allows multiple instances.
   * @param {string} componentType - The component type name.
   */
  async destroyAllPanelsByComponentType(componentType) {
    // Mobile: one instance per type (frontend-mobile-basics).
    if (!this.goldenLayout && this.mobileLayout?.destroyPanelInstance) {
      this.mobileLayout.destroyPanelInstance(componentType);
      return;
    }
    if (!this.isInitialized || !this.goldenLayout || !this.goldenLayout.root) {
      log('error', '[PanelManager destroyAll] Not initialized. Cannot destroy panels.');
      return;
    }

    try {
      const components = [];
      function findComponents(item) {
        if (item.isComponent && item.componentType === componentType) {
          components.push(item);
        } else if (item.contentItems && item.contentItems.length > 0) {
          item.contentItems.forEach(findComponents);
        }
      }
      if (this.goldenLayout.root.contentItems) {
        findComponents(this.goldenLayout.root);
      }

      log('info', `[PanelManager destroyAll] Found ${components.length} instance(s) of ${componentType} to destroy.`);

      // Remove in reverse order to avoid index shifting issues
      for (let i = components.length - 1; i >= 0; i--) {
        const item = components[i];
        if (typeof item.remove === 'function') {
          item.remove();
        }
      }
    } catch (error) {
      log('error', `[PanelManager destroyAll] Error destroying panels for ${componentType}:`, error);
    }
  }

  /**
   * Creates an additional instance of a panel type that supports multiple instances.
   * Unlike createPanelForComponent, this doesn't check for existing instances.
   * @param {string} componentType - The component type name.
   * @param {string} title - The title for the new panel instance.
   * @param {number|null} targetColumn - Target column (1=left, 2=middle, 3=right).
   * @param {object} instanceState - State passed to the component constructor.
   * @returns {object|null} The created panel item.
   */
  async createAdditionalInstance(componentType, title, targetColumn = null, instanceState = {}) {
    log('info', `[PanelManager] Creating additional instance of ${componentType}, title: ${title}`);

    if (!this.isInitialized || !this.goldenLayout) {
      log('error', '[PanelManager] Not initialized. Cannot create instance.');
      return null;
    }

    const state = { ...instanceState, instanceId: Date.now() };

    // Use the same column-based placement as createPanelForComponent
    return this.createPanelForComponent(componentType, title, targetColumn, state);
  }

  // --- NEW: Method to activate a panel --- //
  /**
   * Finds and activates the first panel matching the given component type.
   * @param {string} componentType - The component type name (e.g., 'loopsPanel').
   */
  activatePanel(componentType) {
    log(
      'info',
      `[PanelManager] Attempting to activate panel: ${componentType}`
    );
    if (
      !this.goldenLayout ||
      !this.goldenLayout.isInitialised ||
      !this.goldenLayout.root
    ) {
      log(
        'warn',
        `[PanelManager] Cannot activate panel. GoldenLayout available: ${!!this
          .goldenLayout}, Initialised: ${
          this.goldenLayout ? this.goldenLayout.isInitialised : 'N/A'
        }, Root available: ${
          this.goldenLayout && this.goldenLayout.root
            ? !!this.goldenLayout.root
            : 'N/A'
        }. Panel: ${componentType}`
      );
      return;
    }

    let targetItem = null;
    let stack = null;
    let foundComponent = false;

    // --- BEGIN CORRECTED LOGIC & DEBUG LOGS ---
    log(
      'info',
      '[PanelManager Debug] Trying this.goldenLayout.getAllContentItems()...'
    );
    const allItems = this.goldenLayout.getAllContentItems
      ? this.goldenLayout.getAllContentItems()
      : [];
    log(
      'info',
      `[PanelManager Debug] Found ${allItems.length} items via getAllContentItems.`
    );
    if (allItems.length === 0 && this.goldenLayout.rootItem) {
      log(
        'info',
        '[PanelManager Debug] getAllContentItems returned 0, trying recursive search from rootItem as fallback.'
      );
      // Basic recursive search as a fallback - can be expanded
      function collectComponents(item, collected = []) {
        if (!item) return collected;
        if (item.isComponent) {
          collected.push(item.container); // Usually the container has componentType
        }
        if (item.contentItems && item.contentItems.length > 0) {
          item.contentItems.forEach((child) =>
            collectComponents(child, collected)
          );
        }
        return collected;
      }
      const componentsFromRootItem = collectComponents(
        this.goldenLayout.rootItem
      );
      log(
        'info',
        `[PanelManager Debug] Found ${componentsFromRootItem.length} components via recursive search from rootItem.`
      );
      // This logic path would need to be integrated into the loop below if used
    }
    // --- END CORRECTED LOGIC & DEBUG LOGS ---

    // We will iterate over allItems if populated, otherwise this loop won't run correctly without further changes
    // The main test is whether getAllContentItems works.
    const componentsToSearch = allItems.filter(
      (item) => item.isComponent && item.container
    );

    if (componentsToSearch.length > 0) {
      // Ensure we have components to search
      log(
        'info',
        `[PanelManager] Filtered to ${componentsToSearch.length} actual component items for search.`
      );
      for (const componentItem of componentsToSearch) {
        // componentItem is already the item, not container
        const container = componentItem.container; // The container associated with the component item
        if (!container) {
          log(
            'warn',
            '[PanelManager] ComponentItem found without a container:',
            componentItem
          );
          continue;
        }
        log(
          'info',
          `[PanelManager] Checking component: Type: "${container.componentType}", ID: "${container.id}", Title: "${container.title}"`
        );
        if (container.componentType === componentType) {
          targetItem = componentItem; // This is the ComponentItem (the tab itself)
          stack = targetItem.parent; // Stack should be the parent of the ComponentItem
          foundComponent = true;
          log(
            'info',
            `[PanelManager] MATCH FOUND for "${componentType}". ComponentItem ID: ${targetItem.id}. Stack:`,
            stack
          );
          break;
        }
      }
      if (!foundComponent) {
        log(
          'warn',
          `[PanelManager] Component type "${componentType}" NOT FOUND in layout after checking all components from getAllContentItems.`
        );
      }
    } else {
      log(
        'warn',
        '[PanelManager] No components found via getAllContentItems or searchRoot.getItemsByFilter. Cannot activate panel.'
      );
      return;
    }

    if (
      stack &&
      stack.isStack &&
      targetItem &&
      typeof stack.setActiveComponentItem === 'function'
    ) {
      if (stack.getActiveComponentItem() !== targetItem) {
        log('info', `[PanelManager] Activating panel tab for ${componentType}`);
        stack.setActiveComponentItem(targetItem);
      } else {
        log(
          'info',
          `[PanelManager] Panel tab for ${componentType} is already active.`
        );
      }
    } else {
      log(
        'warn',
        `[PanelManager] Could not activate panel for ${componentType}. Stack or ComponentItem not found, or stack invalid.`
      );
      // Enhanced debug logging for this specific failure case
      log(
        'info',
        `[PanelManager Debug for ${componentType}] Found Component: ${foundComponent}`
      );
      log(
        'info',
        `[PanelManager Debug for ${componentType}] TargetItem:`,
        targetItem
      );
      log('info', `[PanelManager Debug for ${componentType}] Stack:`, stack);
      if (stack) {
        log(
          'info',
          `[PanelManager Debug for ${componentType}] Stack.isStack: ${stack.isStack}`
        );
        log(
          'info',
          `[PanelManager Debug for ${componentType}] typeof Stack.setActiveComponentItem: ${typeof stack.setActiveComponentItem}`
        );
      }
    }
  }
  // --- END NEW METHOD --- //

  /**
   * Open a panel if it is not open, then resolve with its container once its UI
   * has MOUNTED. Idempotent: an open tab is activated (if `focus`), never
   * duplicated, and concurrent calls for one type share one creation.
   *
   * - Desktop: a missing tab is created by the module manager's `enableModule`
   *   (the module's declared column; a never-loaded module is imported).
   *   Loops' focus lock, or `focus: false`, creates it WITHOUT focusing (the
   *   stack's previous tab is put back in front).
   * - Mobile: the mobile layout builds its panels up front; this creates the
   *   instance if needed and shows it (if `focus`).
   * - ⚖ A module that is disabled other than by closing its tab (the Modules
   *   checkbox, its mode config) is NOT enabled: the promise rejects with a
   *   PanelOpenRefused (`MODULE_DISABLED` / `PANEL_NOT_REGISTERED`).
   *   `allowDisabled: true` is for the explicit user openers that always
   *   enabled (Quick Launch).
   *
   * @param {string} typeOrId  a componentType or a moduleId
   * @param {{focus?: boolean, allowDisabled?: boolean, moduleId?: string, timeoutMs?: number}} [opts]
   * @returns {Promise<object>} the panel's container (GL ComponentContainer, or the mobile panel element)
   */
  ensurePanel(typeOrId, { focus = true, allowDisabled = false, moduleId: moduleIdHint = null, timeoutMs = PANEL_READY_TIMEOUT_MS } = {}) {
    const { componentType, moduleId } = this._resolvePanelIds(typeOrId, moduleIdHint);
    if (!this.goldenLayout) {
      return this._ensureMobilePanel(componentType, moduleId, { focus, allowDisabled });
    }
    if (componentType) {
      const existing = this._findComponentItem(componentType);
      if (existing) {
        if (focus) this.activatePanel(componentType);
        return Promise.resolve(existing.container);
      }
      const pending = this._ensuring.get(componentType);
      if (pending) {
        return pending.then((container) => {
          if (focus && !isLoopsFocusLocked()) this.activatePanel(componentType);
          return container;
        });
      }
    }
    if (!componentType && !(allowDisabled && moduleId)) {
      return Promise.reject(new PanelOpenRefused(PANEL_OPEN_REFUSALS.NOT_REGISTERED, typeOrId, moduleId));
    }
    const key = componentType ?? `module:${moduleId}`;
    const created = this._createPanelOnDemand(componentType, moduleId, { focus, allowDisabled, timeoutMs })
      .finally(() => this._ensuring.delete(key));
    this._ensuring.set(key, created);
    return created;
  }

  /**
   * True when `panelId` has a tab (desktop) or a registered panel (mobile), or
   * when there is no layout to open one in. The activate-then-navigate callers
   * use it to keep today's synchronous navigate when the panel is open.
   */
  hasPanel(panelId) {
    if (this.goldenLayout) return !!this._findComponentItem(panelId);
    // ⛓ frontend-mobile-basics: on mobile too, "has a tab" — a closed tab keeps its instance (keep and hide).
    if (this.mobileLayout) return this.mobileLayout.isPanelOpen?.(panelId) === true;
    return true;
  }

  /**
   * True while `panelId`'s panel lives, with or without a tab: on the desktop a closed tab is gone, on the phone it
   * keeps its instance (the maze, Bounce and Noiz2sa play on there; Journey to Ascension does not, a known limit). Loops
   * asks it before it says a block waits for a closed panel.
   */
  hasPanelInstance(panelId) {
    if (this.mobileLayout && !this.goldenLayout) return !!this.mobileLayout.panels?.get?.(panelId)?.instance;
    return this.hasPanel(panelId);
  }

  /**
   * Close `componentType`'s tab, keeping its module on (⚖ S2: close ≠ disable): the desktop removes the tab, the
   * mobile layout hides it (its ×). For module code that closes a panel by rule, e.g. Dungeons on a world without
   * dungeons (frontend-firstload-fixes); reached through panelOpener, never by importing this file.
   * @param {string} componentType
   * @returns {Promise<boolean>} whether a tab was there to close
   */
  async closePanel(componentType) {
    if (!componentType) return false;
    if (!this.goldenLayout && this.mobileLayout?.closePanel) return this.mobileLayout.closePanel(componentType) === true;
    if (!this._findComponentItem(componentType)) return false;
    await this.destroyPanelByComponentType(componentType);
    return true;
  }

  /**
   * Publish PANEL_MANUALLY_CLOSED_EVENT for `componentType`'s module, as a desktop tab close does (the itemDestroyed
   * handler). The mobile layout's × and Modules-off call it; published as `panelManager`, its registered publisher.
   */
  publishPanelClosed(componentType) {
    const componentEntry = centralRegistry.panelComponents?.get?.(componentType);
    if (componentEntry && componentEntry.moduleId) {
      eventBus.publish(PANEL_MANUALLY_CLOSED_EVENT, { moduleId: componentEntry.moduleId }, 'panelManager');
    }
  }

  /** Mobile layout handle (set by mobileLayoutManager when it attaches). */
  attachMobileLayout(mobileLayout) {
    this.mobileLayout = mobileLayout;
  }

  _moduleManager() {
    return this.moduleManager
      ?? (typeof window !== 'undefined' ? window.moduleManagerApi : null)
      ?? null;
  }

  _resolvePanelIds(typeOrId, moduleIdHint = null) {
    const components = centralRegistry.panelComponents;
    if (moduleIdHint) {
      return {
        componentType: centralRegistry.getComponentTypeForModule?.(moduleIdHint)
          ?? (components?.has?.(typeOrId) ? typeOrId : null),
        moduleId: moduleIdHint,
      };
    }
    if (components?.has?.(typeOrId)) {
      return { componentType: typeOrId, moduleId: components.get(typeOrId)?.moduleId ?? null };
    }
    const fromModule = centralRegistry.getComponentTypeForModule?.(typeOrId);
    if (fromModule) return { componentType: fromModule, moduleId: typeOrId };
    return { componentType: null, moduleId: null };
  }

  _findComponentItem(componentType) {
    if (!componentType || !this.goldenLayout?.getAllContentItems) return null;
    return this.goldenLayout.getAllContentItems().find((item) => item.isComponent
      && (item.container?.componentType ?? item.componentType) === componentType) ?? null;
  }

  _activeItemsByStack() {
    const active = new Map();
    for (const item of this.goldenLayout?.getAllContentItems?.() ?? []) {
      if (item.isStack && typeof item.getActiveComponentItem === 'function') {
        active.set(item, item.getActiveComponentItem());
      }
    }
    return active;
  }

  /**
   * Wait for `ui:panelReady` of a type. Subscribed BEFORE the creation: Golden
   * Layout builds a component synchronously inside `addItem`, so the event
   * fires during `enableModule`. `componentType` may be unknown until the
   * module registers (a never-loaded module): the types seen are kept.
   */
  _waitForPanelReady(componentType, timeoutMs) {
    const seen = new Set();
    let unsubscribe = null;
    let timer = null;
    let settle = null;
    const cleanup = () => {
      clearTimeout(timer);
      // Not inside the publish loop: unsubscribing mid-forEach skips a sibling.
      const unsub = unsubscribe;
      unsubscribe = null;
      if (unsub) queueMicrotask(unsub);
    };
    const promise = new Promise((resolve, reject) => {
      settle = { resolve, reject };
      unsubscribe = eventBus.subscribe(PANEL_READY_EVENT, (payload) => {
        const id = payload?.panelId;
        if (!id) return;
        seen.add(id);
        if (componentType && id === componentType) {
          cleanup();
          resolve(id);
        }
      }, 'panelManager');
      timer = setTimeout(() => {
        cleanup();
        reject(new PanelOpenRefused(PANEL_OPEN_REFUSALS.NOT_MOUNTED, componentType, null));
      }, timeoutMs);
    });
    return {
      promise,
      /** Settle now if `type` was already seen (its type was learnt late). */
      resolveIfSeen(type) {
        if (type && seen.has(type)) {
          cleanup();
          settle.resolve(type);
        } else if (type && !componentType) {
          componentType = type;
        }
      },
      cancel: cleanup,
    };
  }

  async _createPanelOnDemand(componentType, moduleId, { focus, allowDisabled, timeoutMs }) {
    const manager = this._moduleManager();
    if (!manager || typeof manager.enableModule !== 'function') {
      throw new PanelOpenRefused(PANEL_OPEN_REFUSALS.NO_LAYOUT, componentType, moduleId);
    }
    if (!allowDisabled) {
      const reason = typeof manager.panelOpenRefusal === 'function'
        ? manager.panelOpenRefusal(moduleId)
        : null;
      if (reason) {
        log('info', `[PanelManager] ensurePanel: not opening ${componentType} (module ${moduleId}): ${reason}.`);
        throw new PanelOpenRefused(reason, componentType, moduleId);
      }
    }
    const wantFocus = focus && !isLoopsFocusLocked();
    const activeBefore = wantFocus ? null : this._activeItemsByStack();
    const ready = this._waitForPanelReady(componentType, timeoutMs);
    try {
      await manager.enableModule(moduleId);
    } catch (err) {
      ready.cancel();
      throw err;
    }
    const type = componentType ?? centralRegistry.getComponentTypeForModule?.(moduleId) ?? null;
    const item = this._findComponentItem(type);
    if (!item) {
      ready.cancel();
      throw new PanelOpenRefused(PANEL_OPEN_REFUSALS.NOT_CREATED, type, moduleId);
    }
    if (activeBefore) {
      const stack = item.parent;
      const previous = activeBefore.get(stack);
      if (previous && previous !== item && stack?.contentItems?.includes?.(previous)
          && typeof stack.setActiveComponentItem === 'function') {
        stack.setActiveComponentItem(previous);
      }
    }
    ready.resolveIfSeen(type);
    await ready.promise;
    return item.container;
  }

  /**
   * ⛓ frontend-mobile-basics: the mobile half of ensurePanel, in the desktop's order (⚖ js-39, parity).
   * 1. The refusal (a module switched off in Modules, `MODULE_DISABLED`; no definition, `PANEL_NOT_REGISTERED`)
   *    unless `allowDisabled` (Quick Launch).
   * 2. A module that is off or was never imported: `moduleManager.enableModule` imports, registers (its panels with the
   *    mobile layout), initializes and adds the panel (createPanelForComponent → the mobile layout's addPanel).
   * 3. An enabled module whose panel has no tab: the mobile layout's addPanel (its place, instance, tab; shown with
   *    `focus`). An open one is shown (with `focus`).
   * Steps 1 and 3 are synchronous, so an open or enabled panel is up before the promise is even returned, as before.
   */
  _ensureMobilePanel(componentType, moduleId, { focus = true, allowDisabled = false } = {}) {
    const mobile = this.mobileLayout;
    if (!mobile) {
      return Promise.reject(new PanelOpenRefused(PANEL_OPEN_REFUSALS.NO_LAYOUT, componentType, moduleId));
    }
    const manager = this._moduleManager();
    const refusal = moduleId && typeof manager?.panelOpenRefusal === 'function' ? manager.panelOpenRefusal(moduleId) : null;
    if (refusal && !allowDisabled) {
      log('info', `[PanelManager] ensurePanel (mobile): not opening ${componentType ?? moduleId}: ${refusal}.`);
      return Promise.reject(new PanelOpenRefused(refusal, componentType, moduleId));
    }
    const finish = (type) => {
      const panel = type ? mobile.panels?.get?.(type) : null;
      if (!panel) {
        return Promise.reject(new PanelOpenRefused(PANEL_OPEN_REFUSALS.NOT_REGISTERED, type, moduleId));
      }
      if (mobile.isPanelOpen?.(type) && panel.instance) {
        if (focus) mobile.showPanel(type);
      } else if (typeof mobile.addPanel === 'function') {
        mobile.addPanel(type, { focus });
      }
      if (!panel.instance) {
        return Promise.reject(new PanelOpenRefused(PANEL_OPEN_REFUSALS.NOT_MOUNTED, type, moduleId));
      }
      return Promise.resolve(panel.element ?? null);
    };
    const enabled = moduleId && typeof manager?.getModuleState === 'function'
      ? manager.getModuleState(moduleId)?.enabled === true
      : true;
    const needsEnable = moduleId && typeof manager?.enableModule === 'function'
      && (!enabled || !componentType || !mobile.panels?.has?.(componentType));
    if (!needsEnable) return finish(componentType);
    const activeBefore = mobile.activePanel;
    return Promise.resolve(manager.enableModule(moduleId)).then(() => {
      const type = componentType ?? centralRegistry.getComponentTypeForModule?.(moduleId) ?? null;
      // enableModule adds the panel and shows it; without `focus`, put the one showing before back in front.
      if (!focus && activeBefore && activeBefore !== type && mobile.isPanelOpen?.(activeBefore)) {
        const result = finish(type);
        mobile.showPanel(activeBefore);
        return result;
      }
      return finish(type);
    });
  }

  /**
   * Returns true when a panel with the given componentType is the
   * active tab in its Golden Layout stack. Used by callers that want
   * to gate a side effect on "is the user currently looking at this
   * panel" (e.g. loops uses this to suppress substrate self-activation
   * while the loops panel is in front).
   *
   * Returns false when GoldenLayout isn't ready, no component with
   * the given type is mounted, or the component's parent isn't a
   * stack — i.e. when there's no meaningful "active tab" to compare
   * against. Callers should treat false as "no active claim" and
   * proceed with their default behavior.
   *
   * @param {string} componentType
   * @returns {boolean}
   */
  isPanelActive(componentType) {
    if (
      !this.goldenLayout ||
      !this.goldenLayout.isInitialised ||
      !this.goldenLayout.root
    ) {
      return false;
    }
    const allItems = this.goldenLayout.getAllContentItems
      ? this.goldenLayout.getAllContentItems()
      : [];
    for (const item of allItems) {
      if (!item.isComponent) continue;
      const container = item.container;
      if (!container || container.componentType !== componentType) continue;
      const stack = item.parent;
      if (!stack || !stack.isStack || typeof stack.getActiveComponentItem !== 'function') {
        return false;
      }
      return stack.getActiveComponentItem() === item;
    }
    return false;
  }

  removeMappingByPanelId(panelId) {
    if (!panelId) {
      log(
        'warn',
        '[PanelManager removeMappingByPanelId] Panel ID is null or undefined. Cannot remove.'
      );
      return;
    }
    const mappingDetails = this.panelMapById.get(panelId);
    if (mappingDetails) {
      this.panelMapById.delete(panelId);
      // Also remove from the other map if it's consistent
      if (this.panelMap.has(mappingDetails.componentType)) {
        const panelInMap = this.panelMap.get(mappingDetails.componentType);
        if (panelInMap && panelInMap.id === panelId) {
          this.panelMap.delete(mappingDetails.componentType);
          log(
            'info',
            `[PanelManager REMOVE MAPPING BY ID] Removed componentType "${mappingDetails.componentType}" from panelMap as well.`
          );
        }
      }
      log(
        'info',
        `[PanelManager REMOVE MAPPING BY ID] panelId: "${panelId}", componentType: "${mappingDetails.componentType}". panelMapById size: ${this.panelMapById.size}, panelMap size: ${this.panelMap.size}`
      );
    } else {
      log(
        'warn',
        `[PanelManager REMOVE MAPPING BY ID] No mapping found for panelId: "${panelId}".`
      );
    }
  }

  removeMappingByComponentType(componentType) {
    if (!componentType) {
      log(
        'warn',
        '[PanelManager removeMappingByComponentType] Component type is null or undefined. Cannot remove.'
      );
      return;
    }
    const panelInstance = this.panelMap.get(componentType);
    if (panelInstance) {
      this.panelMap.delete(componentType);
      // Also remove from the other map if it's consistent
      if (panelInstance.id && this.panelMapById.has(panelInstance.id)) {
        const mappingDetailsById = this.panelMapById.get(panelInstance.id);
        if (mappingDetailsById.componentType === componentType) {
          this.panelMapById.delete(panelInstance.id);
          log(
            'info',
            `[PanelManager REMOVE MAPPING BY TYPE] Removed panelId "${panelInstance.id}" from panelMapById as well.`
          );
        }
      }
      log(
        'info',
        `[PanelManager REMOVE MAPPING BY TYPE] componentType: "${componentType}", panelId: "${
          panelInstance.id || 'N/A'
        }". panelMap size: ${this.panelMap.size}, panelMapById size: ${
          this.panelMapById.size
        }`
      );
    } else {
      log(
        'warn',
        `[PanelManager REMOVE MAPPING BY TYPE] No mapping found for componentType: "${componentType}".`
      );
    }
  }

  findComponentTypeByPanelId(panelId) {
    const mapping = this.panelMapById.get(panelId);
    if (mapping) {
      return mapping.componentType;
    }
    return null;
  }

  // Utility to find a panel (ContentItem) by its componentType
  getPanelByComponentType(componentType) {
    for (const [container, mapping] of this.panelMap.entries()) {
      if (container.componentType === componentType) {
        return container;
      }
    }
    return null;
  }

  // MODIFIED createPanelForComponent (V9) — supports targetColumn for placement
  async createPanelForComponent(
    componentType,
    title = componentType,
    targetColumn = null,
    additionalState = {}
  ) {
    log(
      'info',
      `[PanelManager createPanelForComponent V9] Called for type: ${componentType}, title: ${title}, targetColumn: ${targetColumn}`
    );

    // ⛓ frontend-mobile-basics: on mobile (no Golden Layout) a module enabled after boot gets its panel too.
    if (!this.goldenLayout && this.mobileLayout?.addPanel) {
      return this.mobileLayout.addPanel(componentType, { focus: true }) ? this.mobileLayout.panels.get(componentType)?.element ?? null : null;
    }
    if (!this.isInitialized || !this.goldenLayout) {
      log(
        'error',
        '[PanelManager V9] PanelManager not initialized or GoldenLayout instance missing.'
      );
      return null;
    }

    try {
      const expectedTitleStr = title || componentType;

      // If a target column is specified, try to add directly to that stack
      if (targetColumn) {
        const targetStack = this._findStackForColumn(targetColumn);
        if (targetStack && typeof targetStack.addChild === 'function') {
          log(
            'info',
            `[PanelManager V9] Adding to target stack for column ${targetColumn} (stack id: ${targetStack.id || 'none'})`
          );
          // addItem resolves the config, creates the ContentItem, then calls addChild.
          // addChild alone requires an already-instantiated ComponentItem (not a config),
          // and throws Assert SACC88532 if given a plain object.
          // A stack's addItem bypasses the instance guard (closability.js), so
          // an unclosable panel's lock is applied here.
          const newItemIndex = targetStack.addItem(lockUnclosable({
            type: 'component',
            componentType: componentType,
            title: expectedTitleStr,
            componentState: additionalState || {},
          }, unclosableComponentTypes(centralRegistry.getAllPanelComponents())));
          const newItem = targetStack.contentItems[newItemIndex];
          log('info', '[PanelManager V9] Added to target stack successfully.');
          return newItem;
        }
        log(
          'warn',
          `[PanelManager V9] Could not find target stack for column ${targetColumn}, falling back to default placement.`
        );
      }

      // Default placement: use GL's addComponent
      log(
        'info',
        `[PanelManager V9] Attempting this.goldenLayout.addComponent('${componentType}', '${expectedTitleStr}', ...)`,
        additionalState
      );

      const addResult = this.goldenLayout.addComponent(
        componentType,
        expectedTitleStr,
        additionalState || {}
      );

      log(
        'info',
        '[PanelManager V9] this.goldenLayout.addComponent call result:',
        addResult
      );

      let resolvedItem = null;

      if (
        addResult &&
        addResult.parentItem &&
        typeof addResult.index === 'number' &&
        addResult.parentItem.contentItems
      ) {
        log(
          'info',
          `[PanelManager V9] addResult provides parentItem & index. Accessing parentItem.contentItems[${addResult.index}]`
        );
        resolvedItem = addResult.parentItem.contentItems[addResult.index];
      } else if (
        addResult &&
        typeof addResult.setTitle === 'function' &&
        'id' in addResult &&
        'title' in addResult
      ) {
        log(
          'info',
          '[PanelManager V9] addResult itself looks like a ComponentItem.'
        );
        resolvedItem = addResult;
      } else {
        log(
          'warn',
          '[PanelManager V9] addComponent did not return {parentItem, index} or a direct ComponentItem-like object. addResult:',
          addResult
        );
      }

      if (
        resolvedItem &&
        typeof resolvedItem.setTitle === 'function' &&
        'id' in resolvedItem &&
        'title' in resolvedItem
      ) {
        log(
          'info',
          `[PanelManager V9] Resolved ComponentItem. Current ID: '${resolvedItem.id}', Initial Reported Title: '${resolvedItem.title}', Expected Title: '${expectedTitleStr}'`
        );
        if (String(resolvedItem.title) !== expectedTitleStr) {
          if (
            typeof resolvedItem.title === 'string' &&
            resolvedItem.title !== '[object Object]'
          ) {
            log(
              'warn',
              `[PanelManager V9] Title mismatch. Current: '${resolvedItem.title}'. Attempting setTitle(\'${expectedTitleStr}\').`
            );
          } else if (typeof resolvedItem.title !== 'string') {
            log(
              'info',
              `[PanelManager V9] Initial title was not a string (type: ${typeof resolvedItem.title}). Attempting setTitle(\'${expectedTitleStr}\').`
            );
          }
          resolvedItem.setTitle(expectedTitleStr);
          log(
            'info',
            `[PanelManager V9] Title after setTitle: '${resolvedItem.title}'`
          );
        } else {
          log('info', '[PanelManager V9] Title is already correct.');
        }
        return resolvedItem;
      } else {
        log(
          'error',
          '[PanelManager V9] Could not resolve a valid ComponentItem or it lacks essential properties/methods. Resolved item:',
          resolvedItem,
          'Original addResult:',
          addResult
        );
        return resolvedItem || addResult;
      }
    } catch (error) {
      log(
        'error',
        `[PanelManager V9] Error in createPanelForComponent for '${componentType}':`,
        error,
        error.stack
      );
      if (error.message && error.message.includes('Unknown component type')) {
        log(
          'error',
          `[PanelManager V9] Error suggests componentType "${componentType}" might not be registered.`
        );
      }
      return null;
    }
  }

  // Helper to find the first stack or a valid row/column to add to
  findFirstStackOrParent(item) {
    if (!item) return null; // Guard against null item
    if (item.isStack || item.isRow || item.isColumn) {
      if (typeof item.addChild === 'function') {
        // Ensure it can have children added this way
        return item;
      }
    }
    if (item.contentItems) {
      for (const child of item.contentItems) {
        const found = this.findFirstStackOrParent(child);
        if (found) return found;
      }
    }
    // Fallback to root if it's a suitable container (this might be redundant if initial call is root)
    // if (this.goldenLayout.root && (this.goldenLayout.root.isRow || this.goldenLayout.root.isColumn) && typeof this.goldenLayout.root.addChild === 'function') {
    //     if (item === this.goldenLayout.root) return this.goldenLayout.root; // Avoid re-checking if item is already root
    // }
    return null;
  }

  // Helper function to find an item by ID (recursive)
  findItemByIdRecursive(item, id) {
    if (!item) return null; // Guard against null item
    if (item.id === id) {
      return item;
    }
    if (item.contentItems) {
      for (const child of item.contentItems) {
        const found = this.findItemByIdRecursive(child, id);
        if (found) {
          return found;
        }
      }
    }
    return null;
  }

  /**
   * Find the appropriate stack for a given column number (1=left, 2=middle, 3=right).
   * Tries by stack ID first, then by index, then creates new stacks if needed.
   * @param {number} column - The target column (1-based).
   * @returns {object|null} The stack to add a component to.
   */
  _findStackForColumn(column) {
    const columnToStackId = { 1: 'left-stack', 2: 'middle-stack', 3: 'right-stack' };
    const stackId = columnToStackId[column];
    const root = this.goldenLayout.root;

    // Try by stack ID first
    if (stackId) {
      const stack = this.findItemByIdRecursive(root, stackId);
      if (stack) return stack;
    }

    // ⛓ A column whose tabs were all closed can still hold a mini strip (the Mana line, Checks): the column gets a
    // stack for tabs again, under the strip. Without this the panel landed in the strip's own tabless stack.
    const row = this._findRootRow(root);
    const columnItem = row?.contentItems?.[columnIndex(column, row.contentItems.length)];
    if (columnItem && firstFullStack(columnItem) === null) {
      const stack = addFullStackUnderMinis(this.goldenLayout, columnItem, stackId);
      if (stack) return stack;
    }

    // Fallback: try by index
    const stacks = this._getAllStacks(root);
    const targetIndex = column - 1;

    if (targetIndex >= 0 && targetIndex < stacks.length) {
      return stacks[targetIndex];
    }

    // Create new stacks until we have enough
    const rootRow = this._findRootRow(root);
    if (!rootRow) {
      log('warn', '[PanelManager] Cannot create new stack: no root row found');
      return stacks.length > 0 ? stacks[stacks.length - 1] : null;
    }

    // Create stacks to fill up to the target index.
    // addItem (not addChild) is required here — addChild expects an already-instantiated
    // ContentItem, while addItem accepts a config and handles creation internally.
    while (this._getAllStacks(root).length <= targetIndex) {
      log('info', `[PanelManager] Creating new stack for column ${this._getAllStacks(root).length + 1}`);
      rootRow.addItem({ type: 'stack', content: [] });
    }

    // Redistribute widths evenly across all stacks in the root row
    const updatedStacks = this._getAllStacks(root);
    if (rootRow.contentItems && rootRow.contentItems.length > 0) {
      const equalWidth = 100 / rootRow.contentItems.length;
      for (const child of rootRow.contentItems) {
        if (typeof child.setSize === 'function') {
          child.setSize(equalWidth, undefined);
        }
      }
    }

    const finalStacks = this._getAllStacks(root);
    if (targetIndex < finalStacks.length) {
      return finalStacks[targetIndex];
    }
    return finalStacks.length > 0 ? finalStacks[finalStacks.length - 1] : null;
  }

  /**
   * Collect the stacks in the layout tree in document order, without the mini strips (miniStacks.js).
   * @param {object} item - The root item to start from.
   * @param {Array} stacks - Accumulator array.
   * @returns {Array} All stack items.
   */
  _getAllStacks(item, stacks = []) {
    if (!item) return stacks;
    if (item.isStack && !isMiniStack(item)) stacks.push(item);
    if (item.contentItems) {
      for (const child of item.contentItems) {
        this._getAllStacks(child, stacks);
      }
    }
    return stacks;
  }

  /**
   * Move an existing panel to a different stack, identified by its Golden Layout ID
   * (e.g., 'left-stack', 'middle-stack', 'right-stack').
   *
   * Uses the same removeChild(item, true) + addChild(item) reparenting pattern
   * that Golden Layout's own drag/drop system uses internally.
   *
   * @param {string} componentType - The component type to move (e.g., 'loopsPanel').
   * @param {string} targetStackId - The ID of the target stack (e.g., 'left-stack').
   * @returns {boolean} True if the panel was moved successfully.
   */
  movePanel(componentType, targetStackId) {
    if (!this.goldenLayout || !this.goldenLayout.isInitialised || !this.goldenLayout.root) {
      log('warn', `[PanelManager movePanel] Cannot move panel — GoldenLayout not ready.`);
      return false;
    }

    // Find the component item
    const allItems = this.goldenLayout.getAllContentItems ? this.goldenLayout.getAllContentItems() : [];
    const componentItem = allItems.find(
      item => item.isComponent && item.container && item.container.componentType === componentType
    );
    if (!componentItem) {
      log('warn', `[PanelManager movePanel] Component "${componentType}" not found in layout.`);
      return false;
    }

    // Find the target stack by ID
    const targetStack = this.findItemByIdRecursive(this.goldenLayout.root, targetStackId);
    if (!targetStack || !targetStack.isStack) {
      log('warn', `[PanelManager movePanel] Target stack "${targetStackId}" not found.`);
      return false;
    }

    // Check if already in the target stack
    const sourceStack = componentItem.parent;
    if (sourceStack === targetStack) {
      log('info', `[PanelManager movePanel] "${componentType}" is already in "${targetStackId}", activating.`);
      if (typeof targetStack.setActiveComponentItem === 'function') {
        targetStack.setActiveComponentItem(componentItem, true);
      }
      return true;
    }

    // Reparent: remove from source without destroying, add to target
    log('info', `[PanelManager movePanel] Moving "${componentType}" from stack "${sourceStack.id || '?'}" to "${targetStackId}".`);
    sourceStack.removeChild(componentItem, true);
    targetStack.addChild(componentItem);

    // Activate the moved panel in its new stack
    if (typeof targetStack.setActiveComponentItem === 'function') {
      targetStack.setActiveComponentItem(componentItem, true);
    }

    log('info', `[PanelManager movePanel] Successfully moved "${componentType}" to "${targetStackId}".`);
    return true;
  }

  /**
   * Find the root row container in the layout (the top-level row that holds columns/stacks).
   * @param {object} item - The root item to start from.
   * @returns {object|null} The root row item.
   */
  _findRootRow(item) {
    if (!item) return null;
    if (item.isRow) return item;
    if (item.contentItems) {
      for (const child of item.contentItems) {
        const found = this._findRootRow(child);
        if (found) return found;
      }
    }
    return null;
  }
}

export { PanelManager };

const panelManager = new PanelManager();
setPanelOpener(panelManager);
export default panelManager;

// Re-exported for callers that already import panelManager.js; code the procgen
// CLIs also import must take it from panelOpener.js (see that file).
export { afterPanelOpen };
