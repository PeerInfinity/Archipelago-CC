/**
 * ⛓ BOT PLAN (slice bot-plan-path; ⚖ the user 2026-11-30T02:26:21.441Z: "update the playback bot so that it stores a
 * queue of the actions it currently has planned to reach its next goal … mark the planned path on the region graph …
 * outside of Loop mode") — the Playback Bot's current plan as plain data, and the event that carries it.
 *
 * Pure: no DOM, no eventBus. The bot (`playbackBotUI.js`) builds a plan when it chooses a goal, shrinks it as hops land,
 * and publishes `PLAN_UPDATED_EVENT` on every change; the Region Graph (`regionGraph/botPlanLayer.js`) draws it.
 *
 * Plan shape (or null = no plan):
 *   { source: 'discovery'|'sphere', currentRegion, reason,
 *     goal: {kind: 'location', region, location} | {kind: 'exit', region, exit, to: string|null},
 *     path: Entry[] }
 * Entry = Loop mode's path entry shape (`gameState` path, `shared/pathUtils.js`):
 *   {type: 'regionMove', sourceRegion, destinationRegion, exitUsed, instanceNumber[, destinationKnown: false][, goal: true]}
 *   {type: 'locationCheck', locationName, sourceRegion, goal: true}
 * A location goal's path ends with its locationCheck; an exit goal's LAST regionMove is the goal (`goal: true`). An exit
 * whose destination the bot does not know has `destinationRegion: null, destinationKnown: false`: drawn as `???`, never
 * looked up (no peeking — the discovery slice's ruling).
 *
 * DISPLAY ONLY: building or publishing a plan never changes what the bot chooses or publishes to a substrate.
 */

export const PLAN_UPDATED_EVENT = 'playbackBot:planUpdated';

/** The `regionMove` entries for a list of hops (`{from, to, exit}`; `to` null = unknown destination). */
function movesFromHops(hops) {
    const seen = new Map();
    return (hops ?? []).map((h) => {
        const known = typeof h.to === 'string' && !!h.to;
        const entry = {
            type: 'regionMove', sourceRegion: h.from, destinationRegion: known ? h.to : null, exitUsed: h.exit,
            instanceNumber: 1,
        };
        if (known) {
            const n = (seen.get(h.to) ?? 0) + 1;
            seen.set(h.to, n);
            entry.instanceNumber = n;
        } else {
            entry.destinationKnown = false;
        }
        return entry;
    });
}

/**
 * A plan from the discovery planner's goal (`discoveryPlanner.planDiscoveryGoal`). A `stop` goal → null.
 * @param {object} goalPlan  the planner's result
 * @param {string} currentRegion
 * @param {string} [source='discovery']
 */
export function planFromDiscoveryGoal(goalPlan, currentRegion, source = 'discovery') {
    if (!goalPlan || (goalPlan.kind !== 'location' && goalPlan.kind !== 'exit')) return null;
    const path = movesFromHops(goalPlan.hops);
    let goal;
    if (goalPlan.kind === 'location') {
        goal = { kind: 'location', region: goalPlan.regionName, location: goalPlan.locationName };
        path.push({ type: 'locationCheck', locationName: goalPlan.locationName, sourceRegion: goalPlan.regionName, goal: true });
    } else {
        goal = { kind: 'exit', region: goalPlan.regionName, exit: goalPlan.exitName, to: goalPlan.toKnown ? goalPlan.to : null };
        if (path.length > 0) path[path.length - 1].goal = true;
    }
    return { source, currentRegion, reason: goalPlan.reason ?? '', goal, path };
}

/**
 * A plan from a route the walk ALREADY computed (`planRoute` / `PathFinder.findPathWithExits`: `{steps: [{region,
 * exitUsed}]}`, steps[0] = the bot's region) toward a location goal. Only the plain walk steps are drawn: a RESTART or
 * a BREAK step (and everything after it) is not a hop the bot walks as such, so the plan stops before it. `route`
 * null (same region) → the plan is the location check alone.
 */
export function planFromRoute({ source, currentRegion, route = null, location, locationRegion, reason = '' }) {
    if (!location || !locationRegion) return null;
    const hops = [];
    const steps = Array.isArray(route?.steps) ? route.steps : [];
    let complete = steps.length === 0;
    for (let i = 1; i < steps.length; i += 1) {
        const st = steps[i];
        if (!st || st.restart || typeof st.exitUsed !== 'string' || !st.exitUsed) break;
        hops.push({ from: steps[i - 1].region, to: st.region, exit: st.exitUsed });
        if (i === steps.length - 1) complete = true;
    }
    const path = movesFromHops(hops);
    if (complete) path.push({ type: 'locationCheck', locationName: location, sourceRegion: locationRegion, goal: true });
    return {
        source, currentRegion, reason,
        goal: { kind: 'location', region: locationRegion, location },
        path,
    };
}

/**
 * The plan after a landed move: when the move is the plan's head hop (same source region and exit, or — the exit not
 * reported — same destination), the head is dropped and `currentRegion` follows; when that hop was an exit goal's own
 * exit, the plan is done (null). Otherwise the plan is unchanged (the
 * replan that follows replaces it). Returns a NEW plan, or the same object when nothing changed.
 */
export function shrinkPlan(plan, { sourceRegion = null, targetRegion = null, exitName = null } = {}) {
    if (!plan || !Array.isArray(plan.path) || plan.path.length === 0) return plan;
    const head = plan.path[0];
    if (head.type !== 'regionMove') return plan;
    const sameExit = exitName ? head.exitUsed === exitName && (!sourceRegion || head.sourceRegion === sourceRegion) : false;
    const sameDest = !exitName && head.destinationRegion && head.destinationRegion === targetRegion;
    if (!sameExit && !sameDest) return plan;
    if (head.goal) return null;     // an exit goal's own exit landed: the plan is done
    return { ...plan, currentRegion: targetRegion ?? plan.currentRegion, path: plan.path.slice(1) };
}

/** The event payload for "no plan" (stop, reset, a new world, a source change). */
export function emptyPlanPayload(source = null, currentRegion = null) {
    return { source, currentRegion, reason: '', goal: null, path: [] };
}

/** Plans compare by content: the bot publishes only a change. */
export function samePlan(a, b) {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}
