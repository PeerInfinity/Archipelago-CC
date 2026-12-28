/**
 * seedlingWasmPlayback ⛓ MID-ROOM REPLAN — the engine's DELIVERY GATE (⚖ the user, 2026-10-03: an item that
 * arrives mid-room, from another player too, is replanned IN the room; never by leaving and re-entering it).
 *
 * The game is a FAKE over W1's recorded house arrival (`seedlingDemo/fixtures/wasm-arrival-p4g.json`) that
 * drains a plan a few rows per read and honours `botHold` (a frozen tape drains nothing); the adapter is a
 * fake delivery handle (`{setItemGate, writesOf, inventory, push}`) whose `push()` writes what the gate
 * returns. The SOLVE is real (the in-place service over the vanilla map). The live witness is
 * `scripts/procgen/probe-seedling-wasm-midroom-replan.mjs`.
 *
 * ── THE MUTATION LIST (run during development, each row's catcher named) ──
 *
 *   m1 the gate off (`gateFilter` returns the live inventory: the item written mid-tape)
 *        -> 'a delivery while a plan PLAYS: …' reds (the item reaches the game before any freeze)
 *   m2 the replan without the item staged (`room.staging` left as the arrival read it)
 *        -> 'a delivery while a plan PLAYS: …' and 'a delivery into the HELD room …' red
 *   m3 the hold never released (a refused delivery leaves `botHold("on")` standing)
 *        -> 'a delivery the model cannot take …' reds (the plan never drains on)
 *   ⛓ SLOTS CONSUMER (measured, restored md5-identical):
 *   s1 the slot-lag check off (`ship()` never asks `firstTickSlotRefusal`) -> 'the SLOT LAG …' reds (1)
 *   s2 the delivery re-stage without the game's array (`stageItems` with no `slots`) -> 'two slot items …' reds (1)
 *   s3 the arrival stages no slot array -> 13 red over this file + `wasmArrival.test.js`
 *   (s1's catcher moved with ⛓ HELD SLOT LEAD: a held slot delivery now ships an idle lead tick, so a continuation's
 *    X is never its first tick; the guard still covers the ARRIVAL ship, unit-pinned in `wasmDelivery.test.js`.)
 *   ⛓ HELD SLOT LEAD:
 *   h1 the lead off in `deliverHeld` -> 'a held SLOT delivery …' + 'the SLOT LAG …' red (2)
 *   h2 the lead off in the mid-tape `admit` -> 'a MID-TAPE slot delivery …' reds
 *   h3 the lead set on ANY held delivery (no slot check) -> 'a held NON-slot delivery …' reds
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createWasmPlayback, QUEUE_WAIT_MS, SELF_CHECK_SETTLE_MS } from './seedlingWasmPlayback.js';
import { indexLevels } from '../seedlingDemo/atlasSource.js';
import { createInPlaceProduceService } from '../seedlingDemo/wasmWalkTape.js';
import { appendInventorySlots } from '../seedlingDemo/tapeFormat.js';
import { createRunForStaging } from '../seedlingDemo/tapeRunner.js';
import { SHIPPED_RNG } from '../seedlingDemo/wasmPlayback.js';
import { atlasLevelSource } from '../seedlingDemo/levelSource.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../../..');
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const RECORDED = readJson('frontend/modules/seedlingDemo/fixtures/wasm-arrival-p4g.json').arrivals;
const RECORDS = indexLevels(readJson('frontend/modules/flashPanel/atlases/seedling-map.json'));
const HOUSE = 86;
const A = RECORDED.find((a) => a.label.startsWith('A ') && a.status.level === HOUSE);
const CHEST = { kind: 'location', level: HOUSE, tag: 0, entityType: 'chest', name: 'Starting House - Chest' };
const DOOR = { kind: 'exit', level: HOUSE, tiles: [[3, 4]], name: 'exit_S' };

/** The panel's inventory → write mapping, cut down to the items these rows deliver (a key writes nothing). */
const WRITES = { 'Progressive Sword': 'hasSword', 'Progressive Shield': 'hasShield', Fire: 'hasFire', 'Ghost Spear': 'hasSpear',
    'Ghost Sword': 'hasGhostSword' };
const writesOf = (counts) => Object.entries(counts).filter(([n, c]) => c > 0 && WRITES[n]).map(([n]) => ({ property: WRITES[n], value: true }));
/** ⛓ KEY DELIVERY — and the keys as the shipped config writes them: `Main.hasKeySet(i, true)`, declaring `save.keys`. */
const KEY_INDEX = { 'Red Key': 0, 'Green Key': 1 };
const keyWritesOf = (counts) => [...writesOf(counts), ...Object.entries(counts).filter(([n, c]) => c > 0 && n in KEY_INDEX)
    .map(([n]) => ({ invocation: 'method_call', path: [{ class: 'Main' }], method: 'hasKeySet', args: [KEY_INDEX[n], true],
        observed: { property: 'keyMask', bit: KEY_INDEX[n] }, save_array: 'keys', index: KEY_INDEX[n] }))];
const boolKeys = (idx) => Array.from({ length: 5 }, (_, i) => (idx ?? []).includes(i));

function manualTimers() {
    let q = [];
    let id = 0;
    return {
        setTimeout(fn, ms) { q.push({ id: ++id, fn, ms }); return id; },
        clearTimeout(h) { q = q.filter((t) => t.id !== h); },
        run(max = 5000) {
            let n = 0;
            while (q.length && n < max) { const t = q.shift(); t.fn(); n += 1; }
            return n;
        },
    };
}

/** A game over the recorded house arrival whose plan tapes drain `chunk` rows per read and stop while frozen. */
function fakeGame({ chunk = 4, items = {}, slots = [], status = {}, keys = [], clearAt = null } = {}) {
    const baseline = { ...A.seam.beginEntry, 'save.time': A.seam.beginEntry['save.time'] - 100, 'rng.gameplay': 1 };
    const g = {
        be: baseline, held: false, armed: false, finished: false, frozen: false, tape: null, rows: null, drained: 0, tick: 0,
        pos: null, seq: 0, calls: [], tapes: [], cleared: false,
        items: { ...A.status.items, ...items }, slots: [...slots], keys: boolKeys(keys),
        land() { g.be = A.seam.beginEntry; },
        botSeam() { return JSON.stringify({ beginEntry: g.be, latched: false }); },
        botStatus() {
            const keys = g.armed && g.tape && g.tick >= 1 ? heldAt(g.tape, g.tick - 1) : [];
            return JSON.stringify({ ...A.status, ...status, game_time: g.be['save.time'], items: { ...g.items }, inventory_slots: [...g.slots],
                save: { ...A.status.save, keys: [...g.keys] },
                // ⛓ SERVED LOCATION — the chest's own check: its flag clears once `clearAt` rows have drained (and stays)
                ...(g.cleared || (clearAt !== null && g.armed && g.drained >= clearAt) ? (g.cleared = true, { persistence_cleared: [{ level: HOUSE, tag: 0 }] }) : {}),
                ...(g.pos ? { level: g.pos.level, x: g.pos.x, y: g.pos.y } : {}),
                input: { ...A.status.input, held: keys, t: g.tick - 1 },
                held: g.held, armed: g.armed, finished: g.finished, frozen: g.frozen, tick: g.tick, error: '' });
        },
        readState() { return JSON.stringify({ freezeObjects: false, ...A.state, ...g.items, pendingCheck: g.seq ? `${g.seq}|86|0|0` : '' }); },
        botLevelSet() { return JSON.stringify({ start_level: 0 }); },
        botMobiles() { return undefined; },
        botHold(arg) { g.calls.push(`botHold:${arg}`); g.frozen = arg === 'on'; return 'ok'; },
        botLoadTape(json) { g.calls.push('botLoadTape'); g.tape = JSON.parse(json); g.tapes.push(g.tape); g.armed = false; return 'ok'; },
        botStart() {
            g.calls.push('botStart');
            g.seq += g.tape.persistence.length;
            // `Bot.as`'s R5 save-array block: every host tape boot RESETS the keys to the tape's declaration.
            if (g.tape.save) g.keys = boolKeys(g.tape.save.keys);
            g.held = false;
            g.frozen = false;
            g.tick = 0;
            g.drained = 0;
            if (g.tape.tick_count === 0) { g.armed = false; g.finished = true; g.held = !!g.tape.hold; } else { g.armed = true; g.finished = false; }
            // A continuation behind a LEAD tick is one tick longer than its solve's rows: its first row is where the player stands.
            if (g.rows && g.pos && g.tape.tick_count === g.rows.length) g.rows = [{ ...g.pos, t: 0 }, ...g.rows.map((r, t) => ({ ...r, t: t + 1 }))];
            return 'ok';
        },
        botReset() { g.calls.push('botReset'); g.held = false; g.armed = false; g.frozen = false; g.be = baseline; g.pos = null; return 'ok'; },
        botDrain() {
            if (!g.armed || g.frozen || !g.rows) return JSON.stringify({ ticks: [] });
            const ticks = g.rows.slice(g.drained, g.drained + chunk);
            g.drained += ticks.length;
            g.tick = Math.min(g.drained, g.tape.tick_count);
            // After k rows (0..k-1) the player stands where row k says (the game's measured semantics).
            if (ticks.length) g.pos = g.rows[Math.min(g.drained, g.rows.length - 1)];
            if (g.drained >= g.rows.length) { g.armed = false; g.finished = true; g.held = !!g.tape.hold; }
            return JSON.stringify({ ticks, transitions: [] });
        },
    };
    return g;
}

