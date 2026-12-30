/**
 * In-app: the Loops queue in the Regions panel, the Region Graph and the Region Map (⚖ the maintainer 2026-12-29, 3a7db6e3).
 *
 *   queue-grey-three-panels — a room is left by another exit: what no longer fits is grey in all three, and nothing is once it fits again.
 *   queue-emptied-regions — "Clear Queue" and ✕ on every entry leave the start alone in the Regions panel, and nothing in the two maps;
 *     a room the player opened is open again in the next queue, as in each loop of the Playback Bot.
 *   queue-trim-start — "Trim Path" in the block of the start cuts everything (⚖ the maintainer 2026-12-29, 8369d4f7): in Loop mode with
 *     the question, by its three answers, and with Loop mode off after a walk that has come back to the start. Then, Loop mode off,
 *     Restart in the Menu panel and a map click "from the start" do so too (⚖ the maintainer 2026-12-29, bee20100).
 *   queue-grey-regions-click — real clicks in blocks of the Regions panel, set to "Add it to the Loops queue": a location, an undiscovered
 *     one, an exit, a location in a grey block act at the block they are made in; in a room the queue has been through the app asks.
 *   queue-click-game-action, queue-click-game-exit — the same clicks in Action Nodes worlds, where a location is an action of the game and
 *     a place of several regions is one block, in Loops and here (⚖ the maintainer 2026-12-29, f82c633e, 50010bd6; 2026-12-30, 986eaa73).
 *   queue-grey-level — a level that the rules split: a click in its first block acts there, and its grey visit is a block of its own.
 *
 * `inLoopWorld` loads the world and puts everything back; the panel's click setting is set and put back here.
 */
import { registerTest } from '../testRegistry.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import { getPanelInstances } from '../../regionMap/index.js';
import { PANEL_ACTION_IDS, defaultClickActions } from '../../regionView/clickActions.js';
import { inLoopWorld } from './mazeRecordLeftByPanelTests.js';
import { ROOM } from './mazeLeaveEndsWalkTests.js';
import { EAST, FAR, WAY, WEST, rowsOf } from './mazeQueueSkipTests.js';
import { asked, watch } from './removedWayTests.js';

const CATEGORY = 'Loops queue in the panels';
const GREY = "doesn't fit";
const row = rowsOf(CATEGORY);

const blocks = () => [...document.querySelectorAll('.regions-panel-container .region-block')];
/** The Regions panel's blocks: `room (2)`, a grey one with its word behind it. */
const listed = () => blocks().map((b) => {
    const number = / \(\d+\)/.exec(b.querySelector('.region-header').textContent)?.[0] ?? '';
    const word = b.querySelector('.region-queue-state')?.textContent;
    return `${b.dataset.region}${number}${b.classList.contains('state-unfit') ? `: ${word}` : ''}`;
}).join(', ');
const listIs = async (tc, what, ...want) => {
    await tc.pollForCondition(() => listed() === want.join(', '), what, 5000, 25);
    tc.assertEqual(what, want.join(', '), listed());
};
const cy = () => document.querySelector('.region-graph-panel-container div[id^="cy-"]')?._cyreg?.cy ?? null;
const mapView = () => getPanelInstances()[0]?.view?.get();
/** Click what `find(block)` finds in the `n`th block of `region`, opened if need be. */
async function clickIn(tc, region, n, find) {
    const block = () => blocks().filter((b) => b.dataset.region === region)[n - 1];
    if (block()?.classList.contains('collapsed')) block().querySelector('.region-header').click();
    const found = await tc.pollForValue(() => block() && find(block()), `block ${n} of ${region} shows what is clicked`, 5000, 25);
    tc.reportCondition(`block ${n} of ${region} shows what is clicked`, !!found);
    found?.click();
}
const exitTo = (region) => (b) => [...b.querySelectorAll('.exit-wrapper')].find((el) => el.textContent.includes(`→ ${region}`));
const place = (name) => (b) => [...b.querySelectorAll('.location-wrapper')].find((el) => el.textContent.includes(name));
const plan = (gs) => gs.getPath().map((e) => (e.type === 'regionMove' ? `${e.sourceRegion}>${e.destinationRegion}` : `${e.locationName ?? e.actionName}@${e.sourceRegion}`)).join(' ');
const go = ([from, to]) => `${from}>${to}`;

