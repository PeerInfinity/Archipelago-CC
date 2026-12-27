/**
 * loopModeExemptions.js — classification of `source` tags that
 * mark a dispatcher event as PLANNING/AUTHORING rather than performed
 * play (M3b strict-gate exemption matrix; see
 * docs/json/developer/procgen/loop-recording.md).
 *
 * Consumers:
 *   - loops/loopState.evaluateActionGate — planning sources bypass the
 *     strict loop-mode action gate.
 *   - gameState handleRegionMove — planning sources keep their
 *     event-driven path append even in loop mode (the loop-mode
 *     always-append retirement applies to performed play only).
 *
 * Sources:
 *   - 'regionGraph-*'        — region-graph authoring clicks
 *     (addToPath / overwritePath / oneStep / direct move).
 *   - 'regionMap-*'          — the Region Map panel's clicks as step 4
 *     sent them. Since CA-S3 its clicks run the shared click actions and
 *     carry 'regionView-path-regionMap' (below); the prefix is kept for
 *     older callers, as 'regionGraph*' is (mode-toggle design R7).
 *   - 'regionView-path-*'    — the shared click actions' path moves
 *     (regionView/clickActions.js PATH_SOURCE_PREFIX; mode-toggle design
 *     R7): every map panel's built-in path action dispatches under
 *     'regionView-path-<panelId>', so the ACTION, not the panel, decides
 *     that a click plans. Panel-owned play actions (a Flash teleport) keep
 *     their own source and stay gated.
 *   - 'actionNodes-plan-*'   — the ActionNodes click (`actionNodes.act`)
 *     and its card's "perform all remaining" button
 *     (actionNodes/nodeClickAction.js PLAN_SOURCE_PREFIX, slice AN-3b):
 *     in Loop mode they QUEUE the free hops to the node, then its acts.
 *   - 'procgenPlayer-*'      — procgenPlayer's synthesized transitions
 *     (the initial Menu → first-region placement).
 *   - 'menuPanel-*'          — the menu panel's exit buttons, its
 *     skip-the-menu hop and its Restart teleport. Pressing an exit out
 *     of the start region is AUTHORING the path, exactly like a
 *     region-graph click: without this the strict gate would swallow
 *     the press whenever loop mode is on, and the path append would be
 *     dropped, so the queue would have nothing to run.
 */
export function isLoopModePlanningSource(source) {
    if (typeof source !== 'string') return false;
    return source.startsWith('regionGraph')
        || source.startsWith('regionMap')
        || source.startsWith('regionView-path')
        || source.startsWith('actionNodes-plan')
        || source.startsWith('procgenPlayer')
        || source.startsWith('menuPanel');
}

/** The `source` tags of the lists' own clicks: the Exits panel's (sent by the Regions module), the Regions panel's. */
const LIST_PANEL_SOURCES = new Set(['regionsModule:exitClicked', 'regionBlockBuilder']);

/** The `originator`s of a location click in a list or on a map, and of the maps' "Check all …" (`regionView/clickActions.js`). */
const PANEL_CHECK_ORIGINATORS = new Set(['LocationCardClick', 'RegionPanelCheck', 'RegionGraphCheck', 'RegionGraphBulkCheck',
    'regionMapCheck', 'regionMapBulkCheck', 'SpoilerChecklistClick']);

/**
 * Is this act a click in a panel? ⛓ Its own names say so: a game's own event (its door, its check, its restart) and the
 * bot's carry none of them, and must never be taken for one. Only panels send `user:exitClicked`.
 * @param {'location'|'exit'|'move'|'explore'} kind
 */
export function isPanelClick(kind, data) {
    if (kind === 'exit') return true;
    if (kind === 'location') return PANEL_CHECK_ORIGINATORS.has(data?.originator);
    return kind === 'move' && LIST_PANEL_SOURCES.has(data?.source);
}

/**
 * Did a click in a panel make this move, and not the game's own way out (a maze's door)? By name, never by the mere
 * presence of a `source`: a game's door may carry one (Seedling's `seedlingRegionGlue`), and so may the start hop. The
 * queue's own moves and the resets are nobody's click.
 * @param {{source?: string, fromLoop?: boolean, fromReset?: boolean, restart?: boolean}} move
 */
export function isPanelMove(move) {
    const { source, fromLoop, fromReset, restart } = move ?? {};
    if (fromLoop || fromReset || restart || typeof source !== 'string') return false;
    return LIST_PANEL_SOURCES.has(source)
        || (isLoopModePlanningSource(source) && !source.startsWith('procgenPlayer'));
}
