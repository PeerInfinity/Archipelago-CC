/**
 * Cost Data Manager for Loop Mode
 *
 * Manages loading, caching, and access to cost data files.
 * Cost data contains per-region and per-location mana costs used by the
 * queue analyzer and loop simulation.
 *
 * Cost data reaches this store from:
 * - the `loop_costs` block embedded in a procgen `rules.json` (written at
 *   compile time by the pure `shared/procgen/loopCostGenerator.js`)
 * - `loopsCostDebugger/costPlanner.js`, which is what the runtime runs for the
 *   Loops panel's Generate Costs and for the auto-generate on entering loop mode
 * - a URL or a user-picked file (`loadFromURL` / `loadFromFile`)
 * and is cached in memory for performance.
 */

import { createUniversalLogger } from '../../app/core/universalLogger.js';
import {
  DEFAULT_REGION_XP_EFFECT,
  normalizeRegionXpEffect,
} from './xpFormulas.js';
// The generated-sidecar vocabulary is owned by the generator (a pure
// module), so reader and writer share one default and cannot drift.
import {
  DEFAULT_TIME_DRAIN_PER_SECOND,
  DEFAULT_REGION_COST,
  DEFAULT_LOCATION_COST,
} from '../shared/procgen/loopCostGenerator.js';

export { DEFAULT_TIME_DRAIN_PER_SECOND, DEFAULT_REGION_COST, DEFAULT_LOCATION_COST };

const logger = createUniversalLogger('costDataManager');

/**
 * A source name that carries a scheme fetch() cannot use — `userLoaded:`,
 * `embedded:`, `hardcodedFallback:` — is a LABEL, not a location. Matched
 * structurally (RFC 3986's scheme production) rather than by name, and
 * http/https are the only schemes fetch() resolves in a page. A Windows
 * drive letter is a single character and so cannot reach this.
 */
const _SYNTHETIC_SCHEME = /^(?!https?:)[a-zA-Z][a-zA-Z0-9+.-]+:/;

/**
 * Returns true when the source string looks like a URL or filesystem
 * path that fetch() can resolve. Filters out synthetic source names
 * the rest of the app uses for in-memory loads (procgenPipeline,
 * editorApply, moduleSpecificConfigProvidedRules) and every LABELLED
 * source (`userLoaded:…`, `embedded:…`, `hardcodedFallback:…`).
 *
 * ⛔⛔ THE SCHEME TEST IS NOT A FOURTH NAME ON THE LIST, and the difference
 * is a measured defect. `presetUI` labels a hand-loaded document
 * `userLoaded:<file name>` — which was on no list here and ENDS IN `.json`,
 * so the inclusive clause below admitted it and `tryLoadEmbedded` fetched
 * it. The `TypeError` is caught; the console error the BROWSER writes
 * ("Fetch API cannot load userloaded:… URL scheme "userloaded" is not
 * supported") is not the caller's to catch, and it is what
 * `check-preset-bundle-load`'s CLAIM 7 read as a page error once in four CI
 * runs (S4b (1): green in 8 solo box runs, red on every load once the page
 * dwells 250 ms longer — the race is against the driver's next navigation).
 * An enumeration would drop the NEXT label the same way.
 *
 * @param {string} src
 */
function _looksLikeRulesPath(src) {
    if (typeof src !== 'string' || src.length === 0) return false;
    if (_SYNTHETIC_SCHEME.test(src)) return false;
    if (src === 'procgenPipeline' || src === 'editorApply'
        || src === 'moduleSpecificConfigProvidedRules') return false;
    // Real paths contain a slash or end in .json; the synthetic names
    // pass through both filters above so this is the inclusive case.
    return src.includes('/') || src.endsWith('.json');
}

/**
 * CostDataManager class
 * Loads and manages cost data for loop mode
 */
