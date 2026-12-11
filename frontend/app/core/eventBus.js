// eventBus.js
import { centralRegistry } from './centralRegistry.js'; // Use named import
import { handlerErrorMessage } from './eventBusMessages.js';


// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('eventBus', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[eventBus] ${message}`, ...data);
  }
}

/**
 * STICKY events: boot-time signals a panel created LATER (a reopened tab, a
 * panel Quick Launch opens) would otherwise never hear. The bus keeps the LAST
 * payload of these, and only these, so `subscribeWithReplay` can hand it to a
 * late subscriber once. Every other event is delivered exactly as before and
 * nothing of its payload is kept.
 */
export const STICKY_EVENTS = Object.freeze(['app:readyForUiDataLoad', 'stateManager:ready', 'stateManager:rulesLoaded']);

export class EventBus {
  constructor() {
    this.stickyEvents = new Set(STICKY_EVENTS);
    this.stickyRecords = new Map(); // sticky eventName -> { data, seq }
    // Replays delivered, `{ event, moduleName }` in order: none at boot (a boot-open panel subscribes
    // before the event fires), one per late subscription. Read by the in-app rows and the boot probe.
    this.stickyReplays = [];
    this.replayQueue = []; // replays asked for while one runs (see replaySticky)
    this.replaying = false;
    this.events = {}; // eventName -> Array<{moduleName, callback, enabled}>
    this.publishers = {}; // eventName -> Map<moduleName, {enabled}>
    this.publishCounts = {}; // eventName -> Map<publisherModuleName, count>
    // Subscribers that threw in publish(). The in-app spec gates on the
    // logged line; this count is its cross-check — a logger level or keyword
    // filter that swallowed the line would otherwise read as zero.
    this.handlerErrorCount = 0;
  }

  subscribe(event, callback, moduleName) {
    if (!moduleName) {
      throw new Error('Module name is required for eventBus.subscribe()');
    }

    if (!this.events[event]) {
      this.events[event] = [];
    }

    // Add subscriber with module name and enabled state
    const subscriber = {
      moduleName,
      callback,
      enabled: true // Default enabled
    };

    this.events[event].push(subscriber);

    // Auto-register subscriber intent in centralRegistry only if the subscriber is a legitimate module
    if (typeof window !== 'undefined' && window.centralRegistry) {
      // Check multiple ways to determine if this is a legitimate module:
      // 1. Has a registered panel component
      const hasComponent = window.centralRegistry.getComponentTypeForModule(moduleName) !== null;
      
      // 2. Check if it's in the module manager's loaded modules list
      let isInModuleManager = false;  
      if (window.moduleManagerApi && typeof window.moduleManagerApi.getAllModuleStates === 'function') {
        try {
          const moduleStates = window.moduleManagerApi.getAllModuleStates();
          // Check if it's a Promise and handle accordingly
          if (moduleStates && typeof moduleStates.then === 'function') {
            // If it's a Promise, we can't wait for it here, so we'll be conservative
            isInModuleManager = false;
          } else {
            // It's synchronous, check if module exists
            isInModuleManager = moduleStates && moduleStates[moduleName] !== undefined;
          }
        } catch (error) {
          // If there's an error accessing module states, be conservative
          isInModuleManager = false;
        }
      }
      
      // 3. Check against known core module names that might not have components
      const knownModuleNames = [
        'stateManager', 'modules', 'events', 'client', 'timer', 'inventory', 'editor', 'settings',
        'commonUI', 'locations', 'exits', 'regions', 'loops', 'tests', 'json', 'pathAnalyzer',
        'pathAnalyzerPanel', 'discovery', 'presets', 'testCases', 'dungeons', 'helpers',
        'iframePanel', 'panelManager', 'messageHandler',
        'locationManager', 'gameState', 'gameStatePanel', 'spoilerTest', 'progressBarPanel',
        'progressBar', 'ProgressBar', 'iframeAdapter', 'core', 'metaGame', 'metaGamePanel',
        'iframeManagerPanel', 'editorCore', 'editorCodeMirror6',
        'proofQueue', 'proofGraph'
      ];
      const isKnownModule = knownModuleNames.includes(moduleName);
      
      const isLegitimateModule = hasComponent || isInModuleManager || isKnownModule;
      
      if (isLegitimateModule) {
        window.centralRegistry.registerEventBusSubscriberIntent(moduleName, event);
      } else {
        log('debug', `Subscriber ${moduleName} is not a registered module (component: ${hasComponent}, moduleManager: ${isInModuleManager}, known: ${isKnownModule}), skipping centralRegistry registration for event ${event}`);
      }
    }

    // Return unsubscribe function
    return () => {
      this.unsubscribe(event, callback, moduleName);
    };
  }

  registerPublisher(event, publisherModuleName) {
    if (!publisherModuleName) {
      throw new Error('Module name is required for eventBus.registerPublisher()');
    }

    if (!this.publishers[event]) {
      this.publishers[event] = new Map();
    }

    // Initialize publish count for this event/publisher combination
    if (!this.publishCounts[event]) {
      this.publishCounts[event] = new Map();
    }
    if (!this.publishCounts[event].has(publisherModuleName)) {
      this.publishCounts[event].set(publisherModuleName, 0);
    }

    // Register publisher with enabled state
    this.publishers[event].set(publisherModuleName, { enabled: true });
    
    log('debug', `Registered publisher ${publisherModuleName} for event ${event}`);
  }

