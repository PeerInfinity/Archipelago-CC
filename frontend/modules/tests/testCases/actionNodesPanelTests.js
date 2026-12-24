/**
 * The Action Nodes panel in the app (AN-PANEL-1): the tree, its buttons and switches on the omsi town; the exits and the
 * region that follows the player in The Last Tide; "View in Region Graph". Each row sets its own state (discovery, Loop
 * mode, the panel's setting) and puts it back. Expected values are read from the preset or the runtime.
 */
import { registerTest } from '../testRegistry.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import loopStateSingleton from '../../loops/loopStateSingleton.js';
import { getActionNodesRuntime } from '../../actionNodes/actionNodesRuntime.js';
import { ACT_ACTION } from '../../actionNodes/actionGraphCompiler.js';
import {
    COLLAPSE_ALL_LABEL, EXPAND_ALL_LABEL, VIEW_IN_GRAPH_LABEL,
} from '../../actionNodes/actionNodesPanel.js';
import { SHOW_COMPLETED_BEFORE_KEY } from '../../actionNodes/panelSettings.js';
import { groupNodeId } from '../../regionGraph/subRegionGroups.js';
import { layoutRunOf } from '../../regionGraph/layoutRun.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import panelManager from '../../../app/core/panelManager.js';
import settingsManager from '../../../app/core/settingsManager.js';
import { clearHistoryOf, cyOf, freshQueue, holdsWorld, runQueue } from './actionNodesTests.js';

const OMSI = './presets/action_nodes_omsi_town/AP_3/AP_3_rules.json';
const TIDE = './presets/action_nodes_last_tide/AP_1/AP_1_rules.json';
const DISCOVERY = 'moduleSettings.discovery.enableDiscoveryMode';

const gs = () => getGameStateSingleton();
const runtime = () => getActionNodesRuntime();
const root = () => document.querySelector('.action-nodes-panel');
const lineEls = () => [...(root()?.querySelectorAll('.an-lines > .an-line') ?? [])];
const exitEls = () => [...(root()?.querySelectorAll('.an-exits .an-line') ?? [])];
const lineOf = (id) => root()?.querySelector(`.an-line[data-node-id="${CSS.escape(id)}"]`) ?? null;
const buttonOf = (id) => lineOf(id)?.querySelector('.an-act') ?? null;
const part = (id, cls) => lineOf(id)?.querySelector(`.an-line__${cls}`)?.textContent ?? null;
const shown = (e) => !!e && e.getClientRects().length > 0;
const queuedActs = () => loopStateSingleton.getActionQueue().filter((a) => a.actionName === ACT_ACTION).map((a) => a.params?.exit ?? a.params?.nodeId);
const same = (tc, what, want, got) => tc.assertEqual(what, JSON.stringify(want), JSON.stringify(got));

/** Load `rules` with discovery off, a fresh queue and no saved history; the panel open. `run(ctx)` between set up and clean up. */
async function withPanel(tc, rules, run) {
    const ctx = buildContext({ eventBus: tc.eventBus });
    await ctx.setSetting(SHOW_COMPLETED_BEFORE_KEY, true);
    // As the app loads a file: the Region Graph boxes a region by the raw rules, which `tc.loadRulesFromFile` leaves as they were.
    const load = async () => {
        await ctx.loadRulesPath(rules);
        return holdsWorld(tc);
    };
    if (!await load()) { await ctx.restoreSettings(); ctx.dispose(); return tc.getOverallResult(); }
    const graphId = runtime().model.block.graph_id;
    clearHistoryOf(graphId);
    if (!await load()) { await ctx.restoreSettings(); ctx.dispose(); return tc.getOverallResult(); }
    await ctx.setSetting(DISCOVERY, false); // after the load: a world sets its own discovery mode
    const restore = freshQueue();
    try {
        await panelManager.ensurePanel('actionNodesPanel');
        const { model } = runtime();
        const here = model.nodes.filter((n, i) => i !== model.startIndex && n.region === model.travelStart);
        const ok = await tc.pollForCondition(() => shown(root()) && lineEls().length === here.length, 'the panel lists the region', 8000, 50);
        tc.assertEqual(`the panel lists every action of ${model.regions[model.travelStart].name}`, here.length, ok ? lineEls().length : -1);
        if (ok) await run(ctx, model, here);
    } finally {
        await ctx.restoreSettings();
        ctx.dispose();
        restore();
        clearHistoryOf(graphId);
    }
    return tc.getOverallResult();
}