/** The keys a game-visible tape holds at tick `t` (its spans `[from, to)`). */
function heldAt(tape, t) {
    const out = new Set();
    for (const i of tape.inputs ?? []) if (i.from <= t && t < i.to) out.add(i.key);
    return [...out];
}

/** A fake panel adapter: the live AP inventory, the gate the engine installs, and the writes a push makes. */
function fakeDelivery(game, live = {}, { keys = false, writeKeys = true, selfChecks = false } = {}) {
    const wo = keys ? keyWritesOf : writesOf;
    const d = {
        live: { ...live }, gate: null, gateCalls: 0, pushes: 0,
        setItemGate(fn) { d.gate = typeof fn === 'function' ? fn : null; },
        writesOf: wo,
        inventory() { return { ...d.live }; },
        /** One adapter push: the gate's answer is what the game receives. */
        push() {
            d.pushes += 1;
            const inv = d.gate ? (d.gateCalls += 1, d.gate({ ...d.live })) : d.live;
            for (const w of wo(inv)) {
                if (w.method === 'hasKeySet') { if (writeKeys) game.keys[w.args[0]] = true; } else game.items[w.property] = w.value;
            }
            // the frame's tail (`addItemsFromSave`): a slot item is APPENDED to the game's array
            game.slots = appendInventorySlots(game.slots, game.items).slots;
        },
        receive(name) { d.live[name] = (d.live[name] ?? 0) + 1; },
        /** ⛓ DELIVERY TICK — the state manager's checked set (`checked` only when the row asks for it). */
        checkedSet: new Set(),
        /** The check's round trip completes: the location is checked and its item (if ours) is in the inventory. */
        settle(location, item = null) { d.checkedSet.add(location); if (item) d.receive(item); },
    };
    if (selfChecks) d.checked = (name) => d.checkedSet.has(name);
    return d;
}

function setup({ game: gopts = {}, live = {}, decline = false, editPlan = null, keys = false, writeKeys = true, selfChecks = false, glue = false } = {}) {
    const game = fakeGame(gopts);
    const timers = manualTimers();
    const delivery = fakeDelivery(game, live, { keys, writeKeys, selfChecks });
    const inner = createInPlaceProduceService();
    const seen = [];
    const service = {
        start(request) {
            const h = inner.start(request);
            if (decline && seen.length > 0) h.result = { ok: false, kind: 'refusal', message: 'declined (the test)' };
            if (editPlan && h.result.ok) h.result = { ...h.result, plan: editPlan(h.result.plan, seen.length) };
            seen.push({ request, result: h.result });
            if (h.result.ok) game.rows = h.result.plan.expected.map((r, t) => ({ t, level: r.level, x: r.x, y: r.y }));
            return { ...h, startedAt: 0 };
        },
        warm() {}, dispose() {},
    };
    const failures = [];
    const dones = [];
    const teleports = [];
    const logs = [];
    let t = 0;
    // ⛓ ARRIVAL HOLD (§5.124) — the glue's swap state, mutable (a test bumps `pushes` for a redirect it lands)
    const swap = { marks: [], queued: 0, pushedOn: null, pushes: 0 };
    const engine = createWasmPlayback({
        getGame: () => game, teleport: (p) => { teleports.push({ ...p, afterCall: game.calls.length }); game.land(); return true; }, records: RECORDS, solveService: service, timers,
        now: () => (t += 1), getDelivery: () => delivery, onFailed: (r) => failures.push(r), onDone: (x) => dones.push(x),
        log: (m) => logs.push(m),
        // ⛓ CROSS-LEVEL END — `glue`: the glue query answers CLEAR (no redirect in flight), so arrivals are held between goals.
        ...(glue ? { getSwapState: () => ({ ...swap }) } : {}),
    });
    const runUntil = (pred, max = 4000) => { for (let i = 0; i < max && !pred(); i++) timers.run(1); };
    return { engine, game, timers, delivery, seen, failures, dones, runUntil, teleports, logs, swap };
}

describe('the cover comes while the bot plays (`flashPanelUI._standStill`: `stop()`, then the panel\'s own `botHold("on")`)', () => {
    it.each([
        ['a tape plays', () => {}],
        ['a delivery is held back, its gate timer still to run', (e) => { e.delivery.receive('Progressive Sword'); e.delivery.push(); }],
        ['a delivery is under way, the room frozen for it', (e) => { e.delivery.receive('Progressive Sword'); e.delivery.push(); e.runUntil(() => e.game.frozen); expect(e.game.frozen).toBe(true); }],
    ])('%s: after it nothing of the playback holds, lets go or starts anything, and a late stop() neither; the game stays held', (_what, before) => {
        const e = setup({ live: { 'Red Key': 1 } });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 24);
        before(e);
        e.engine.stop();
        e.game.botHold('on');
        const n = e.game.calls.length;
        e.timers.run();
        e.delivery.receive('Progressive Shield'); e.delivery.push(); // the adapter's own push writes it: no gate is left
        e.timers.run();
        e.engine.stop();
        e.timers.run();
        expect([e.game.calls.slice(n), e.game.frozen, e.delivery.gate]).toEqual([[], true, null]);
    });
});

