// actionQueueManager.js
import { isQueueCustomAction } from '../shared/procgen/loopCustomActions.js';
import { stepIdOf } from '../gameState/pathEntry.js';
import { createUniversalLogger } from '../../app/core/universalLogger.js';

const logger = createUniversalLogger('loopUI:ActionQueue');

/**
 * ActionQueueManager
 *
 * Manages the action queue by translating GameState path to loop action objects.
 * Tracks progress and completion state for each action.
 *
 * Data Flow:
 * 1. GameState maintains the path (sequence of path entries)
 * 2. ActionQueueManager maps path entries to action objects for UI/processing
 * 3. Progress and completion tracked separately via Maps/Sets
 * 4. Queue modifications delegate to GameState API
 *
 * Responsibilities:
 * - Map GameState path to action queue
 * - Track action progress (0-100)
 * - Track action completion status
 * - Provide queue manipulation methods
 */
export class ActionQueueManager {
  constructor(gameStateAPI) {
    this.gameStateAPI = gameStateAPI;

    // Progress and completion tracking
    this.actionProgress = new Map(); // `_keyAt` -> progress (0-100)
    this.actionCompleted = new Set(); // the `_keyAt` of what is done
    this.startedPrices = new Map(); // `_keyAt` -> the mana an action under way was priced at when it began
    this._steps = []; // the id of the step at each place of the path, as of the last edit that was followed

    logger.debug('ActionQueueManager constructed');
  }

  /**
   * Get the current action queue from gameState path
   * Maps path entries to action objects for processing
   * @returns {Array} Array of action objects
   */
  getActionQueue() {
    if (!this.gameStateAPI || !this.gameStateAPI.getPath) {
      return [];
    }

    return this.getEntries().map(({ entry, pathIndex }) => ({
      ...entry,
      id: `action-${pathIndex}`,
      pathIndex,
      progress: this.getProgress(pathIndex),
      completed: this.isCompleted(pathIndex),
    }));
  }

  /** The path's own entries that are in the queue, `{entry, pathIndex}` in queue order. */
  getEntries() {
    return (this.gameStateAPI?.getPath?.() ?? []).map((entry, pathIndex) => ({ entry, pathIndex })).filter(({ entry }) => (
      entry.type === 'regionMove' || entry.type === 'locationCheck' ||
      // A named custom action the table knows (explore, act).
      isQueueCustomAction(entry) ||
      entry.type === 'manual'));
  }

  /** What a mark at `pathIndex` hangs on: its step, or the place itself while no entry is there. */
  _keyAt(pathIndex) {
    return this._steps[pathIndex] ?? `place ${pathIndex}`;
  }

  /** Where a key of `_keyAt` was, before the path was edited. */
  _placeOf(key) {
    return typeof key === 'string' ? Number(key.slice('place '.length)) : this._steps.indexOf(key);
  }

  /** Every mark under the key `to` gives it; without one it goes. */
  _moveMarks(to) {
    for (const marks of [this.actionProgress, this.startedPrices]) {
      const kept = [...marks].map(([key, value]) => [to(key), value]).filter(([key]) => key !== null);
      marks.clear();
      for (const [key, value] of kept) marks.set(key, value);
    }
    this.actionCompleted = new Set([...this.actionCompleted].map(to).filter((key) => key !== null));
  }

  _stepsNow() {
    return (this.gameStateAPI?.getPath?.() ?? []).map(stepIdOf);
  }

  /**
   * The path was edited: every mark stays with its step, and one whose step is gone goes. The marks and the queue's cursor move at
   * the same moment, so until this (or `marksKeepPlaces`) is called they are read as the path was before the edit.
   */
  followEdit() {
    const now = this._stepsNow(), left = new Set(now);
    this._moveMarks((key) => (left.has(key) ? key : null));
    this._steps = now;
  }

