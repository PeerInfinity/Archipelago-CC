/**
 * Feature check: the Seedling solver's dash pass, cut by its time limit and then given the time (slice
 * `seedling-slowsolve-check`, ⚖ the user 2026-10-16: "the longest solve that actually completes", "an example that
 * isn't a boss fight", then "a version with the time limits extended, for the optional parts of the solve that are
 * cut to save solve time, like dashing").
 *
 * The solve is the flash panel's `l12-dash-cut` demo (`flashPanel/seedlingSolveDemo.js`): divergence leg 108, level
 * 12 from level 0's door to the teleporter at (432, 352), sword in hand. The solver plans in two passes: a dashless
 * one, then a full one that may dash, bounded by the upgrade window of 85 work units
 * (`flashPanel.seedlingSolverUpgradeWindowWork`). The Solve Progress view is kept OPEN (⚖ the user, 2026-10-16:
 * "for this demo, let's set Solve Progress to Always"), so it stays open between the two solves: ⛓ PANEL LAYOUT
 * (slice `seedling-panel-layout`) retired that setting, so the check opens the panel's Solver section instead (a click
 * on its title, only when it is closed) and leaves it as it found it.
 *
 * ⛓ dash flip (the user, 2026-10-16: *"Prepare the flip"*): what the window COUNTS moved. Before the flip it counted
 * every unit of the solve and stopped the whole full pass (⚖ WINDOW WHOLE PASS); since, it counts only the dash
 * scan's own asks (`flashPanel.seedlingDashOnlyWindow`, default ON) and the scan keeps the dash windows it had already
 * found when it trips (`seedlingDashKeepPartial`, default ON). Section 1 sets the dash-only window OFF for the session,
 * which is the old rule: the full pass is cut at 85 and the dashless walk ships. Section 2 puts the setting back to
 * its default: at the same window of 85 the full pass runs on, its dash scan stops at its 85th dash unit with every
 * window it needed already found, and its shorter, dashing walk ships. The sword comes through the AP item path (the Inventory panel), so it
 * has an inventory slot; that is why the world is seedling_playthrough. Settings are session-only and restored, and
 * the world is reloaded before section 2 and at the end, which drops the sword. Why the reload before section 2: the
 * world's region glue places an arrival by the region the player left, so after the first walk (to level 33) a second
 * staging would land beside the goal; the panel refuses that by name (`solveDemoMoved`).
 *
 * ⛓ The refill (`DASH_WINDOW_REFILL`, ON since 2026-12-16): a full pass whose dash scan the dash-only window cut is
 * asked once more after the passes, so section 2's solve has a third segment and its final note names segment 2.
 * Section 1's whole-pass window never asks it.
 *
 * The numbers in the text were measured (`seedling-bot-log.md`, SLOWSOLVE, re-measured by Seedling DF): the work units and ticks are
 * the same on every machine, the seconds are not. The steps assert the view's lifecycle and its outcome only.
 */
import { clearSeedlingJsSave } from '../steps/procgen.js';

const FLASH = { panel: 'flashPanel' };
const VIEW = { ...FLASH, selector: '.flash-panel-solve-progress' };
const ROOT = { ...FLASH, selector: '.flash-panel-container' };
const SOLVER = { ...FLASH, selector: '.flash-panel-section-solver' };
// a click on the Solver section's title, only when it is closed (`optional`: already open, nothing to do)
const OPEN_SOLVER = { ...FLASH, selector: '.flash-panel-section-solver:not([open]) > summary', optional: true };
const LOG = { ...FLASH, selector: '.flash-panel-log' };
const SWORD = { panel: 'inventoryPanel', selector: '.item-button[data-item="Progressive Sword"]' };
// The panel hides items you do not own until "Show unowned" is ticked (the selector names the UNticked state).
const SHOW_UNOWNED = { panel: 'inventoryPanel', selector: '#show-unowned:not(:checked)', optional: true };
const KEYS = Object.freeze({
    runtime: 'moduleSettings.flashPanel.runtime',
    solver: 'moduleSettings.flashPanel.seedlingSolverWalk',
    window: 'moduleSettings.flashPanel.seedlingSolverUpgradeWindowWork',
    dashOnly: 'moduleSettings.flashPanel.seedlingDashOnlyWindow',
});
// The window's default (`SOLVER_UPGRADE_WINDOW_WORK` in seedlingDemo/jsRuntimeSolver.js; content imports no app code).
const DEFAULT_WINDOW = 85;
const WORLD = Object.freeze({ game: 'seedling_playthrough', seed: 1 });
const DEMO = 'l12-dash-cut';
// The bus event the panel stages a demo on (flashPanel/seedlingSolveDemo.js SOLVE_DEMO_EVENT).
const SOLVE_DEMO_EVENT = 'flashPanel:stageSolveDemo';
// The region glue's log line for the walk's end: the crossing out of level 12 to 33 (seedlingRegionGlue.js).
const CROSSING = /level 12 -> 33: crossing/g;

