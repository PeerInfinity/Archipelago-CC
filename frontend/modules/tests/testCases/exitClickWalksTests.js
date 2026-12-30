/**
 * In-app: a click on an exit of a region the player is NOT in walks there by the exits first (⚖ the maintainer 2026-12-30: whatever
 * moves the player leaves a valid path). A maze world that isn't "both ways", Loop and Discovery mode off, both panels at "Go through it now".
 *
 *   exit-click-walks-regions — the Regions panel: an exit in an EARLIER block; the player and the maze are behind it.
 *   exit-click-walks-exits — the Exits panel: an exit of another region is walked to; from a region without a way to it nobody moves
 *     and the panel says so; the next click that works takes the line away.
 *
 * Every region and exit is read off the loaded world. Each row loads the world and sets the settings itself, and puts both back.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { PathFinder } from '../../shared/pathfinder.js';
import { createSnapshotInterface } from '../../shared/snapshotInterface.js';
import { defaultListClickActions } from '../../regionView/panelClickStrip.js';
import { noWayText } from '../../regions/goThroughExit.js';

const RULES = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const WAIT = 15000;

async function inWorld(tc, play) {
    const ctx = buildContext({ eventBus: tc.eventBus });
    const before = ctx.rulesSource();
    const loopOn = () => centralRegistry.getPublicFunction('loops', 'isLoopModeActive')?.() === true;
    const box = () => document.querySelector('#show-all-regions');
    const setShowAll = (on) => { if (box() && box().checked !== on) { box().checked = on; box().dispatchEvent(new Event('change')); } };
    let allShown = null;
    try {
        if (loopOn()) {
            tc.eventBus.publish('loops:setLoopMode', { action: 'disable', activatePanel: false }, 'tests');
            await tc.pollForCondition(() => !loopOn(), 'loop mode off', 5000, 50);
        }
        await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false);
        for (const id of ['regions', 'exits']) await ctx.setSetting(`moduleSettings.${id}.clickActions`, defaultListClickActions(id));
        await ctx.loadRulesPath(RULES);
        await tc.stateManager.pingWorker('after-rules-load', 5000);
        for (const panelId of ['mazeRoomPanel', 'regionsPanel', 'exitsPanel']) tc.eventBus.publish('ui:activatePanel', { panelId }, 'tests');
        const gs = getGameStateSingleton();
        const inMaze = (region) => gs.getCurrentRegion() === region && getPanelInstance()?.currentRegionId === region;
        const cards = () => [...document.querySelectorAll('.exit-card[data-exit]')].map((el) => ({ el, exit: JSON.parse(decodeURIComponent(el.dataset.exit)) }));
        const ready = await tc.pollForCondition(() => !!box() && cards().length > 0 && inMaze(gs.getCurrentRegion()), 'the player is in a maze, the panels are there', 20000, 50);
        if (!ready) throw new Error(`no start in a maze (${gs.getCurrentRegion()})`);
        allShown = box().checked;
        setShowAll(false);
        const staticData = tc.stateManager.getStaticData();
        const snapshot = tc.stateManager.getLatestStateSnapshot();
        const finder = new PathFinder(tc.stateManager);
        const open = finder.buildAccessibilityMap(staticData, snapshot, createSnapshotInterface(snapshot, staticData));
        const exitsOf = (region) => (staticData.regions.get(region)?.exits ?? []).filter((e) => open.get(region)?.some((c) => c.exitName === e.name && c.region === e.connected_region));
        const levelOf = (region) => region.split('__')[0]; // a part of a split level is its block's
        const moves = () => gs.getPath().filter((e) => e.type === 'regionMove');
        const wrong = () => moves().flatMap((e, i, all) => [
            ...(i > 0 && all[i - 1].destinationRegion !== e.sourceRegion ? [`a gap before ${e.sourceRegion}`] : []),
            ...(staticData.regions.get(e.sourceRegion)?.exits.some((x) => x.name === e.exitUsed && x.connected_region === e.destinationRegion) ? [] : [`${e.sourceRegion} > ${e.destinationRegion} is no exit`]),
            ...(i === all.length - 1 && gs.getCurrentRegion() !== e.destinationRegion ? [`the path ends in ${e.destinationRegion}, the player is in ${gs.getCurrentRegion()}`] : []),
        ]);
        /** After a click: the player and the maze behind `exit`, over at least `steps` more steps, on a valid path. */
        const walked = async (what, exit, from, steps) => {
            const arrived = await tc.pollForCondition(() => inMaze(exit.connected_region) && moves().at(-1)?.exitUsed === exit.name, `${what}: in ${exit.connected_region}`, WAIT, 25);
            tc.reportCondition(`${what}: the player and the maze are in ${gs.getCurrentRegion()}, ${moves().length - from} step(s) more`, !!arrived && moves().length - from >= steps);
            tc.assertEqual(`${what}: every step is an exit of the region before it, and the player is at the path's end`, '', wrong().join('; '));
        };
        await play({ gs, regions: [...staticData.regions.keys()].filter((r) => finder.isRegionReachable(r, snapshot) && !(staticData.startRegions?.default ?? staticData.startRegions ?? []).includes(r)), wayTo: (a, b) => a === b || !!finder.findPath(a, b), exitsOf, levelOf, moves, cards, walked, inMaze });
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

