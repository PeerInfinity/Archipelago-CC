/**
 * The boost record (BOOST-RECORD-1): mana, stats and resources are WORKED OUT from what the loop gained or spent and
 * from the items held, so an item that goes away and comes back (a reconnect, a /sync) is never counted twice.
 *
 * Real here: StateManager, GameState, the ledger, the runtime, LoopState. Imitated: the event bus (synchronous;
 * gameState hears a snapshot before the runtime, as modules.json loads them), the worker hop, and the client's
 * payloads. Both shapes of a connect are played: two updates (the items gone, then back) and one.
 *
 * Every expected total is added up here from the document's own placements and its `boosts` table.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { StateManager } from '../stateManager/stateManager.js';
import { evaluateRule } from '../shared/ruleEngine.js';
import { workerLoggerInstance } from '../../app/core/universalLogger.js';
import { GameState } from '../gameState/state.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { LoopState } from '../loops/loopState.js';
import { ActionNodesRuntime } from './actionNodesRuntime.js';

const P = '1';
const read = (path) => JSON.parse(readFileSync(new URL(`../../presets/${path}`, import.meta.url), 'utf8'));
const EXAMPLE = read('action_nodes_example/AP_1/AP_1_rules.json');
const OMSI = read('action_nodes_omsi_town/AP_3/AP_3_rules.json');
const TRAVEL = read('action_nodes_last_tide/AP_1/AP_1_rules.json');
const TIMED = read('action_nodes_same_monday/AP_1/AP_1_rules.json');
/** The same world with no ActionNodes block: no per-item table. */
const PLAIN = (() => { const d = structuredClone(OMSI); delete d.action_nodes; return d; })();

const placedIn = (doc) => Object.values(doc.regions[P]).flatMap((r) => r.locations ?? []).filter((l) => l.id != null && l.item);
const boostsOf = (doc) => doc.action_nodes[P].boosts;
const manaOf = (doc, items) => items.reduce((t, i) => t + (boostsOf(doc)[i]?.mana ?? 0), 0);

/** The expected totals: the loop's base, less what was spent, plus every held item's row; `loop` is the loop's own part. */
function totals(doc, items, { spent = 0, loop = {} } = {}) {
    const block = doc.action_nodes[P];
    const out = { mana: block.loop.mana - spent + manaOf(doc, items), max: block.loop.mana + manaOf(doc, items) };
    for (const id of [...Object.keys(block.stats), ...Object.keys(block.resources)]) {
        out[id] = (loop[id] ?? 0) + items.reduce((t, i) => t + (block.boosts[i]?.stats?.[id] ?? block.boosts[i]?.resources?.[id] ?? 0), 0);
    }
    return out;
}

