/**
 * In-app rows for Loop mode in the Maze panel's NES view (slice S24 of the nes-maze-rom arc; ⚖ the maintainer 2026-12-22 68f00246,
 * 2026-12-23 105c8f91, 2026-12-24 07fa3add).
 *
 *   nes-maze-loop-mode-mana — a small world made in memory whose steps cost mana (`mazeRoom/crossGateWorld.testkit.js`), in both views:
 *     key presses in a Manual block, over a line and onto a check; then two steps with mana for one and a half: a new loop, and the
 *     player is at the start; then a Bot block walks out of the level. What was paid, and in which room, is the same.
 *   nes-maze-loop-mode-seedling — the committed Seedling playthrough maze (mana in Loop mode only): two Bot blocks play the ROM through
 *     the first two levels, and key presses in the third: each step costs the level's price shared over the room's `longestShortestPath`.
 *   nes-maze-loop-mode-buttons-keep-focus — Save state, Pause and Reset are pressed with the focus on them; every key goes to the
 *     element that has the focus. A paid step, a step onto a check and a Bot block's walk through a level leave the focus where it is, so the keys go on;
 *     the next room gives it to the panel, as in the JS view.
 *   maze-playback-waits-for-its-key — a room of a committed maze world whose way out goes over a key to the door it opens. It is
 *     recorded by key presses, and played on Instant by a player without the key, in both views: the recording waits for the key and
 *     goes out (⚖ the maintainer 2026-12-25, 589ab95d).
 *   maze-fog-every-step — the same small world with the fog on, in both views, by key presses and in a Bot block: the step out of
 *     the level uncovers the cells beside the exit, in the part it is made in; that part gets nothing from the other one, and the next
 *     room only shows the cells around the place where the player arrives (⚖ the maintainer 2026-12-25, c5da3003).
 *
 * Each row loads its own world, sets the view, the discovery mode, the queue and the mana itself, and puts back what it changed.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { clearForRegion, getSavedQueues } from '../../loops/savedQueueStore.js';
import discoveryStateSingleton from '../../discovery/singleton.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { crossGatePayload, crossGateRules, ITEM_LOCATION } from '../../mazeRoom/crossGateWorld.testkit.js';
import { INPUT_N, INPUT_S, INPUT_E, INPUT_W, getExitAt, step } from '../../mazeRoom/mazeRoomEngine.js';
import { buildContext } from '../../tutorials/tutorialContext.js';
import { checkedSet, loadFresh, nesViewFor, padReleased, placeIn, romLoadsRoom, SEEDLING_WORLD, snapshotOf, walkKeys, withDefaultFolds, withView } from './nesMazePanelTests.js';

const [RIGHT, LEFT, DOWN] = ['ArrowRight', 'ArrowLeft', 'ArrowDown'];
const KEYS = { [INPUT_N]: 'ArrowUp', [INPUT_S]: DOWN, [INPUT_E]: RIGHT, [INPUT_W]: LEFT };
const round = (n) => Math.round(n * 1000) / 1000;
const POOL = 5000; // no walk here runs out of it

/** The world of the crossing gate with a price on every step. It brings its costs: they turn Loop mode on, which else waits for a sphere log. */
export function manaWorld() {
    const rules = crossGateRules();
    const regions = { Menu: { moveCost: 10 }, [crossGatePayload().shared_world.key]: { moveCost: 30 }, Out: { moveCost: 20 } }; // A and B are one level, with one price
    rules.loop_costs = { 1: { version: '1.0', generatedFrom: 'nes-maze-loop-mode', regions, locations: { [ITEM_LOCATION]: 11 }, defaultRegionCost: 10, defaultLocationCost: 11 } };
    for (const { playable_payload: w } of Object.values(rules.preset_sidecars['1'])) if (w) Object.assign(w, { manaEnabled: true, longestShortestPath: 10 });
    return rules;
}