describe('⛓ MID-ROOM REPLAN — the delivery gate', () => {
    it('a delivery while a plan PLAYS: held back, the room FROZEN, the item written, re-staged at the arrival, replanned from the frozen tick behind a lead tick', () => {
        const e = setup({ live: { 'Red Key': 1 } });
        expect(e.engine.walkTo(CHEST).ok).toBe(true);
        expect(e.delivery.gate).toBeTypeOf('function');
        // (the chest plan holds `up` over ticks 26..30: the freeze's own drain lands it inside that span)
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 24);
        expect(e.engine.status().phase).toBe('playing');
        // Another player's sword arrives; the adapter pushes: the GATE holds it back.
        e.delivery.receive('Progressive Sword');
        e.delivery.push();
        expect(e.game.items.hasSword).toBe(false);
        expect(e.engine.status().gate).toEqual({ pending: true, deferred: null });
        e.runUntil(() => e.engine.stats.deliveries.length > 0);
        const k = e.engine.stats.deliveries[0].tick;
        expect(k).toBeGreaterThanOrEqual(24);
        e.timers.run();
        expect(e.failures).toEqual([]);
        // Frozen, then written, then ONE new tape over the frozen one: no reset in between.
        const tail = e.game.calls.slice(e.game.calls.indexOf('botHold:on'));
        expect(tail.slice(0, 3)).toEqual(['botHold:on', 'botLoadTape', 'botStart']);
        expect(e.game.items.hasSword).toBe(true);
        const row = e.engine.stats.deliveries[0];
        expect(row).toMatchObject({ phase: 'playing', outcome: 'replanned', items: [{ property: 'hasSword', from: false, to: true }] });
        expect(Number.isFinite(row.freezeMs) && Number.isFinite(row.landMs)).toBe(true);
        // The continuation: the arrival WITH the sword staged, the frozen prefix (+ the lead tick) as S0's prefix.
        const cont = e.seen[1].request;
        expect(cont.staging.seam.items.hasSword).toBe(true);
        expect(cont.perTick).toHaveLength(k + row.lead.length);
        expect(row.heldKeys).toEqual(['up']);
        expect(row.lead).toEqual([['up']]);
        const tape = e.game.tapes.at(-1);
        for (const key of row.heldKeys) expect(heldAt(tape, 0)).toContain(key);
        expect(e.engine.stats.heldChecks.at(-1)).toMatchObject({ frozen: true, equal: true, shipped: k });
        expect(e.dones.map((d) => [d.goal.name, d.continuation, d.prefix])).toEqual([[CHEST.name, true, k]]);
        expect(e.engine.stats.forcedBy).toEqual({ 'cold-start': 1 });
        expect(e.engine.stats.history.map((h) => h.outcome)).toEqual(['interrupted', 'done']);
    });

    it('a delivery the game cannot SEE (a Seal: no write) is admitted at once: no freeze', () => {
        const e = setup();
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 12);
        e.delivery.receive('Seal');
        e.delivery.push();
        expect(e.engine.status().gate).toEqual({ pending: false, deferred: null });
        e.timers.run();
        expect(e.game.calls.filter((c) => c.startsWith('botHold'))).toEqual([]);
        expect(e.engine.stats.deliveries).toEqual([]);
        expect(e.dones).toHaveLength(1);
    });

    it('⛓ SLOTS CONSUMER — a LATE slot (Fire held [1], the sword delivered mid-plan): replanned in the game\'s order, the re-stage carries its array', () => {
        // The game's slots become [1, 0]; the model, staged over [1], appends the sword as the game does (was: deferred, `slot-order`).
        const e = setup({ game: { items: { hasFire: true }, slots: [1] }, live: { Fire: 1 } });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 24);
        expect(e.seen[0].request.staging.inventory_slots).toEqual([1]);
        e.delivery.receive('Progressive Sword');
        e.delivery.push();
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.deliveryDeferred).toEqual([]);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'playing', outcome: 'replanned' });
        expect(e.game.slots).toEqual([1, 0]);
        const cont = e.seen[1].request;
        expect(cont.staging.inventory_slots).toEqual([1]);
        expect(createRunForStaging(cont.staging, atlasLevelSource()).inventorySlots).toEqual([1, 0]);
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, true]]);
    });

    it('a delivery the model cannot take mid-run (a fusion moves the selected slot) waits out the room: the tape resumes, named', () => {
        // The sword and the spear held ([0, 3], primary 1); the ghost sword fuses them: [4], primary 1 % 1 = 0. The model,
        // re-staged over [0, 3], fuses at construction, so its FIRST row's primary is not the game's: `build` names it.
        const e = setup({ game: { items: { hasSword: true, hasSpear: true }, slots: [0, 3], status: { primary: 1 } },
            live: { 'Progressive Sword': 1, 'Ghost Spear': 1 } });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 16);
        e.delivery.receive('Ghost Sword');
        e.delivery.push();
        e.runUntil(() => e.engine.stats.deliveryDeferred.length > 0);
        expect(e.engine.stats.deliveryDeferred[0]).toMatchObject({ clause: 'build', at: 'playing' });
        expect(e.game.calls.slice(-2)).toEqual(['botHold:on', 'botHold:off']);
        expect(e.game.frozen).toBe(false);
        e.timers.run(3000);
        expect(e.failures).toEqual([]);
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false]]); // the SAME tape, finished
        expect(e.game.items.hasGhostSword).toBe(false); // still held back: the room is the same
        expect(e.engine.status().gate).toMatchObject({ pending: true, deferred: { clause: 'build' } });
        e.engine.stop();
        expect(e.delivery.gate).toBeNull();
        e.delivery.push();
        expect(e.game.items.hasGhostSword).toBe(true); // outside bot driving: as before
    });

    it('a delivery into the HELD room (between goals) lands at once and the next goal is solved from it', () => {
        const e = setup();
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.engine.status().phase).toBe('held');
        e.delivery.receive('Progressive Shield');
        e.delivery.push();
        e.timers.run(200);
        expect(e.game.items.hasShield).toBe(true);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'held', outcome: 'staged' });
        expect(e.game.calls.filter((c) => c.startsWith('botHold'))).toEqual([]);
        e.engine.walkTo(DOOR);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.seen.at(-1).request.staging.seam.items.hasShield).toBe(true);
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false], [DOOR.name, true]]);
    });

    it('the SLOT LAG: Fire delivered into the held room fills slot 0 one frame late — a continuation pressing X there first plays it behind the idle LEAD tick (⛓ HELD SLOT LEAD; was: falls back, `delivery-first-tick`)', () => {
        // Nothing held: [] with primary 0 (past the end: reads 0, the sword's id); Fire makes it [1] (slot 0 = Fire).
        // ⛓ SLOTS CONSUMER: re-staged from the lag at primary 0 on an EMPTY array — the chest plan presses nothing
        // without a weapon, so staging Fire moves no prefix tick (the spear over [0] at primary 1 now changed the
        // prefix's dash presses: getItem's out-of-range index reads the sword, the staged spear's slot does not).
        const e = setup({ game: { items: {}, slots: [], status: { primary: 0 } },
            editPlan: (plan, n) => (n === 1 ? { ...plan, solution: [new Set(['primary', ...plan.solution[0]]), ...plan.solution.slice(1)] } : plan) });
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.engine.status().phase).toBe('held');
        expect(e.seen[0].result.plan.solution.some((h) => h.has('primary'))).toBe(false);
        e.delivery.receive('Fire');
        e.delivery.push();
        e.timers.run(200);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'held', outcome: 'staged' });
        e.engine.walkTo(DOOR);
        e.timers.run(3000);
        // ⛓ HELD SLOT LEAD — the idle lead tick's tail appends Fire, so the plan's own first tick (its X) is tape t=1.
        expect(e.engine.stats.fallbacks.map((f) => f.kind)).not.toContain('delivery-first-tick');
        expect(e.failures).toEqual([]);
        const tape = e.game.tapes.at(-1);
        expect(heldAt(tape, 0)).toEqual([]);
        expect(heldAt(tape, 1)).toContain('primary');
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false], [DOOR.name, true]]);
    });

    it('⛓ SLOTS CONSUMER — two slot items into the held room (Fire, then the sword): each re-stage carries the game\'s array as it stood, so the model holds [1, 0]', () => {
        const e = setup();
        e.engine.walkTo(CHEST);
        e.timers.run();
        e.delivery.receive('Fire');
        e.delivery.push();
        e.timers.run(200);
        e.delivery.receive('Progressive Sword');
        e.delivery.push();
        e.timers.run(200);
        expect(e.engine.stats.deliveries.map((d) => d.outcome)).toEqual(['staged', 'staged']);
        expect(e.game.slots).toEqual([1, 0]);
        e.engine.walkTo(DOOR);
        e.timers.run();
        expect(e.failures).toEqual([]);
        const staging = e.seen.at(-1).request.staging;
        expect(staging.inventory_slots).toEqual([1]);
        expect(createRunForStaging(staging, atlasLevelSource()).inventorySlots).toEqual([1, 0]);
    });

    it('a replan the solver DECLINES while frozen: the interrupted plan RESUMES (the item changes none of its ticks) — no re-entry', () => {
        const e = setup({ decline: true });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 20);
        e.delivery.receive('Progressive Shield');
        e.delivery.push();
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ outcome: 'resumed' });
        expect(e.engine.stats.deliveries[0].why).toMatch(/declined/);
        expect(e.game.calls.filter((c) => c === 'botHold:off')).toHaveLength(1);
        expect(e.game.calls.filter((c) => c === 'botLoadTape')).toHaveLength(2); // the freeze + the plan: nothing re-shipped
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false]]);
        expect(e.engine.stats.forcedBy).toEqual({ 'cold-start': 1 });
        expect(e.game.items.hasShield).toBe(true);
    });

    it('an engine without the gate handle (W4/W5\'s own engines) installs nothing and plays as before', () => {
        const game = fakeGame();
        const timers = manualTimers();
        const inner = createInPlaceProduceService();
        const engine = createWasmPlayback({
            getGame: () => game, teleport: () => { game.land(); return true; }, records: RECORDS, timers,
            solveService: { start(r) { const h = inner.start(r); if (h.result.ok) game.rows = h.result.plan.expected.map((x, t) => ({ t, ...x })); return { ...h, startedAt: 0 }; }, warm() {}, dispose() {} },
        });
        engine.walkTo(CHEST);
        timers.run();
        expect(engine.status().gate).toBeNull();
        expect(engine.stats.done).toBe(1);
    });
});