export class CostDataManager {
  constructor(eventBus = null) {
    this.eventBus = eventBus;
    this._keyOf = (n) => n;

    // Currently loaded cost data
    this.costData = null;

    // Metadata about loaded data
    this.loadedFrom = null;
    this.loadedAt = null;

    // Loading state
    this.isLoading = false;
    this.loadError = null;
  }

  /**
   * Load cost data from a URL
   * @param {string} url - URL to load cost data from
   * @returns {Object|null} Loaded cost data or null on failure
   */
  async loadFromUrl(url) {
    if (this.isLoading) {
      logger.warn('Load already in progress');
      return null;
    }

    this.isLoading = true;
    this.loadError = null;

    try {
      logger.info(`Loading cost data from: ${url}`);

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();

      // Validate the data structure
      if (!this._validateCostData(data)) {
        throw new Error('Invalid cost data structure');
      }

      this.costData = data;
      this.loadedFrom = url;
      this.loadedAt = new Date().toISOString();

      logger.info(`Cost data loaded: ${Object.keys(data.regions || {}).length} regions, ${Object.keys(data.locations || {}).length} locations`);

      this.eventBus?.publish('costDataManager:loaded', {
        source: url,
        regionCount: Object.keys(data.regions || {}).length,
        locationCount: Object.keys(data.locations || {}).length,
      });

      return data;
    } catch (error) {
      logger.error(`Failed to load cost data: ${error.message}`);
      this.loadError = error.message;

      this.eventBus?.publish('costDataManager:loadError', {
        source: url,
        error: error.message,
      });

      return null;
    } finally {
      this.isLoading = false;
    }
  }

  /**
   * Load cost data from a File object (e.g., from file input)
   * @param {File} file - File to load
   * @returns {Object|null} Loaded cost data or null on failure
   */
  async loadFromFile(file) {
    if (this.isLoading) {
      logger.warn('Load already in progress');
      return null;
    }

    this.isLoading = true;
    this.loadError = null;

    try {
      logger.info(`Loading cost data from file: ${file.name}`);

      const text = await file.text();
      const data = JSON.parse(text);

      // Validate the data structure
      if (!this._validateCostData(data)) {
        throw new Error('Invalid cost data structure');
      }

      this.costData = data;
      this.loadedFrom = `file:${file.name}`;
      this.loadedAt = new Date().toISOString();

      logger.info(`Cost data loaded from file: ${Object.keys(data.regions || {}).length} regions, ${Object.keys(data.locations || {}).length} locations`);

      this.eventBus?.publish('costDataManager:loaded', {
        source: file.name,
        regionCount: Object.keys(data.regions || {}).length,
        locationCount: Object.keys(data.locations || {}).length,
      });

      return data;
    } catch (error) {
      logger.error(`Failed to load cost data from file: ${error.message}`);
      this.loadError = error.message;

      this.eventBus?.publish('costDataManager:loadError', {
        source: file.name,
        error: error.message,
      });

      return null;
    } finally {
      this.isLoading = false;
    }
  }

  /**
   * Apply a loop_costs object directly (e.g., from in-memory jsonData).
   * Wraps setCostData with the embedded-source naming convention and
   * the pipeline-error skip rule.
   *
   * @param {Object} embedded - loop_costs object from rules.json
   * @param {string} sourceLabel - human label for logging (e.g., 'procgenPipeline')
   * @returns {boolean} true on success
   */
  applyEmbeddedLoopCosts(embedded, sourceLabel = 'embedded') {
    if (!embedded || typeof embedded !== 'object') return false;
    if (embedded.error) {
      logger.warn(`Embedded loop_costs has error field, skipping: ${embedded.error}`);
      return false;
    }
    const ok = this.setCostData(embedded, `embedded:${sourceLabel}`);
    if (ok) {
      logger.info(`Loaded embedded loop_costs from ${sourceLabel} (${Object.keys(embedded.regions || {}).length} regions, ${Object.keys(embedded.locations || {}).length} locations).`);
    }
    return ok;
  }