/** Loop mode for one row: `body(L)` between a world loaded in `view` with Loop mode on, and everything put back. */
export async function inLoopMode(tc, view, world, source, body) {
    const gs = getGameStateSingleton(), ctx = buildContext({ eventBus: tc.eventBus });
    const loops = () => centralRegistry.getPublicFunction('loops', 'getLoopState')?.();
    const costs = () => centralRegistry.getPublicFunction('loops', 'getCostDataManager')?.();
    const loopMode = async (on) => {
        if (gs.isLoopModeActive !== on) tc.eventBus.publish('loops:setLoopMode', { action: on ? 'enable' : 'disable', activatePanel: false }, 'tests');
        const ok = await tc.pollForCondition(() => gs.isLoopModeActive === on && (!getPanelInstance() || getPanelInstance()._isLoopModeActive === on),
            `Loop mode ${on ? 'on' : 'off'}`, 30000, 25);
        tc.reportCondition(`${view}: Loop mode ${on ? 'on' : 'off'}`, !!ok);
        return !!ok;
    };
    const { deductMana, addRegionXP } = gs, saved = { noReset: gs.noManaDepletionReset };
    let pays = [], spent = null, onPay = null;
    gs.deductMana = function (amount, ...rest) { spent = amount; return deductMana.call(this, amount, ...rest); };
    gs.addRegionXP = function (room, ...rest) { // told right after the mana, with the room that is paid for
        if (spent !== null) pays.push({ amount: spent, room, want: costs().getRegionCost(room) / getPanelInstance().world.longestShortestPath });
        spent = null;
        onPay?.();
        return addRegionXP.call(this, room, ...rest);
    };
    try {
        await withView(tc, view, async () => {
            if (!await loopMode(false)) return;
            // Loops ends its rules cycle late: its last step, `resetForNewRules`, says so. Until then its auto-exit can still turn Loop mode off.
            let settled = false;
            const onReset = (d) => { if (d?.paused === true) settled = true; };
            tc.eventBus.subscribe('loopState:loopReset', onReset, 'tests');
            let rules;
            try {
                rules = await loadFresh(tc, world, source);
                const done = await tc.pollForCondition(() => settled && costs()?.isLoaded?.() === !!rules.loop_costs, 'Loops is through with the new rules', 15000, 25);
                tc.reportCondition(`${view}: Loops is through with the new rules`, !!done);
                if (!done) return;
            } finally {
                tc.eventBus.unsubscribe('loopState:loopReset', onReset, 'tests');
            }
            if (view === 'nes' && !await nesViewFor(tc, rules.game_name)) { tc.reportCondition('nes: the view is up', false); return; }
            const up = await tc.pollForCondition(() => !!getPanelInstance()?._nesView === (view === 'nes') && placeIn(getPanelInstance()) !== null, `${view}: the view takes input`, 20000, 50);
            tc.reportCondition(`${view}: the view is up and takes input`, !!up);
            if (!up || !await loopMode(true)) return;
            await ctx.setSetting('moduleSettings.discovery.enableDiscoveryMode', false); // Loop mode turns it on
            for (const [region, data] of tc.stateManager.getStaticData().regions) {
                discoveryStateSingleton.discoverRegion(region);
                for (const exit of data.exits ?? []) discoveryStateSingleton.discoverExit(region, exit.name);
            }
            const home = centralRegistry.getPublicFunction('procgenPlayer', 'getResolvedStartRegion')?.();
            const exitTo = (from, to) => tc.stateManager.getStaticData().regions.get(from)?.exits?.find((e) => (e.connected_region ?? e.connectedRegion) === to)?.name;
            const inRoom = async (room, ms = 20000) => {
                const there = await tc.pollForCondition(() => gs.getCurrentRegion() === room && getPanelInstance()?.currentRegionId === room && placeIn(getPanelInstance()) !== null
                    && (view === 'js' || getPanelInstance()._nesView?.session?.region() === room), `${view}: the player is in ${room}`, ms, 20);
                tc.reportCondition(`${view}: the player is in ${room} (${gs.getCurrentRegion()} ${placeIn(getPanelInstance())})`, !!there);
                return !!there;
            };
            await body({
                gs, home, inRoom, loops, costs,
                /** `f` is called at each payment from now on. */
                eachPay: (f) => { onPay = f; },
                taken: () => { const all = pays; pays = []; return all; },
                /** The queue `rooms`, one after the other from the start, each block in its mode; it runs when this returns. */
                start: async (rooms, modes, mana = POOL, instant = false) => {
                    const L = loops();
                    L.stopProcessing?.();
                    L.clearQueue();
                    if (!await inRoom(home)) return false;
                    for (let i = 1; i < rooms.length; i++) gs.updatePath(rooms[i], exitTo(rooms[i - 1], rooms[i]), rooms[i - 1]);
                    for (const [room, mode] of modes) {
                        L.setBlockMode(L.blockNameOf(room), 1, mode);
                        L.setBlockInstant(L.blockNameOf(room), 1, instant);
                    }
                    gs.regionXP.clear();
                    gs.maxMana = gs.currentMana = mana;
                    pays = [];
                    const loaded = romLoadsRoom(tc, getPanelInstance(), `${view}: the queue's own move into ${home}`);
                    L.startProcessing();
                    return ['bot', 'playback'].includes(modes[0][1]) || loaded(); // these two may be out of the room by now
                },
                parked: async (room) => {
                    const waits = await tc.pollForCondition(() => loops().livePlayRegion() === room && placeIn(getPanelInstance()) !== null, `${view}: the Manual block waits in ${room}`, 40000, 25);
                    tc.reportCondition(`${view}: the Manual block waits for the player in ${room}`, !!waits);
                    return !!waits;
                },
            });
        });
    } catch (error) {
        tc.reportCondition(`${view}: error-free: ${error.message}`, false);
    } finally {
        delete gs.deductMana; // the class's own are back
        delete gs.addRegionXP;
        loops()?.clearQueue();
        getPanelInstance()?._visualizer?.stop();
        gs.noManaDepletionReset = saved.noReset;
        await loopMode(false);
        await ctx.restoreSettings();
        ctx.dispose();
    }
}
export const listed = (pays) => pays.map(({ room, amount }) => `${room} ${round(amount)}`).join(', ');
const wrongPrice = (pays) => pays.filter(({ amount, want }) => !(amount > 0) || Math.abs(amount - want) > 0.001).map(({ room, amount, want }) => `${room}: ${round(amount)} for ${round(want)}`).join(', ');