/**
 * ⛓ WASM EQUIPS — the engine ships a plan's slot selections (`plan.equipsAt`) as the tape's `equips`, indexes them
 * by the room's shipped ticks for every later shadow, and shifts them by a frozen continuation's LEAD tick. The
 * plans here carry an injected selection of the sword's own slot (a no-op on the model: the house arrival's real
 * plans select nothing); the real BURN plan's two selections are `seedlingDemo/wasmEquips.test.js`.
 *
 *   e1 equips dropped (`shippedTape` without `equips`)              -> 'the plan tape carries …' reds
 *   e2 a continuation's room equips unshifted (offset 0, not the room's shipped ticks) -> '… the room's ticks' reds
 *   e3 the lead tick not counted (`equipsAt` not shifted in `ship`)  -> '… behind the LEAD tick' reds
 */
describe('⛓ WASM EQUIPS — the engine ships the solver\'s slot selections', () => {
    const SWORD = { hasSword: true };
    const withEquip = (plan, t) => ({ ...plan, equipsAt: new Map([[t, 0]]), equipItems: new Map([[t, { ...SWORD }]]) });
    const sword = { game: { items: SWORD, slots: [0] }, live: { 'Progressive Sword': 1 } };

    it('the plan tape carries the plan\'s `equips`; the next goal\'s continuation replays them at the room\'s ticks, and its own land after them', () => {
        const e = setup({ ...sword, editPlan: (plan, n) => withEquip(plan, n === 0 ? 5 : 2) });
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.failures).toEqual([]);
        const chestTape = e.game.tapes.find((t) => t.tick_count > 0);
        expect(chestTape.equips).toEqual([{ t: 5, slot: 0 }]);
        const chestTicks = chestTape.tick_count;
        e.engine.walkTo(DOOR);
        e.runUntil(() => e.engine.status().phase === 'playing');
        const cont = e.seen[1].request;
        expect(cont.perTick).toHaveLength(chestTicks);
        expect([...cont.equips]).toEqual([[5, 0]]);
        expect(e.game.tapes.at(-1).equips).toEqual([{ t: 2, slot: 0 }]);
        // While the door plays, the room's selections are indexed by its shipped ticks (the chest's, then the door's).
        expect(e.engine.room.equips).toEqual([{ t: 5, slot: 0 }, { t: chestTicks + 2, slot: 0 }]);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false], [DOOR.name, true]]);
    });

    it('a delivery-frozen continuation: the re-solve\'s equips ship behind the LEAD tick (t + 1) and index the room after the frozen prefix', () => {
        // The first test's freeze (the chest plan holds `up` over 26..30); the delivered sword makes slot 0 selectable.
        const e = setup({ live: { 'Red Key': 1 }, editPlan: (plan, n) => (n === 1 ? withEquip(plan, 3) : plan) });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 24);
        e.delivery.receive('Progressive Sword');
        e.delivery.push();
        e.timers.run();
        expect(e.failures).toEqual([]);
        const row = e.engine.stats.deliveries[0];
        expect(row).toMatchObject({ outcome: 'replanned', lead: [['up']] });
        expect(e.seen[1].request.equips).toBeNull();
        expect(e.game.tapes.at(-1).equips).toEqual([{ t: 4, slot: 0 }]);
        expect(e.engine.room.equips).toEqual([{ t: row.tick + 4, slot: 0 }]);
    });

    it('⛓ SLOTS CONSUMER — Fire first (the game\'s [1, 0]): the arrival stages the array and the plan\'s selection of the sword\'s slot 1 SHIPS (was refused, `slotOrderRefusal`)', () => {
        const kit = { hasSword: true, hasFire: true };
        const e = setup({ game: { items: kit, slots: [1, 0] },
            editPlan: (plan) => ({ ...plan, equipsAt: new Map([[5, 1]]), equipItems: new Map([[5, kit]]) }) });
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.seen[0].request.staging.inventory_slots).toEqual([1, 0]);
        expect(e.game.tapes.find((t) => t.tick_count > 0).equips).toEqual([{ t: 5, slot: 1 }]);
        expect(e.dones).toHaveLength(1);
    });

    it('an UNOWNED slot (past the end of the game\'s array) is refused BY NAME before the plan ships', () => {
        const kit = { hasSword: true, hasFire: true };
        const e = setup({ game: { items: kit, slots: [1, 0] },
            editPlan: (plan) => ({ ...plan, equipsAt: new Map([[5, 2]]), equipItems: new Map([[5, kit]]) }) });
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.failures).toHaveLength(1);
        expect(JSON.stringify(e.failures[0])).toMatch(/the plan tape was not shipped — the plan selects slot 2 at tick 5, and the game will hold 2 slot\(s\) \[1,0\] — an UNOWNED slot/);
        expect(e.game.tapes.filter((t) => t.tick_count > 0)).toEqual([]);
    });
});

describe('⛓ HELD SLOT LEAD — a slot item delivered into a HELD room: the next plan starts behind ONE idle lead tick', () => {
    // Seed 2's L12 stall (diagnosis 2026-11-17): Fire held [1], the Sword delivered into the held room, and the next
    // continuation selects slot 1 at its tick 0 — the game's tail had not appended the Sword yet ("equip at tick 0
    // selected slot 1 but the inventory holds 1 item(s)"). The idle lead tick runs that tail first.
    const kit = { hasSword: true, hasFire: true };
    const fireHeld = { game: { items: { hasFire: true }, slots: [1] }, live: { Fire: 1 } };
    const equipAt0 = (plan, n) => (n === 1 ? { ...plan, equipsAt: new Map([[0, 1]]), equipItems: new Map([[0, kit]]) } : plan);

    it('a held SLOT delivery (the Sword after Fire): the continuation is solved behind the idle tick and its t0 equip ships at t=1', () => {
        const e = setup({ ...fireHeld, editPlan: equipAt0 });
        e.engine.walkTo(CHEST);
        e.timers.run();
        const chestTicks = e.engine.room.shipped.length;
        e.delivery.receive('Progressive Sword');
        e.delivery.push();
        e.timers.run(200);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'held', outcome: 'staged' });
        expect(e.game.slots).toEqual([1, 0]);
        e.engine.walkTo(DOOR);
        e.runUntil(() => e.engine.status().phase === 'playing');
        // the solve's prefix carries the idle tick; the tape opens with it, the equip and every key moved by 1
        expect(e.seen[1].request.perTick).toHaveLength(chestTicks + 1);
        expect([...e.seen[1].request.perTick.at(-1)]).toEqual([]);
        const tape = e.game.tapes.at(-1);
        expect(tape.equips).toEqual([{ t: 1, slot: 1 }]);
        expect(heldAt(tape, 0)).toEqual([]);
        expect(tape.tick_count).toBe(e.seen[1].result.plan.solution.length + 1);
        expect(e.engine.room.equips).toEqual([{ t: chestTicks + 1, slot: 1 }]);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false], [DOOR.name, true]]);
    });

    it('a held NON-slot delivery (the Shield): no lead — the continuation starts at the held tick, its t0 equip at t=0 (unchanged)', () => {
        const fire = { hasFire: true };
        const e = setup({ ...fireHeld, editPlan: (plan, n) => (n === 1 ? { ...plan, equipsAt: new Map([[0, 0]]), equipItems: new Map([[0, fire]]) } : plan) });
        e.engine.walkTo(CHEST);
        e.timers.run();
        const chestTicks = e.engine.room.shipped.length;
        e.delivery.receive('Progressive Shield');
        e.delivery.push();
        e.timers.run(200);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'held', outcome: 'staged' });
        expect(e.engine.room.lead ?? null).toBeNull();
        e.engine.walkTo(DOOR);
        e.runUntil(() => e.engine.status().phase === 'playing');
        expect(e.seen[1].request.perTick).toHaveLength(chestTicks);
        expect(e.game.slots).toEqual([1]);
        expect(e.game.tapes.at(-1).equips).toEqual([{ t: 0, slot: 0 }]);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.fallbacks).toEqual([]);
    });

    it('a MID-TAPE slot delivery frozen where the tape holds NO key: the replan gets the idle lead tick (`lead [[]]`, was none)', () => {
        // The chest plan holds nothing at the freeze reached from 12 drained rows (measured: heldKeys []).
        const e = setup(fireHeld);
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 12);
        e.delivery.receive('Progressive Sword');
        e.delivery.push();
        e.timers.run();
        expect(e.failures).toEqual([]);
        const row = e.engine.stats.deliveries[0];
        expect(row).toMatchObject({ phase: 'playing', outcome: 'replanned', heldKeys: [], lead: [[]] });
        expect(e.seen[1].request.perTick).toHaveLength(row.tick + 1);
        expect(heldAt(e.game.tapes.at(-1), 0)).toEqual([]);
        expect(e.dones.map((d) => [d.goal.name, d.continuation, d.prefix])).toEqual([[CHEST.name, true, row.tick]]);
    });
});

