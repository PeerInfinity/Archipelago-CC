/**
 * In-app: the Regions panel shows a split level as one block (REGIONS-PANEL-LEVELS-1, ⚖ the maintainer 2026-12-23).
 *
 *   regions-whole-levels-click — a maze world: one block for the level, no exit between its parts; an exit of a part the player
 *     is NOT in is clicked, and the player and the maze are in the region behind it.
 *   regions-whole-levels-switches — "Whole regions" / "Subregions" and "Show Exits Inside a Region" by their own controls, there
 *     and back: the blocks and the inner exits as each says. In Loop mode both are grey and every level is one block; the player's own
 *     choice is back afterwards (⚖ the maintainer 2026-12-30, 3b634186).
 *   regions-whole-levels-graph-click — a click on a level in the Region Graph opens the level's block.
 *
 * The first loads seedling_playthrough_maze: the click walks to the other part by the exits, so the parts need an open exit and a way
 * back, and seedling_atlas_maze has no item that opens one. The others load seedling_atlas_maze (two split levels). Each reads every
 * name off the loaded rules, sets both switches, the discovery mode and "Show All Regions" itself, and puts back the settings and the world.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { substrateRegistry } from '../../shared/procgen/substrateRegistry.js';
import { getLastRawJsonData } from '../../stateManager/index.js';
import { multiMemberGroups, isRegionGroupNode } from '../../regionGraph/subRegionGroups.js';
import { defaultClickActions } from '../../regionView/clickActions.js';
import { INSIDE_HEADING } from '../../regions/regionBlockBuilder.js';
import { PathFinder } from '../../shared/pathfinder.js';

const RULES = './presets/seedling_atlas_maze/AP_1/AP_1_rules.json';
const OPEN_PARTS = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const PANEL = '.regions-panel-container';
const SETTING = (key) => `moduleSettings.regions.${key}`;

/** The world loaded with every item held, the Regions panel in front, both switches as they are by default; `play(rig)`; all put back. */
async function inSplitWorld(tc, play, rules = RULES) {
    const ctx = buildContext({ eventBus: tc.eventBus });
    const before = ctx.rulesSource();
    const box = () => document.querySelector('#show-all-regions');
    const setShowAll = (on) => { if (box() && box().checked !== on) { box().checked = on; box().dispatchEvent(new Event('change')); } };
    let allShown = null;
    try {
        await ctx.loadRulesPath(rules);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        const { regions, items } = tc.stateManager.getStaticData();
        const last = getLastRawJsonData();
        const groups = multiMemberGroups(regions.keys(), { rules: last?.rawJsonData, playerId: String(last?.selectedPlayerInfo?.playerId ?? '1'), registry: substrateRegistry });
        if (groups.size === 0) throw new Error('the world has no split level');
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
        await ctx.setSetting(SETTING('wholeRegions'), true);
        await ctx.setSetting(SETTING('showInnerExits'), false);
        for (const name of (items instanceof Map ? items.keys() : Object.keys(items))) await tc.stateManager.addItemToInventory(name, 2);
        await tc.stateManager.pingWorker('after-items', 5000);
        for (const panelId of ['mazeRoomPanel', 'regionsPanel']) tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
        const levelOf = (region) => [...groups.keys()].find((key) => groups.get(key).includes(region)) ?? region;
        const gs = getGameStateSingleton();
        const start = await tc.pollForCondition(() => !!box() && groups.has(levelOf(gs.getCurrentRegion())) && getPanelInstance()?.currentRegionId === gs.getCurrentRegion(),
            'the player is in a split level, the panels are there', 20000, 50);
        if (!start) throw new Error(`no start in a split level (${gs.getCurrentRegion()})`);
        allShown = box().checked;
        setShowAll(false);
        const blocks = () => [...document.querySelectorAll(`${PANEL} .region-block`)];
        const rig = {
            ctx, gs, regions, groups, levelOf, setShowAll, blocks,
            names: () => blocks().map((b) => b.dataset.region),
            block: (name) => blocks().filter((b) => b.dataset.region === name).at(-1),
            row: (name) => [...(rig.block(levelOf(gs.getCurrentRegion()))?.querySelectorAll('.exit-wrapper') ?? [])].find((w) => w.textContent.includes(name)),
            inner: (part) => regions.get(part).exits.filter((e) => levelOf(e.connected_region) === levelOf(part)),
            outer: (part) => regions.get(part).exits.filter((e) => levelOf(e.connected_region) !== levelOf(part)),
        };
        await play(rig);
    } catch (error) {
        tc.reportCondition(`error-free: ${error.message}`, false);
    } finally {
        if (allShown !== null) setShowAll(allShown);
        await ctx.restoreSettings();
        if (typeof before === 'string' && before.startsWith('./presets/')) {
            try { await ctx.loadRulesPath(before); } catch (e) { tc.log(`could not reload ${before}: ${e.message}`); }
        }
        ctx.dispose();
    }
    return tc.getOverallResult();
}