const inRegionsPanel = (tc) => inWorld(tc, async ({ gs, wayTo, exitsOf, levelOf, moves, walked }) => {
    const home = gs.getCurrentRegion();
    const out = exitsOf(home).filter((e) => levelOf(e.connected_region) !== levelOf(home));
    const first = out.find((e) => wayTo(e.connected_region, home));
    const exit = out.find((e) => first && levelOf(e.connected_region) !== levelOf(first.connected_region));
    tc.reportCondition(`${home} has a way out and back (${first?.name}) and another exit (${exit?.name})`, !!first && !!exit);
    if (!first || !exit) return;
    const blocks = () => [...document.querySelectorAll('.regions-panel-container .region-block')];
    const rowOf = (region, name) => tc.pollForValue(() => {
        const block = blocks().find((b) => b.dataset.region === levelOf(region) || b.dataset.region === region);
        if (block?.classList.contains('collapsed')) { block.querySelector('.region-header').click(); return null; }
        return [...(block?.querySelectorAll('.exit-wrapper') ?? [])].find((w) => w.textContent.includes(name) && w.style.cursor === 'pointer') ?? null;
    }, `the block of ${region} lists ${name}`, WAIT, 100);
    let n = moves().length;
    (await rowOf(home, first.name))?.click();
    await walked(`an exit of the region the player is in (${first.name})`, first, n, 1);
    n = moves().length;
    const row = await rowOf(home, exit.name);
    tc.reportCondition(`the player is in ${gs.getCurrentRegion()}; the earlier block of ${home} is there, not the last`, !!row && blocks().indexOf(row.closest('.region-block')) < blocks().length - 1);
    row?.click();
    await walked(`an exit in an earlier block (${exit.name})`, exit, n, 2);
});

const inExitsPanel = (tc) => inWorld(tc, async ({ gs, regions, wayTo, exitsOf, moves, cards, walked }) => {
    const home = gs.getCurrentRegion();
    const click = async (region, exit) => {
        const card = await tc.pollForValue(() => cards().find((c) => c.exit.name === exit.name && (c.exit.region ?? c.exit.parentRegion) === region)?.el ?? null, `the card of ${exit.name}`, WAIT, 50);
        card?.click();
        return !!card;
    };
    const line = () => { const el = document.querySelector('[data-panel-id="exits"] .click-actions-strip-refusal'); return el && el.style.display !== 'none' ? el.textContent : ''; };
    // An exit of another region, into a region from which some region with an open exit has no way.
    const lost = (at) => regions.find((r) => exitsOf(r).length > 0 && !wayTo(at, r));
    const [from, exit] = regions.filter((r) => r !== home && wayTo(home, r)).flatMap((r) => exitsOf(r).map((e) => [r, e]))
        .find(([, e]) => lost(e.connected_region) && exitsOf(e.connected_region).length > 0) ?? [];
    tc.reportCondition(`an exit of another region leads where no way goes on to some region (${exit?.name} of ${from})`, !!exit);
    if (!exit) return;
    let n = moves().length;
    await click(from, exit);
    await walked(`an exit of ${from}, the player in ${home} (${exit.name})`, exit, n, 2);
    tc.assertEqual('… and the panel has nothing to say', '', line());

    const here = gs.getCurrentRegion();
    const far = lost(here);
    const path = JSON.stringify(gs.getPath());
    await click(far, exitsOf(far)[0]);
    await tc.pollForCondition(() => line() !== '', 'the panel says why not', 5000, 25);
    tc.assertEqual(`an exit of ${far}, without a way: the panel says so`, noWayText(here, far), line());
    tc.assertEqual('… nobody moved, and the path is as it was', `${here} ${path}`, `${gs.getCurrentRegion()} ${JSON.stringify(gs.getPath())}`);

    n = moves().length;
    const own = exitsOf(here)[0];
    await click(here, own);
    await walked(`an exit of the region the player is in (${own.name})`, own, n, 1);
    tc.assertEqual('… and the line is gone', '', line());
});

for (const [id, name, testFunction, description] of [
    ['exit-click-walks-regions', 'Regions: an exit in an earlier block: the walk there, then through', inRegionsPanel,
        'A maze world, Loop mode off. From the next level a click on another exit in the first block walks back by the exits and goes through; every step of the path is an exit.'],
    ['exit-click-walks-exits', 'Exits: an exit of another region: the walk there, or the panel says there is no way', inExitsPanel,
        'A maze world, Loop mode off. A click on an exit of another region walks there and goes through. Without a way nobody moves and the panel says so, until a click works.'],
]) {
    registerTest({ id, name, description, testFunction, category: 'Exit clicks walk', enabled: false }); // the test-substrates mode runs them
}