describe('⛓ KEY DELIVERY — an AP key reaches the game: the gate, the staging, the tape declaration', () => {
    it('a KEY while a plan PLAYS: held back, the room FROZEN, `save.keys` lands, re-staged at the arrival, replanned', () => {
        const e = setup({ keys: true });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 24);
        e.delivery.receive('Red Key');
        e.delivery.push();
        expect(e.game.keys[0]).toBe(false);                                 // a key is a delivery the game SEES now
        expect(e.engine.status().gate).toEqual({ pending: true, deferred: null });
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.game.keys[0]).toBe(true);
        const row = e.engine.stats.deliveries[0];
        expect(row).toMatchObject({ phase: 'playing', outcome: 'replanned', items: [], save: [{ array: 'keys', index: 0 }] });
        expect(e.seen[1].request.staging.save.keys).toEqual([0]);           // the continuation's arrival holds it
        expect(e.game.tapes.at(-1).save.keys).toEqual([0]);                 // and the shipped tape declares it
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, true]]);
    });

    it('⛓ SERVED LOCATION — the goal\'s OWN key delivered AT contact (its flag already cleared): no freeze, no re-solve; the tape ends, the goal is DONE, the key lands in the held room', () => {
        const e = setup({ keys: true, game: { clearAt: 20 } });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 24);
        e.delivery.receive('Red Key');
        e.delivery.push();
        expect(e.game.keys[0]).toBe(false);                                 // still held back while the tape plays
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.game.calls.filter((c) => c.startsWith('botHold'))).toEqual([]);
        expect(e.seen).toHaveLength(1);                                     // the goal was never solved again
        expect(e.engine.stats.deliveryServed).toEqual([{ level: HOUSE, goal: CHEST.name, tick: expect.any(Number) }]);
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false]]);
        expect(e.engine.stats.history.map((h) => h.outcome)).toEqual(['done']);
        expect(e.engine.stats.forcedBy).toEqual({ 'cold-start': 1 });
        expect(e.engine.status().phase).toBe('held');
        expect(e.game.keys[0]).toBe(true);
        expect(e.engine.stats.deliveries).toEqual([expect.objectContaining({ phase: 'held', outcome: 'staged', save: [{ array: 'keys', index: 0 }] })]);
        e.engine.walkTo(DOOR);                                              // the next goal is solved from the room holding it
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.seen.at(-1).request.staging.save.keys).toEqual([0]);
    });

    it('⛓ SERVED LOCATION — a DIFFERENT item delivered mid-room BEFORE the contact: the existing replan (§ mid-room), the guard does not fire', () => {
        const e = setup({ keys: true, game: { clearAt: 40 } });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 24);
        expect(e.game.cleared).toBe(false);
        e.delivery.receive('Progressive Sword');
        e.delivery.push();
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.deliveryServed).toEqual([]);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'playing', outcome: 'replanned' });
        expect(e.seen).toHaveLength(2);
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, true]]);
    });

    it('a KEY that never shows in `botStatus.save.keys` fails BY NAME after DELIVERY_LAND_MS (it is never taken as landed)', () => {
        const e = setup({ keys: true, writeKeys: false });
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.engine.status().phase).toBe('held');
        e.delivery.receive('Red Key');
        e.delivery.push();
        e.timers.run(5000);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'held', outcome: 'unlanded' });
        expect(e.failures.join(' ')).toMatch(/did not show in the game within 3 s \(save\.keys\[0\]\)/);
    });

    it('a KEY into the HELD room lands at once; the next goal is solved from a staging that holds it', () => {
        const e = setup({ keys: true });
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.engine.status().phase).toBe('held');
        e.delivery.receive('Green Key');
        e.delivery.push();
        e.timers.run(200);
        expect(e.game.keys[1]).toBe(true);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'held', outcome: 'staged', save: [{ array: 'keys', index: 1 }] });
        e.engine.walkTo(DOOR);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.seen.at(-1).request.staging.save.keys).toEqual([1]);
    });

    it('an AP key the GAME does not hold at the arrival (the adapter has not written it): the arrival staging carries it, its tape hands it over', () => {
        const e = setup({ keys: true, writeKeys: false, live: { 'Red Key': 1 } });
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.seen[0].request.staging.save.keys).toEqual([0]);
        expect(e.game.tapes[0].save.keys).toEqual([0]);                     // the freeze tape: the host channel
        expect(e.game.keys[0]).toBe(true);
        expect(e.dones).toHaveLength(1);
    });

    it('⚖ MERGE: a key the GAME holds and AP does not (picked up in play) is kept on every tape; the AP key joins it', () => {
        const e = setup({ keys: true, writeKeys: false, game: { keys: [3] }, live: { 'Red Key': 1 } });
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.seen[0].request.staging.save.keys).toEqual([0, 3]);
        expect(e.game.tapes.map((t) => t.save.keys)).toEqual(e.game.tapes.map(() => [0, 3]));
        expect(e.game.keys).toEqual(boolKeys([0, 3]));
    });

    it('a CONTINUATION re-declares the AP key: lost from the game between plans (a reset), the continuation tape restores it', () => {
        const e = setup({ keys: true, writeKeys: false, live: { 'Red Key': 1 } });
        e.engine.walkTo(CHEST);
        e.timers.run();
        expect(e.engine.status().phase).toBe('held');
        e.game.keys = boolKeys([]);                                          // the game lost it (nothing re-wrote it yet)
        e.engine.walkTo(DOOR);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false], [DOOR.name, true]]);
        expect(e.seen.at(-1).request.staging.save.keys).toEqual([0]);
        expect(e.game.tapes.at(-1).save.keys).toEqual([0]);
        expect(e.game.keys[0]).toBe(true);
    });
});

/** ⛓ RNG-SPLIT STAGING — the delivery gate's re-stages keep the SHIPPED split (the recorded reads echo false). */
describe('⛓ RNG-SPLIT STAGING — the mid-room replan and the held-room delivery re-stage carry SHIPPED_RNG\'s split, never the echo', () => {
    // ⛓ FP REQUEST — everything but the seed, so an `fp` key on ANY path reds the row: fp is FlashPunk's LCG —
    // waterfall particles only — not solver input, and it is never staged (the begin record keeps it).
    const rngOf = (staging) => { const { seed: _seed, ...rest } = staging.rng; return rest; };
    const WANT = { split: SHIPPED_RNG.split, cosmetic: SHIPPED_RNG.cosmetic };
    it('the MID-ROOM replan (a delivery while a plan plays): the re-staged continuation', () => {
        expect(A.status.rng.split).toBe(false);
        const e = setup();
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 24);
        e.delivery.receive('Progressive Sword');
        e.delivery.push();
        e.runUntil(() => e.engine.stats.deliveries.length > 0);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.deliveries[0].outcome).toBe('replanned');
        expect(e.seen[1].request.staging.seam.items.hasSword).toBe(true);
        expect(rngOf(e.seen[1].request.staging)).toEqual(WANT);
    });
    it('the DELIVERY-GATE re-stage into the held room: the next goal\'s staging', () => {
        const e = setup();
        e.engine.walkTo(CHEST);
        e.timers.run();
        e.delivery.receive('Progressive Shield');
        e.delivery.push();
        e.timers.run(200);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'held', outcome: 'staged' });
        e.engine.walkTo(DOOR);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.seen.at(-1).request.staging.seam.items.hasShield).toBe(true);
        expect(rngOf(e.seen.at(-1).request.staging)).toEqual(WANT);
    });
});

