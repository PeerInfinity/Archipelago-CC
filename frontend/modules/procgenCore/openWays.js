/**
 * openWays — a cost plan's ways go only through exits that can be passed with what is held after the entries before
 * (⚖ the maintainer 2026-12-24). Without it `CostPlanner._findPath` ignores access rules, prices a way that is still
 * shut, and leaves the regions of the way the player must take to the fill-in step.
 *
 * ONE PLACE: `openWaysFor` is what every caller hands to `generateLoopCosts` (`preparePlanner`) or to a substrate's
 * `priceRegions` hook, and the app's `loopsCostDebugger/costPlanner.js` calls `planAlongOpenWays` on every load and reset.
 *
 * WHAT IS HELD is worked out by a StateManager of its own over a COPY of the rules document; the game's own state is
 * never read, so a press in the middle of a game plans what a press at its start plans. It takes the plan's checks in
 * order (their items for this slot, and the events the game collects by itself) and is topped up to the sphere log's
 * own counts, which hold the items other players send and the starting items.
 *
 * AN EXIT IS OPEN as the game's reachability reads it (`reachabilityEngine.runBFSPass`: same evaluator, same rule
 * context, same `{bool, difficulty}` answers). A rule that throws or gives no answer is closed. A rule once true stays
 * true, as in Archipelago's own `CollectionState`: items never go away.
 *
 * NO OPEN WAY: the planner's own way is used, and the log says so.
 *
 * Synchronous, no DOM, no eventBus.
 */
import { evaluateRule as engineEvaluateRule } from '../shared/ruleEngine.js';
import { StateManager } from '../stateManager/stateManager.js';

const LOG_NAME = 'openWays';
const QUIET = { log() {}, debug() {}, info() {}, warn() {}, error() {} };

/** The shortest way over open exits, as the planner's steps with the parts of one level joined; null when there is none. */
export function openWay({ regions, isOpen, roots, target, keyOf = (name) => name }) {
  const cameBy = new Map(roots.filter((name) => regions.has(name)).map((name) => [name, null]));
  const queue = [...cameBy.keys()];
  for (let i = 0; i < queue.length && !cameBy.has(target); i += 1) {
    for (const exit of regions.get(queue[i])?.exits ?? []) {
      const to = exit?.connected_region;
      if (!to || cameBy.has(to) || !isOpen(exit, queue[i])) continue;
      cameBy.set(to, { region: queue[i], exitName: exit.name });
      queue.push(to);
    }
  }
  if (!cameBy.has(target)) return null;
  const steps = [];
  for (let name = target; name !== undefined; name = cameBy.get(name)?.region) {
    steps.unshift({ region: keyOf(name), exitUsed: cameBy.get(name)?.exitName ?? null });
  }
  return steps.filter((step, i) => i === 0 || step.region !== steps[i - 1].region);
}