const clickOuterExit = (tc) => inSplitWorld(tc, async ({ gs, regions, groups, levelOf, names, row, inner, outer }) => {
    const home = gs.getCurrentRegion(); // the part with the outer exit
    const ways = new PathFinder(tc.stateManager);
    const step = inner(home).find((e) => ways.findPath(home, e.connected_region) && ways.findPath(e.connected_region, home));
    const exit = outer(home)[0];
    tc.reportCondition(`an open exit leads from ${home} to another part, and a way back (${step?.name})`, !!step);
    if (!step) return;
    const { moduleDispatcher } = await import('../../regions/index.js');
    moduleDispatcher.publish('user:regionMove', { sourceRegion: home, targetRegion: step.connected_region, exitName: step.name }, 'bottom');
    const part = step.connected_region;
    const moved = await tc.pollForCondition(() => gs.getCurrentRegion() === part && getPanelInstance().currentRegionId === part && !!row(exit.name), `the player is in ${part}, the block lists ${exit.name}`, 10000, 25);
    tc.reportCondition(`the player is in ${part}, and the level's block lists the exit ${exit.name} of ${home}`, !!moved);
    if (!moved) return;
    tc.assertEqual('the last block is the level, once', levelOf(home), names().at(-1));
    tc.reportCondition('no block is a part of a level', names().every((n) => !regions.has(n) || !groups.has(levelOf(n))));
    tc.reportCondition('no exit between its parts is listed', groups.get(levelOf(home)).every((p) => inner(p).every((e) => !row(e.name))));
    row(exit.name).click();
    const arrived = await tc.pollForCondition(() => gs.getCurrentRegion() === exit.connected_region && getPanelInstance().currentRegionId === exit.connected_region, `the click leads to ${exit.connected_region}`, 10000, 25);
    tc.reportCondition(`the click leads to ${exit.connected_region}: the player and the maze are there`, !!arrived);
}, OPEN_PARTS);