  /**
   * Try to load loop_costs embedded in a rules.json document by URL.
   * Mirrors the pattern sphereState uses for embedded sphere_log:
   * refetches the rules.json (browser-cache friendly) and applies any
   * loop_costs field via setCostData.
   *
   * Skips synthetic source names (procgenPipeline, editorApply, etc.)
   * — those don't resolve as URLs. Use applyEmbeddedLoopCosts directly
   * with the in-memory jsonData for those flows.
   *
   * ⛓ P1a — `loop_costs` is per player: the block loaded is `playerId`'s. A
   * document with no entry for that slot loads nothing (loop mode OFF for it).
   *
   * @param {string} rulesPath - URL/path to the rules.json
   * @param {string|number} playerId - the loaded slot (`stateManager:rulesLoaded`'s `playerId`)
   * @param {{isCurrent?: () => boolean}} [opts] `isCurrent`: checked after the
   *        fetch; false (a newer world arrived meanwhile) applies nothing, so a
   *        stale document can never overwrite the newer world's costs
   * @returns {Promise<boolean>} true if embedded loop_costs were found and loaded
   */
  async tryLoadEmbedded(rulesPath, playerId, { isCurrent = null } = {}) {
    if (!rulesPath || typeof fetch !== 'function') return false;
    if (!_looksLikeRulesPath(rulesPath)) return false;
    try {
      const response = await fetch(rulesPath);
      if (!response.ok) return false;
      const rulesDoc = await response.json();
      if (isCurrent && !isCurrent()) return false;
      return this.applyEmbeddedLoopCosts(rulesDoc?.loop_costs?.[String(playerId)], rulesPath);
    } catch (err) {
      logger.warn(`Could not load embedded loop_costs from ${rulesPath}: ${err.message}`);
      return false;
    }
  }

  /**
   * ⛓ sdc-tidy-4 item 9 — the costs for one `stateManager:rulesLoaded` cycle come from the LOADED document.
   * `inMemoryLoopCosts` is the loaded slot's `loop_costs` block of this cycle's in-memory document (the one
   * `files:jsonLoaded` carried — for a client connect, the server-overlaid copy). When present it is applied
   * again here (so `costDataManager:loaded` still fires after the rules load, as the refetch made it), and the
   * rules file is NOT refetched: its on-disk copy may differ from the client's. Only when the in-memory document
   * carried none does the file fetch run, as the fallback (`tryLoadEmbedded`).
   *
   * @param {{rulesPath?: string, playerId?: string|number, inMemoryLoopCosts?: object|null, isCurrent?: () => boolean}} args
   * @returns {Promise<boolean>} true when this cycle loaded cost data
   */
  async loadForRulesCycle({ rulesPath = null, playerId, inMemoryLoopCosts = null, isCurrent = null } = {}) {
    if (inMemoryLoopCosts) return this.applyEmbeddedLoopCosts(inMemoryLoopCosts, rulesPath || 'in-memory');
    if (typeof rulesPath !== 'string' || rulesPath.length === 0) return false;
    return this.tryLoadEmbedded(rulesPath, playerId, { isCurrent });
  }

  /**
   * Set cost data directly (e.g., from cost generator)
   * @param {Object} data - Cost data object
   * @param {string} source - Source description
   */
  setCostData(data, source = 'generated') {
    if (!this._validateCostData(data)) {
      logger.error('Invalid cost data structure provided to setCostData');
      return false;
    }

    this.costData = data;
    this.loadedFrom = source;
    this.loadedAt = new Date().toISOString();

    logger.info(`Cost data set from ${source}: ${Object.keys(data.regions || {}).length} regions, ${Object.keys(data.locations || {}).length} locations`);

    this.eventBus?.publish('costDataManager:loaded', {
      source,
      regionCount: Object.keys(data.regions || {}).length,
      locationCount: Object.keys(data.locations || {}).length,
    });

    return true;
  }

