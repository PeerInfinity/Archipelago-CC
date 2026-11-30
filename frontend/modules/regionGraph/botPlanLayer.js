/**
 * ⛓ BOT PLAN (slice bot-plan-path; ⚖ the user 2026-11-30T02:26:21.441Z: "I want to update the region graph to mark the
 * planned path on the region graph … I want to also be able to display the playback bot's planned path outside of
 * Loop mode") — the Region Graph's drawing of the Playback Bot's plan (`playbackBot:planUpdated`, `playbackBot/botPlan.js`).
 *
 * Its own classes, so Loop mode's path (`in-path` / `path-single` / `path-multiple`, navigationManager.onPathUpdate) is
 * never touched:
 *   node.bot-plan          a region on the plan            magenta ring (an outline: OUTSIDE the node's bounds and
 *                                                          Loop's purple border; never over the map look's cell art)
 *   node.bot-plan-goal     the goal's region / location    a wider, opaque ring, and " ◎" after its label
 *   node.bot-plan-unknown  a region whose planned exit leads somewhere the bot does not know: " → ???" after its label
 *   edge.bot-plan          a planned hop                   dashed magenta; on Loop's path too, Loop's solid purple line
 *                                                          stays and the magenta halo goes round it
 *   edge.bot-plan-goal     an exit goal's own exit (a known destination)
 * An unknown destination is NEVER looked up: no element beyond the region the exit leaves gets a class, and no label
 * names it (the discovery slice's no-peeking ruling), even when the graph's data knows where the exit leads.
 *
 * ⚖ The planner's GO (archipelago-cc-23, 2026-11-30): a HIDDEN panel does no Cytoscape work — it only stores the last
 * plan, and draws it once on the next show (or when the toggle goes back on). No plan and nothing drawn = no work.
 *
 * The suffix is shown through a `label` style BYPASS (the literal `botPlanLabel`) on the marked node (removed when the mark goes).
 * Under the map node look (`mapLookLayer.js`) a node's label is hidden (a `text-opacity: 0` bypass): a map node on the
 * plan shows only its suffix (`→ ???` / `◎`), with the label made visible while the plan marks it, and hidden again
 * when the mark goes.
 *
 * The toggle is `moduleSettings.regionGraph.showBotPlan` (BOT_PLAN_SCHEMA; its `default` is the ONLY default).
 */
import { graphNodeIdOf } from './subRegionGroups.js';
import { MAP_SCRATCH_KEY } from './mapLookLayer.js';

export const SHOW_BOT_PLAN_KEY = 'moduleSettings.regionGraph.showBotPlan';

/** The setting's schema entry — its `default` is the ONLY default (`settingsManager.getSetting` falls back to it). */
export const SHOW_BOT_PLAN_SCHEMA = Object.freeze({
    type: 'boolean', default: true,
    label: "Show the Playback Bot's planned path",
    description: 'Mark the Playback Bot\'s planned path to its next goal on the graph (magenta, beside Loop mode\'s '
        + 'purple path): the regions and exits it will take, and its goal (◎). An exit to a region the bot has not found '
        + 'yet shows as → ???.',
});

/** A stored value as the schema says it (anything but a boolean reads as the default). */
export function normaliseShowBotPlan(v) {
    return typeof v === 'boolean' ? v : SHOW_BOT_PLAN_SCHEMA.default;
}

/** Measured against every colour the Region Graph, Region Map and discovery styling use (see the slice report). */
export const BOT_PLAN_COLOR = '#ff4dd2';

export const BOT_PLAN_CLASSES = Object.freeze({
    node: 'bot-plan', goal: 'bot-plan-goal', unknown: 'bot-plan-unknown', label: 'bot-plan-label', edge: 'bot-plan',
});
const ALL_CLASSES = `${BOT_PLAN_CLASSES.node} ${BOT_PLAN_CLASSES.goal} ${BOT_PLAN_CLASSES.unknown} ${BOT_PLAN_CLASSES.label}`;
const ANY_SELECTOR = `.${BOT_PLAN_CLASSES.node}, .${BOT_PLAN_CLASSES.goal}, .${BOT_PLAN_CLASSES.unknown}, .${BOT_PLAN_CLASSES.label}`;