const treeAndButtons = (tc) => withPanel(tc, OMSI, async (ctx, model, here) => {
    const idOf = (i) => model.nodes[i].id;
    // The tree, from the world's `after`: under the one opener, or at the top when that is the start.
    const wantUnder = Object.fromEntries(here.map((n) => [n.id, n.after.some((s) => s.length === 1 && s[0] === model.startIndex) ? '' : idOf(Math.min(...n.after[0]))]));
    same(tc, 'each action stands under the one that opens it', wantUnder, Object.fromEntries(here.map((n) => [n.id, lineOf(n.id).dataset.under])));
    const indent = (id) => lineOf(id).getBoundingClientRect().left;
    tc.assertEqual('… and further to the right than it', true, here.every((n) => !wantUnder[n.id] || indent(n.id) > indent(wantUnder[n.id])));
    tc.assertEqual('every line has its level (a level changes the price here), its price and its count', true,
        here.every((n) => part(n.id, 'level') === `Level ${runtime().priceLevelOf(n.id)}` && part(n.id, 'price').includes('mana') && part(n.id, 'count').endsWith(`0/${n.limit}`)));

    // The button: one act in the queue; the count follows; the line and its button stay the same elements.
    const live = here.filter((n) => !buttonOf(n.id).disabled);
    const first = live.find((n) => n.limit > 1);
    const button = buttonOf(first.id);
    tc.assertEqual('Loop mode: the button is "Queue act"', 'Queue act', button.textContent);
    const at = button.getBoundingClientRect().top;
    // Pressed, then the mana changes (as a running queue does every frame), then released: still one click.
    const press = (type) => button.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }));
    press('mousedown');
    gs().gainMana(1);
    await new Promise((r) => setTimeout(r, 100));
    tc.assertEqual('a mana change between press and release leaves the button in place', true, button.isConnected && buttonOf(first.id) === button);
    press('mouseup');
    button.click();
    same(tc, `the button of ${first.name} queues it once`, [first.id], queuedActs());
    await tc.pollForCondition(() => part(first.id, 'count') === `1/${first.limit}`, 'the count follows', 3000, 50);
    tc.assertEqual('the count reads the end of the queue', `1/${first.limit}`, part(first.id, 'count'));
    tc.assertEqual('the button did not move', at, buttonOf(first.id).getBoundingClientRect().top);

    // Expand All, Collapse All; an opened line stays open over a redraw.
    const all = root().querySelector('.an-expand-all');
    tc.assertEqual('the button says Expand All', EXPAND_ALL_LABEL, all.textContent);
    all.click();
    tc.assertEqual('every line is open', true, here.every((n) => shown(lineOf(n.id).querySelector('.an-line__body'))));
    tc.assertEqual('… and it says Collapse All', COLLAPSE_ALL_LABEL, all.textContent);
    all.click();
    tc.assertEqual('every line is closed', true, here.every((n) => !shown(lineOf(n.id).querySelector('.an-line__body'))));
    lineOf(first.id).querySelector('.an-line__head').click();
    lineOf(first.id).querySelector('.an-line__perform-all').click();
    same(tc, '"Perform all remaining" fills the limit', Array(first.limit).fill(first.id), queuedActs());
    tc.assertEqual('… and says nothing: the count shows it', '', root().querySelector('.an-message').textContent);
    await tc.pollForCondition(() => buttonOf(first.id).disabled, 'the button greys', 3000, 50);
    tc.assertEqual('at the limit at the end of the queue: grey, and the line is still open', true,
        buttonOf(first.id).disabled && shown(lineOf(first.id).querySelector('.an-line__body')));

    // Played, and a new loop: "completed before" in the line and in the box; the tick box takes both away, and is stored.
    tc.assertEqual('the queue ran', true, await runQueue(tc, 'queue finished'));
    loopStateSingleton.clearQueue();
    loopStateSingleton._resetLoop();
    const tag = () => lineOf(first.id).querySelector('.an-line__completed-before');
    const box = () => root().querySelector('.an-completed-before');
    await tc.pollForCondition(() => shown(tag()) && shown(box()), '"completed before" shows', 5000, 50);
    tc.assertEqual('loop 2: the tag in the opened line and the list below', true, shown(tag()) && box().textContent.includes(first.name));
    const tick = root().querySelector('.an-show-completed-before input');
    tick.click();
    await tc.pollForCondition(() => !shown(tag()) && !shown(box()), 'both are gone', 3000, 50);
    tc.assertEqual('unticked: neither the tag nor the list', true, !tick.checked && !shown(tag()) && !shown(box()));
    const stored = await tc.pollForCondition(async () => await settingsManager.getSetting(SHOW_COMPLETED_BEFORE_KEY, true) === false, 'stored', 3000, 50);
    tc.assertEqual('… and stored with the settings', true, !!stored);
    tick.click();
    await tc.pollForCondition(() => shown(box()), 'the list is back', 3000, 50);

    // Outside Loop mode the button acts at once.
    gs().setLoopModeActive(false);
    await tc.pollForCondition(() => buttonOf(first.id).textContent === 'Act', 'the button says Act', 3000, 50);
    tc.assertEqual('Loop mode off: the button is "Act"', 'Act', buttonOf(first.id).textContent);
    const count = () => runtime().counts[runtime().nodeIndex(first.id)];
    const before = count();
    buttonOf(first.id).click();
    tc.assertEqual('… and performs at once', before + 1, count());
});

