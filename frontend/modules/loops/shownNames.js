/**
 * The names of a block and of its exits as the player may read them now, for the Loops panel and for Loop Stats.
 */
import loopState from './loopStateSingleton.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { HELD_NAME, toldExitName } from '../discovery/nameGate.js';
import { exitKeyOf } from './blockIdentity.js';

export class ShownNames {
  /** `discovery()`: `{active, settings}`, whether discovery mode is on and what it shows of the undiscovered. */
  constructor(discovery) { this.discovery = discovery; }

  /** A block's name as its header shows it: '???' for a region that may not be named yet, "(2)" on a second visit. */
  blockName(regionName, instanceNumber = 1) {
    const { active, settings } = this.discovery();
    const isRegionDiscovered = loopState.levels().partsOf(regionName)
      .some((part) => discoveryStateSingleton.isRegionDiscovered(part));
    const showFullDetails = settings?.showUndiscoveredDetails ?? false;
    const showRegionNames = settings?.showUndiscoveredRegionNames ?? false;

    const showAsPlaceholder = !!active && !isRegionDiscovered;
    const baseName = (showAsPlaceholder && !showFullDetails && !showRegionNames) ? HELD_NAME : regionName;
    // Suffix on revisits so the user can tell two blocks for the same
    // region apart at a glance. First-visit blocks render unchanged.
    const displayName = instanceNumber > 1 ? `${baseName} (${instanceNumber})` : baseName;
    return { displayName, showAsPlaceholder };
  }

  /** Whether the player may read an exit's name and where it leads, as in the block's list of exits. */
  isExitShown(regionName, exitName) {
    const { active, settings } = this.discovery();
    return !active || !!settings?.showUndiscoveredDetails
      || (discoveryStateSingleton.isRegionDiscovered(regionName) && discoveryStateSingleton.isExitDiscovered(regionName, exitName));
  }

  /** An exit's short name, or '???'. */
  exitName(regionName, exitName) {
    return this.isExitShown(regionName, exitName) ? exitKeyOf(regionName, toldExitName(regionName, exitName)) : HELD_NAME;
  }
}