/** The Regions panel's clicks go to the Loops queue while `play(ctx)` runs. */
async function clicksToTheQueue(tc, play) {
    const ctx = buildContext({ eventBus: tc.eventBus });
    try {
        await ctx.setSetting('moduleSettings.regions.wholeRegions', true);
        await ctx.setSetting('moduleSettings.regions.clickActions', { enabled: true, location: { 'path.check': 'now', [PANEL_ACTION_IDS.queueLocation]: 'append' },
            exit: { 'path.takeExit': 'now', [PANEL_ACTION_IDS.queueExit]: 'append' } });
        const line = () => document.querySelector('[data-panel-id="regions"] .click-actions-strip-summary')?.textContent ?? '';
        tc.reportCondition('the Regions panel says that its clicks go to the queue',
            !!await tc.pollForCondition(() => line().split('add to the Loops queue').length === 3, 'the Regions panel took the setting', 5000, 25));
        await play(ctx);
    } finally {
        await ctx.restoreSettings();
        ctx.dispose();
    }
}

row('queue-grey-three-panels', 'Regions, Region Graph and Region Map: what of the Loops queue does not fit is grey',
    'A generated maze world in Loop mode. The second room is left by another exit: the Regions panel lists the rooms that no longer fit as grey blocks, the Region Graph and the Region Map mark the one room that is only in them. With the old exit back nothing is grey.',
    async (tc, { L, queue, open }) => {
        for (const id of ['regionGraphPanel', 'regionMapPanel', 'regionsPanel']) await window.panelManager.ensurePanel(id);
        const graph = () => (cy() ? `${cy().nodes('.queue-grey').map((n) => n.id()).join(', ')} | ${cy().edges('.queue-grey').map((e) => [e.source().id(), e.target().id()].sort().join('-')).join(', ')}` : 'no graph');
        const map = () => [...(mapView()?.greyKeys ?? [])].join(', ');
        const mapsAre = async (what, rooms, lines) => {
            open('regionGraphPanel');
            await tc.pollForCondition(() => graph() === `${rooms} | ${lines}`, `the Region Graph: ${what}`, 20000, 50);
            tc.assertEqual(`the Region Graph: ${what}`, `${rooms} | ${lines}`, graph());
            open('regionMapPanel');
            await tc.pollForCondition(() => map() === rooms, `the Region Map: ${what}`, 10000, 50);
            tc.assertEqual(`the Region Map: ${what}`, rooms, map());
            open('regionsPanel');
        };
        queue([WAY.toEast, WAY.toFar, WAY.fromFar, WAY.fromEast], 'manual');
        await listIs(tc, 'all of it fits', ROOM, EAST, FAR, `${EAST} (2)`, `${ROOM} (2)`);
        L.setBlockExit(EAST, 1, WAY.fromEast[2]);
        const grey = L.queueBlocks().visits.length - 3; // the way: the first room, the second, the first again
        await tc.pollForCondition(() => blocks().filter((b) => b.classList.contains('state-unfit')).length === grey, 'the grey blocks', 5000, 25);
        tc.assertEqual('the Regions panel lists the blocks of the Loops panel, in its order', L.queueBlocks().visits.map((v) => v.name).join(', '), blocks().map((b) => b.dataset.region).join(', '));
        tc.assertEqual('… the ones that do not fit in grey, with the word', `${grey} ${GREY}`, `${blocks().slice(3).filter((b) => b.classList.contains('state-unfit')).length} ${[...new Set(blocks().slice(3).map((b) => b.querySelector('.region-queue-state')?.textContent))].join()}`);
        await mapsAre('one room and its line are grey', FAR, [EAST, FAR].sort().join('-'));
        L.setBlockExit(EAST, 1, WAY.toFar[2]);
        await listIs(tc, 'all of it fits again', ROOM, EAST, FAR, `${EAST} (2)`, `${ROOM} (2)`);
        await mapsAre('nothing is grey', '', '');
    });