const exitsAndRegion = (tc) => withPanel(tc, TIDE, async (ctx, model, here) => {
    const exitsOf = (r) => model.exits.filter((x) => x.from === r).map((x) => x.id);
    same(tc, 'the exits of the region stand last, under "Exits"', exitsOf(model.travelStart), exitEls().map((e) => e.dataset.nodeId));
    tc.assertEqual('… as the panel\'s last lines', true, exitEls().every((e) => e.getBoundingClientRect().top > lineEls().at(-1).getBoundingClientRect().top));
    tc.assertEqual('no line has a level (no level changes a price here)', true, here.every((n) => !shown(lineOf(n.id).querySelector('.an-line__level'))));
    // Opened by an action of another region: top level, and said. (What the case keeps back is not.)
    const told = model.nodes.filter((n) => n.region !== model.travelStart && n.after.some((s) => s.some((a) => a !== model.startIndex && model.nodes[a].region !== n.region)) && !runtime().hidden(n.id).after);
    const exit = model.exits.find((x) => x.from === model.travelStart && (!told.length || told.some((n) => n.region === x.to)));
    buttonOf(exit.id).click();
    same(tc, `the button of "${exit.label}" queues the move, with no question asked`, [exit.id], queuedActs());
    tc.assertEqual('queued only: the panel still lists the region you are in', true, here.every((n) => !!lineOf(n.id)));
    tc.assertEqual('the move ran', true, await runQueue(tc, 'queue finished'));
    const there = model.nodes.filter((n) => n.region === exit.to).map((n) => n.id);
    await tc.pollForCondition(() => lineEls().length === there.length && there.every((id) => lineOf(id)), 'the panel lists the other region', 5000, 50);
    same(tc, `after it the panel lists ${model.regions[exit.to].name}`, [...there].sort(), lineEls().map((e) => e.dataset.nodeId).sort());
    tc.assertEqual('… and says so', runtime().placeLine().text, root().querySelector('.an-where').textContent);
    for (const n of told.filter((x) => x.region === exit.to)) {
        const opener = model.nodes[n.after[0].find((a) => model.nodes[a].region !== n.region)].name;
        tc.assertEqual(`${n.name}: "after ${opener}" on its line`, true, (part(n.id, 'words') ?? '').includes(opener));
    }
});