/** The Cytoscape style rules (appended after Loop's, so on a shared edge Loop's line is restored last). */
export function botPlanStyles() {
    return [
        {
            selector: `node.${BOT_PLAN_CLASSES.node}`,
            // An OUTLINE: a ring drawn outside the node's bounds only. An underlay sits on top of the map look's art
            // (its canvas is under Cytoscape's and the map node's body is transparent) and tinted the whole cell.
            style: { 'outline-color': BOT_PLAN_COLOR, 'outline-width': 4, 'outline-offset': 2, 'outline-opacity': 0.85 },
        },
        {
            selector: `node.${BOT_PLAN_CLASSES.goal}`,
            style: { 'outline-color': BOT_PLAN_COLOR, 'outline-width': 7, 'outline-offset': 2, 'outline-opacity': 1 },
        },
        {
            selector: `edge.${BOT_PLAN_CLASSES.edge}`,
            style: {
                'line-color': BOT_PLAN_COLOR, 'target-arrow-color': BOT_PLAN_COLOR, 'line-style': 'dashed',
                width: 4, opacity: 1, 'z-index': 11,
                'underlay-color': BOT_PLAN_COLOR, 'underlay-padding': 5, 'underlay-opacity': 0.55,
            },
        },
        {
            selector: `edge.${BOT_PLAN_CLASSES.goal}`,
            style: { width: 5, 'underlay-padding': 7, 'underlay-opacity': 0.75 },
        },
        // Both paths on one edge: Loop's solid purple line, the bot's halo round it.
        {
            selector: `edge.in-path.${BOT_PLAN_CLASSES.edge}`,
            style: { 'line-color': '#6c5ce7', 'target-arrow-color': '#6c5ce7', 'line-style': 'solid', width: 5 },
        },
    ];
}

/**
 * The classes and labels a plan puts on the graph, as plain data (pure; `has(id)` says whether an element exists,
 * `nodeOf(region)` maps a region to the node that draws it). `labels` = node id → the suffix after its own label.
 * @returns {{nodes: Map<string, Set<string>>, edges: Array<{a: string, b: string, classes: string[]}>,
 *            labels: Map<string, string>, locationEdges: Array<{source: string, target: string}>}}
 */
export function botPlanMarks(plan, { nodeOf = (r) => r, has = () => true } = {}) {
    const nodes = new Map();
    const edges = [];
    const locationEdges = [];
    const labels = new Map();
    if (!plan || !plan.goal || !Array.isArray(plan.path)) return { nodes, edges, labels, locationEdges };
    const mark = (id, cls) => {
        if (!id || !has(id)) return;
        if (!nodes.has(id)) nodes.set(id, new Set());
        nodes.get(id).add(cls);
    };
    const first = plan.path.find((e) => e.type === 'regionMove');
    mark(nodeOf(plan.currentRegion ?? first?.sourceRegion), BOT_PLAN_CLASSES.node);
    for (const e of plan.path) {
        if (e.type !== 'regionMove') continue;
        const a = nodeOf(e.sourceRegion);
        mark(a, BOT_PLAN_CLASSES.node);
        if (e.destinationKnown === false || !e.destinationRegion) {
            // ⛔ No peeking: the exit's real destination is never read; only the region it leaves is marked.
            mark(a, BOT_PLAN_CLASSES.unknown);
            if (e.goal) mark(a, BOT_PLAN_CLASSES.goal);
            continue;
        }
        const b = nodeOf(e.destinationRegion);
        mark(b, BOT_PLAN_CLASSES.node);
        if (e.goal) mark(b, BOT_PLAN_CLASSES.goal);
        if (a !== b) edges.push({ a, b, classes: e.goal ? [BOT_PLAN_CLASSES.edge, BOT_PLAN_CLASSES.goal] : [BOT_PLAN_CLASSES.edge] });
    }
    const goal = plan.goal;
    if (goal.kind === 'location' && plan.path.some((e) => e.type === 'locationCheck')) {
        const regionNode = nodeOf(goal.region);
        mark(regionNode, BOT_PLAN_CLASSES.node);
        mark(regionNode, BOT_PLAN_CLASSES.goal);
        const locId = `loc_${goal.region}_${goal.location}`;
        if (has(locId)) {
            mark(locId, BOT_PLAN_CLASSES.goal);
            locationEdges.push({ source: regionNode, target: locId });
        }
    } else if (goal.kind === 'location') {
        // The route stops short of the goal (a Restart / a break step first): the goal's region is still marked.
        mark(nodeOf(goal.region), BOT_PLAN_CLASSES.goal);
    }
    for (const [id, cls] of nodes) {
        const unknown = cls.has(BOT_PLAN_CLASSES.unknown);
        const isGoal = cls.has(BOT_PLAN_CLASSES.goal);
        if (!unknown && !isGoal) continue;
        if (id.startsWith('loc_')) continue;
        labels.set(id, `${unknown ? ' → ???' : ''}${isGoal ? ' ◎' : ''}`);
    }
    return { nodes, edges, labels, locationEdges };
}

/** Holds the last plan and draws it on a Region Graph panel (`ui`: a RegionGraphUI). */
export class BotPlanLayer {
    constructor(ui) {
        this.ui = ui;
        this.plan = null;
        this.enabled = SHOW_BOT_PLAN_SCHEMA.default;
        this.drawn = false;
        this.dirty = false;
        // Readouts for rows: how many times the layer drew / put work off while hidden.
        this.stats = { applied: 0, deferred: 0, cleared: 0 };
    }