row('queue-emptied-regions', 'Regions panel: an emptied Loops queue leaves the start region alone',
    'A generated maze world in Loop mode, a queue with rooms that do not fit, one room opened by hand. A click on "Clear Queue", and a click on ✕ for every entry: each leaves one block at once, the start region, open, and nothing of the queue in the Region Graph and the Region Map. When the queue is written again the opened room is open, also when it is emptied and written in one go, as the Playback Bot does for each loop.',
    async (tc, { gs, L, queue, open, remove }) => {
        for (const id of ['regionGraphPanel', 'regionMapPanel', 'regionsPanel']) await window.panelManager.ensurePanel(id);
        const opened = () => blocks().filter((b) => b.classList.contains('expanded')).map((b) => b.dataset.region).join(', ');
        const inMaps = () => `${cy()?.elements('.queue-grey, .in-path').length ?? 'no graph'}, ${mapView() ? mapView().path.length + mapView().greyKeys.length : 'no map'}`;
        const write = async (what) => {
            queue([WAY.toEast, WAY.toFar, WAY.fromFar, WAY.fromEast], 'manual');
            L.setBlockExit(EAST, 1, WAY.fromEast[2]);
            await tc.pollForCondition(() => blocks().length > 3, what, 5000, 25);
            tc.reportCondition(`${what}: ${listed()}`, blocks().some((b) => b.classList.contains('state-unfit')));
        };
        const startAlone = async (what) => {
            tc.assertEqual(`${what}: the queue is empty`, 0, gs.getPath().length);
            await listIs(tc, `${what}: the start region alone`, ROOM);
            tc.assertEqual(`${what}: it is open`, ROOM, opened());
            for (const id of ['regionGraphPanel', 'regionMapPanel']) open(id);
            await tc.pollForCondition(() => inMaps() === '0, 0', `${what}: nothing in the two maps`, 20000, 50);
            tc.assertEqual(`${what}: nothing of the queue in the Region Graph and the Region Map`, '0, 0', inMaps());
            open('regionsPanel');
        };
        await write('a queue with rooms that do not fit');
        blocks().find((b) => b.dataset.region === EAST).querySelector('.region-header').click();
        tc.assertEqual('the second room is opened by hand', `${EAST}, ${ROOM}`, opened());
        document.querySelector('#loop-ui-clear-queue').click();
        await startAlone('"Clear Queue"');
        await write('the queue again');
        tc.assertEqual('the room opened by hand is open again', `${EAST}, ${ROOM}`, opened());
        const plan = gs.getPath();
        L.clearQueue({ newLoop: false });
        gs.setPath(plan);
        await tc.pollForCondition(() => blocks().length > 3, 'emptied and written in one go', 5000, 25);
        tc.assertEqual('emptied and written in one go: it is still open', `${EAST}, ${ROOM}`, opened());
        for (let left = gs.getPath().length; left > 0; left -= 1) {
            await remove(left);
            await tc.pollForCondition(() => gs.getPath().length === left - 1, `✕ on entry ${left}`, 4000, 25);
        }
        await startAlone('✕ on every entry');
    });