async function manaInBothViews(tc) {
    const said = {};
    for (const view of ['js', 'nes']) {
        await inLoopMode(tc, view, manaWorld(), `nes-maze-loop-mode-mana-${view}`, async (W) => {
            const { gs } = W;
            gs.noManaDepletionReset = false;
            if (!await W.start(['A', 'B', 'Out'], [['A', 'manual']]) || !await W.parked('A')) return;
            if (!await walkKeys(tc, view, 'by hand: over the line onto the check, and a step on',
                [[DOWN, '1,2'], [DOWN, '1,3'], [RIGHT, '2,3'], [RIGHT, '3,3'], [RIGHT, '4,3'], [RIGHT, '5,3'], [RIGHT, '6,3']])) return;
            await tc.pollForCondition(() => checkedSet(snapshotOf(tc)).has(ITEM_LOCATION), `${view}: the check is given`, 5000, 20);
            const hand = W.taken();
            tc.assertEqual(`${view}: by hand, each step is paid once, the crossing in the room it arrives in at the check's price`, 'A 3, A 3, A 3, A 3, A 3, B 11, B 3', listed(hand));

            if (!await W.start(['A', 'B', 'Out'], [['A', 'manual']]) || !await W.parked('A')) return;
            gs.currentMana = 1.5 * W.costs().getRegionCost('A') / getPanelInstance().world.longestShortestPath;
            const loop = gs.loopResetCount;
            if (!await walkKeys(tc, view, 'the first of two steps with mana for one and a half', [[RIGHT, '2,1']])) return;
            const { rootElement } = getPanelInstance();
            rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: RIGHT, bubbles: true }));
            const over = await tc.pollForCondition(() => gs.loopResetCount > loop, `${view}: the second step begins a new loop`, 10000, 10);
            rootElement.dispatchEvent(new KeyboardEvent('keyup', { key: RIGHT, bubbles: true }));
            await padReleased(tc, getPanelInstance());
            const back = await tc.pollForCondition(() => gs.getCurrentRegion() === 'A' && placeIn(getPanelInstance()) === '1,1', `${view}: the player is at the start`, 10000, 20);
            tc.reportCondition(`${view}: the last mana begins one new loop, and the player is at the start (${gs.loopResetCount - loop}; ${placeIn(getPanelInstance())})`,
                !!over && !!back && gs.loopResetCount === loop + 1);
            const last = W.taken();

            if (!await W.start(['A', 'B', 'Out'], [['A', 'bot']]) || !await W.inRoom('Out', 40000)) return;
            const bot = W.taken();
            tc.reportCondition(`${view}: the Bot block paid its way (${listed(bot)})`, bot.length > 2);
            tc.assertEqual(`${view}: each step at its room's price`, '', wrongPrice([...last, ...bot]));
            said[view] = [hand, last, bot].map(listed).join(' | ');
        });
    }
    tc.reportCondition(`the same mana in the same rooms (js ${said.js}; nes ${said.nes})`, !!said.js && said.js === said.nes);
    return tc.getOverallResult();
}