const view = (ctx) => ctx.query(VIEW)?.dataset ?? {};
const solverOpen = (ctx) => ctx.query(SOLVER)?.open === true;
// the Solver section's state when the check started (put back by its last step)
let solverWasOpen = false;
const viewText = (ctx) => ctx.text(VIEW);
const crossings = (ctx) => (ctx.text(LOG).match(CROSSING) ?? []).length;
const swordCount = (ctx) => Number(ctx.snapshot()?.inventory?.['Progressive Sword'] ?? 0);
// The crossing count when a walk was staged, so its `done` asks for a NEW crossing.
let crossingsAtStage = 0;
// Did the staged solve report a RUNNING note? (The open Solver section never hides the view, so a final note from the solve before
// would also read as final: the final step asks for this solve's running note first.)
let sawRunning = false;

const stageStep = (id, text) => ({
    step: {
        id,
        text,
        run: (ctx) => {
            crossingsAtStage = crossings(ctx);
            sawRunning = false;
            ctx.eventBus.publish(SOLVE_DEMO_EVENT, { demo: DEMO }, 'tutorials');
        },
        done: (ctx) => {
            const d = view(ctx);
            sawRunning ||= ctx.seenSinceStep('running', () => d.final === 'false' && d.outcome === 'running');
            return ctx.query(ROOT)?.dataset.solveDemo === 'staged' && sawRunning && d.visible === 'true';
        },
        failed: (ctx) => {
            const r = ctx.query(ROOT)?.dataset;
            return r?.solveDemo === 'refused' ? `the panel refused the solve: ${r.solveDemoWhy}` : null;
        },
        doneTimeoutMs: 60000,
    },
});

// `segment`: the index of the solve's LAST segment, which the final note names (one per pass the solver ran).
const finalStep = (id, text, { outcome, window, segment }) => ({
    step: {
        id,
        text,
        done: (ctx) => {
            const d = view(ctx);
            const t = viewText(ctx);
            return sawRunning && d.final === 'true' && d.outcome === outcome && d.visible === 'true'
                && t.includes(`segment ${segment} (full)`) && t.includes(`upgrade window ${window}`);
        },
        failed: (ctx) => {
            const d = view(ctx);
            return sawRunning && d.final === 'true' && d.outcome !== outcome
                ? `the solve's last note is ${d.outcome}, not ${outcome}: ${viewText(ctx).slice(0, 200)}` : null;
        },
        doneTimeoutMs: 60000,
    },
});

const walkStep = (id, text) => ({
    step: {
        id,
        text,
        done: (ctx) => crossings(ctx) > crossingsAtStage,
        doneTimeoutMs: 90000,
    },
});

const loadStep = (id, text) => ({
    step: {
        id,
        text,
        run: (ctx) => ctx.loadPreset(WORLD.game, WORLD.seed),
        done: async (ctx) => ctx.rulesLoadedSinceStep() && ctx.isPresetLoaded(WORLD.game, WORLD.seed),
        doneTimeoutMs: 30000,
    },
});

const listeningStep = (id, text) => ({
    step: {
        id,
        text,
        actions: [{ activate: FLASH }, { click: OPEN_SOLVER }],
        done: (ctx) => {
            const d = view(ctx);
            return solverOpen(ctx) && d.mode === 'always' && d.listening === 'true' && d.visible === 'true';
        },
        doneTimeoutMs: 30000,
    },
});

const swordStep = (id, text) => ({
    step: {
        id,
        text,
        actions: [{ click: SHOW_UNOWNED }, { click: SWORD }],
        done: (ctx) => swordCount(ctx) >= 1,
    },
});