row('queue-trim-start', 'Regions panel: "Trim Path" at the start cuts everything back to the start',
    'A generated maze world, rooms walked by key presses. In Loop mode, the player in the second room: "Trim Path" in the first room\'s block asks; Escape and Cancel change nothing, Yes empties the queue and starts one new loop. With Loop mode off, after a walk that has come back to the start and gone on: the block of the return cuts behind it, the first block cuts everything. The panel then shows the start alone, open. Restart in the Menu panel leaves the menu alone, and a click in the Region Graph set to "from the start" leaves the new way alone after the way has come back to the menu.',
    async (tc, { gs, p, L, queue, begin, leave, waits, at, loopMode, open }) => {
        for (const id of ['regionGraphPanel', 'menuPanel', 'regionsPanel']) await window.panelManager.ensurePanel(id);
        const trim = (n) => clickIn(tc, ROOM, n, (b) => b.querySelector('.trim-path-btn'));
        const startAlone = async (what, start = ROOM) => {
            await listIs(tc, `${what}: the start region alone`, start);
            tc.assertEqual(`${what}: nothing is left, the player is there, its block is open`, `0 ${start} true`,
                `${gs.getPath().length} ${gs.getCurrentRegion()} ${blocks()[0]?.classList.contains('expanded')}`);
        };
        queue([WAY.toEast, WAY.toFar], 'manual');
        await begin();
        await waits(ROOM);
        await leave(WAY.toEast);
        await waits(EAST);
        const seen = watch(tc, gs);
        try {
            await asked(tc, gs, L, '"Trim Path" at the start', () => trim(1));
            await at(ROOM, 'the player is back at the start');
            seen.isOne('"Trim Path" at the start');
        } finally { seen.off(); }
        await startAlone('Loop mode on');
        await loopMode(false);
        open('regionsPanel');
        const walk = async () => { for (const way of [WAY.toEast, WAY.fromEast, WAY.toWest]) await leave(way); };
        await walk();
        await listIs(tc, 'Loop mode off: the walk', ROOM, EAST, `${ROOM} (2)`, WEST);
        await trim(2);
        await listIs(tc, 'the block of the return cuts behind it', ROOM, EAST, `${ROOM} (2)`);
        tc.reportCondition('and the player is there', !!await at(ROOM, 'the player is at the return'));
        await leave(WAY.toWest);
        await listIs(tc, 'the walk again', ROOM, EAST, `${ROOM} (2)`, WEST);
        await trim(1);
        await at(ROOM, 'the player is at the start');
        await startAlone('Loop mode off');

        const [MENU] = gs.startRegions;
        await walk();
        open('menuPanel');
        (await tc.pollForValue(() => document.querySelector('#menu-panel-restart'), 'the Menu panel has its Restart', 5000, 25))?.click();
        open('regionsPanel');
        await startAlone('Restart', MENU);
        // No exit of this world leads back to the menu, so the moves to it and from it are sent as a game sends them.
        const send = (from, to) => p().apis.dispatcher.publish('user:regionMove', { sourceRegion: from, targetRegion: to }, { initialTarget: 'bottom' });
        const ctx = buildContext({ eventBus: tc.eventBus });
        try {
            const all = defaultClickActions();
            await ctx.setSetting('moduleSettings.regionGraph.clickActions', { ...all, enabled: true, region: { ...all.region, 'path.route': { from: 'start' } } });
            for (const target of [ROOM, MENU]) {
                if (gs.getCurrentRegion() !== MENU) send(gs.getCurrentRegion(), MENU);
                send(MENU, ROOM);
                send(ROOM, MENU);
                tc.reportCondition('the way has come back to the menu', gs.getPath().filter((e) => e.destinationRegion === MENU).length > 0 && gs.getCurrentRegion() === MENU);
                open('regionGraphPanel');
                const node = await tc.pollForValue(() => cy()?.getElementById(target)[0], `the Region Graph has ${target}`, 20000, 50);
                tc.reportCondition(`the Region Graph has ${target}`, !!node);
                node?.emit('tap');
                open('regionsPanel');
                if (target === MENU) await startAlone('a click on the menu in the Region Graph', MENU);
                else await listIs(tc, `a click on ${target} in the Region Graph: the new way alone`, MENU, ROOM);
            }
        } finally {
            await ctx.restoreSettings();
            ctx.dispose();
        }
    });

row('queue-grey-regions-click', 'Regions panel: a click for the Loops queue acts at the block it is made in',
    'A generated maze world in Loop mode, the Regions panel set to "Add it to the Loops queue". Clicks in earlier rooms and in a grey one: a location, an undiscovered location, an exit. Then the queue runs, and an exit clicked in a room it has been through asks first and starts a new loop.',
    async (tc, { gs, L, queue, begin, leave, waits, rowsAre }) => clicksToTheQueue(tc, async () => {
        const [known, unknown] = tc.stateManager.getStaticData().regions.get(EAST).locations.map((l) => l.name);
        const [far] = tc.stateManager.getStaticData().regions.get(FAR).locations.map((l) => l.name);
        for (const name of [known, far]) discoveryStateSingleton.discoverLocation(name);
        queue([WAY.toEast, WAY.toFar, WAY.fromFar, WAY.fromEast], 'manual');
        await listIs(tc, 'one block per visit', ROOM, EAST, FAR, `${EAST} (2)`, `${ROOM} (2)`);
        const [toEast, toFar, fromFar, fromEast, toWest] = ['toEast', 'toFar', 'fromFar', 'fromEast', 'toWest'].map((w) => go(WAY[w]));
        await clickIn(tc, EAST, 1, place(known));
        tc.assertEqual('a location: checked in that room, before its way out', [toEast, `${known}@${EAST}`, toFar, fromFar, fromEast].join(' '), plan(gs));
        const isOpen = (region) => blocks().find((b) => b.dataset.region === region)?.classList.contains('expanded');
        tc.assertEqual('the room clicked in is still open, the first room still closed', 'true false', `${isOpen(EAST)} ${isOpen(ROOM)}`);
        await clickIn(tc, EAST, 1, place(unknown));
        tc.assertEqual('an undiscovered one: an Explore there', [toEast, `${known}@${EAST}`, `explore@${EAST}`, toFar, fromFar, fromEast].join(' '), plan(gs));
        await clickIn(tc, EAST, 1, exitTo(ROOM));
        const second = [`${known}@${EAST}`, `explore@${EAST}`, fromEast];
        tc.assertEqual('an exit: that room is left by it, the rest stays', [toEast, ...second, fromFar, fromEast].join(' '), plan(gs));
        tc.reportCondition('that room is still open after its exit has changed', isOpen(EAST));
        await rowsAre(`expected, expected, expected, expected, ${GREY}, ${GREY}`);
        await clickIn(tc, FAR, 1, place(far));
        tc.assertEqual('a location in a grey block goes into that block', [toEast, ...second, `${far}@${FAR}`, fromFar, fromEast].join(' '), plan(gs));
        await rowsAre(`expected, expected, expected, expected, ${GREY}, ${GREY}, ${GREY}`);
        await begin();
        await waits(ROOM);
        await leave(WAY.toEast);
        await waits(EAST);
        const loops = gs.loopResetCount;
        await asked(tc, gs, L, 'an exit in a room the queue has been through', () => clickIn(tc, ROOM, 1, exitTo(WEST)), 'This changes a move that brought you here');
        await waits(ROOM);
        tc.assertEqual('its way out is changed, the rest stays, after one new loop', `${[toWest, ...second, `${far}@${FAR}`, fromFar, fromEast].join(' ')}, 1`, `${plan(gs)}, ${gs.loopResetCount - loops}`);
    }));