const viewInGraph = (tc) => withPanel(tc, OMSI, async (ctx, model) => {
    const boxId = groupNodeId(model.regions[model.travelStart].name);
    const button = () => [...root().querySelectorAll('button')].find((b) => b.textContent === VIEW_IN_GRAPH_LABEL);
    const graphRoot = () => document.querySelector('.region-graph-panel-container');
    const settled = async () => { await layoutRunOf(cyOf())?.whenSettled?.(); };
    /** The box fills the view: inside it, and most of its width or height. */
    const inView = () => {
        const cy = cyOf();
        const box = cy?.getElementById(boxId);
        if (!box?.length || !cy.width()) return false;
        const b = box.renderedBoundingBox({ includeLabels: false });
        return b.x1 >= 0 && b.y1 >= 0 && b.x2 <= cy.width() && b.y2 <= cy.height() && Math.max(b.w / cy.width(), b.h / cy.height()) > 0.6;
    };
    const comes = async (what) => {
        await tc.pollForCondition(() => shown(graphRoot()) && graphRoot().dataset.viewedRegions === boxId && !layoutRunOf(cyOf())?.running && !cyOf().animated() && inView(), what, 15000, 100);
        const cy = cyOf();
        const b = cy?.getElementById(boxId)?.renderedBoundingBox?.({ includeLabels: false });
        tc.log(`${what}: shown ${shown(graphRoot())}, viewed ${graphRoot()?.dataset.viewedRegions}, running ${layoutRunOf(cy)?.running}, moving ${cy?.animated()}, `
            + `box ${b && [b.x1, b.y1, b.x2, b.y2].map(Math.round)} in ${cy?.width()}×${cy?.height()}, zoom ${cy?.zoom()}`);
        tc.assertEqual(what, true, shown(graphRoot()) && inView());
    };
    // Closed: it opens, lays itself out, and still ends on the region.
    try { await panelManager.destroyPanelByComponentType('regionGraphPanel'); } catch { /* it was closed */ }
    await tc.pollForCondition(() => !graphRoot(), 'the graph is closed', 5000, 50);
    button().click();
    await comes('a closed Region Graph opens on the region');
    // A new layout while the wish is held: the player marker goes back to its region, and the view still ends on the box.
    await settled();
    const at = getGameStateSingleton().getCurrentRegion();
    const marker = () => cyOf().getElementById('player');
    const seat = () => { const r = cyOf().getElementById(at).position(); const m = marker().position(); return [Math.round(m.x - r.x), Math.round(m.y - r.y)]; };
    const usual = seat();
    marker().unlock().position({ x: -9999, y: -9999 }).lock();
    graphRoot().dataset.viewedRegions = '';
    graphRoot().querySelector('#relayout').click();
    await comes('after a Re-layout the view is still on the region');
    same(tc, '… and the player marker is back at its region', usual, seat());
    // Moved away by hand, then hidden behind the panel: the button shows the tab and brings the region back.
    await settled();
    graphRoot().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    cyOf().zoom(cyOf().zoom() / 4);
    tc.assertEqual('(zoomed away)', false, inView());
    await panelManager.ensurePanel('actionNodesPanel');
    button().click();
    await comes('from another view it comes back to the region');
    // The player takes over: a later layout end does not pull the view back.
    graphRoot().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    graphRoot().dataset.viewedRegions = '';
    await panelManager.ensurePanel('actionNodesPanel');
    await panelManager.ensurePanel('regionGraphPanel');
    await settled();
    await new Promise((r) => setTimeout(r, 200));
    tc.assertEqual('after the player touched the graph the wish is over', '', graphRoot().dataset.viewedRegions);
});

const ROWS = [
    ['an-panel-tree-and-buttons', 'Action Nodes panel: the tree, the buttons, Expand All and "Completed before"',
        'Omsi Town, discovery off: each action indented under its opener; the button queues one act, also with a mana change between press and release, and does not move; "Perform all remaining"; Expand All / Collapse All; the tick box, stored; "Act" outside Loop mode.', treeAndButtons],
    ['an-panel-exits-and-region', 'Action Nodes panel: the exits, and the list follows the player to another region',
        'The Last Tide, discovery off: the region\'s exits last; a move queued by its button leaves the list, performed it changes it; an action opened from another region says "after …".', exitsAndRegion],
    ['an-panel-view-in-graph', 'Action Nodes panel: "View in Region Graph" shows the region\'s box',
        'Opens a closed Region Graph on the region (its own first layout does not undo it), shows a hidden one, and lets go once the player touches the graph.', viewInGraph],
];
for (const [id, name, description, testFunction] of ROWS) registerTest({ id, name, description, testFunction, category: 'ActionNodes', enabled: false });