/**
 * ⛓ ENCOUNTERS-2 — the ROOM grants an item mid-room (an encounter's drop: the Fire at L32, the dark sword at L12),
 * its check fires, and AP's copy of the same item comes back through the gate. The fake room grants it by setting
 * the game's flag itself (no write), as `BobBoss` / the Witch do.
 *
 *   e1 `alreadyInGame` off (the delivery the game already shows goes on to freeze + replan)
 *        -> 'the room\'s OWN drop …' reds (a freeze, an interrupted leg, a continuation)
 *   e2 the re-stage of the game's WHOLE readout (`stageItems(…, landed.items, …)`, the pre-fix spelling)
 *        -> 'a DIFFERENT item after the room\'s grant …' reds (the grant staged at the arrival)
 *   e3 no end-of-tape guard in `freezeAndDeliver` (`botHold("on")` → `botHold("off")` on a finished tape)
 *        -> 'a delivery after the tape ENDED …' reds (the hold the plan ends on is released; the goal never finishes)
 *   e4 the goal finished at its last DRAINED tick (the `finished` read skipped)
 *        -> 'the leg ends at the game\'s `finished` …' reds (the disarm frame's flag is not yet in the game)
 */
describe('⛓ ENCOUNTERS-2 — the room\'s own grant and the delivery gate', () => {
    it('the room\'s OWN drop (the game set hasFire itself; AP\'s Fire came back): admitted at once — no freeze, no replan, nothing re-staged', () => {
        const e = setup();
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 12);
        // the room grants the drop: the game's flag and its slot, no host write
        e.game.items.hasFire = true;
        e.game.slots = appendInventorySlots(e.game.slots, e.game.items).slots;
        // the check fired; AP's Fire arrives and the adapter pushes: the gate sees a write and holds it
        e.delivery.receive('Fire');
        e.delivery.push();
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.game.calls.filter((c) => c.startsWith('botHold'))).toEqual([]);
        expect(e.engine.stats.deliveryInGame).toBe(1);
        expect(e.engine.stats.deliveries).toEqual([]);
        expect(e.engine.stats.deliveryDeferred).toEqual([]);
        expect(e.engine.status().gate).toEqual({ pending: false, deferred: null });
        expect(e.seen).toHaveLength(1);
        expect(e.engine.stats.history.map((h) => h.outcome)).toEqual(['done']);
        expect(e.game.items.hasFire).toBe(true);
    });

    it('a DIFFERENT item after the room\'s grant: replanned, and the re-stage carries ONLY the delivered item — the grant stays the run\'s', () => {
        const e = setup();
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 12);
        e.game.items.hasDarkSword = true; // the Witch's grant (not a slot item): the game's own flag
        e.runUntil(() => e.game.drained >= 24);
        e.delivery.receive('Progressive Shield');
        e.delivery.push();
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.deliveries[0]).toMatchObject({ phase: 'playing', outcome: 'replanned',
            items: [{ property: 'hasShield', from: false, to: true }] });
        const cont = e.seen[1].request;
        expect(cont.staging.seam.items.hasShield).toBe(true);
        // ⛔ the arrival never held the room's grant: staged there, an encounter's boss leaves at construction
        expect(cont.staging.seam.items.hasDarkSword ?? false).toBe(A.status.items.hasDarkSword ?? false);
        expect(cont.staging.seam.items.hasDarkSword ?? false).toBe(false);
    });

    it('a delivery after the tape ENDED (finished, held): no botHold toggle — the plan\'s hold stands and the goal finishes', () => {
        const e = setup();
        // the game's botHold("off") releases a held end too (the toggle storm's mechanism)
        const hold = e.game.botHold;
        e.game.botHold = (arg) => { const r = hold(arg); if (arg === 'off') e.game.held = false; return r; };
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.finished);
        expect(e.game.held).toBe(true);
        expect(e.engine.status().phase).toBe('playing');
        e.delivery.receive('Progressive Shield');
        e.delivery.push();
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.game.calls.filter((c) => c.startsWith('botHold'))).toEqual([]);
        expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false]]);
        expect(e.engine.stats.deliveries).toEqual([expect.objectContaining({ phase: 'held', outcome: 'staged' })]);
        expect(e.game.items.hasShield).toBe(true);
    });

    it('the leg ends at the game\'s `finished`, not at its last drained tick: the disarm frame\'s flag is in the game when the goal is done', () => {
        const e = setup();
        // the game: every planned row drained → disarmed, but `finished` (and the pickup's flag, a frame late) only
        // on the frame after (fidelity ENCOUNTERS2 D3: the flag lands one frame after the plan's last tick)
        const drain = e.game.botDrain;
        let disarm = null;
        e.game.botDrain = () => {
            const out = drain();
            if (e.game.finished && disarm === null) { e.game.finished = false; e.game.held = false; disarm = 0; }
            return out;
        };
        const st = e.game.botStatus;
        e.game.botStatus = () => {
            if (disarm !== null && !e.game.finished && (disarm += 1) >= 2) {
                e.game.finished = true; e.game.held = !!e.game.tape.hold; e.game.items.hasDarkSword = true;
            }
            return st();
        };
        const atDone = [];
        e.engine.walkTo(CHEST);
        const done0 = e.dones.length;
        e.runUntil(() => e.dones.length > done0);
        atDone.push(e.game.items.hasDarkSword);
        expect(e.failures).toEqual([]);
        expect(disarm).toBeGreaterThanOrEqual(2);
        expect(atDone).toEqual([true]);
    });
});

/**
 * ⛓ DELIVERY TICK — the bot's OWN location check settles before the next goal in its held room is solved, so its
 * item lands at the check's tape end whatever the AP round trip's latency (§5.39 item 3: L10 Sword at tick 0–3 of
 * the exit tape or mid-solve, L20 Shield mid-solve or after a DECLINED continuation, by wall clock).
 *
 *   t1 `awaitSelfCheck` off (the goal is solved at once, as before)
 *        -> 'two latencies → ONE freeze tick …' reds (the slow round trip lands mid-tape: a freeze, a second request)
 *   t2 no gate push at the settle (the item waits for the adapter's own tick)
 *        -> 'two latencies → ONE freeze tick …' reds (the door is solved without the Shield)
 *   t3 the settle never times out
 *        -> 'a check that NEVER settles …' reds (the goal is never solved)
 *   t4 the timeout's row unnamed (`settled` / `why` missing)
 *        -> 'a check that NEVER settles …' reds
 */