/** A maze world whose split levels are one maze each, so one block in Loops too; every way open, with loop costs. */
async function splitWorld() {
    const rules = await (await fetch('./presets/seedling_playthrough_maze/AP_1/AP_1_rules.json')).json();
    for (const room of Object.values(rules.preset_sidecars['1'])) if (room.playable_payload) room.playable_payload.manaEnabled = true;
    for (const region of Object.values(rules.regions['1'])) for (const e of [...region.exits, ...region.locations]) e.access_rule = { rule: 'True_' };
    const regions = Object.fromEntries(Object.keys(rules.regions['1']).map((name) => [name, { moveCost: 1, xpEffect: 'cost' }]));
    rules.loop_costs = { 1: { version: '1.0', generatedFrom: 'queue-grey-level', regions, locations: {}, defaultRegionCost: 1, defaultLocationCost: 1 } };
    return rules;
}

registerTest({
    id: 'queue-grey-level', category: CATEGORY, enabled: false,
    name: 'Regions panel: a click in a split level acts at the level\'s block, and its grey visit is a block of its own',
    description: 'A maze world whose first level is split into several regions, in Loop mode. The queue leaves the level, comes back and leaves again. Another exit clicked in the level\'s first block changes where that visit leaves to; the second visit is grey, as in the Loops panel.',
    testFunction: (tc) => inLoopWorld(tc, 'queue-grey-level', async ({ gs, loops }) => clicksToTheQueue(tc, async () => {
        const L = loops();
        const { regions } = tc.stateManager.getStaticData();
        const keyOf = (region) => L.levels().keyOf(region);
        const isSplit = (region) => L.levels().groups.has(keyOf(region));
        L.clearQueue({ newLoop: false });
        // The world begins in the level, or in its menu, whose way leads into it.
        const begin = gs.getCurrentRegion(), wayIn = isSplit(begin) ? null : regions.get(begin).exits.find((e) => isSplit(e.connected_region));
        const home = wayIn?.connected_region ?? begin, level = keyOf(home);
        tc.reportCondition(`the queue begins in ${begin} and is in a split level then`, isSplit(home));
        if (!isSplit(home)) return;
        const first = wayIn ? [begin] : [], into = wayIn ? [`${begin}>${home}`] : [];
        const backTo = (e) => regions.get(e.connected_region).exits.find((x) => x.connected_region === home);
        const out = regions.get(home).exits.filter((e) => keyOf(e.connected_region) !== level);
        const near = out.find(backTo), other = out.find((e) => keyOf(e.connected_region) !== keyOf(near.connected_region)), back = backTo(near);
        const [NEAR, OTHER] = [near, other].map((e) => e.connected_region);
        for (const [from, e] of [...(wayIn ? [[begin, wayIn]] : []), [home, near], [near.connected_region, back], [home, other]]) gs.updatePath(e.connected_region, e.name, from);
        // The Regions panel shows any split level under its own name; Loops only one that is one maze. A level with one part keeps its region's name.
        const partsOf = (block) => [...regions.keys()].filter((region) => region.startsWith(`${block.replace(/__.*/, '')}__`));
        const named = (block) => (partsOf(block).length > 1 ? block.replace(/__\w+/, '') : block);
        await listIs(tc, 'the level has two blocks', ...first, level, named(NEAR), `${level} (2)`, named(OTHER));
        await clickIn(tc, level, 1, exitTo(OTHER));
        tc.assertEqual('its first visit leaves by the clicked exit, the rest stays', [...into, `${home}>${OTHER}`, `${NEAR}>${home}`, `${home}>${OTHER}`].join(' '), plan(gs));
        const way = first.length + 2;
        const visits = L.queueBlocks().visits.map((v) => `${v.name}${v.instance > 1 ? ` (${v.instance})` : ''}`);
        await listIs(tc, 'the blocks of the Loops panel, the second visit and what follows it grey', ...visits.map((name, i) => (i < way ? named(name) : `${named(name)}: ${GREY}`)));
        tc.reportCondition('the second visit of the level is among the grey ones', visits.indexOf(`${level} (2)`) >= way);
    }), { world: splitWorld }),
});