  publish(event, data, publisherModuleName) {
    if (!publisherModuleName) {
      throw new Error('Module name is required for eventBus.publish()');
    }

    const sticky = this.stickyEvents.has(event);
    if (!this.events[event] && !sticky) {
      return; // No subscribers, but that's okay
    }

    // Check if publisher is registered
    if (!this.publishers[event] || !this.publishers[event].has(publisherModuleName)) {
      log('warn', `Publisher ${publisherModuleName} not registered for event ${event}. Call registerEventBusPublisher first.`);
      return; // Skip publishing instead of throwing error
    }

    const publisherInfo = this.publishers[event].get(publisherModuleName);
    if (!publisherInfo.enabled) {
      log('debug', `Publisher ${publisherModuleName} is disabled for event ${event}. Ignoring publish.`);
      return;
    }

    if (sticky) {
      // Recorded even with no subscribers: a late one replays it.
      const seq = (this.stickyRecords.get(event)?.seq ?? 0) + 1;
      this.stickyRecords.set(event, { data, seq });
      if (!this.events[event]) return;
    }

    // Increment publish count for this event/publisher combination
    if (this.publishCounts[event] && this.publishCounts[event].has(publisherModuleName)) {
      this.publishCounts[event].set(publisherModuleName, this.publishCounts[event].get(publisherModuleName) + 1);
    }

    // Execute enabled subscriber callbacks
    this.events[event].forEach((subscriber) => {
      if (!subscriber.enabled) {
        log('debug', `Subscriber ${subscriber.moduleName} is disabled for event ${event}. Skipping.`);
        return;
      }

      try {
        subscriber.callback(data);
      } catch (error) {
        this.handlerErrorCount += 1;
        log('error', handlerErrorMessage(event, subscriber.moduleName), error);
      }
    });
  }

  unsubscribe(event, callback, moduleName) {
    if (!this.events[event]) {
      return;
    }

    // Find and remove the specific subscriber
    this.events[event] = this.events[event].filter((subscriber) => {
      return !(subscriber.callback === callback && subscriber.moduleName === moduleName);
    });

    // Clean up empty event arrays
    if (this.events[event].length === 0) {
      delete this.events[event];
    }
  }

  /** The last published payload of a sticky event, `{ data, seq }`, or null. */
  getStickyRecord(event) {
    return this.stickyRecords.get(event) ?? null;
  }

  /**
   * Hand a sticky event's LAST payload to `callback` once, SYNCHRONOUSLY — inside
   * the late panel's constructor, as the panels' own "already loaded → set up now"
   * checks do. It must be synchronous: a reopened tab is created inside
   * `ui:activatePanel` (S2 keeps its module enabled), so `afterPanelOpen` sends its
   * navigate at once, and the navigate's subscription comes from this setup.
   * A replay asked for while another runs (a setup that subscribes to the next
   * boot signal: Regions, Exits) is QUEUED and runs when the outer one returns, in
   * order, as at boot; a queued replay is skipped if a publish delivered the event
   * meanwhile (seq) or `callback` is no longer subscribed and enabled. Returns
   * true when a replay was delivered or queued.
   */
  replaySticky(event, callback) {
    const record = this.stickyRecords.get(event);
    if (!record) return false;
    const deliver = () => {
      if (this.stickyRecords.get(event)?.seq !== record.seq) return; // a real publish delivered it
      const subscriber = (this.events[event] ?? []).find((s) => s.callback === callback);
      if (!subscriber || !subscriber.enabled) return;
      this.stickyReplays.push({ event, moduleName: subscriber.moduleName });
      try {
        callback(record.data);
      } catch (error) {
        this.handlerErrorCount += 1;
        log('error', handlerErrorMessage(event, subscriber.moduleName), error);
      }
    };
    this.replayQueue.push(deliver);
    if (this.replaying) return true;
    this.replaying = true;
    try {
      while (this.replayQueue.length) this.replayQueue.shift()();
    } finally {
      this.replaying = false;
    }
    return true;
  }

  // Methods to enable/disable publishers and subscribers
  setPublisherEnabled(event, moduleName, enabled) {
    if (!this.publishers[event]) {
      this.publishers[event] = new Map();
    }
    
    if (!this.publishers[event].has(moduleName)) {
      this.publishers[event].set(moduleName, { enabled: true });
    }
    
    this.publishers[event].get(moduleName).enabled = enabled;
    log('debug', `Publisher ${moduleName} for event ${event} set to enabled: ${enabled}`);
  }

  setSubscriberEnabled(event, moduleName, enabled) {
    if (!this.events[event]) {
      return;
    }

    this.events[event].forEach((subscriber) => {
      if (subscriber.moduleName === moduleName) {
        subscriber.enabled = enabled;
        log('debug', `Subscriber ${moduleName} for event ${event} set to enabled: ${enabled}`);
      }
    });
  }

  // Get all publishers and subscribers for Events panel
  getAllPublishers() {
    return this.publishers;
  }

  getAllSubscribers() {
    const subscribers = {};
    Object.keys(this.events).forEach((event) => {
      subscribers[event] = this.events[event].map((sub) => ({
        moduleName: sub.moduleName,
        enabled: sub.enabled
      }));
    });
    return subscribers;
  }

  getAllPublishCounts() {
    return this.publishCounts;
  }
}

// Create and export a singleton instance
export const eventBus = new EventBus();

/**
 * Subscribe `handler` to `event` through a module's own bus (so the Events
 * panel lists it under that module, as before) and, if `event` is sticky and
 * has already fired, replay its last payload to it once, synchronously
 * (`replaySticky`). A
 * panel open at boot subscribes before the event fires and sees no replay; a
 * panel created after boot gets the setup it missed. Returns what
 * `moduleBus.subscribe` returns.
 */
export function subscribeWithReplay(moduleBus, event, handler, bus = eventBus) {
  const unsubscribe = moduleBus.subscribe(event, handler);
  bus.replaySticky(event, handler);
  return unsubscribe;
}

// Also export as default for convenience
export default eventBus;