export const CHECK_SEEDLING_DASH_WINDOW = Object.freeze({
    id: 'seedling-dash-window',
    title: 'Seedling: the solver\'s dash pass, cut by the whole-pass window and then by the dash-only window',
    summary: 'A level 12 solve whose dashing pass is cut by the old whole-pass 85-unit upgrade window, then the same solve under today\'s dash-only window, which keeps the dashes.',
    status: 'ready',
    doc: null,
    intro: [],
    sections: [
        {
            id: 'cut',
            title: 'The dash pass, cut by the whole-pass window (the rule before the dash flip)',
            blocks: [
                {
                    step: {
                        id: 'settings',
                        text: 'Set the flash panel to the **JS** runtime with the **solver** on, the upgrade window at its default **85** work units, and the **dash-only window** **off**: the window then counts every unit of the solve and stops the whole full pass, the rule before the dash flip (all for this session only).',
                        run: async (ctx) => {
                            solverWasOpen = solverOpen(ctx);
                            await ctx.setSetting(KEYS.runtime, 'js');
                            await ctx.setSetting(KEYS.solver, true);
                            await ctx.setSetting(KEYS.window, DEFAULT_WINDOW);
                            await ctx.setSetting(KEYS.dashOnly, 'off');
                        },
                        done: async (ctx) => (await ctx.getSetting(KEYS.runtime)) === 'js'
                            && Number(await ctx.getSetting(KEYS.window)) === DEFAULT_WINDOW
                            && (await ctx.getSetting(KEYS.dashOnly)) === 'off',
                    },
                },
                loadStep('load', 'Load **Seedling Playthrough** (seed 1): the whole game as an Archipelago world, whose items reach the game through the item path.'),
                // ⛓ USE THE SAVE / CLEAR — no Seedling JS save from an earlier run (⚖ the maintainer 2026-11-19)
                ...clearSeedlingJsSave('clear-save', { required: true }),
                listeningStep('listening', 'Open the **Flash Panel** tab and its **Solver** section: the Solve Progress view is open, waiting for a solve.'),
                swordStep('sword', 'In the **Inventory** panel, tick **Show unowned** if it is off, then click **Progressive Sword**. The sword reaches the game in a slot of its own, which the solver needs to plan a sword-dash.'),
                stageStep('stage-cut', 'Stage the solve: the player enters level 12 from level 0, holding the sword, and the solver plans a way to the teleporter at (432, 352). The view starts reporting: the tree of goals, the tiles the search has reached, and the work meter against the 640-unit budget.'),
                finalStep('cut', 'Watch the two passes. The **dashless** pass finds a 561-tick walk at 36 units. The **full** pass, which may dash, gets only the first **85** units of the whole solve, so it is **cut** (the view\'s last note: the full segment, *refused*, "upgrade window 85"). The view keeps that note on screen while the bot plays the dashless walk.', { outcome: 'refused', window: DEFAULT_WINDOW, segment: 1 }),
                walkStep('walk-cut', 'The bot walks the 561-tick plan to the teleporter and crosses to level 33.'),
            ],
        },
        {
            id: 'extended',
            title: 'The same solve under the dash-only window (the default)',
            blocks: [
                {
                    step: {
                        id: 'dash-only',
                        text: 'Put the **dash-only window** back to its **default** (on). The upgrade window stays at **85**, but now it counts only the dash scan\'s own work: the rest of the full pass runs on the whole 640-unit budget, and a dash scan that reaches the window keeps the dashes it has already found.',
                        run: (ctx) => ctx.setSetting(KEYS.dashOnly, 'default'),
                        done: async (ctx) => (await ctx.getSetting(KEYS.dashOnly)) === 'default'
                            && Number(await ctx.getSetting(KEYS.window)) === DEFAULT_WINDOW,
                    },
                },
                loadStep('reload', 'Reload the world. This world places an arrival by the region the player came from: from level 33\'s side the player would land beside the teleporter. A fresh world starts on level 0\'s side again.'),
                listeningStep('listening-full', 'Back on the **Flash Panel** tab, the Solver section\'s view is open and waiting again.'),
                swordStep('sword-full', 'The reload dropped the sword: click **Progressive Sword** in the **Inventory** panel again.'),
                stageStep('stage-full', 'Stage the same solve again. The dashless pass runs exactly as before; this time the full pass runs past 85 units of the solve, and the work meter climbs past 85.'),
                finalStep('full', 'The **full** pass finishes, at 115 units. Its dash scan reached the window, and kept the dashes it had found, which were all it needed: a **328-tick** walk with dashes, 233 ticks shorter, the same walk the whole budget finds (window 0: 238 units). Because the window cut that scan, the solver then runs the pass **once more** with a window that refills at every dash it finds (200 units, 351 for the whole solve). Here that finds the same 328 ticks, so the first plan stays. The view\'s last note is that second run: segment 2, still labelled full, *solved*, "upgrade window 85".', { outcome: 'solved', window: DEFAULT_WINDOW, segment: 2 }),
                walkStep('walk-full', 'The bot walks the 328-tick plan to the teleporter and crosses to level 33.'),
                {
                    step: {
                        id: 'restore',
                        text: 'Reload the world (dropping the sword), then put the four settings back as they were, and the **Solver** section as you had it.',
                        run: async (ctx) => {
                            await ctx.loadPreset(WORLD.game, WORLD.seed);
                            await ctx.restoreSettings();
                            if (!solverWasOpen && solverOpen(ctx)) ctx.query(SOLVER).querySelector('summary').click();
                        },
                        done: (ctx) => ctx.settingsRestored() && swordCount(ctx) === 0 && solverOpen(ctx) === solverWasOpen,
                        doneTimeoutMs: 30000,
                    },
                },
            ],
        },
    ],
    outro: null,
});