/** Clicks in an Action Nodes world: `queue(...rooms)` a way from the menu, `words()` what the queue does, `*` behind what is grey. */
const inGameWorld = (tc, id, file, play) => inLoopWorld(tc, id, async ({ gs, loops, open }) => clicksToTheQueue(tc, async () => {
    const L = loops();
    const exitOf = (from, to) => tc.stateManager.getStaticData().regions.get(from).exits.find((e) => e.connected_region === to);
    for (const [, data] of tc.stateManager.getStaticData().regions) for (const l of data.locations ?? []) discoveryStateSingleton.discoverLocation(l.name);
    open('regionsPanel');
    const words = () => {
        const grey = L.unfitEntries();
        return gs.getPath().map((e, i) => `${e.type === 'regionMove' ? `>${e.destinationRegion}` : e.params?.exit ?? `do ${e.params?.nodeId}`}${grey.has(i) ? '*' : ''}`).join(' ');
    };
    await play({
        gs, L, words,
        queue: async (...rooms) => {
            L.stopProcessing();
            L.clearQueue({ newLoop: false });
            let from = 'Menu';
            for (const to of rooms) { gs.updatePath(to, exitOf(from, to).name, from); from = to; }
            await tc.pollForCondition(() => blocks().at(-1)?.dataset.region === L.blockNameOf(from), 'the Regions panel shows the queue', 5000, 25);
        },
        /** Click, and the queue is `want` then, with no window. */
        click: async (what, region, n, find, want) => {
            await clickIn(tc, region, n, find);
            await tc.pollForCondition(() => words() === want, what, 3000, 25);
            tc.assertEqual(what, `${want} | 0 windows`, `${words()} | ${document.querySelectorAll('[data-testid="an-route-dialog"], [role="alertdialog"]').length} windows`);
        },
        /** Play until the entry `index` is on, and stay there. */
        playTo: async (index) => {
            L.startProcessing();
            const there = await tc.pollForCondition(() => L.currentActionIndex >= index, `the queue has come to its entry ${index + 1}`, 15000, 5);
            L.setPaused(true);
            tc.reportCondition(`the queue has come to its entry ${index + 1}`, !!there);
        },
        playedAll: async (what, upTo) => {
            L.setPaused(false);
            const done = () => L.getActionQueue().slice(0, upTo).filter((a) => a.completed).length;
            await tc.pollForCondition(() => done() === upTo, what, 15000, 25);
            tc.assertEqual(what, upTo, done());
        },
    });
}), { world: async () => (await fetch(file)).json() });
/** The exit to `region`, by its place in the block: a room that is not discovered has no name there. */
const wayTo = (region) => (b) => [...b.querySelectorAll('.exit-wrapper')].find((el) => el.textContent.includes(`-> ${region}`));

const TOY = './modules/actionNodes/fixtures/regions-toy.rules.json';
const [TOWN, QUAY, LETTER, NOTICE] = ['the town', 'the quay', 'Post the Letter', 'Read the Notice on the Quay'];

