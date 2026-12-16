/**
 * In-app: an obstacle with an event stays open (`mazeRoom/mazeObstacleEvents.js`).
 *
 * On the committed Seedling playthrough maze, one obstacle of each KIND the maze knows (struck rope or pole, struck
 * rock, latching button, key-side lock, step-onto obstacle, pick-up cell) is opened with real key presses; the player
 * leaves the room and comes back, and a FRESH visit finds it open. Then the state is saved, the rules are loaded again
 * (nothing held), and the save is loaded back.
 *
 * Which obstacles: the smallest room of each kind that has one the player can open from where they arrive, read off
 * the live world. "Open" is the engine's own answer: how many of the room's obstacle sides it lets a fresh visitor
 * step through with what the panel holds now.
 */
import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { getPanelInstance } from '../../mazeRoom/index.js';
import { getGameStateSingleton } from '../../gameState/singleton.js';
import { moveToRegion } from '../../omsiSubstrateWrapper/test-helpers.js';
import { obstacleEventsOpened } from '../../mazeRoom/mazeObstacleEvents.js';
import { placeOf, placesOpened } from '../../mazeRoom/mazeObstacleMemory.js';
import { applyLoadedData } from '../../../utils/dataApplicator.js';
import {
    TURN_PREFIX, USE_PREFIX, createState, detectStepEvents, isExit, isFloor, latchCells, mazeVisitedKey, sidedOpeners, step,
    worldInputs,
} from '../../mazeRoom/mazeRoomEngine.js';

const PRESET_PATH = './presets/seedling_playthrough_maze/AP_1/AP_1_rules.json';
const KEY_FOR = Object.freeze({ N: 'ArrowUp', S: 'ArrowDown', E: 'ArrowRight', W: 'ArrowLeft' });
const FROM_DIR = Object.freeze({ N: [0, 1], S: [0, -1], E: [-1, 0], W: [1, 0] });
/** Past this many states a room is not a "small room" any more; the next candidate is tried. */
const PLAN_LIMIT = 20000;

const regionNow = () => getGameStateSingleton()?.getCurrentRegion?.() ?? null;

/** event name -> { region, world, kind } for every game-state event the maze can open. */
function eventPlaces(rules, warehouse) {
    const regionOf = new Map();
    for (const [region, entry] of Object.entries(rules.regions['1'])) {
        for (const l of entry.locations ?? []) if (l.event_kind === 'game_state') regionOf.set(l.name, region);
    }
    const out = new Map();
    const put = (name, world, kind) => {
        if (regionOf.has(name) && !out.has(name)) out.set(name, { name, region: regionOf.get(name), world, kind });
    };
    for (const world of new Set([...warehouse.keys()].map((r) => warehouse.get(r)?.world).filter((w) => w?.obstacles))) {
        for (const name of world.itemLocationNames?.values() ?? []) put(name, world, 'pick-up cell');
        for (const c of latchCells(world)) put(c.entry.latch.event, world, 'latching button');
        for (const o of sidedOpeners(world)) put(o.event, world, 'key-side lock');
        for (const id of new Set(world.obstacles.values())) {
            const entry = world.obstacleLib[id];
            put(entry.event, world, 'struck rope or pole');
            for (const ev of entry.events ?? []) put(ev.name, world, entry.struck_by ? 'struck rock' : 'step-onto obstacle');
        }
    }
    return out;
}