  /**
   * The path was edited, and the marks stay at their places, whatever entry is there now: a room's entries were replaced by what
   * the player did there, or marks were loaded before there was a queue. ⚠ A FAULT comes from it, kept until the queue is a list
   * of blocks: once the queue is empty, the mark of the last entry taken out waits for the next one that is added.
   * `block`: only the `was` entries from place `first` on were replaced, by `now` others. What stood behind them keeps its marks, and a
   * mark of theirs that has no place among the new ones goes: it does not come on another block's entry.
   */
  marksKeepPlaces(block = null) {
    const now = this._stepsNow();
    const key = (place) => now[place] ?? `place ${place}`;
    const moved = (place) => {
      if (!block?.was || place < block.first) return key(place);
      if (place >= block.first + block.was) return key(place + block.now - block.was);
      return place < block.first + block.now ? key(place) : null;
    };
    this._moveMarks((old) => moved(this._placeOf(old)));
    this._steps = now;
  }

  /**
   * Queue an explore action
   * @param {string} regionName - The region to explore
   * @param {boolean} repeat - Whether this is a repeating explore action
   */
  queueExploreAction(regionName, repeat = false) {
    if (!this.gameStateAPI || !this.gameStateAPI.addCustomAction) {
      logger.error('Cannot queue explore action: gameStateAPI not available');
      return false;
    }

    this.gameStateAPI.addCustomAction('explore', { repeat });
    logger.debug(`Queued explore action for ${regionName}, repeat: ${repeat}`);
    return true;
  }

  /**
   * Queue a location check action
   * @param {string} locationName - The location to check
   * @param {string} regionName - The region containing the location
   */
  queueLocationCheck(locationName, regionName) {
    if (!this.gameStateAPI || !this.gameStateAPI.addLocationCheck) {
      logger.error('Cannot queue location check: gameStateAPI not available');
      return false;
    }

    this.gameStateAPI.addLocationCheck(locationName, regionName);
    logger.debug(`Queued location check for ${locationName} in ${regionName}`);
    return true;
  }

  /**
   * Remove an action from the queue
   * @param {number} actionIndex - Index in the action queue
   * @returns {boolean} True if removed successfully
   */
  removeAction(actionIndex) {
    if (!this.gameStateAPI) {
      logger.error('Cannot remove action: gameStateAPI not available');
      return false;
    }

    const queue = this.getActionQueue();
    if (actionIndex < 0 || actionIndex >= queue.length) {
      logger.warn(`Invalid action index for removal: ${actionIndex}`);
      return false;
    }

    const actionToRemove = queue[actionIndex];
    this.marksKeepPlaces(); // a mark set before any edit was told gets its step

    if (actionToRemove.type !== 'locationCheck' && actionToRemove.type !== 'customAction') {
      logger.warn(`Cannot remove action of type ${actionToRemove.type}`);
      return false;
    }

    // Remove by exact pathIndex — (actionName, sourceRegion, instanceNumber)
    // is not unique, so the *At lookup methods would silently remove the
    // wrong duplicate. removePathEntry refuses to touch regionMove entries.
    if (this.gameStateAPI.removePathEntry) {
      const ok = this.gameStateAPI.removePathEntry(actionToRemove.pathIndex);
      if (!ok) return false;
    } else if (actionToRemove.type === 'locationCheck') {
      // Fallback for older gameState API surfaces.
      this.gameStateAPI.removeLocationCheckAt(
        actionToRemove.locationName,
        actionToRemove.sourceRegion,
        actionToRemove.instanceNumber
      );
    } else {
      this.gameStateAPI.removeCustomActionAt(
        actionToRemove.actionName,
        actionToRemove.sourceRegion,
        actionToRemove.instanceNumber
      );
    }

    // ⚠ A FAULT, kept until the queue is a list of blocks: the started prices stay at their places here, so an action under way
    // behind the removed one goes on at the price of the action after it, or is priced anew.
    const prices = [...this.startedPrices].map(([key, price]) => [this._placeOf(key), price]);
    this.followEdit();
    this.startedPrices = new Map(prices.map(([place, price]) => [this._keyAt(place), price]));

    logger.debug(`Removed action at index ${actionIndex}`);
    return true;
  }

