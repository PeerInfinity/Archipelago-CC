// REMOVED: import eventBus from '../../app/core/eventBus.js';

// REMOVED: import stateManagerSingleton from '../stateManager/stateManagerSingleton.js';
import { isExitHeld, isLocationHeld, isRegionHeld } from './nameGate.js';
import { NO_LEVELS_KNOWN, knownByLevelOf } from './knownByLevel.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('discoveryState', message, ...data);
  } else {
    // No window.logger. In a browser, info → console.log as before. In Node
    // (the headless procgen drivers) stdout is the data channel — `-o -` pipes
    // an envelope into JSON.parse — so every level goes to stderr there.
    const consoleMethod =
      level === 'warn' || level === 'error'
        ? console[level]
        : typeof window === 'undefined'
          ? console.error
          : console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[discoveryState] ${message}`, ...data);
  }
}

/**
 * Manages the discovery state of regions, locations, and exits within the game.
 * Tracks what the player has encountered in the loop mode.
 */
export class DiscoveryState {
  constructor() {
    // Dependencies (injected via setDependencies)
    this.stateManager = null;
    this.eventBus = null;

    // State - start with empty sets, will be initialized with start regions
    this.discoveredRegions = new Set();
    this.discoveredLocations = new Set();
    this.discoveredExits = new Map(); // regionName -> Set of exit names

    // A world whose `discovery_mode` block says enabled:false has nothing
    // to discover: initialize() then marks every region, location and exit
    // discovered, so Loops can plan anywhere (set by the discovery module).
    this.allDiscovered = false;

    // What a level's own discovery makes known (knownByLevel.js): answered, never stored.
    this.byLevel = NO_LEVELS_KNOWN;

    // AN-REVEAL-1: discoveries the world's name gate (nameGate.js) refused, asked again by `retryRefused`.
    this.refused = new Map();

    log('info', '[DiscoveryState] Constructed');
  }

  /**
   * Get the start regions from stateManager, falling back to the first
   * region in static data if start regions aren't available yet.
   * @returns {string[]} Array of starting region names
   */
  getStartRegions() {
    if (this.stateManager && typeof this.stateManager.getStartRegions === 'function') {
      const startRegions = this.stateManager.getStartRegions();
      if (Array.isArray(startRegions) && startRegions.length > 0) {
        return startRegions;
      }
    }
    // Fallback: use the first region from static data
    if (this.stateManager) {
      const staticData = this.stateManager.getStaticData?.();
      if (staticData && staticData.regions && staticData.regions.size > 0) {
        return [staticData.regions.keys().next().value];
      }
    }
    return [];
  }

  /**
   * Sets the required dependencies for the DiscoveryState instance.
   * Should be called before initialize.
   * @param {object} dependencies - Object containing dependencies.
   * @param {EventBus} dependencies.eventBus - The application's event bus instance.
   * @param {StateManager} dependencies.stateManager - The application's state manager instance.
   */
  setDependencies(dependencies) {
    if (!dependencies.eventBus || !dependencies.stateManager) {
      log(
        'error',
        '[DiscoveryState] Missing required dependencies (eventBus, stateManager).'
      );
      return;
    }
    log('info', '[DiscoveryState] Setting dependencies...');
    this.eventBus = dependencies.eventBus;
    this.stateManager = dependencies.stateManager;
  }

  /**
   * Initializes the discoverable data based on the loaded game state.
   * Should be called after dependencies are set and stateManager has loaded JSON data.
   */
  initialize() {
    log('info', '[DiscoveryState] Initializing discoverable data...');
    if (!this.stateManager || !this.eventBus) {
      log('error', '[DiscoveryState] Cannot initialize: Dependencies not set.');
      return;
    }

    if (this.allDiscovered && this._discoverEverything()) {
      if (this.eventBus) this.eventBus.publish('discovery:changed', {});
      return;
    }

    // Get start regions and ensure they are discovered
    const startRegions = this.getStartRegions();
    log('info', '[DiscoveryState] Using start regions:', startRegions);

    for (const regionName of startRegions) {
      this.discoveredRegions.add(regionName);

      if (!this.discoveredExits.has(regionName)) {
        this.discoveredExits.set(regionName, new Set());
      }
    }

    // Add all exits from start regions to the discovered exits
    try {
      const staticData = this.stateManager.getStaticData(); // Get static data from proxy
      if (!staticData || !staticData.regions) {
        throw new Error('StateManager static data is not available.');
      }

      for (const regionName of startRegions) {
        const region = staticData.regions.get(regionName);
        if (region) {
          // Discover all exits in start regions
          if (region.exits) {
            const regionExits = this.discoveredExits.get(regionName);
            region.exits.forEach((exit) => {
              if (!regionExits.has(exit.name) && !isExitHeld(regionName, exit.name)) {
                regionExits.add(exit.name);
              }
            });
            log('info', `[DiscoveryState] Initialized ${regionName} exits:`, regionExits);
          }

          // Discover all locations in start regions (fully explored)
          if (region.locations) {
            region.locations.forEach((location) => {
              if (location.name && !this.discoveredLocations.has(location.name) && !isLocationHeld(location.name)) {
                this.discoveredLocations.add(location.name);
              }
            });
            log('info', `[DiscoveryState] Initialized ${regionName} locations (fully explored):`,
              region.locations.map(l => l.name));
          }
        } else {
          log(
            'warn',
            `[DiscoveryState] Region ${regionName} not found during initialization.`
          );
        }
      }
    } catch (error) {
      log(
        'error',
        '[DiscoveryState] Error accessing stateManager during initialization:',
        error
      );
    }

    // Notify listeners that discovery state has been initialized
    if (this.eventBus) {
      this.eventBus.publish('discovery:changed', {});
    }
  }

  /**
   * Mark every region, location and exit in the static data discovered.
   * @returns {boolean} false when static data is not available yet
   * @private
   */
  _discoverEverything() {
    const regions = this.stateManager?.getStaticData?.()?.regions;
    if (!regions) return false;
    for (const [regionName, region] of regions) {
      this.discoveredRegions.add(regionName);
      const exits = new Set();
      (region?.exits || []).forEach((exit) => exits.add(exit.name));
      this.discoveredExits.set(regionName, exits);
      (region?.locations || []).forEach((location) => {
        if (location.name) this.discoveredLocations.add(location.name);
      });
    }
    log('info', `[DiscoveryState] World has discovery off: all ${regions.size} regions discovered`);
    return true;
  }

  // --- Discovery Checking Methods ---

  /**
   * The levels of the world, from its raw rules: `fold` as `levelFoldOf` (regions/levelFold.js) gives it, `regions` one player's.
   */
  setLevels(fold, regions) {
    this.byLevel = knownByLevelOf(fold, regions);
  }

  isRegionDiscovered(regionName) {
    return this.discoveredRegions.has(regionName) || this.isRegionKnownByLevel(regionName);
  }

  /** Known only because another part of its level is: the player was not told of this part itself. */
  isRegionKnownByLevel(regionName) {
    return !this.discoveredRegions.has(regionName) && this.byLevel.isKnown(regionName, this.discoveredRegions) && !isRegionHeld(regionName);
  }

  isLocationDiscovered(locationName) {
    return this.discoveredLocations.has(locationName);
  }

  isExitDiscovered(regionName, exitName) {
    return this.discoveredExits.get(regionName)?.has(exitName) === true || this.isExitKnownByLevel(regionName, exitName);
  }

  /** An exit between two parts of a level that is known (⚖ the maintainer 2026-12-30, c264bd9b): so is the exit, whoever found the level. */
  isExitKnownByLevel(regionName, exitName) {
    return this.byLevel.isInner(regionName, exitName) && this.isRegionDiscovered(regionName) && !isExitHeld(regionName, exitName);
  }

  /** How many regions, locations and exits are discovered: whether something was found, by comparing. */
  countDiscovered() {
    let count = this.discoveredRegions.size + this.discoveredLocations.size;
    for (const exits of this.discoveredExits.values()) count += exits.size;
    return count;
  }

  /** Remember a discovery the name gate refused, to be asked again (`retryRefused`). Always false. */
  _refuse(method, ...args) {
    this.refused.set(JSON.stringify([method, ...args]), [method, args]);
    return false;
  }

  /** Make every refused discovery again: what the gate lets go now is discovered, the rest is refused again. */
  retryRefused() {
    const asked = [...this.refused.values()];
    this.refused.clear();
    for (const [method, args] of asked) this[method](...args);
  }

  // --- Discovery Action Methods ---
  // Each asks the name gate first (nameGate.js): what the world holds back is not discovered, whoever asks.

  discoverRegion(regionName) {
    if (!this.eventBus) return false; // Need eventBus to publish
    if (isRegionHeld(regionName)) return this._refuse('discoverRegion', regionName);
    if (!this.discoveredRegions.has(regionName)) {
      const isNewLevel = this.byLevel.partsOf(regionName).length > 1 && !this.isRegionDiscovered(regionName);
      this.discoveredRegions.add(regionName);
      log('info', `[DiscoveryState] Discovered Region: ${regionName}`);

      // Ensure the exit map entry exists for this newly discovered region
      if (!this.discoveredExits.has(regionName)) {
        this.discoveredExits.set(regionName, new Set());
      }

      this.eventBus.publish('discovery:regionDiscovered', { regionName });
      if (isNewLevel) this._tellOfLevel(regionName);
      this.eventBus.publish('discovery:changed', {}); // General change event
      return true; // Indicate that a change occurred
    }
    return false;
  }

  /** `regionName` made its level known: whoever listens is told of the other parts, and of the exits between all of them. */
  _tellOfLevel(regionName) {
    const parts = this.byLevel.partsOf(regionName).filter((part) => this.isRegionDiscovered(part));
    for (const part of parts) if (part !== regionName) this.eventBus.publish('discovery:regionDiscovered', { regionName: part });
    for (const part of parts) {
      for (const exitName of this.byLevel.innerExitsOf(part)) {
        if (this.isExitKnownByLevel(part, exitName)) this.eventBus.publish('discovery:exitDiscovered', { regionName: part, exitName });
      }
    }
  }

  discoverLocation(locationName) {
    if (!this.eventBus) return false;
    if (isLocationHeld(locationName)) return this._refuse('discoverLocation', locationName);
    if (!this.discoveredLocations.has(locationName)) {
      this.discoveredLocations.add(locationName);
      log('info', `[DiscoveryState] Discovered Location: ${locationName}`);
      this.eventBus.publish('discovery:locationDiscovered', { locationName });
      this.eventBus.publish('discovery:changed', {});
      return true;
    }
    return false;
  }

  discoverExit(regionName, exitName) {
    if (!this.eventBus) return false;
    if (isRegionHeld(regionName) || isExitHeld(regionName, exitName)) return this._refuse('discoverExit', regionName, exitName);
    // Ensure the region itself is discovered first
    this.discoverRegion(regionName); // This uses eventBus internally

    const exits = this.discoveredExits.get(regionName);
    if (exits && !exits.has(exitName)) {
      exits.add(exitName);
      log(
        'info',
        `[DiscoveryState] Discovered Exit: ${regionName} -> ${exitName}`
      );
      this.eventBus.publish('discovery:exitDiscovered', {
        regionName,
        exitName,
      });
      this.eventBus.publish('discovery:changed', {});
      return true;
    }
    return false;
  }

  // --- State Management ---

  getSerializableState() {
    return {
      regions: Array.from(this.discoveredRegions),
      locations: Array.from(this.discoveredLocations),
      exits: Array.from(this.discoveredExits.entries()).map(
        ([region, exitsSet]) => [region, Array.from(exitsSet)]
      ),
    };
  }

  loadFromSerializedState(state) {
    if (!state) return;
    log('info', '[DiscoveryState] Loading state...');

    // Get start regions to ensure they are always included
    const startRegions = this.getStartRegions();

    // Load regions, ensuring start regions are included
    this.discoveredRegions = new Set(state.regions || startRegions);
    for (const startRegion of startRegions) {
      this.discoveredRegions.add(startRegion);
    }

    this.discoveredLocations = new Set(state.locations || []);
    this.discoveredExits = new Map(
      (state.exits || []).map(([region, exitsArray]) => [
        region,
        new Set(exitsArray),
      ])
    );

    // Ensure start regions exist in exits map after load
    for (const startRegion of startRegions) {
      if (!this.discoveredExits.has(startRegion)) {
        this.discoveredExits.set(startRegion, new Set());
      }
    }

    log('info', '[DiscoveryState] State loaded.');
    if (this.eventBus) {
      this.eventBus.publish('discovery:changed', {}); // Notify UI after loading
    } else {
      log(
        'warn',
        '[DiscoveryState] Cannot publish discovery:changed after load, eventBus not set.'
      );
    }
  }

  clearDiscovery() {
    log('info', '[DiscoveryState] Clearing discovery state.');

    // Reset to empty state
    this.discoveredRegions = new Set();
    this.discoveredLocations = new Set();
    this.discoveredExits = new Map();
    this.refused = new Map();

    // Re-initialize with start regions
    this.initialize();

    if (this.eventBus) {
      this.eventBus.publish('discovery:changed', {});
    } else {
      log(
        'warn',
        '[DiscoveryState] Cannot publish discovery:changed after clear, eventBus not set.'
      );
    }
  }

  // --- Manual Discovery Toggle Methods ---

  /**
   * Manually undiscover a region
   * @param {string} regionName - Name of the region to undiscover
   * @returns {boolean} True if state changed
   */
  undiscoverRegion(regionName) {
    // Don't allow undiscovering start regions
    const startRegions = this.getStartRegions();
    if (startRegions.includes(regionName)) {
      log('warn', `[DiscoveryState] Cannot undiscover start region: ${regionName}`);
      return false;
    }

    if (this.discoveredRegions.has(regionName)) {
      this.discoveredRegions.delete(regionName);
      this.discoveredExits.delete(regionName);
      log('info', `[DiscoveryState] Undiscovered Region: ${regionName}`);

      if (this.eventBus) {
        this.eventBus.publish('discovery:changed', {});
      }
      return true;
    }
    return false;
  }

  /**
   * Manually undiscover a location
   * @param {string} locationName - Name of the location to undiscover
   * @returns {boolean} True if state changed
   */
  undiscoverLocation(locationName) {
    if (this.discoveredLocations.has(locationName)) {
      this.discoveredLocations.delete(locationName);
      log('info', `[DiscoveryState] Undiscovered Location: ${locationName}`);

      if (this.eventBus) {
        this.eventBus.publish('discovery:changed', {});
      }
      return true;
    }
    return false;
  }

  /**
   * Manually undiscover an exit
   * @param {string} regionName - Name of the region containing the exit
   * @param {string} exitName - Name of the exit to undiscover
   * @returns {boolean} True if state changed
   */
  undiscoverExit(regionName, exitName) {
    const exits = this.discoveredExits.get(regionName);
    if (exits && exits.has(exitName)) {
      exits.delete(exitName);
      log('info', `[DiscoveryState] Undiscovered Exit: ${regionName} -> ${exitName}`);

      if (this.eventBus) {
        this.eventBus.publish('discovery:changed', {});
      }
      return true;
    }
    return false;
  }

  /**
   * Toggle discovery state of a region
   * @param {string} regionName - Name of the region
   * @returns {boolean} New discovery state (true = discovered)
   */
  toggleRegionDiscovery(regionName) {
    if (this.discoveredRegions.has(regionName)) {
      this.undiscoverRegion(regionName);
      return this.isRegionDiscovered(regionName); // still, while another part of its level is known
    } else {
      this.discoverRegion(regionName);
      return this.isRegionDiscovered(regionName);
    }
  }

  /**
   * Toggle discovery state of a location
   * @param {string} locationName - Name of the location
   * @returns {boolean} New discovery state (true = discovered)
   */
  toggleLocationDiscovery(locationName) {
    if (this.discoveredLocations.has(locationName)) {
      this.undiscoverLocation(locationName);
      return false;
    } else {
      this.discoverLocation(locationName);
      return this.isLocationDiscovered(locationName);
    }
  }

  /**
   * Toggle discovery state of an exit
   * @param {string} regionName - Name of the region containing the exit
   * @param {string} exitName - Name of the exit
   * @returns {boolean} New discovery state (true = discovered)
   */
  toggleExitDiscovery(regionName, exitName) {
    if (this.isExitDiscovered(regionName, exitName)) {
      this.undiscoverExit(regionName, exitName);
      return this.isExitDiscovered(regionName, exitName);
    } else {
      this.discoverExit(regionName, exitName);
      return this.isExitDiscovered(regionName, exitName);
    }
  }

  /**
   * Get all discovered regions, those known by their level among them
   * @returns {Set<string>} Set of discovered region names
   */
  getDiscoveredRegions() {
    const all = new Set(this.discoveredRegions);
    for (const region of this.discoveredRegions) for (const part of this.byLevel.partsOf(region)) if (this.isRegionDiscovered(part)) all.add(part);
    return all;
  }

  /**
   * Get all discovered locations
   * @returns {Set<string>} Set of discovered location names
   */
  getDiscoveredLocations() {
    return new Set(this.discoveredLocations);
  }

  /**
   * Get all discovered exits, those known by their level among them
   * @returns {Map<string, Set<string>>} Map of region name to set of exit names
   */
  getDiscoveredExits() {
    const result = new Map();
    for (const [region, exits] of this.discoveredExits) {
      result.set(region, new Set(exits));
    }
    for (const region of this.getDiscoveredRegions()) {
      const inner = [...this.byLevel.innerExitsOf(region)].filter((exitName) => this.isExitKnownByLevel(region, exitName));
      if (inner.length > 0) result.set(region, new Set([...(result.get(region) ?? []), ...inner]));
    }
    return result;
  }

  /**
   * Placeholder for cleanup logic.
   */
  dispose() {
    log('info', '[DiscoveryState] Disposing...');
    // No subscriptions managed internally in this version yet.
  }
}