/** A shortest input list from where the panel's player stands whose last step `(before, after, input)` is `wanted`, or null. */
function planTo(panel, wanted) {
    const { world, externalInventory: inventory } = panel;
    const first = createState(world);
    first.player_pos = { ...panel.state.player_pos };
    if (first.broken) first.broken = [...panel.state.broken];
    const evaluateRule = panel._currentRuleEvaluator();
    const opts = evaluateRule ? { evaluateRule } : undefined;
    const from = new Map([[mazeVisitedKey(first), null]]);
    const inputs = worldInputs(world);
    for (let layer = [first]; layer.length > 0 && from.size < PLAN_LIMIT;) {
        const next = [];
        for (const s of layer) {
            for (const input of inputs) {
                const t = step(world, s, input, inventory, opts);
                if (!t) continue;
                if (wanted(s, t, input)) {
                    const plan = [input];
                    for (let k = mazeVisitedKey(s); from.get(k); k = from.get(k).key) plan.unshift(from.get(k).input);
                    return plan;
                }
                const key = mazeVisitedKey(t);
                if (from.has(key) || isExit(world, t.player_pos.x, t.player_pos.y)) continue;
                from.set(key, { key: mazeVisitedKey(s), input });
                next.push(t);
            }
        }
        layer = next;
    }
    return null;
}

/** The plan whose last step opens the event `name`, or null. */
function planOpening(panel, name) {
    const { world, externalInventory: inventory } = panel;
    return planTo(panel, (s, t) => obstacleEventsOpened(world, s, t).includes(name)
        || detectStepEvents(world, s.player_pos, t.player_pos, inventory).some((e) => e.type === 'pickup'
            && world.itemLocationNames.get(`${e.position.x},${e.position.y}`) === name));
}

/** How many (obstacle cell, side) pairs a FRESH visitor can step through with what the panel holds. */
function openSides(panel) {
    const { world, externalInventory } = panel;
    let open = 0;
    for (const key of world.obstacles.keys()) {
        const [x, y] = key.split(',').map(Number);
        for (const [input, [dx, dy]] of Object.entries(FROM_DIR)) {
            if (!isFloor(world, x + dx, y + dy)) continue;
            const s = createState(world);
            s.player_pos = { x: x + dx, y: y + dy };
            if (step(world, s, input, externalInventory)) open += 1;
        }
    }
    return open;
}

/** Press the plan through the panel's real key handler; the refusal that stopped it, or null. */
function pressPlan(panel, plan) {
    for (const input of plan) {
        const turn = input.startsWith(TURN_PREFIX);
        const key = input.startsWith(USE_PREFIX) ? panel.world.actionLib[input.slice(USE_PREFIX.length)].key
            : KEY_FOR[turn ? input.slice(TURN_PREFIX.length) : input];
        panel._handleKeydown({ key, shiftKey: turn, preventDefault: () => {} });
        if (panel._queueRefusal) return panel._queueRefusal;
    }
    return null;
}

/** The maze panel once it stands in the region the game is in, or null. */
async function panelReady(tc) {
    await tc.stateManager.pingWorker('after-rules-load', 5000);
    tc.eventBus.publish('ui:activatePanel', { panelId: 'mazeRoomPanel' });
    return tc.pollForValue(() => {
        const p = getPanelInstance();
        return p?.world && p.currentRegionId && p.currentRegionId === regionNow() ? p : null;
    }, 'the maze panel stands in the start region', 20000, 250);
}

async function loadPreset(tc) {
    await tc.loadRulesFromFile(PRESET_PATH);
    return panelReady(tc);
}

async function enterRegion(tc, region) {
    moveToRegion(region, regionNow());
    return tc.pollForValue(() => {
        const p = getPanelInstance();
        return p?.world && p.currentRegionId === region && regionNow() === region ? p : null;
    }, `the player is in ${region}`, 15000, 100);
}

async function giveEveryItem(tc, rules) {
    for (const i of Object.values(rules.items['1']).filter((x) => !x.event)) await tc.stateManager.addItemToInventory(i.name, i.max_count ?? 1);
    await tc.stateManager.pingWorker('after-items', 5000);
}