  /**
   * Validate cost data structure
   * @param {Object} data - Data to validate
   * @returns {boolean} True if valid
   */
  _validateCostData(data) {
    if (!data || typeof data !== 'object') {
      return false;
    }

    // Must have regions object
    if (!data.regions || typeof data.regions !== 'object') {
      logger.warn('Cost data missing regions object');
      return false;
    }

    // Must have locations object
    if (!data.locations || typeof data.locations !== 'object') {
      logger.warn('Cost data missing locations object');
      return false;
    }

    return true;
  }

  /** Which entry of `regions` a region reads: a level's parts read the level's. */
  setRegionKeyOf(fn) { this._keyOf = typeof fn === 'function' ? fn : (n) => n; }

  /**
   * Get cost for a region
   * @param {string} regionName - Name of the region
   * @returns {number} Move cost for the region
   */
  getRegionCost(regionName) {
    if (!this.costData) {
      return this.getDefaultRegionCost();
    }

    const regionData = this.costData.regions[this._keyOf(regionName)];
    if (regionData && typeof regionData.moveCost === 'number') {
      return regionData.moveCost;
    }

    return this.costData.defaultRegionCost ?? DEFAULT_REGION_COST;
  }

  /**
   * Region XP effect mode for the named region. Read from the per-region
   * `xpEffect` field in the loop_costs sidecar; falls back to
   * `defaultRegionXpEffect` (sidecar-level) and finally to `DEFAULT_REGION_XP_EFFECT`
   * ('cost') when neither is set.
   *
   * @param {string} regionName
   * @returns {'cost'|'speed'|'both'|'none'}
   */
  getRegionXpEffect(regionName) {
    if (!this.costData) return DEFAULT_REGION_XP_EFFECT;
    const regionData = this.costData.regions?.[this._keyOf(regionName)];
    if (regionData && typeof regionData.xpEffect === 'string') {
      return normalizeRegionXpEffect(regionData.xpEffect);
    }
    if (typeof this.costData.defaultRegionXpEffect === 'string') {
      return normalizeRegionXpEffect(this.costData.defaultRegionXpEffect);
    }
    return DEFAULT_REGION_XP_EFFECT;
  }

  /**
   * The region's STATED price for a named custom action
   * (`regions[<region>].actions[<actionName>]`), or null when it states none.
   * ActionNodes' compiler writes `actions.act` on every node; the named-action
   * table (`shared/procgen/loopCustomActions.js`) reads it.
   *
   * @param {string} regionName
   * @param {string} actionName
   * @returns {number|null}
   */
  getRegionActionCost(regionName, actionName) {
    const v = this.costData?.regions?.[this._keyOf(regionName)]?.actions?.[actionName];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }

  /**
   * The region's XP GAIN scale (`regions[<region>].xpGainScale`, design §8):
   * region XP earned there is multiplied by it. Default 1 — the long-standing
   * 1 XP : 1 mana — when no cost data is loaded or the region states none or a
   * non-finite / negative value.
   *
   * @param {string} regionName
   * @returns {number}
   */
  getRegionXpGainScale(regionName) {
    const v = this.costData?.regions?.[this._keyOf(regionName)]?.xpGainScale;
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 1;
  }

  /**
   * Get cost for a location
   * @param {string} locationName - Name of the location
   * @returns {number} Cost for checking the location
   */
  getLocationCost(locationName) {
    if (!this.costData) {
      return this.getDefaultLocationCost();
    }

    const locationCost = this.costData.locations[locationName];
    if (typeof locationCost === 'number') {
      return locationCost;
    }

    return this.costData.defaultLocationCost ?? DEFAULT_LOCATION_COST;
  }