/** What the player holds along a plan. `after(entries, count)` → `isOpen(exit, fromRegion)` once `count` entries are done. */
export function heldAlongPlan({ rules, playerId, sphereLog, evaluateRule = engineEvaluateRule }) {
  const known = new WeakSet(); // rules that were true once
  const evaluate = (rule, context) => {
    if (known.has(rule)) return true;
    let answer = false; // a rule that cannot be read is closed
    try { answer = evaluateRule(rule, context); } catch { /* closed */ }
    if (answer === true && rule && typeof rule === 'object') known.add(rule); // the engine also reads a literal true
    return answer;
  };
  // Loading writes into the document (display names), so it gets a copy.
  const sm = new StateManager(evaluate, QUIET);
  sm.loadFromJSON(structuredClone(rules), playerId);
  // The static tables don't change along a plan; the engine would rebuild them for every rule that asks.
  const staticData = sm.getStaticGameData();
  const contextOf = sm._createSelfSnapshotInterface.bind(sm);
  sm._createSelfSnapshotInterface = (variables) => {
    const context = contextOf(variables);
    context.getStaticData = () => staticData;
    Object.defineProperty(context, 'staticData', { value: staticData, configurable: true, enumerable: true });
    return context;
  };

  const countsAfterSphere = new Map();
  const counts = {};
  for (const line of sphereLog ?? []) {
    const slice = line?.type === 'state_update' ? line.player_data?.[playerId] : null;
    if (!slice) continue;
    for (const [item, n] of Object.entries(slice.new_inventory_details?.base_items ?? {})) counts[item] = (counts[item] ?? 0) + n;
    countsAfterSphere.set(line.sphere_index, { ...counts });
  }

  const ruleContext = (exit, from) => {
    const entrance = { ...exit, parent_region_name: from, parent_region: from };
    const ownName = exit.name?.toLowerCase().replace(/\s+/g, '');
    const context = sm._createSelfSnapshotInterface({
      entrance, currentEntrance: entrance, currentExit: exit.name, ...(ownName ? { [ownName]: entrance } : {}),
    });
    context.parent_region = sm.regions.get(from);
    return context;
  };

  const maxDifficulty = sm.gameStateModule?.smbm?.[sm.playerId]?.maxDiff ?? 50;
  let done = 0;
  let answers = null;
  return {
    staticData,
    startRegions: Array.isArray(sm.startRegions) ? sm.startRegions : (sm.startRegions?.default ?? []),
    entriesDone: () => done,
    after(entries, count) {
      if (!answers || done < count) answers = new Map();
      for (; done < count; done += 1) {
        const { locationName, itemsReceived, sphereIndex } = entries[done];
        if (locationName && sm.locations.has(locationName) && !sm.checkedLocations.has(locationName)) {
          sm.checkLocation(locationName, true, true);
        }
        // `itemsReceived` sits on the last entry of a sphere: from there on everything its line lists is held.
        if (!(itemsReceived > 0)) continue;
        for (const [item, n] of Object.entries(countsAfterSphere.get(sphereIndex) ?? {})) {
          const have = sm.inventory[item] ?? 0;
          if (have >= n) continue;
          sm._addItemToInventory(item, n - have);
          sm.invalidateCache();
        }
      }
      sm.computeReachableRegions();
      return (exit, from) => {
        const rule = exit.access_rule;
        if (!rule || known.has(rule)) return true;
        if (!answers.has(exit)) {
          const answer = evaluate(rule, ruleContext(exit, from));
          answers.set(exit, answer && typeof answer === 'object' && 'bool' in answer && 'difficulty' in answer
            ? Boolean(answer.bool) && answer.difficulty <= maxDifficulty : Boolean(answer));
        }
        return answers.get(exit);
      };
    },
  };
}

/**
 * Make `planner` (a `CostPlanner` with its sphere log loaded, the shared one or the app's) plan along open ways; a second
 * call replaces the first.
 * @param {Object} args  `{rules, playerId, sphereLog, keyOf, log, evaluateRule}`; `keyOf` names the region a price is
 *        kept under (`poolKeyOf` of `loops/levelBlocks.js`, as in the planner's topology), `log(level, message)` hears of every fallback
 * @returns {{fallbacks: string[]}}
 */
export function planAlongOpenWays(planner, { keyOf, log = (level, message) => console[level]?.(`[${LOG_NAME}] ${message}`), ...world }) {
  const fallbacks = [];
  let held = null;
  let goal = null;
  const own = Object.getPrototypeOf(planner);

  planner._beginEntry = function beginEntry(entry) {
    goal = entry.locationName;
    own._beginEntry.call(planner, entry);
    // An open way can go through one level twice; it is explored once.
    planner._regionsToExplore = [...new Set(planner._regionsToExplore)];
  };

  planner._findPath = function findPath(from, to) {
    const index = planner._currentEntryIndex;
    if (!held || held.entriesDone() > index) held = heldAlongPlan(world); // first entry, or the planner was reset
    const { regions, locations } = held.staticData;
    const place = locations.get(goal);
    const steps = openWay({
      regions, keyOf, roots: held.startRegions, target: place?.parent_region ?? place?.region, isOpen: held.after(planner._entries, index),
    });
    if (!steps) {
      fallbacks.push(goal);
      log('warn', `No open way to "${goal}" with what is held by then; its price is planned along the shortest way, locked or not.`);
      return own._findPath.call(planner, from, to);
    }
    // What lies before the planner's own start is free.
    const start = steps.findLastIndex((step) => step.region === from);
    const way = steps.slice(Math.max(start, 0));
    return { steps: way, length: way.length - 1 };
  };

  return { fallbacks };
}

/** The `preparePlanner` of a rules document that is priced as it is made: plans its sphere log along open ways. */
export function openWaysFor({ rulesJson, sphereLog, playerId }) {
  return (planner) => planAlongOpenWays(planner, { rules: rulesJson, playerId: String(playerId), sphereLog });
}