/** Out of the level the game starts in, one step from its exit, then NEXT, HAND, LAST. Every exit is open without an item. */
const [NEXT, HAND, LAST] = ['level_2', 'level_3__r0c4', 'level_4'];
async function seedlingMana(tc) {
    await inLoopMode(tc, 'nes', SEEDLING_WORLD, SEEDLING_WORLD, async (W) => {
        if (!await W.start([W.home, NEXT, HAND, LAST], [[W.home, 'bot'], [NEXT, 'bot'], [HAND, 'manual']])) return;
        if (!await W.inRoom(HAND, 60000)) return;
        const walk = W.taken();
        tc.log(`the walk paid ${listed(walk)}`);
        tc.assertEqual('the Bot blocks played the ROM through both levels and paid there', `${W.home}, ${NEXT}`, [...new Set(walk.map((x) => x.room))].join(', '));
        // leaving the level the game starts in is free: its price is 0
        tc.assertEqual('each step: the level\'s price, shared over the steps of the room\'s longest way', '', wrongPrice(walk.filter((x) => x.room !== W.home || x.amount !== x.want)));
        if (!await W.parked(HAND)) return;
        W.taken();
        for (let i = 0; i < 3; i++) {
            const { world, state, externalInventory } = getPanelInstance(), [x, y] = placeIn(getPanelInstance()).split(',').map(Number);
            const to = Object.keys(KEYS).map((k) => [KEYS[k], step(world, { ...state, player_pos: { x, y } }, k, externalInventory)?.player_pos])
                .find(([, c]) => c && (c.x !== x || c.y !== y) && !getExitAt(world, c.x, c.y));
            tc.reportCondition(`⛓ premise: a free cell beside ${x},${y}`, !!to);
            if (!to || !await walkKeys(tc, 'nes', `by hand in ${HAND}, step ${i + 1}`, [[to[0], `${to[1].x},${to[1].y}`]])) return;
        }
        const hand = W.taken();
        tc.assertEqual('each step by a key is paid, at the price of this room', '3 payments; ', `${hand.length} payments; ${wrongPrice(hand)}`);
    });
    return tc.getOverallResult();
}

