/**
 * ⛓ region-graph-defaults-autolayout — WHICH layout the Region Graph runs by itself.
 *
 * ⚖ The user, 2026-11-30T02:26:21.441Z: *"I would also like “Run Direction-aware layout” to run automatically, if the
 * currently loaded data has the information required for it."* 2026-11-30T02:39:23.575Z (AskUserQuestion), when: **"On
 * load, unless I chose"** — it runs whenever a world loads that has door directions; once the user has picked a layout in
 * this page session it leaves that choice alone. 2026-11-30T02:51:17.038Z (AskUserQuestion), a world with grid positions
 * AND door directions: *"I want an option for whether the region graph uses the grid positions or ignores them. I want
 * the default to be using the grid positions, when they exist."*
 *
 * The automatic choice, at `layoutControlsManager.runLayout()`'s fresh-layout branch (the first layout of a build that
 * has no saved positions, and the forced re-layout on each new rules load — the FIRST layout, never a second one):
 *   1. the world has grid positions (`preset_sidecars` `grid_cell`) and Use grid positions is on → Procgen Grid;
 *   2. else the Direction-aware layout has something to work with (`directionLayoutSupported`) and the user has not
 *      picked a layout in this page session → Direction-aware;
 *      ⛓ an-boxes-followups (B; ⚖ the maintainer, session 84c8ab35, 2026-12-08T00:25:50.612Z, "Yes, I want to do these follow
 *      ups."): OR the drawn graph has an ALWAYS-BOXED box (an ActionNodes box, `subRegionGroups.js` `isAlwaysBoxedNode`)
 *      — only the Direction-aware layout places those boxes as solid blocks (`floorGroups.js` `boxedDirectionLayout`),
 *      so a world with no exit directions but such boxes gets it too. A world with no such box: the rule as before;
 *   3. else today's choice (the hierarchy layout on a DAG, cose otherwise).
 *
 * "The user picked" = a user action in the panel's DOM: the Layout Preset select changed, Apply pressed, the Run
 * Direction-aware layout button pressed. Never this module's own run, never Re-layout (it re-runs the automatic
 * choice), never a method call (a test's setup, a probe). It is held HERE, at module level: one per page session,
 * across panel remounts and world loads, never persisted.
 */

export const USE_GRID_POSITIONS_KEY = 'moduleSettings.regionGraph.useGridPositions';

/** The setting's schema entry — its `default` is the ONLY default (`settingsManager.getSetting` falls back to it). */
export const USE_GRID_POSITIONS_SCHEMA = Object.freeze({
    type: 'boolean', default: true,
    label: 'Use grid positions',
    description: 'When the loaded world gives each region a grid position (a generated world\'s grid_cell), lay the graph '
        + 'out on that grid automatically (on). Off: the grid is ignored, and the Direction-aware layout runs instead when '
        + 'the world has exit directions.',
});
export const USE_GRID_POSITIONS_HINT = 'Generated worlds place each region on a grid. Off: ignore it and use the '
    + 'Direction-aware layout (when the world has exit directions).';

/** A stored value as the schema says it (anything but a boolean reads as the default). */
export function normaliseUseGridPositions(v) {
    return typeof v === 'boolean' ? v : USE_GRID_POSITIONS_SCHEMA.default;
}

/** The automatic choice's outcomes. `auto` = today's non-grid choice (hierarchy on a DAG, cose otherwise). */
export const AUTO_CHOICE = Object.freeze({ GRID: 'procgen-grid', DIRECTION: 'direction-aware', AUTO: 'auto' });

/**
 * The automatic choice (pure) → one of `AUTO_CHOICE`.
 * @param {object} a - { hasGrid: the world has grid positions, useGrid: the setting, supported:
 *   `directionLayoutSupported`, picked: the user picked a layout in this page session, alwaysBoxed: the number of
 *   always-boxed boxes in the drawn graph (an-boxes-followups) }
 */
export function automaticLayoutChoice({ hasGrid = false, useGrid = USE_GRID_POSITIONS_SCHEMA.default, supported = false, picked = false, alwaysBoxed = 0 } = {}) {
    if (hasGrid && useGrid) return AUTO_CHOICE.GRID;
    if ((supported || alwaysBoxed > 0) && !picked) return AUTO_CHOICE.DIRECTION;
    return AUTO_CHOICE.AUTO;
}

/* ── the page session's "the user picked a layout" ───────────────────────────────────────────────────────────── */

let picked = null;

/** A user action picked a layout (`how`: which control). The automatic Direction-aware run stops for the page session. */
export function markLayoutPicked(how) {
    if (!picked) picked = { how: String(how ?? 'unknown'), at: Date.now() };
}
/** Has the user picked a layout in this page session? → `{how, at}` or null. */
export function layoutPicked() {
    return picked;
}
/** Forget the pick (the in-app rows and vitest restore their state with it; nothing in the app calls it). */
export function resetLayoutPicked() {
    picked = null;
}