async function obstaclesStayOpen(tc) {
    const load = () => loadPreset(tc);
    const enter = (region) => enterRegion(tc, region);
    const checked = (name) => {
        const snap = tc.stateManager.getSnapshot();
        return new Set(snap?.checkedLocations ?? []).has(name) && Number(snap?.inventory?.[name] ?? 0) === 1;
    };
    const fail = (what) => { tc.assertEqual(what, true, false); return tc.getOverallResult(); };

    const panel = await load();
    if (!panel) return fail('the maze panel stands in the start region');
    const home = regionNow();
    const rules = await (await fetch(PRESET_PATH)).json();
    await giveEveryItem(tc, rules);
    const warehouse = centralRegistry.getPublicFunction('procgenPlayer', 'getWarehouse')();
    const places = eventPlaces(rules, warehouse);
    const kinds = new Map();
    for (const place of places.values()) kinds.set(place.kind, [...(kinds.get(place.kind) ?? []), place]);
    tc.assertEqual('the maze has all six kinds of obstacle event', 6, kinds.size);
    tc.assertEqual('nothing is collected by being reachable', '[]',
        JSON.stringify([...places.keys()].filter((n) => checked(n))));

    const opened = [];
    for (const [kind, candidates] of kinds) {
        candidates.sort((a, b) => a.world.width * a.world.height - b.world.width * b.world.height);
        let done = null;
        for (const place of candidates) {
            const here = await enter(place.region);
            if (!here) return fail(`the player could enter ${place.region}`);
            const plan = planOpening(here, place.name);
            if (!plan) continue;
            const shut = openSides(here);
            tc.assertEqual(`${kind}: the presses that open "${place.name}" all run`, null, pressPlan(here, plan));
            const collected = await tc.pollForCondition(() => checked(place.name), `"${place.name}" is collected`, 10000, 100);
            tc.assertEqual(`${kind}: "${place.name}" is collected`, true, !!collected);
            done = { ...place, shut };
            break;
        }
        if (!done) return fail(`${kind}: one of its obstacles can be opened from an arrival`);
        opened.push(done);
    }

    const revisit = async (when) => {
        for (const o of opened) {
            await enter(home === o.region ? 'level_13' : home);
            const back = await enter(o.region);
            if (!back) { fail(`${when}: the player could go back to ${o.region}`); return; }
            const held = await tc.pollForCondition(() => getPanelInstance()?.externalInventory?.has(o.name),
                `the panel holds "${o.name}"`, 10000, 100);
            tc.assertEqual(`${when}: the panel holds "${o.name}"`, true, !!held);
            tc.assertEqual(`${when}: the visit is a fresh one (nothing struck in it)`, 0, back.state.broken?.length ?? 0);
            // a pick-up cell opens something elsewhere (or nothing but its own flag): the held event is its whole claim
            if (o.kind === 'pick-up cell') continue;
            tc.assertEqual(`${when}: ${o.kind} "${o.name}" lets more sides through than before it was opened`,
                true, openSides(back) > o.shut);
        }
    };
    await revisit('back in the room');

    // ── save, start over, load ──
    const handler = centralRegistry.getAllJsonDataHandlers().get('stateManagerRuntime');
    const saved = JSON.stringify(await handler.getSaveDataFunction(),
        (key, value) => (value instanceof Set ? [...value] : value));
    if (!await load()) return fail('the rules loaded again');
    tc.assertEqual('a fresh load holds none of them', '[]', JSON.stringify(opened.filter((o) => checked(o.name)).map((o) => o.name)));
    handler.applyLoadedDataFunction(JSON.parse(saved));
    await tc.stateManager.pingWorker('after-state-load', 5000);
    tc.assertEqual('the loaded save holds all of them', '[]', JSON.stringify(opened.filter((o) => !checked(o.name)).map((o) => o.name)));
    await revisit('after loading the save');
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-obstacle-events-stay-open',
    name: 'Maze: an opened Seedling obstacle stays open on later visits and through a save',
    description: 'On the Seedling playthrough maze, opens one obstacle of each kind with real key presses, leaves, comes '
               + 'back and finds it open on a fresh visit; then saves, loads the rules again (nothing held) and loads the save.',
    testFunction: obstaclesStayOpen,
    category: 'Seedling atlas maze',
    enabled: false, // off by default — runs only in the test-substrates mode
});