  /**
   * The EXPLICIT per-region move cost, or null when the sidecar states
   * none (M5). Distinct from `getRegionCost`, which always answers with a
   * number by falling back to `defaultRegionCost` / `DEFAULT_REGION_COST`.
   *
   * SUMMARY substrates (runner, bounce) are priced by TIME, not per action:
   * their actions cost mana only where the loop_costs data says so
   * explicitly (user ruling 2026-07-23). A sidecar-level default is a
   * fallback for regions the data didn't mention — exactly the case this
   * must answer "free" for — so it deliberately does NOT count as explicit.
   *
   * @param {string} regionName
   * @returns {number|null}
   */
  getExplicitRegionCost(regionName) {
    const regionData = this.costData?.regions?.[this._keyOf(regionName)];
    return (regionData && typeof regionData.moveCost === 'number')
      ? regionData.moveCost
      : null;
  }

  /**
   * The EXPLICIT per-location check cost, or null when the sidecar states
   * none (M5). See getExplicitRegionCost for why the sidecar-level default
   * is not consulted.
   *
   * @param {string} locationName
   * @returns {number|null}
   */
  getExplicitLocationCost(locationName) {
    const cost = this.costData?.locations?.[locationName];
    return typeof cost === 'number' ? cost : null;
  }

  /**
   * Mana drained per second of live play in this region (M5) — the summary
   * substrates' whole default economy: their visits are priced by how long
   * they take, not by what they do. Per-region, with a sidecar-level
   * default and a final fallback of 1/s.
   *
   * The value is a BASE cost: callers scale it by region XP through
   * `applyRegionXpCostEffect`, exactly like every other cost.
   *
   * @param {string} regionName
   * @returns {number} mana per second (>= 0)
   */
  getTimeDrainPerSecond(regionName) {
    const regionData = this.costData?.regions?.[this._keyOf(regionName)];
    if (regionData && typeof regionData.timeDrainPerSecond === 'number') {
      return Math.max(0, regionData.timeDrainPerSecond);
    }
    if (typeof this.costData?.defaultTimeDrainPerSecond === 'number') {
      return Math.max(0, this.costData.defaultTimeDrainPerSecond);
    }
    return DEFAULT_TIME_DRAIN_PER_SECOND;
  }

  /**
   * Get default region cost
   * @returns {number} Default region move cost
   */
  getDefaultRegionCost() {
    return this.costData?.defaultRegionCost ?? DEFAULT_REGION_COST;
  }

  /**
   * Get default location cost
   * @returns {number} Default location check cost
   */
  getDefaultLocationCost() {
    return this.costData?.defaultLocationCost ?? DEFAULT_LOCATION_COST;
  }

  /**
   * Check if cost data is loaded
   * @returns {boolean} True if data is loaded
   */
  isLoaded() {
    return this.costData !== null;
  }

  /**
   * Get all loaded cost data
   * @returns {Object|null} Cost data or null if not loaded
   */
  getCostData() {
    return this.costData;
  }

  /**
   * Get loading status
   * @returns {Object} Loading status info
   */
  getStatus() {
    return {
      isLoaded: this.isLoaded(),
      isLoading: this.isLoading,
      loadedFrom: this.loadedFrom,
      loadedAt: this.loadedAt,
      loadError: this.loadError,
      regionCount: this.costData ? Object.keys(this.costData.regions).length : 0,
      locationCount: this.costData ? Object.keys(this.costData.locations).length : 0,
    };
  }

  /**
   * Clear loaded cost data
   */
  clear() {
    this.costData = null;
    this.loadedFrom = null;
    this.loadedAt = null;
    this.loadError = null;

    logger.info('Cost data cleared');

    this.eventBus?.publish('costDataManager:cleared', {});
  }

  /**
   * Export cost data to JSON string
   * @returns {string|null} JSON string or null if no data
   */
  exportToJSON() {
    if (!this.costData) {
      return null;
    }
    return JSON.stringify(this.costData, null, 2);
  }
}

export default CostDataManager;