  /**
   * Clear all actions from the queue
   */
  clearQueue() {
    if (!this.gameStateAPI) {
      logger.error('Cannot clear queue: gameStateAPI not available');
      return;
    }

    // Clear tracking
    this.resetProgress();

    // Remove all location checks and custom actions from the path
    this.gameStateAPI.removeAllActionsOfType('locationCheck');
    this.gameStateAPI.removeAllActionsOfType('customAction');

    logger.debug('Cleared action queue');
  }

  /**
   * Clear all explore actions from the queue
   * @returns {number} Number of actions removed
   */
  clearExploreActions() {
    if (!this.gameStateAPI) {
      logger.error('Cannot clear explore actions: gameStateAPI not available');
      return 0;
    }

    const removedCount = this.gameStateAPI.removeAllActionsOfType('customAction', 'explore');

    // Note: We could clean up tracking for removed actions, but since path indices
    // change after removal, we let getActionQueue handle missing progress

    logger.debug(`Cleared ${removedCount} explore actions`);
    return removedCount;
  }

  /**
   * Get progress for an action
   * @param {number} pathIndex - Index in the path
   * @returns {number} Progress (0-100)
   */
  getProgress(pathIndex) {
    return this.actionProgress.get(this._keyAt(pathIndex)) || 0;
  }

  /**
   * Set progress for an action
   * @param {number} pathIndex - Index in the path
   * @param {number} progress - Progress value (0-100)
   */
  setProgress(pathIndex, progress) {
    this.actionProgress.set(this._keyAt(pathIndex), progress);
  }

  /**
   * Mark an action as completed
   * @param {number} pathIndex - Index in the path
   */
  markCompleted(pathIndex) {
    this.actionCompleted.add(this._keyAt(pathIndex));
    this.setProgress(pathIndex, 100);
  }

  /**
   * Check if an action is completed
   * @param {number} pathIndex - Index in the path
   * @returns {boolean} True if completed
   */
  isCompleted(pathIndex) {
    return this.actionCompleted.has(this._keyAt(pathIndex));
  }

  /** The price an action was given when it began (undefined without one), and giving it. */
  getStartedPrice(pathIndex) {
    return this.startedPrices.get(this._keyAt(pathIndex));
  }

  setStartedPrice(pathIndex, price) {
    this.startedPrices.set(this._keyAt(pathIndex), price);
  }

  /**
   * Reset all progress tracking
   * Clears progress, completion and the prices of what had begun
   */
  resetProgress() {
    this.actionProgress.clear();
    this.actionCompleted.clear();
    this.startedPrices.clear();
    this._steps = this._stepsNow();
    logger.debug('Reset all progress tracking');
  }

  /**
   * Get state for persistence: by place, as the path itself is not in it
   * @returns {Object} Serializable state object
   */
  getState() {
    return {
      actionProgress: Array.from(this.actionProgress, ([key, progress]) => [this._placeOf(key), progress]),
      actionCompleted: Array.from(this.actionCompleted, (key) => this._placeOf(key)),
    };
  }

  /**
   * Load state from persistence
   * @param {Object} state - State object to load
   */
  loadState(state) {
    if (state.actionProgress) {
      this.actionProgress = new Map(state.actionProgress.map(([place, progress]) => [this._keyAt(place), progress]));
    }
    if (state.actionCompleted) {
      this.actionCompleted = new Set(state.actionCompleted.map((place) => this._keyAt(place)));
    }
    logger.debug('Loaded state from persistence');
  }

  /**
   * Get debug information
   * @returns {Object} Debug information
   */
  getDebugInfo() {
    const queue = this.getActionQueue();
    return {
      queueLength: queue.length,
      trackedProgress: this.actionProgress.size,
      completedActions: this.actionCompleted.size,
      queue: queue.map(a => ({
        type: a.type,
        sourceRegion: a.sourceRegion,
        destinationRegion: a.destinationRegion,
        progress: a.progress,
        completed: a.completed
      }))
    };
  }
}

export default ActionQueueManager;