/** region -> { cell, kind } of the marked rocks and chests of every room, the smallest room first. */
function memoryPlaces(warehouse) {
    const out = [];
    for (const region of warehouse.keys()) {
        const world = warehouse.get(region)?.world;
        if (!world?.obstacleLib) continue;
        const add = (cell, kind) => out.push({ region, world, cell, kind });
        for (const [cell, id] of world.obstacles ?? []) if (world.obstacleLib[id]?.memory && world.obstacleLib[id].struck_by) add(cell, 'rock');
        const gated = [...(world.entryGates ?? [])].filter(([, id]) => world.obstacleLib[id]?.memory).map(([k]) => k.slice(0, k.lastIndexOf(',')));
        for (const cell of new Set(gated)) add(cell, 'chest');
    }
    return out.sort((a, b) => a.world.width * a.world.height - b.world.width * b.world.height);
}

/**
 * The plan that walks into an obstacle where it was shut: a rock from any side, a chest by one of its marked sides.
 * A visitor who arrives on the far side of a still shut one gets null.
 */
const planThrough = (panel, o) => planTo(panel, (s, t, input) => `${t.player_pos.x},${t.player_pos.y}` === o.cell
    && (s.player_pos.x !== t.player_pos.x || s.player_pos.y !== t.player_pos.y)
    && (o.kind === 'rock' ? panel.state.broken.includes(o.cell)
        : !!panel.world.obstacleLib[panel.world.entryGates.get(`${o.cell},${input}`)]?.memory));