registerTest({
    id: 'queue-click-game-action', category: CATEGORY, enabled: false,
    name: 'Regions panel: a location whose game earns it by an action adds that action in the block clicked in',
    description: 'An Action Nodes world of three regions in Loop mode, the Regions panel set to "Add it to the Loops queue". A location clicked in an earlier block adds the action there, before the paid way out, with no route window; a second time the panel says that it is done; in a grey block it stays grey; in a block the queue has been through the app asks first.',
    testFunction: (tc) => inGameWorld(tc, 'queue-click-game-action', TOY, async ({ gs, L, words, queue, click, playTo, playedAll }) => {
        await queue('square', 'letter', 'boathouse');
        await click('the action is in the clicked block, before the way out', TOWN, 1, place(LETTER), '>square do letter go_town_yard >boathouse');
        await click('a second click adds nothing', TOWN, 1, place(LETTER), '>square do letter go_town_yard >boathouse');
        tc.reportCondition('the panel says that it is done this loop', /is done this loop \(1\/1\)/.test(document.querySelector('[data-panel-id="regions"]')?.textContent ?? ''));
        await queue('square', 'letter', 'boathouse', 'notice');
        gs.removePathEntry(gs.getPath().findIndex((e) => e.params?.exit));
        await tc.pollForCondition(() => blocks().at(-1)?.classList.contains('state-unfit'), 'the last block is grey', 5000, 25);
        await click('in a grey block it goes into that block and is grey', QUAY, 1, place(NOTICE), '>square >boathouse* go_yard_quay* >notice* do notice*');
        await queue('square', 'letter', 'boathouse', 'notice');
        await playTo(2); // the town is behind the queue: its paid way out is done
        await asked(tc, gs, L, 'a location in a block the queue has been through', () => clickIn(tc, TOWN, 1, place(LETTER)), 'The queue has already been through this block');
        const want = '>square do letter go_town_yard >boathouse go_yard_quay >notice';
        await tc.pollForCondition(() => words() === want, 'the action is there', 5000, 25);
        tc.assertEqual('after Yes the action is in that block', want, words());
        await playedAll('the new loop plays it', 2);
    }),
});

registerTest({
    id: 'queue-click-game-exit', category: CATEGORY, enabled: false,
    name: 'Regions panel: a place of several regions is one block, and an exit clicked there changes where it is left',
    description: 'Two Action Nodes worlds in Loop mode. A world that is one place is one block, though the player walks through several of its regions: locations of two of them are added there in the order clicked, and it lists no exit inside the place. In a world of three places an exit clicked in an earlier one changes where that place is left; when the move was made already the app asks first.',
    testFunction: async (tc) => {
        await inGameWorld(tc, 'queue-click-game-exit-one-place', './presets/action_nodes_same_monday/AP_1/AP_1_rules.json', async ({ L, words, queue, click, playedAll }) => {
            const PLACE = L.blockNameOf('monday');
            await queue('monday', 'office', 'monday', 'inn');
            tc.assertEqual('the place is one block, and the queue has the move into it alone', '1 >monday', `${blocks().filter((b) => L.blockNameOf(b.dataset.region) === PLACE).length} ${words()}`);
            await click('a location of one of its regions', PLACE, 1, place('Ask at the Ship inn'), '>monday do inn');
            await click('a location of another one, behind it', PLACE, 1, place('Look over the harbour office'), '>monday do inn do office');
            const block = blocks().find((b) => b.dataset.region === PLACE);
            tc.assertEqual('no exit inside the place is listed', 0, ['office', 'inn', 'monday'].filter((to) => wayTo(to)(block)).length);
            L.startProcessing();
            await playedAll('the queue plays both, with no move between', 3);
        });
        return inGameWorld(tc, 'queue-click-game-exit', TOY, async ({ gs, L, words, queue, click, playTo, playedAll }) => {
            await queue('square', 'letter', 'boathouse');
            await click('the clicked exit changes where the place is left', TOWN, 1, wayTo('ferry'), '>square go_town_quay >ferry');
            await queue('square', 'ferry', 'square');
            await playTo(3);
            await asked(tc, gs, L, 'an exit whose move was made', () => clickIn(tc, TOWN, 1, wayTo('notice')), 'This changes a move that brought you here');
            const want = '>square go_town_quay >notice go_quay_town >square';
            await tc.pollForCondition(() => words() === want, 'the move is changed', 5000, 25);
            tc.assertEqual('after Yes the move is changed, the rest stays', want, words());
            await playedAll('the new loop plays all of it', 5);
        });
    },
});
