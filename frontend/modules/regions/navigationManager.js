// navigationManager.js
import { createUniversalLogger } from '../../app/core/universalLogger.js';
import { isRegionReachable } from '../regionView/regionViewModel.js';
import { NO_FOLD, foldAll, foldPath } from './levelFold.js';

const logger = createUniversalLogger('regionUI:Navigation');

/**
 * NavigationManager
 *
 * Manages navigation path data and navigation actions for the regions panel.
 * Provides helper methods for path manipulation, navigation, and computing visible regions.
 *
 * Data Flow:
 * 1. updateFromGameStatePath() - Receives path from gameState, converts to internal format
 * 2. computeVisiblePath() - Handles path truncation for very long paths
 * 3. Navigation actions - navigateToRegion, navigateToLocation publish events
 * 4. Path queries - getCurrentRegion, getPathLength, etc.
 */
export class NavigationManager {
  constructor(eventBus) {
    this.eventBus = eventBus;

    logger.debug('NavigationManager constructed');
  }

  /**
   * Compute visible path with truncation for very long paths
   * @param {Array} fullPath - Full navigation path
   * @param {number} totalRegions - Total number of regions in the game
   * @returns {Array} Visible path (potentially truncated)
   */
  computeVisiblePath(fullPath, totalRegions) {
    // Each cut on its own: grey blocks must not push out the room the player's way ends in.
    const grey = fullPath.filter((visit) => visit.grey);
    if (grey.length > 0) {
      const kept = new Set([fullPath.filter((visit) => !visit.grey), grey].flatMap((part) => this.computeVisiblePath(
        part.map(({ grey: _word, ...visit }) => visit), totalRegions)).filter((visit) => !visit.isSkipIndicator).map((visit) => visit.uid));
      if (kept.size === fullPath.length) return fullPath;
      const shown = [];
      for (const visit of fullPath) {
        if (kept.has(visit.uid)) { shown.push(visit); continue; }
        if (!shown.at(-1)?.isSkipIndicator) shown.push({ isSkipIndicator: true, skippedCount: 0 });
        const skip = shown.at(-1);
        skip.skippedCount += 1;
        skip.name = `... ${skip.skippedCount} regions skipped ...`;
      }
      return shown;
    }
    const pathTooLong = fullPath.length > (totalRegions * 2);
    if (!pathTooLong) {
      return fullPath;
    }

    // Truncated view with skip indicator
    const n = totalRegions;
    const firstN = fullPath.slice(0, n);
    const lastN = fullPath.slice(-n);
    const skippedCount = fullPath.length - (2 * n);

    const result = [...firstN];

    if (skippedCount > 0) {
      result.push({
        isSkipIndicator: true,
        skippedCount,
        name: `... ${skippedCount} regions skipped ...`
      });
    }

    // Filter out duplicates from lastN
    const lastNFiltered = lastN.filter(entry =>
      !firstN.some(first =>
        first.name === entry.name &&
        first.uid === entry.uid
      )
    );

    result.push(...lastNFiltered);

    logger.debug(`Path truncated: ${fullPath.length} -> ${result.length} regions`);
    return result;
  }

  /**
   * Compute regions to render based on current settings
   * @param {Array} visitedRegions - Current visited regions array
   * @param {boolean} showAll - Show all regions mode
   * @param {boolean} showPaths - Show full path or just last region
   * @param {Object} staticData - Static game data
   * @param {Object} snapshot - Current state snapshot
   * @param {string} navigationTarget - Target region for navigation (optional)
   * @param {Object} fold - The split levels shown as one block each (`levelFold.js`)
   * @returns {Array} Array of region objects to render; one with `parts` is a whole level
   */
  computeRegionsToRender(visitedRegions, showAll, showPaths, staticData, snapshot, navigationTarget = null, fold = NO_FOLD) {
    let regionsToRender = [];
    const path = foldPath(visitedRegions, fold);
    const entryOf = (vr) => ({
      name: vr.level ?? vr.name,
      isVisited: true,
      uid: vr.uid,
      mode: 'navigation',
      instanceNumber: vr.instanceNumber,
      exitUsed: vr.exitUsed,
      ...(vr.block ? { block: vr.block, leftBy: vr.leftBy, grey: vr.grey, entered: vr.entered } : {}),
      isReachable: (vr.parts ?? [vr.name]).some((name) => isRegionReachable(snapshot, name)),
      // Open or closed is kept for the visit the block stands for.
      ...(vr.parts ? { parts: vr.parts, visitName: vr.name, stay: vr.stay, innerExitsUsed: vr.innerExitsUsed } : {}),
    });

    if (showAll) {
      // Show all regions from static data
      regionsToRender = Array.from(staticData.regions.keys()).map((name) => ({
        name,
        isVisited: false,
        uid: `all_${name}`,
        mode: 'showAll',
        isReachable: isRegionReachable(snapshot, name),
      }));
      regionsToRender = foldAll(regionsToRender, fold, snapshot);
    } else if (showPaths) {
      // Show full path (with truncation if needed)
      const totalRegions = staticData.regions.size;
      const visiblePath = this.computeVisiblePath(path, totalRegions);

      regionsToRender = visiblePath.map((vr) => {
        if (vr.isSkipIndicator) {
          return {
            name: vr.name,
            isVisited: true,
            uid: 'skip_indicator',
            mode: 'navigation',
            isReachable: true,
            isSkipIndicator: true,
            skippedCount: vr.skippedCount
          };
        }

        return entryOf(vr);
      });
    } else {
      // Show only last region
      if (path.length > 0) regionsToRender = [entryOf(path.findLast((vr) => !vr.grey) ?? path[path.length - 1])];
    }

    logger.debug(`Computed ${regionsToRender.length} regions to render (showAll: ${showAll}, showPaths: ${showPaths})`);
    return regionsToRender;
  }