const switches = (tc) => inSplitWorld(tc, async ({ ctx, gs, regions, groups, setShowAll, names, block }) => {
    const [level, parts] = [...groups][0];
    const folded = regions.size - [...groups.values()].reduce((n, m) => n + m.length - 1, 0);
    const levels = () => document.querySelector(`${PANEL} #region-levels-select`);
    const innerBox = () => document.querySelector(`${PANEL} #show-inner-exits`);
    const inside = () => [...(block(level)?.querySelectorAll('h4') ?? [])].filter((h) => h.textContent === INSIDE_HEADING).length;
    const is = async (what, check) => tc.reportCondition(what, !!await tc.pollForCondition(check, what, 5000, 25));
    const choose = (value) => { levels().value = value; levels().dispatchEvent(new Event('change', { bubbles: true })); };
    setShowAll(true);
    await is(`"Whole regions": ${folded} blocks, ${level} among them, no inner exits`, () => names().length === folded && names().includes(level) && inside() === 0);
    innerBox().click();
    await is(`"Show Exits Inside a Region" on: ${level} lists them`, () => inside() === 1);
    const innerRow = [...block(level).querySelectorAll('.exit-wrapper')].at(-1); // the inner exits are the last list
    tc.assertEqual(`… and a click on one doesn't move the player: it is no button`, 'default', innerRow.style.cursor);
    tc.assertEqual('… and the setting is on', true, await ctx.getSetting(SETTING('showInnerExits')));
    choose('parts');
    await is(`"Subregions": ${regions.size} blocks, one per part`, () => names().length === regions.size && !names().includes(level) && parts.every((p) => names().includes(p)));
    tc.assertEqual('… and the setting is off', false, await ctx.getSetting(SETTING('wholeRegions')));
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        await is(`Loop mode is ${on ? 'on' : 'off'}`, () => gs.isLoopModeActive === on);
    };
    const why = () => document.querySelector(`${PANEL} #region-levels-why`);
    const controls = () => `${levels().value} ${levels().querySelector('option[value="parts"]').disabled} ${innerBox().checked} ${innerBox().disabled} ${why().style.display !== 'none'}`;
    const chosen = async () => `${await ctx.getSetting(SETTING('wholeRegions'))} ${await ctx.getSetting(SETTING('showInnerExits'))}`;
    try {
        await loopMode(true);
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
        await is(`Loop mode: ${level} is one block, none for a part, no inner exits`, () => names().includes(level) && !names().some((n) => parts.includes(n)) && inside() === 0);
        tc.assertEqual('… both controls are grey and say what is shown, with the reason', 'whole true false true true', controls());
        tc.assertEqual('… the player\'s own choice is kept', 'false true', await chosen());
    } finally {
        await loopMode(false);
    }
    await is(`Loop mode off: "Subregions" again, ${regions.size} blocks`, () => names().length === regions.size && parts.every((p) => names().includes(p)));
    tc.assertEqual('… and both controls are the player\'s again', 'parts false true false false', controls());
    choose('whole');
    await is('"Whole regions" again: the same blocks, the inner exits still listed', () => names().length === folded && inside() === 1);
    innerBox().click();
    await is('the inner exits off again', () => names().length === folded && inside() === 0);
});

const graphClick = (tc) => inSplitWorld(tc, async ({ ctx, gs, groups, levelOf, block, blocks }) => {
    const here = levelOf(gs.getCurrentRegion());
    const level = [...groups.keys()].find((key) => key !== here);
    await ctx.setSetting('moduleSettings.regionGraph.subRegionView', 'merged');
    const defaults = defaultClickActions();
    await ctx.setSetting('moduleSettings.regionGraph.clickActions', { ...defaults, region: { ...Object.fromEntries(Object.keys(defaults.region).map((k) => [k, false])), 'regions.open': true } });
    tc.eventBus.publish('ui:activatePanel', { panelId: 'regionGraphPanel' }, 'tests');
    const cy = () => document.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy ?? null;
    const node = await tc.pollForValue(() => cy()?.nodes().filter((n) => isRegionGroupNode(n, 'merged') && n.data('groupKey') === level)[0] ?? null, `the graph draws ${level} as one node`, 30000, 100);
    tc.reportCondition(`the graph draws ${level} as one node`, !!node);
    if (!node) return;
    node.emit('tap');
    const open = await tc.pollForCondition(() => block(level)?.classList.contains('expanded') && blocks().filter((b) => b.dataset.region === level).length === 1, `the block of ${level} is open`, 10000, 50);
    tc.reportCondition(`a click on it opens the block of ${level} in the Regions panel, and there is one`, !!open);
});

const ROWS = [
    ['regions-whole-levels-click', 'Regions: an exit of another part of the level is clicked', clickOuterExit,
        'one block for a split level, no exit between its parts; a click on the outer exit of a part the player is not in takes the player and the maze through it'],
    ['regions-whole-levels-switches', 'Regions: "Whole regions" / "Subregions" and the inner exits, there and back', switches,
        'the two switches by their own controls: the number of blocks, the "Inside this region:" list, the settings; in Loop mode both are grey, and the own choice comes back'],
    ['regions-whole-levels-graph-click', 'Regions: a level clicked in the Region Graph opens its block', graphClick,
        'the click on the Region Graph\'s merged node opens the level\'s one block'],
];
for (const [id, name, testFunction, description] of ROWS) {
    registerTest({ id, name, description, testFunction, category: 'Regions: whole levels', enabled: false }); // the test-substrates mode runs them
}