async function buttonsKeepFocus(tc) {
    await inLoopMode(tc, 'nes', manaWorld(), 'nes-maze-loop-mode-buttons-keep-focus', async (W) => {
        const panel = getPanelInstance(), view = panel._nesView;
        await withDefaultFolds(panel, ['nesRom'], async () => {
            if (!await W.start(['A', 'B', 'Out'], [['A', 'manual']]) || !await W.parked('A')) return;
            /** A key to whatever has the focus, as a keyboard sends it; the button still has it after the paid step. */
            const press = async (what, button, key, [dx, dy]) => {
                if (!await tc.pollForCondition(() => placeIn(panel) !== null, 'the ROM takes input', 10000, 20)) return false;
                const [x, y] = placeIn(panel).split(',').map(Number), to = `${x + dx},${y + dy}`;
                W.taken();
                document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
                const landed = await tc.pollForCondition(() => placeIn(panel) === to, `${what}: the key makes a step`, 5000, 20);
                document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
                view.releaseKeys(); // with the focus lost, the key up went elsewhere
                await padReleased(tc, panel);
                await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // a render asked for by the step is through
                const paid = W.taken().length, kept = document.activeElement === button;
                tc.reportCondition(`${what}: the key makes a step (${x},${y} to ${placeIn(panel)}), it is paid (${paid}), and the button has the focus`, !!landed && paid === 1 && kept);
                return !!landed && kept;
            };
            const focus = (what, button) => {
                button.focus();
                tc.reportCondition(`⛓ premise: ${what} takes the focus`, document.activeElement === button);
                return document.activeElement === button;
            };
            const { saveButton, pauseButton, resetButton } = view;
            if (!focus('Save state', saveButton)) return;
            saveButton.click();
            if (!await press('Save state', saveButton, RIGHT, [1, 0]) || !await press('Save state, again', saveButton, RIGHT, [1, 0])) return;
            if (!focus('Pause', pauseButton)) return;
            pauseButton.click();
            tc.reportCondition('Pause: the game is paused', !view.running);
            pauseButton.click();
            tc.reportCondition('Pause again: it runs', view.running);
            if (!await press('Pause', pauseButton, LEFT, [-1, 0])) return;
            if (!focus('Reset', resetButton)) return;
            const loaded = tc.pollForCondition(() => view.session.romState() !== null && placeIn(panel) === '1,1', 'Reset: the ROM is at the start again', 15000, 20);
            resetButton.click();
            const restarted = await loaded;
            tc.reportCondition(`Reset: the ROM has restarted (${placeIn(panel)})`, !!restarted);
            for (const [key, by] of [[DOWN, [0, 1]], [DOWN, [0, 1]], [RIGHT, [1, 0]], [RIGHT, [1, 0]], [RIGHT, [1, 0]]]) if (!await press('Reset', resetButton, key, by)) return;
            if (!await press('Reset, over the line onto the check', resetButton, RIGHT, [1, 0])) return;
            const given = await tc.pollForCondition(() => checkedSet(snapshotOf(tc)).has(ITEM_LOCATION), 'the check is given', 5000, 20);
            tc.reportCondition('the check is given, and the button still has the focus', !!given && document.activeElement === resetButton);

            // a room that loads gives the panel the focus, in both views: the button takes it at the first paid step, and has it at each later one
            let steps = 0, kept = 0;
            W.eachPay(() => { if (steps === 0) saveButton.focus(); else if (document.activeElement === saveButton) kept += 1; steps += 1; });
            if (!await W.start(['A', 'B', 'Out'], [['A', 'bot']])) return;
            const there = await W.inRoom('Out', 40000);
            W.eachPay(null);
            tc.reportCondition(`a Bot block's walk through the level: the button has the focus at each paid step after the first (${kept} of ${steps - 1})`, there && steps > 3 && kept === steps - 1);
            tc.reportCondition('in the next room the panel has the focus, so the keys go on', document.activeElement === panel.rootElement);
        });
    });
    return tc.getOverallResult();
}

/** A room of the committed maze, its way out, over a key and through the door it opens, and the room behind that. */
const KEY_ROOM = { preset: './presets/procgen_maze/AP_3/AP_3_rules.json', room: 'region_1_2', way: [INPUT_W, INPUT_W, INPUT_W, INPUT_W, INPUT_N], to: 'region_1_1' };
const BY = { [INPUT_N]: [0, -1], [INPUT_S]: [0, 1], [INPUT_E]: [1, 0], [INPUT_W]: [-1, 0] };