  /**
   * Navigate to a specific region
   * Publishes ui:navigateToRegion event (handled by regionUI to enable Show All if needed)
   * @param {string} regionName - The region to navigate to
   */
  navigateToRegion(regionName) {
    logger.info(`Navigating to region: ${regionName}`);
    if (this.eventBus) {
      this.eventBus.publish('ui:navigateToRegion', { regionName });
    }
  }

  /**
   * Navigate to a specific location in a region
   * Publishes ui:navigateToLocation event
   * @param {string} locationName - The location to navigate to
   * @param {string} regionName - The region containing the location
   */
  navigateToLocation(locationName, regionName) {
    logger.info(`Navigating to location: ${locationName} in ${regionName}`);
    if (this.eventBus) {
      this.eventBus.publish('ui:navigateToLocation', { locationName, regionName });
    }
  }

  /**
   * Request to move to a region (for forward navigation)
   * For backward navigation (clicking on earlier region in path), use trimPathAtRegion instead
   * @param {string} oldRegionName - Current region
   * @param {string} newRegionName - Target region
   * @param {number} sourceInstanceNumber - Instance number of source region (optional)
   */
  moveToRegion(oldRegionName, newRegionName, sourceInstanceNumber = null) {
    logger.info(`Move request: ${oldRegionName} -> ${newRegionName}`);
    if (this.eventBus) {
      this.eventBus.publish('user:regionMove', {
        sourceRegion: oldRegionName,
        targetRegion: newRegionName,
        sourceInstanceNumber
      }, 'regions');
    }
  }

  /**
   * Trim path at a specific region (for backward navigation)
   * @param {string} regionName - Region to trim at
   * @param {number} instanceNumber - Instance number of the region
   */
  trimPathAtRegion(regionName, instanceNumber) {
    logger.info(`Trimming path at: ${regionName} instance ${instanceNumber}`);
    if (this.eventBus) {
      this.eventBus.publish('gameState:trimPath', {
        regionName,
        instanceNumber
      }, 'regions');
    }
  }

  /**
   * Get the current (last) region from visited regions
   * @param {Array} visitedRegions - Current visited regions array
   * @returns {Object|null} Last region or null if empty
   */
  getCurrentRegion(visitedRegions) {
    if (!visitedRegions || visitedRegions.length === 0) {
      return null;
    }
    return visitedRegions[visitedRegions.length - 1];
  }

  /**
   * Get the path length
   * @param {Array} visitedRegions - Current visited regions array
   * @returns {number} Number of regions in path
   */
  getPathLength(visitedRegions) {
    return visitedRegions ? visitedRegions.length : 0;
  }

  /**
   * Check if a region is in the current path
   * @param {Array} visitedRegions - Current visited regions array
   * @param {string} regionName - Region name to check
   * @returns {boolean} True if region is in path
   */
  isRegionInPath(visitedRegions, regionName) {
    if (!visitedRegions) return false;
    return visitedRegions.some(r => r.name === regionName);
  }

  /**
   * Find the index of a region in the path by UID
   * @param {Array} visitedRegions - Current visited regions array
   * @param {number} uid - UID to search for
   * @returns {number} Index or -1 if not found
   */
  findRegionIndexByUID(visitedRegions, uid) {
    if (!visitedRegions) return -1;
    return visitedRegions.findIndex(r => r.uid === uid);
  }
}

export default NavigationManager;