describe('⛓ DELIVERY TICK — a self-delivery lands at its check\'s held end', () => {
    /** The chest (a location goal) to its held end, its round trip settled after `lag` timer steps of the door goal. */
    function run(lag, { item = 'Progressive Shield', grant = false } = {}) {
        const e = setup({ selfChecks: true });
        e.engine.walkTo(CHEST);
        if (grant) {
            e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 12);
            e.game.items.hasFire = true; // the room grants its drop itself (an encounter: BobBoss's Fire)
            e.game.slots = appendInventorySlots(e.game.slots, e.game.items).slots;
        }
        e.runUntil(() => e.dones.length === 1);
        const chestTicks = e.engine.status().room.shipped;
        if (lag === 0) e.delivery.settle(CHEST.name, item);
        e.engine.walkTo(DOOR);
        if (lag > 0) {
            for (let i = 0; i < lag; i++) e.timers.run(1);
            e.delivery.settle(CHEST.name, item);
        }
        e.timers.run();
        return { ...e, chestTicks };
    }

    it('two latencies → ONE freeze tick: the item lands in the held room at the chest\'s end and the door\'s FIRST request carries it', () => {
        const fast = run(0);
        const slow = run(40);
        for (const e of [fast, slow]) {
            expect(e.failures).toEqual([]);
            expect(e.engine.stats.deliveries).toEqual([expect.objectContaining({ phase: 'held', tick: e.chestTicks,
                items: [{ property: 'hasShield', from: false, to: true }] })]);
            expect(e.game.calls.filter((c) => c.startsWith('botHold'))).toEqual([]);
            expect(e.engine.stats.selfChecks).toEqual([expect.objectContaining({ location: CHEST.name, level: HOUSE, tick: e.chestTicks,
                settled: true, delivered: true })]);
            expect(e.seen).toHaveLength(2); // the chest, then ONE door solve — none cancelled, none declined
            expect(e.seen[1].request.staging.seam.items.hasShield).toBe(true);
            expect(e.dones.map((d) => [d.goal.name, d.continuation])).toEqual([[CHEST.name, false], [DOOR.name, true]]);
        }
        expect(slow.chestTicks).toBe(fast.chestTicks);
        expect(slow.engine.stats.selfChecks[0].waitedMs).toBeGreaterThan(fast.engine.stats.selfChecks[0].waitedMs);
        expect(JSON.stringify(slow.seen[1].request)).toBe(JSON.stringify(fast.seen[1].request));
    });

    it('a check whose item is NOT ours (or one the game cannot see) settles on the checked set alone: no delivery, the door solved at once', () => {
        const e = run(10, { item: null });
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.deliveries).toEqual([]);
        expect(e.engine.stats.selfChecks).toEqual([expect.objectContaining({ settled: true, delivered: false })]);
        expect(e.seen).toHaveLength(2);
        expect(e.dones.map((d) => d.goal.name)).toEqual([CHEST.name, DOOR.name]);
    });

    it('⛓ ENCOUNTERS — the room\'s own drop (the game set hasFire; AP\'s Fire is the settle): admitted in place, nothing re-staged, the door solved', () => {
        const e = run(10, { item: 'Fire', grant: true });
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.deliveryInGame).toBe(1);
        expect(e.engine.stats.deliveries).toEqual([]);
        expect(e.engine.stats.selfChecks).toEqual([expect.objectContaining({ settled: true, delivered: false })]);
        expect(e.seen).toHaveLength(2);
        expect(e.seen[1].request.staging.seam.items.hasFire ?? false).toBe(false); // the grant is the run's, never staged
        expect(e.dones.map((d) => d.goal.name)).toEqual([CHEST.name, DOOR.name]);
    });

    it('a check that NEVER settles: after SELF_CHECK_SETTLE_MS the door is solved as it stands — named `settled: false`, never silent', () => {
        const e = setup({ selfChecks: true });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.dones.length === 1);
        e.engine.walkTo(DOOR);
        e.runUntil(() => e.dones.length === 2, 20000);
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.selfChecks).toEqual([expect.objectContaining({ location: CHEST.name, settled: false, delivered: false,
            why: expect.stringContaining('not checked within') })]);
        expect(e.engine.stats.selfChecks[0].waitedMs).toBeGreaterThan(SELF_CHECK_SETTLE_MS);
        expect(e.dones.map((d) => d.goal.name)).toEqual([CHEST.name, DOOR.name]);
    });

    it('an adapter WITHOUT `checked` (no checked set to read): nothing is awaited, as before', () => {
        const e = setup();
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.dones.length === 1);
        e.engine.walkTo(DOOR);
        e.timers.run();
        expect(e.failures).toEqual([]);
        expect(e.engine.stats.selfChecks).toEqual([]);
        expect(e.dones.map((d) => d.goal.name)).toEqual([CHEST.name, DOOR.name]);
    });
});

/**
 * ⛓ CROSS-LEVEL END — a LOCATION plan whose own `expected` rows end in ANOTHER level (live: L32's Bob Boss, the burn
 * then the pit to L30) is a CROSSING: shipped un-held, its landing HELD by the arrival watch at the begin record. The
 * bot's own check settles in the ARRIVED room, and the next goal is solved from that held arrival. Measured before
 * (§5.54 residue): the tape ended held in L30 with the room staged as L32; the next goal released it (`botReset`
 * cleared the in-tape begin record) and the adoption waited 15 s on a record that never comes, the room running free
 * (440–443 frames), then re-entered.
 *
 *   x1 the crossing ships HELD (`crossing` ignored)                         -> 'held at its LANDING …' reds
 *   x2 no self-check recorded on the arrived room                           -> 'held at its LANDING …' reds
 *   x3 the stale goal begun at the held arrival (as any queued goal)        -> 'a goal queued off the PRE-crossing …' reds
 *   x4 the stale goal never begun (no QUEUE_WAIT fallback)                  -> 'no re-route within QUEUE_WAIT_MS …' reds
 *   x5 the held end elsewhere goes through the adoption (no in-turn entry)  -> 'the FALLBACK …' reds
 */