async function waitsForItsKey(tc) {
    const { room, way, to } = KEY_ROOM, out = way.at(-1);
    const rules = await (await fetch(KEY_ROOM.preset)).json(), names = Object.keys(rules.regions['1']);
    for (const { playable_payload: w } of Object.values(rules.preset_sidecars['1'])) if (w) w.manaEnabled = true;
    rules.start_regions['1'].default = [room];
    rules.loop_costs = { 1: { version: '1.0', generatedFrom: 'maze-playback-waits-for-its-key', regions: Object.fromEntries(names.map((n) => [n, { moveCost: 1 }])), locations: {}, defaultRegionCost: 1, defaultLocationCost: 1 } };
    let cells = null, hash = null, steps = 0;
    /** Does the step `i` of the way go, with what the player holds? */
    const goes = (i) => { const { world, state, externalInventory } = getPanelInstance(); return step(world, { ...state, player_pos: cells[i] }, way[i], externalInventory) !== null; };
    const shut = () => way.findIndex((_k, i) => !goes(i));
    try {
        await inLoopMode(tc, 'js', structuredClone(rules), 'maze-playback-waits-for-its-key-record', async (W) => {
            const L = W.loops();
            hash = L._rulesHash();
            clearForRegion(hash, room, 'maze');
            if (!await W.start([room, to], [[room, 'record']]) || !await W.parked(room)) return;
            const [x, y] = placeIn(getPanelInstance()).split(',').map(Number);
            cells = way.reduce((all, k) => [...all, { x: all.at(-1).x + BY[k][0], y: all.at(-1).y + BY[k][1] }], [{ x, y }]);
            tc.reportCondition(`⛓ premise: without the key a door on the way is shut (step ${shut() + 1})`, shut() > 0);
            for (let i = 0; i < way.length - 1; i++) {
                if (!await tc.pollForCondition(() => goes(i), `recording: step ${i + 1} is open`, 10000, 10)
                    || !await walkKeys(tc, 'js', `recording, step ${i + 1}`, [[KEYS[way[i]], `${cells[i + 1].x},${cells[i + 1].y}`]])) return;
            }
            tc.reportCondition('recording: the step out is open', !!await tc.pollForCondition(() => goes(way.length - 1), 'the step out is open', 10000, 10));
            for (const type of ['keydown', 'keyup']) getPanelInstance().rootElement.dispatchEvent(new KeyboardEvent(type, { key: KEYS[out], bubbles: true }));
            if (!await W.inRoom(to)) return;
            const [saved] = getSavedQueues(hash, room, 'maze');
            steps = saved?.actions.reduce((n, a) => n + (a.loops ?? 1), 0) ?? 0;
            tc.assertEqual('the visit is saved with every step', way.length, steps);
        });
        if (steps !== way.length) return tc.getOverallResult();
        for (const view of ['js', 'nes']) {
            await inLoopMode(tc, view, structuredClone(rules), `maze-playback-waits-for-its-key-${view}`, async (W) => {
                if (!await W.inRoom(room)) return;
                tc.reportCondition(`${view}: the player has no key`, shut() > 0);
                if (!await W.start([room, to], [[room, 'playback']], POOL, true)) return;
                const there = await W.inRoom(to);
                const { message } = getPanelInstance();
                tc.reportCondition(`${view}: the recording on Instant goes out through the door (${message})`, there && !/Replay stopped/.test(message ?? ''));
                tc.assertEqual(`${view}: every step is paid once`, way.length, W.taken().length);
            });
        }
    } finally {
        if (hash !== null) clearForRegion(hash, room, 'maze');
    }
    return tc.getOverallResult();
}

/** The cells the fog uncovers from `cell`, in the panel's room. */
const around = (cell) => { const [x, y] = cell.split(',').map(Number); return [...getPanelInstance()._computeVisibleAt({ x, y })].sort(); };