const realRaf = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
beforeAll(() => { globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {}; });
afterAll(() => { [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = realRaf; });

/** The app's joints without a browser. `connect` is 'two' or 'one': how many state updates a connect brings. */
function makeApp(doc, connect = 'two') {
    const subs = {};
    const events = [];
    const bus = {
        publish(e, d) { events.push(e); for (const f of subs[e] ?? []) f(d); },
        subscribe(e, f) { (subs[e] ??= []).push(f); return () => {}; },
    };
    const gs = new GameState(bus);
    const ledger = new ResourceLedger();
    const loop = new LoopState();
    loop.setDependencies({
        eventBus: bus,
        stateManager: { getLatestStateSnapshot: () => ({ checkedLocations: [], inventory: {} }), getStaticData: () => ({ regions: new Map() }) },
        dispatcher: { publish() {}, publishToNextModule() {} },
        gameState: {
            getState: () => gs, getPath: () => gs.getPath(), getCurrentRegion: () => gs.getCurrentRegion(),
            clearPath: () => gs.clearPath(), addCustomAction: (a, p) => gs.addCustomAction(a, p),
        },
    });
    const rt = new ActionNodesRuntime({
        publish() {}, dispatch() {}, revealExits() {},
        gameState: () => gs, ledger: () => ledger,
        gainMana: ({ amount }) => gs.gainMana(amount),
        chargeMana: ({ amount }) => { gs.deductMana(amount); return { charged: true, depleted: gs.getCurrentMana() <= 0 }; },
        xpAdjustedCost: (base) => base,
        fireReset: () => gs.triggerLoopReset(),
    });
    bus.subscribe('gameState:loopReset', () => rt.onLoopReset('gameState:loopReset'));
    bus.subscribe('loopState:loopReset', (d) => { if (d?.paused === true) rt.onLoopReset('loopState:loopReset'); });
    const details = (names) => names.map((itemName) => ({ itemName, locationNameToMark: null }));
    const app = {
        gs, ledger, loop, rt, events,
        /** rawJsonDataLoaded (the runtime), then rulesLoaded (gameState, loops). `late`: the old world's snapshot between them. */
        load(next, { late = false } = {}) {
            const old = app.sm;
            let live = false;
            rt.loadWorld(next, P);
            if (late && old) { const s = old.getSnapshot(); gs.recalculateMaxMana(s); rt.onSnapshot(s); }
            const sm = new StateManager(evaluateRule, workerLoggerInstance);
            sm.setCommunicationChannel((m) => {
                if (!live || m.type !== 'stateSnapshot') return;
                gs.recalculateMaxMana(m.snapshot);
                rt.onSnapshot(m.snapshot);
            });
            sm.loadFromJSON(structuredClone(next), P);
            sm.computeReachableRegions();
            gs.setStartRegions(next.start_regions[P]);
            gs.reset();
            loop.resetForNewRules();
            live = true;
            Object.assign(app, { sm, doc: next, itemAt: Object.fromEntries(placedIn(next).map((l) => [l.name, l.item.name])) });
            app.server = { checked: [], items: [] };
        },
        receive(names) { app.sm.beginBatchUpdate(true); for (const n of names) app.sm.addItemToInventory(n, 1); app.sm.commitBatchUpdate(); },
        offline(location) { app.sm.checkLocation(location, true, true); },
        /** The server accepts a check and returns its item. */
        accept(location) {
            app.server.checked.push(location);
            app.send(app.itemAt[location]);
            app.sm.checkLocation(location, false, true);
        },
        send(item) { app.server.items.push(item); app.receive([item]); },
        sync() {
            app.sm.applyRuntimeState({
                resetInventory: true, startingItemsFromServer: true, rederiveIdlessLocations: true,
                receivedItemsForProcessing: details(app.server.items),
            });
        },
        connect(whileAway) {
            const connected = { serverCheckedLocationNames: [...app.server.checked], serverUncheckedLocationNames: [], startingItemsFromServer: true };
            if (connect === 'one') {
                app.sm.applyRuntimeState({ ...connected, ...(app.server.items.length ? { receivedItemsForProcessing: details(app.server.items) } : {}) });
                return;
            }
            app.sm.applyRuntimeState(connected);
            whileAway?.();
            if (app.server.items.length) app.sync();
        },
        now() {
            const s = ledger.snapshot();
            return { mana: gs.getCurrentMana(), max: gs.getMaxMana(), ...s.stats, ...s.resources };
        },
    };
    app.load(doc);
    return app;
}

/** Some locations whose items give something (Omsi: mana too), and their items. */
const someLocations = (doc, n) => placedIn(doc).filter((l) => boostsOf(doc)[l.item.name]).slice(0, n).map((l) => l.name);
const itemsAt = (app, locations) => locations.map((l) => app.itemAt[l]);

/** An Omsi town with four items received online and `spent` mana spent. */
function omsiWithFour(spent = 0, connect = 'two') {
    const app = makeApp(OMSI, connect);
    app.connect();
    const at = someLocations(OMSI, 4);
    at.forEach((l) => app.accept(l));
    if (spent) app.gs.deductMana(spent);
    return { app, at, items: itemsAt(app, at) };
}
const savedLoop = (app) => JSON.parse(JSON.stringify(app.loop.getSerializableState()));

describe('the inputs are not vacuous', () => {
    it('four Omsi town items give mana and stats; the example\'s items give a stat or a resource', () => {
        const { items } = omsiWithFour();
        expect(items).toHaveLength(4);
        expect(manaOf(OMSI, items)).toBeGreaterThan(0);
        expect(totals(OMSI, items)).not.toEqual(totals(OMSI, []));
        const ex = placedIn(EXAMPLE).map((l) => l.item.name);
        expect(Object.keys(boostsOf(EXAMPLE)).some((i) => ex.includes(i))).toBe(true);
    });
});

describe.each([['two'], ['one']])('reconnects, a connect of %s update(s)', (connect) => {
    it.each([['the example', EXAMPLE], ['Omsi town', OMSI]])('%s: offline checks, connect, sent, two reconnects', (_, doc) => {
        const app = makeApp(doc, connect);
        const at = someLocations(doc, 4);
        const items = itemsAt(app, at);
        at.forEach((l) => app.offline(l));
        expect(app.now(), 'offline, before any connect: the first items count at once').toEqual(totals(doc, items));
        app.connect();
        expect(app.now(), 'connected: the items are away').toEqual(totals(doc, []));
        at.forEach((l) => app.accept(l));
        expect(app.now(), 'sent').toEqual(totals(doc, items));
        for (const n of [1, 2]) {
            app.connect();
            expect(app.now(), `reconnect ${n}`).toEqual(totals(doc, items));
        }
    });

    it.each([['the example', EXAMPLE], ['Omsi town', OMSI]])('%s: everything checked, three reconnects and a /sync', (_, doc) => {
        const app = makeApp(doc, connect);
        app.connect();
        const at = placedIn(doc).map((l) => l.name);
        at.forEach((l) => app.accept(l));
        const want = totals(doc, itemsAt(app, at));
        expect(app.now()).toEqual(want);
        for (const n of [1, 2, 3]) {
            app.connect();
            expect(app.now(), `reconnect ${n}`).toEqual(want);
        }
        app.sync();
        expect(app.now(), '/sync').toEqual(want);
    });

    it('the page opened on a room that already holds four items: the first loop has their mana, and so has the next', () => {
        const app = makeApp(OMSI, connect);
        const at = someLocations(OMSI, 4);
        const items = itemsAt(app, at);
        Object.assign(app.server, { checked: [...at], items: [...items] });
        app.connect();
        expect(app.now()).toEqual(totals(OMSI, items));
        app.gs.triggerLoopReset();
        expect(app.now()).toEqual(totals(OMSI, items));
    });
});

describe('offline checks whose items stay over a connect (stateManager/core/keptItems.js)', () => {
    const back = (app, at) => at.map((l) => ({ itemName: app.itemAt[l], locationNameToMark: l, senderSlot: 1, fromOwnLocation: true }));
    /** The client's one update: the server's checks and items, and the offline checks it lacks. */
    const login = (app, at) => app.sm.applyRuntimeState({
        serverCheckedLocationNames: [...app.server.checked], startingItemsFromServer: true, receivedItemsForProcessing: back(app, app.server.checked),
        offline: { checks: at.filter((l) => !app.server.checked.includes(l)), events: [] },
    });
    const confirm = (app, l) => {
        app.server.checked.push(l);
        app.sm.applyRuntimeState({ resetInventory: false, receivedItemsForProcessing: back(app, [l]) });
        app.sm.checkLocation(l, false, true);
    };

    it.each([['the example', EXAMPLE], ['Omsi town', OMSI]])('%s: no boost goes away before its check is confirmed, and none is given twice', (_, doc) => {
        const app = makeApp(doc);
        // In logic from the start, so the connect keeps them all.
        const at = placedIn(doc).filter((l) => boostsOf(doc)[l.item.name] && app.sm.getSnapshot().locationReachability[l.name] === 'reachable')
            .slice(0, 4).map((l) => l.name);
        expect(at.length).toBeGreaterThan(1);
        at.forEach((l) => app.offline(l));
        app.gs.deductMana(5);
        const want = totals(doc, itemsAt(app, at), { spent: 5 });
        expect(want).not.toEqual(totals(doc, [], { spent: 5 }));
        login(app, at);
        expect(app.now(), 'connected, nothing confirmed').toEqual(want);
        confirm(app, at[0]);
        expect(app.now(), 'one confirmed').toEqual(want);
        login(app, at);
        expect(app.now(), 'reconnect, one confirmed').toEqual(want);
        at.slice(1).forEach((l) => confirm(app, l));
        expect(app.now(), 'all confirmed').toEqual(want);
        login(app, at);
        expect(app.now(), 'reconnect, all confirmed').toEqual(want);
        app.gs.triggerLoopReset();
        expect(app.now(), 'the next loop').toEqual(totals(doc, itemsAt(app, at)));
    });
});

describe('inside a loop', () => {
    it('a second copy gives its boost once, at once; the next loop has both', () => {
        const app = makeApp(OMSI);
        app.connect();
        const all = placedIn(OMSI).map((l) => l.item.name);
        const item = all.find((i, n) => all.indexOf(i) !== n && boostsOf(OMSI)[i]?.mana > 0); // placed twice, so it stacks
        app.send(item);
        app.gs.deductMana(30);
        app.send(item);
        expect(app.now()).toEqual(totals(OMSI, [item, item], { spent: 30 }));
        app.gs.triggerLoopReset();
        expect(app.now()).toEqual(totals(OMSI, [item, item]));
    });

    it('mana spent before and while the items are away is spent once', () => {
        const { app, items } = omsiWithFour(25);
        app.connect(() => {
            expect(app.now()).toEqual(totals(OMSI, [], { spent: 25 }));
            app.gs.deductMana(15);
        });
        expect(app.now()).toEqual(totals(OMSI, items, { spent: 40 }));
    });

    it('a loop reset while the items are away: the base then, everything on return', () => {
        const { app, items } = omsiWithFour(25);
        app.connect(() => {
            app.gs.triggerLoopReset();
            expect(app.now()).toEqual(totals(OMSI, []));
        });
        expect(app.now()).toEqual(totals(OMSI, items));
    });

    it('more spent than the base: below 0 while away, a spend then takes nothing, and the pool is right on return', () => {
        const spent = OMSI.action_nodes[P].loop.mana + 20;
        const { app, items } = omsiWithFour(spent);
        expect(app.gs.getCurrentMana(), 'the spend was possible with the items').toBeGreaterThan(0);
        app.connect(() => {
            expect(app.gs.getCurrentMana()).toBe(-20);
            app.gs.deductMana(5);
            expect(app.gs.getCurrentMana()).toBe(-20);
        });
        expect(app.now()).toEqual(totals(OMSI, items, { spent }));
    });

    it('the same with a queue running: the loop ends once while away, and the next one has everything on return', () => {
        const { app, items } = omsiWithFour();
        app.gs.addCustomAction('explore');
        app.loop.startProcessing();
        app.loop._processFrame(1000);
        app.gs.currentMana = 20;
        const resets = () => app.events.filter((e) => e === 'loopState:loopReset').length;
        const before = resets();
        app.connect(() => { for (const t of [1016, 1032, 1048]) app.loop._processFrame(t); });
        expect(resets() - before).toBe(1);
        expect(app.now()).toEqual(totals(OMSI, items));
    });

    it('a resource spent, its item away: shown as 0 and not spendable; a grant counts; the true total returns', () => {
        const app = makeApp(EXAMPLE);
        app.connect();
        const [item, row] = Object.entries(boostsOf(EXAMPLE)).find(([, b]) => Object.values(b.resources).some((n) => n > 1));
        const [id, gives] = Object.entries(row.resources).find(([, n]) => n > 1);
        app.send(item);
        const spent = gives - 1;
        expect(app.ledger.apply({ resources: { [id]: -spent } }).ok).toBe(true);
        app.connect(() => {
            expect(app.ledger.getResource(id)).toBe(0);
            expect(app.ledger.snapshot().resources[id]).toBe(0);
            expect(app.ledger.apply({ resources: { [id]: -1 } })).toMatchObject({ ok: false, code: 'resource-below-zero' });
            app.rt.onItemGranted({ to: 'action_nodes', itemType: id, count: 1 });
        });
        expect(app.now()).toEqual(totals(EXAMPLE, [item], { loop: { [id]: 1 - spent } }));
    });

    it('the first snapshot after the first performance keeps the loop', () => {
        const app = makeApp(EXAMPLE);
        const node = app.rt.model.nodes.find((n) => n.limit > 1 && n.addRes.length);
        expect(app.rt.perform(node.id).ok).toBe(true);
        const mine = app.ledger.snapshot().resources;
        const [location] = someLocations(EXAMPLE, 1);
        app.offline(location);
        expect(app.rt.counts[app.rt.nodeIndex(node.id)]).toBe(1);
        expect(app.now()).toEqual(totals(EXAMPLE, [app.itemAt[location]], { loop: mine }));
    });

    // ⚖ the maintainer 2026-12-16 (298030fa-e503-4213-87d0-97cacb0c0d06): the wait or move is kept.
    it.each(['a move', 'a wait'])('%s before the first snapshot, nothing performed yet: clock, place and mana stay', (what) => {
        const app = makeApp(TRAVEL);
        const start = { clock: app.rt.clock, at: app.rt.at, mana: app.gs.getCurrentMana() };
        if (what === 'a move') {
            const exit = Object.values(TRAVEL.preset_sidecars[P]).map((e) => e.playable_payload.node_id).find((id) => app.rt.exitIndex(id) !== undefined && !app.rt.whyNotMove(id));
            expect(app.rt.moveNow(exit).completed).toBe(true);
            expect(app.rt.at).not.toBe(start.at);
        } else {
            // As Loops does it: the queue pays the wait, then says it is done.
            app.gs.deductMana(1);
            app.rt.onActionCompleted({ actionName: 'wait', params: { units: 1 } });
        }
        const then = { clock: app.rt.clock, at: app.rt.at, mana: app.gs.getCurrentMana() };
        expect(then.clock).toBeGreaterThan(start.clock);
        expect(start.mana - then.mana).toBe(then.clock - start.clock);
        app.connect();
        expect({ clock: app.rt.clock, at: app.rt.at, mana: app.gs.getCurrentMana() }).toEqual(then);
    });
});

describe('Load Game', () => {
    const SPENT = 50;

    it('gives back what the loop had; a reconnect after it changes nothing', () => {
        const { app, items } = omsiWithFour(SPENT);
        const save = savedLoop(app);
        app.gs.deductMana(30);
        app.loop.loadFromSerializedState(save);
        expect(app.now()).toEqual(totals(OMSI, items, { spent: SPENT }));
        app.connect();
        expect(app.now()).toEqual(totals(OMSI, items, { spent: SPENT }));
    });

    it.each([['two', 'before'], ['two', 'after'], ['one', 'before'], ['one', 'after']])(
        'the page opened again (a connect of %s), loaded %s the items arrive: the same pool', (connect, when) => {
            const { app, at, items } = omsiWithFour(SPENT, connect);
            const save = savedLoop(app);
            app.load(OMSI);
            Object.assign(app.server, { checked: [...at], items: [...items] });
            if (when === 'after') app.connect();
            app.loop.loadFromSerializedState(save);
            if (when === 'before') {
                expect(app.now()).toEqual(totals(OMSI, [], { spent: SPENT }));
                app.connect();
            }
            expect(app.now()).toEqual(totals(OMSI, items, { spent: SPENT }));
        });

    it('an item received after the save adds its mana', () => {
        const { app, items } = omsiWithFour(SPENT);
        const save = savedLoop(app);
        const next = app.itemAt[someLocations(OMSI, 5)[4]];
        app.send(next);
        app.loop.loadFromSerializedState(save);
        expect(app.now()).toEqual(totals(OMSI, [...items, next], { spent: SPENT }));
    });

    it('a save from before this (no `ownMana`) loads with 100, plus the items held', () => {
        const { app, items } = omsiWithFour(SPENT);
        const { ownMana, ...old } = savedLoop(app);
        expect(ownMana).toBe(OMSI.action_nodes[P].loop.mana - SPENT);
        app.loop.loadFromSerializedState({ ...old, currentMana: 7 });
        expect(app.gs.getCurrentMana()).toBe(100 + manaOf(OMSI, items));
    });

    it('gameState.serialize keeps the loop\'s own part too', () => {
        const { app, items } = omsiWithFour(SPENT);
        const data = JSON.parse(JSON.stringify(app.gs.serialize()));
        app.gs.deductMana(10);
        app.gs.deserialize(data);
        expect(app.now()).toEqual(totals(OMSI, items, { spent: SPENT }));
    });
});

describe('a world switch', () => {
    it.each([[false], [true]])('every world starts with its own numbers (a late snapshot of the old world: %s)', (late) => {
        const { app } = omsiWithFour(50);
        app.load(TIMED, { late });
        expect(app.now()).toEqual(totals(TIMED, []));
        app.connect();
        const [paper] = someLocations(TIMED, 1);
        app.accept(paper);
        expect(app.now()).toEqual(totals(TIMED, [app.itemAt[paper]]));

        app.load(PLAIN, { late });
        expect([app.gs.getCurrentMana(), app.gs.getMaxMana()]).toEqual([100, 100]);
        app.connect();
        app.send(Object.keys(boostsOf(OMSI))[0]);
        expect([app.gs.getCurrentMana(), app.gs.getMaxMana()], 'no table: an item raises the maximum only').toEqual([100, 100 + app.gs.manaPerItem]);

        for (const round of ['another world before', 'the same world again']) {
            app.load(OMSI, { late });
            expect([app.gs.getCurrentMana(), app.gs.getMaxMana()], round).toEqual([totals(OMSI, []).mana, totals(OMSI, []).max]);
            app.connect();
            const at = someLocations(OMSI, 4);
            at.forEach((l) => app.accept(l));
            expect(app.now(), round).toEqual(totals(OMSI, itemsAt(app, at)));
        }
    });
});

describe('"items add to max mana" switched off, and items without a row', () => {
    it('switching it moves the maximum only, through a reconnect too', () => {
        const { app, items } = omsiWithFour(50);
        const on = totals(OMSI, items, { spent: 50 });
        const off = { ...on, max: OMSI.action_nodes[P].loop.mana };
        app.gs.setIncludePerItemMaxMana(false);
        expect(app.now()).toEqual(off);
        app.connect();
        expect(app.now()).toEqual(off);
        app.gs.setIncludePerItemMaxMana(true);
        expect(app.now()).toEqual(on);
    });

    it('off: a loop starts without the items\' mana, and a reconnect does not bring it; a new item still gives its own', () => {
        const { app, items } = omsiWithFour();
        const base = OMSI.action_nodes[P].loop.mana;
        app.gs.setIncludePerItemMaxMana(false);
        app.gs.triggerLoopReset();
        app.connect(() => expect(app.gs.getCurrentMana()).toBe(base));
        expect(app.now()).toEqual({ ...totals(OMSI, items), mana: base, max: base });
        const next = app.itemAt[someLocations(OMSI, 5)[4]];
        app.send(next);
        expect(app.gs.getCurrentMana()).toBe(base + manaOf(OMSI, [next]));
        const save = savedLoop(app);
        app.gs.deductMana(5);
        app.loop.loadFromSerializedState(save);
        expect(app.gs.getCurrentMana(), 'and a save keeps it').toBe(base + manaOf(OMSI, [next]));
    });

    it('an item without a row raises the maximum at once and the pool from the next loop on', () => {
        const doc = structuredClone(OMSI);
        const withMana = Object.keys(boostsOf(doc)).filter((i) => boostsOf(doc)[i].mana > 0);
        const [plain, rowless] = withMana;
        const extra = doc.action_nodes[P].mana_per_item_default;
        delete doc.action_nodes[P].boosts[rowless];
        const app = makeApp(doc);
        app.connect();
        app.send(plain);
        app.gs.deductMana(30);
        app.send(rowless);
        const want = totals(doc, [plain], { spent: 30 });
        expect(app.now()).toEqual({ ...want, max: want.max + extra });
        app.connect();
        expect(app.now()).toEqual({ ...want, max: want.max + extra });
        app.gs.triggerLoopReset();
        const next = totals(doc, [plain]);
        expect(app.now()).toEqual({ ...next, mana: next.mana + extra, max: next.max + extra });
    });
});
