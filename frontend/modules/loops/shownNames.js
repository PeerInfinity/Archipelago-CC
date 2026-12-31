/**
 * The names of a block and of its exits as the player may read them now, for the Loops panel and for Loop Stats.
 */
import loopState from './loopStateSingleton.js';
import discoveryStateSingleton from '../discovery/singleton.js';
import { HELD_NAME, toldExitName } from '../discovery/nameGate.js';
import { exitKeyOf } from './blockIdentity.js';
import { exitKind, exitLabel, isExitShown } from './exitNames.js';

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
    return isExitShown(this.discovery(), regionName, exitName);
  }

  /** An exit's short name, or '???'. */
  exitName(regionName, exitName) {
    return this.isExitShown(regionName, exitName) ? exitKeyOf(regionName, toldExitName(regionName, exitName)) : HELD_NAME;
  }

  /** `exitNames.exitLabel` of `exit`, `{sourceRegion, name, to}`: "level_17 (pit r3 c12)", or null. */
  exitLabel(exit) { return exitLabel(loopState, exit, this.discovery()); }

  /** The same for a list that shows an exit's own name anyway: null where its substrate says nothing of it. */
  exitListLabel(exit) { return exitKind(loopState, exit) ? this.exitLabel(exit) : null; }

  /** ` (pit r3 c12)`, or for an exit without a name of that kind ` by <its own name>`: for a text that has named the place already. */
  exitBy(exit) {
    const kind = this.isExitShown(exit.sourceRegion, exit.name) ? exitKind(loopState, exit) : null;
    return kind ? ` (${kind})` : ` by ${this.exitName(exit.sourceRegion, exit.name)}`;
  }
}