async function fogEveryStep(tc) {
    const EXIT = '5,4', stored = () => localStorage.getItem('mazeRoom_view'), before = stored();
    for (const view of ['js', 'nes']) {
        const world = manaWorld();
        // `Out` as large as the level: a cell of the level that is wrongly uncovered there is inside it
        const { width, height, tiles } = crossGatePayload();
        Object.assign(world.preset_sidecars['1'].Out.playable_payload, { width, height, tiles });
        let fog = null;
        try {
            await inLoopMode(tc, view, world, `maze-fog-every-step-${view}`, async (W) => {
                const panel = getPanelInstance();
                fog = panel.fogEnabled;
                const seen = (room) => [...(panel.seenTilesByRegion.get(room) ?? [])].sort();
                const covered = () => { // nothing is uncovered yet; the queue's own move into the first room shows its start
                    panel.fogEnabled = true;
                    panel.seenTilesByRegion.clear();
                    panel._seenByLevel.delete(panel.world);
                };
                const check = (how) => {
                    const at = placeIn(panel), exit = [EXIT, '5,3', '5,5', '4,4', '6,4'];
                    tc.assertEqual(`${view}, ${how}: every cell beside the exit is uncovered in B`, '', exit.filter((c) => !seen('B').includes(c)).join(' '));
                    tc.assertEqual(`${view}, ${how}: B has no cell that is seen from A only`, '', seen('B').filter((c) => Number(c.split(',')[0]) < 4).join(' '));
                    tc.assertEqual(`${view}, ${how}: in Out only the cells around ${at}`, around(at).join(' '), seen('Out').join(' '));
                };
                covered();
                if (!await W.start(['A', 'B', 'Out'], [['A', 'manual']]) || !await W.parked('A')) return;
                if (!await walkKeys(tc, view, 'by hand: over the line, and to the cell beside the exit',
                    [[DOWN, '1,2'], [DOWN, '1,3'], [RIGHT, '2,3'], [RIGHT, '3,3'], [RIGHT, '4,3'], [RIGHT, '5,3'], [RIGHT, '6,3'], [DOWN, '6,4']])) return;
                panel.rootElement.dispatchEvent(new KeyboardEvent('keydown', { key: LEFT, bubbles: true }));
                const out = await W.inRoom('Out');
                panel.rootElement.dispatchEvent(new KeyboardEvent('keyup', { key: LEFT, bubbles: true }));
                await padReleased(tc, panel);
                if (!out) return;
                check('by hand');

                W.loops().stopProcessing?.();
                W.loops().clearQueue(); // back at the start, before everything is covered again
                if (!await W.inRoom(W.home)) return;
                covered();
                if (!await W.start(['A', 'B', 'Out'], [['A', 'bot']]) || !await W.inRoom('Out', 40000)) return;
                check('a Bot block');
            });
        } finally {
            const panel = getPanelInstance();
            if (panel && fog !== null) panel.fogEnabled = fog;
        }
    }
    tc.assertEqual('the stored settings of the panel, the fog among them, are as before', before, stored());
    return tc.getOverallResult();
}

for (const [id, name, testFunction, description] of [
    ['nes-maze-loop-mode-mana', 'Maze NES view, Loop mode: a step costs what it costs in the JS view', manaInBothViews,
        'On a small world made in memory, in both views: key presses in a Manual block, the last mana, and a Bot block. The same mana is paid in the same rooms, and '
        + 'the last mana begins a new loop with the player at the start.'],
    ['nes-maze-loop-mode-seedling', 'Maze NES view, Loop mode: the Seedling world costs mana by a Bot block and by hand', seedlingMana,
        'view = nes; loads seedling_playthrough_maze AP_1, Loop mode on: two Bot blocks play the ROM through the first two levels, then three key presses. Each step costs '
        + 'the level\'s price shared over the steps of the room\'s longest way.'],
    ['nes-maze-loop-mode-buttons-keep-focus', 'Maze NES view, Loop mode: a paid step leaves the focus on the button', buttonsKeepFocus,
        'Save state, Pause and Reset are pressed and keep the focus; keys sent to the focused element go on making steps, onto a check too, and a Bot block\'s walk '
        + 'through a level leaves the focus where it is.'],
    ['maze-playback-waits-for-its-key', 'Maze on Playback, Instant: the recording waits for the key it has just taken', waitsForItsKey,
        'A room of a committed maze world, in Loop mode: over a key and out through the door it opens. Recorded by key presses, then played on Instant by a player '
        + 'without the key, in the JS view and in the NES view: it goes out, and every step is paid once.'],
    ['maze-fog-every-step', 'Maze with the fog on: every step uncovers, in both views, in the room it is made in', fogEveryStep,
        'On a small world made in memory, in both views, by key presses and in a Bot block: the step out uncovers the cells beside the exit in the room that is left, '
        + 'and the next room shows only the cells around the place of arrival.'],
]) registerTest({ id, name, description, testFunction, category: 'NES Maze Loop mode', enabled: false });