describe('⛓ CROSS-LEVEL END — a location tape that ends in another level is held at its landing', () => {
    const OTHER = 30;
    /** The chest's plan, edited so its last expected row is in `OTHER` (the crossing's destination, as the model says). */
    const crossPlan = (plan, n) => (n === 0
        ? { ...plan, expected: [...plan.expected.slice(0, -1), { ...plan.expected.at(-1), level: OTHER }] } : plan);
    const LANDING = { ...A.seam.beginEntry, 'rng.gameplay': 77, 'save.time': A.seam.beginEntry['save.time'] + 200 };
    const STALE = { kind: 'exit', level: 0, tiles: [[0, 0]], name: 'level_32 -> level_30__r2c10' };
    /**
     * Walk the chest to its crossing's landing (`LANDING`), queuing `queue` (if any) behind the playing tape.
     * ⛓ ARRIVAL HOLD (§5.124) — the fake stages only the house, so its landing is in the house: a glue REDIRECT
     * (`pushes` moved since the ship) makes that a landing; `redirect: false` lands it un-redirected (never done).
     */
    function toLanding({ queue = null, selfChecks = true, redirect = true } = {}) {
        const e = setup({ glue: true, selfChecks, editPlan: crossPlan });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 8);
        if (queue) expect(e.engine.walkTo(queue)).toEqual({ ok: true, action: 'queue' });
        e.marks = { calls: e.game.calls.length };
        if (redirect) e.swap.pushes += 1;
        e.game.be = LANDING; // the pit: the game's own Game.begin in the new room
        e.runUntil(() => e.engine.status().phase === 'held' || e.failures.length > 0);
        return e;
    }

    it('the plan ships UN-held as a crossing; its landing is HELD at the begin record; the bot\'s check settles THERE and the next goal is solved from the held arrival', () => {
        const e = toLanding();
        expect(e.failures).toEqual([]);
        expect(e.game.tapes[1].hold ?? false).toBe(false); // the plan tape: a crossing, not a held end
        expect(e.engine.stats.crossLevelEnds).toEqual([{ goal: CHEST.name, from: HOUSE, to: HOUSE, outcome: 'held-arrival' }]);
        expect(e.dones).toEqual([expect.objectContaining({ goal: CHEST, heldArrival: HOUSE })]);
        expect(e.engine.status()).toMatchObject({ phase: 'held', room: { level: HOUSE, shipped: 0, endLevel: null },
            selfCheck: { location: CHEST.name, level: HOUSE, tick: 0 } });
        // Nothing released the room between the landing and the hold: the freeze replaced the plan in one turn.
        expect(e.game.calls.slice(e.marks.calls)).toEqual(['botLoadTape', 'botStart']);
        expect(e.game.held).toBe(true);
        // The next goal waits for the check (held), then solves from the ARRIVAL: no prefix, the landing's clock.
        expect(e.engine.walkTo(DOOR)).toEqual({ ok: true, action: 'continue' });
        for (let i = 0; i < 20; i++) e.timers.run(1);
        expect(e.seen).toHaveLength(1);
        expect(e.game.held).toBe(true);
        e.delivery.settle(CHEST.name);
        e.runUntil(() => e.seen.length === 2);
        expect(e.engine.stats.selfChecks).toEqual([expect.objectContaining({ location: CHEST.name, level: HOUSE, tick: 0, settled: true })]);
        expect(e.seen[1].request.perTick).toEqual([]);
        expect(e.seen[1].request.staging.seam.time).toBeLessThan(LANDING['save.time']);
        expect(e.game.calls).not.toContain('botReset');
        expect(e.teleports).toHaveLength(1); // the cold start only — no re-entry
    });

    it('⛓ ARRIVAL HOLD (§5.124) — the same landing UN-redirected (a new Game in the level the crossing leaves, no death planned) is never done: failed by name, nothing held', () => {
        const e = toLanding({ redirect: false });
        expect(e.dones).toEqual([]);
        expect(e.failures).toEqual([expect.stringMatching(/a new Game in level 86 at \(\d+,\d+\), the level the crossing is leaving \(its plan ends in level 30\): the plan bills 0 death\(s\)/)]);
        expect(e.engine.stats.held).toBe(1); // the cold start only
        expect(e.engine.stats.crossLevelEnds).toEqual([]);
    });

    /**
     * The crossing plan with ONE planned death: from row `at` on, the shadow counts a death (`deaths` +1) and row `at`
     * stands where the new Game builds its player in the house: `spawn` (the spawn pair) + half a tile (`Player.as:375`)
     * — `wasm-exit-22`'s shape, one death of its two.
     */
    const deathPlan = (spawn, at = 5) => (plan, n) => {
        const p = crossPlan(plan, n);
        if (n !== 0) return p;
        return { ...p, expected: p.expected.map((r, i) => (i < at ? r
            : { ...r, deaths: (r.deaths ?? 0) + 1, ...(i === at ? { level: HOUSE, x: spawn.x + 8, y: spawn.y + 8 } : {}) })) };
    };
    const SPAWN = { x: A.state.playerPositionX, y: A.state.playerPositionY };
    const RESPAWN = { ...A.seam.beginEntry, 'rng.gameplay': 55, 'save.time': A.seam.beginEntry['save.time'] + 100 };
    function toRespawn(spawn) {
        const e = setup({ glue: true, selfChecks: true, editPlan: deathPlan(spawn) });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.engine.status().phase === 'playing' && e.game.drained >= 8);
        e.game.be = RESPAWN; // the planned death's new Game, in the level the crossing is leaving
        e.runUntil(() => e.engine.stats.respawnsPlayed.length > 0 || e.failures.length > 0);
        return e;
    }

    it('⛓ ARRIVAL HOLD (§5.124) — a PLANNED death\'s respawn is played through (never held as the landing); the crossing\'s landing after it is', () => {
        const e = toRespawn(SPAWN);
        expect(e.failures).toEqual([]);
        expect(e.dones).toEqual([]);
        expect(e.engine.status().phase).toBe('playing');
        expect(e.engine.stats.held).toBe(1); // the cold start only — the respawn was NOT held
        expect(e.engine.stats.respawnsPlayed).toEqual([{ level: HOUSE, death: 1, row: 5, tick: expect.anything(), time: RESPAWN['save.time'] }]);
        e.swap.pushes += 1; // the crossing's landing (a redirect: the fake stages only the house)
        e.game.be = LANDING;
        e.runUntil(() => e.engine.status().phase === 'held' || e.failures.length > 0);
        expect(e.failures).toEqual([]);
        expect(e.dones).toEqual([expect.objectContaining({ goal: CHEST, heldArrival: HOUSE })]);
        expect(e.engine.stats.held).toBe(2);
    });

    it('⛓ ARRIVAL HOLD (§5.124) — a respawn at a spawn NO row of the planned death stands on is not the shadow\'s: failed by name, never done', () => {
        const e = toRespawn({ x: SPAWN.x + 16, y: SPAWN.y });
        expect(e.dones).toEqual([]);
        expect(e.failures).toEqual([expect.stringMatching(/death 1 of the 1 the plan bills, but no row of it stands at that spawn/)]);
        expect(e.engine.stats.respawnsPlayed).toEqual([]);
    });

    it('a goal queued off the PRE-crossing region (the room the leg LEFT) is not begun: the room stays held until the bot\'s re-route replaces it', () => {
        const e = toLanding({ queue: STALE });
        expect(e.failures).toEqual([]);
        expect(e.engine.status()).toMatchObject({ phase: 'held', room: { level: HOUSE }, queued: null });
        expect(e.engine.stats.staleGoals).toEqual([{ goal: STALE.name, level: 0, held: HOUSE, outcome: 'waiting' }]);
        for (let i = 0; i < 200; i++) e.timers.run(1);
        expect(e.engine.status().phase).toBe('held');
        expect(e.game.held).toBe(true);
        expect(e.game.calls).not.toContain('botReset');
        e.delivery.settle(CHEST.name);
        expect(e.engine.walkTo(DOOR)).toEqual({ ok: true, action: 'continue' });
        expect(e.engine.stats.staleGoals[0]).toMatchObject({ outcome: 'replaced' });
        e.runUntil(() => e.seen.length === 2);
        expect(e.seen[1].request.perTick).toEqual([]);
        expect(e.game.calls).not.toContain('botReset');
    });

    it('no re-route within QUEUE_WAIT_MS: the stale goal is begun as queued — named (`begun`, logged), counted', () => {
        const e = toLanding({ queue: STALE });
        e.runUntil(() => e.engine.stats.staleGoals[0].outcome !== 'waiting', 200000);
        expect(e.engine.stats.staleGoals[0]).toMatchObject({ outcome: 'begun' });
        expect(e.engine.stats.staleGoals[0].waitedMs).toBeGreaterThan(QUEUE_WAIT_MS);
        expect(e.logs.some((m) => /queued behind a crossing waited/.test(m))).toBe(true);
        expect(e.engine.status().goal).toMatchObject({ name: STALE.name });
    });

    it('the FALLBACK — no arrival watch (no glue query): the tape keeps its held end in the other level; the next goal there re-enters in ONE turn (release + teleport), after the check settles, named `cross-level-end`', () => {
        const e = setup({ selfChecks: true, editPlan: crossPlan });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.dones.length === 1);
        expect(e.game.tapes[1].hold).toBe(true);
        expect(e.engine.stats.crossLevelEnds).toEqual([{ goal: CHEST.name, from: HOUSE, to: OTHER, outcome: 'held-end' }]);
        expect(e.engine.status()).toMatchObject({ phase: 'held', room: { level: HOUSE, endLevel: OTHER } });
        const goal = { kind: 'exit', level: OTHER, tiles: [[0, 0]], name: 'level_30__r0c4 -> level_22' };
        expect(e.engine.walkTo(goal)).toEqual({ ok: true, action: 'continue' });
        for (let i = 0; i < 20; i++) e.timers.run(1);
        expect(e.game.calls).not.toContain('botReset'); // held while the check is outstanding
        e.delivery.settle(CHEST.name);
        e.runUntil(() => e.teleports.length === 2);
        expect(e.engine.stats.selfChecks).toEqual([expect.objectContaining({ location: CHEST.name, settled: true })]);
        expect(e.engine.stats.forcedBy).toEqual({ 'cold-start': 1, 'cross-level-end': 1 });
        expect(e.engine.stats.adoptRefused).toEqual([]); // no 15 s adoption wait
        // the release and the teleport in ONE turn: the reset is the last game call before the teleport
        const reset = e.game.calls.lastIndexOf('botReset');
        expect(reset).toBeGreaterThanOrEqual(0);
        expect(e.teleports[1]).toMatchObject({ level: OTHER, afterCall: reset + 1 });
    });

    it('a location plan that ends in its OWN level is unchanged: held at its end, no crossing row', () => {
        const e = setup({ glue: true });
        e.engine.walkTo(CHEST);
        e.runUntil(() => e.dones.length === 1);
        expect(e.game.tapes[1].hold).toBe(true);
        expect(e.dones[0].heldEnd).toBe(true);
        expect(e.engine.stats.crossLevelEnds).toEqual([]);
    });
});