    /** `playbackBot:planUpdated`: store; draw only on a visible panel with the toggle on. */
    onPlanUpdated(payload) {
        const plan = payload && payload.goal ? payload : null;
        if (!plan && !this.plan && !this.drawn) return;
        this.plan = plan;
        this.refresh();
    }

    /** The toggle changed (its value already normalised). */
    setEnabled(on) {
        const next = on === true;
        if (next === this.enabled) return;
        this.enabled = next;
        this.refresh();
    }

    /** Draw (or clear) now when the panel is visible; else remember to on the next show. */
    refresh() {
        if (!this.ui?.cy) return;
        if (!this.ui.isPanelVisible?.()) {
            this.dirty = true;
            this.stats.deferred += 1;
            return;
        }
        this.apply();
    }

    /** The panel was shown, or its graph rebuilt (every element is new), or Loop's path rewrote the labels. */
    onShow() { if (this.dirty) this.apply(); }

    /** The node look changed on the same elements: redraw a drawn plan (its labels follow the look). */
    onLookChanged() { if (this.drawn) this.refresh(); }

    onGraphRebuilt() {
        this.drawn = false;
        if (this.plan && this.enabled) this.refresh();
    }

    /** A node's own label was rewritten (Loop's path counts, a snapshot's counts): re-append the suffixes only. */
    onLabelsRewritten() {
        if (!this.drawn || !this.ui?.cy) return;
        this.ui.cy.nodes(`.${BOT_PLAN_CLASSES.label}`).forEach((n) => {
            if (n.data('botPlanMap')) return;       // a map node shows the suffix alone
            n.data('botPlanLabel', `${n.data('label') ?? ''}${n.data('botPlanSuffix') ?? ''}`);
            n.style('label', n.data('botPlanLabel'));
        });
    }

    /** A node the map look draws as a cell (its label hidden by the look's bypass). */
    _isMapNode(n) {
        return !!this.ui?.mapLook?.on && n.scratch(MAP_SCRATCH_KEY) != null;
    }

    clear() {
        const cy = this.ui?.cy;
        if (!cy || !this.drawn) return;
        cy.batch(() => {
            const labelled = cy.nodes(`.${BOT_PLAN_CLASSES.label}`);
            // A map node's label goes back to the look's hidden one (if the look is still on it).
            labelled.filter((n) => n.data('botPlanMap')).forEach((n) => {
                if (this._isMapNode(n)) n.style('text-opacity', 0);
            });
            labelled.removeStyle('label');
            labelled.removeData('botPlanLabel botPlanSuffix botPlanMap');
            cy.elements(ANY_SELECTOR).removeClass(ALL_CLASSES);
        });
        this.drawn = false;
        this.stats.cleared += 1;
    }

    apply() {
        this.dirty = false;
        const cy = this.ui?.cy;
        if (!cy) return;
        this.clear();
        if (!this.enabled || !this.plan) return;
        const has = (id) => cy.getElementById(id).length > 0;
        const marks = botPlanMarks(this.plan, {
            nodeOf: (r) => graphNodeIdOf(this.ui, r),
            has,
        });
        cy.batch(() => {
            for (const [id, cls] of marks.nodes) cy.getElementById(id).addClass([...cls].join(' '));
            for (const [id, suffix] of marks.labels) {
                const n = cy.getElementById(id);
                n.data('botPlanSuffix', suffix);
                if (this._isMapNode(n)) {
                    n.data('botPlanMap', true);
                    n.data('botPlanLabel', suffix.trim());
                    n.style('text-opacity', 1);
                } else {
                    n.data('botPlanLabel', `${n.data('label') ?? ''}${suffix}`);
                }
                // A bypass, not a stylesheet rule: the zoom-based label visibility appends `node.region` label rules
                // after every stylesheet rule, so only a bypass keeps the suffix (a plan node is labelled at any zoom).
                // A literal: a `data(…)` mapper does not hold in a bypass (measured: it resolved to the base label).
                n.style('label', n.data('botPlanLabel'));
                n.addClass(BOT_PLAN_CLASSES.label);
            }
            for (const { a, b, classes } of marks.edges) {
                cy.edges(`[source="${a}"][target="${b}"], [source="${b}"][target="${a}"]`).addClass(classes.join(' '));
            }
            for (const { source, target } of marks.locationEdges) {
                cy.edges(`[source="${source}"][target="${target}"]`).addClass(BOT_PLAN_CLASSES.edge);
            }
        });
        this.drawn = true;
        this.stats.applied += 1;
    }
}