async function openedRocksAndChestsAreRemembered(tc) {
    const fail = (what) => { tc.assertEqual(what, true, false); return tc.getOverallResult(); };
    const list = () => centralRegistry.getAllJsonDataHandlers().get('mazeObstacleMemory').getSaveDataFunction();
    if (!await loadPreset(tc)) return fail('the maze panel stands in the start region');
    tc.assertEqual('a world starts with nothing remembered', '[]', JSON.stringify(list().open));
    const home = regionNow();
    const rules = await (await fetch(PRESET_PATH)).json();
    await giveEveryItem(tc, rules);
    const places = memoryPlaces(centralRegistry.getPublicFunction('procgenPlayer', 'getWarehouse')());

    const opened = [];
    for (const kind of ['rock', 'chest']) {
        let done = null;
        for (const place of places.filter((p) => p.kind === kind)) {
            const panel = await enterRegion(tc, place.region);
            if (!panel) return fail(`the player could enter ${place.region}`);
            const plan = planTo(panel, (s, t) => placesOpened(panel.world, place.region, s, t).includes(placeOf(panel.world, place.region, place.cell)));
            if (!plan) continue;
            tc.assertEqual(`${kind} ${place.region} ${place.cell}: shut before`, null, planThrough(panel, place));
            tc.assertEqual(`${kind} ${place.region} ${place.cell}: the presses that open it all run`, null, pressPlan(panel, plan));
            done = { ...place, place: placeOf(panel.world, place.region, place.cell) };
            break;
        }
        if (!done) return fail(`one ${kind} can be opened from an arrival`);
        tc.assertEqual(`the ${kind} is remembered`, true, list().open.includes(done.place));
        opened.push(done);
    }
    const snap = tc.stateManager.getSnapshot();
    tc.assertEqual('the state manager knows no such item or location', '[]',
        JSON.stringify([...Object.keys(snap.inventory ?? {}), ...(snap.checkedLocations ?? [])].filter((n) => /chest \d+,\d+ open/.test(n))));

    /** Leave, come back, and walk through each where it was shut, with key presses; or find each shut again. */
    const revisit = async (when, open) => {
        for (const o of opened) {
            await enterRegion(tc, home === o.region ? 'level_13' : home);
            const panel = await enterRegion(tc, o.region);
            if (!panel) { fail(`${when}: the player could go back to ${o.region}`); return; }
            const plan = planThrough(panel, o);
            tc.assertEqual(`${when}: the ${o.kind} in ${o.region} is ${open ? 'open' : 'shut'}`, open, plan !== null);
            if (open && plan) tc.assertEqual(`${when}: the player walks through the ${o.kind}`, null, pressPlan(panel, plan));
        }
    };
    await revisit('back in the room', true);
    centralRegistry.getPublicFunction('gameState', 'triggerLoopReset')();
    await tc.stateManager.pingWorker('after-loop-reset', 5000);
    await revisit('after a loop reset', true);

    // ── the JSON panel's file: its own keys, in its own order, through its own loader ──
    const handlers = centralRegistry.getAllJsonDataHandlers();
    tc.assertEqual('the entry is called', 'Maze: Opened Rocks and Chests', handlers.get('mazeObstacleMemory').displayName);
    tc.assertEqual('the entry is not ticked', false, handlers.get('mazeObstacleMemory').defaultChecked);
    const plain = (x) => JSON.parse(JSON.stringify(x, (key, value) => (value instanceof Set ? [...value] : value)));
    const file = plain({ modeName: 'test', rulesConfig: rules, stateManagerRuntime: await handlers.get('stateManagerRuntime').getSaveDataFunction(), mazeObstacleMemory: list() });
    const remembered = JSON.stringify(file.mazeObstacleMemory.open);

    // The loader does not wait for the rules: the panel still shows the old world for a moment, in the same region.
    const loadFile = async (data) => {
        const before = getPanelInstance()?.world;
        const loaded = tc.waitForEvent('stateManager:rulesLoaded', 15000);
        await applyLoadedData(data, 'json');
        await loaded;
        const fresh = await tc.pollForCondition(() => getPanelInstance()?.world && getPanelInstance().world !== before,
            'the maze panel holds the loaded world', 20000, 100);
        return fresh ? panelReady(tc) : null;
    };

    if (!await loadPreset(tc)) return fail('the rules loaded again');
    await giveEveryItem(tc, rules);
    tc.assertEqual('a new start remembers nothing', '[]', JSON.stringify(list().open));
    await revisit('after a new start', false);
    const { mazeObstacleMemory: _, ...without } = file;
    if (!await loadFile(without)) return fail('the file without the list loaded');
    tc.assertEqual('a file without the list brings nothing', '[]', JSON.stringify(list().open));
    if (!await loadFile(file)) return fail('the file with the list loaded');
    tc.assertEqual('the file brings the list back, after its rules', remembered, JSON.stringify(list().open));
    // The loader hands over the state before the rules are in, so the rules load can empty the items again: not this row's claim.
    const kept = await tc.pollForCondition(() => Number(tc.stateManager.getSnapshot()?.inventory?.Fire ?? 0) > 0, 'the file brings the items back', 5000, 100);
    tc.log(`the loaded file's items are ${kept ? 'held' : 'NOT held after the rules load'}`);
    if (!kept) await giveEveryItem(tc, rules);
    await revisit('after loading the file', true);
    return tc.getOverallResult();
}

registerTest({
    id: 'maze-obstacle-memory-stays-open',
    name: 'Maze: an opened Seedling rock and chest without an event stay open, through a loop reset and a save',
    description: 'On the Seedling playthrough maze, opens one remembered rock and one remembered chest with real key presses, '
               + 'comes back and walks through them, also after a loop reset; a new start finds them shut; the JSON panel\'s file brings them back.',
    testFunction: openedRocksAndChestsAreRemembered,
    category: 'Seedling atlas maze',
    enabled: false, // off by default — runs only in the test-substrates mode
});
