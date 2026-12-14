/**
 * ⛓ THE ARRIVAL HOLD (slice `seedling-arrival-seam-fix`, ⚖ the maintainer 2026-12-14 dca3ce85, "No limit, like wasm"):
 * on the JS page, a bot exit goal that settles DONE on its crossing arms a hold; the region glue's arrival boot (k = 0)
 * then HOLDS the arrived room — it steps nothing — until the bot's next goal (`walkTo`), Stop, reset or any other
 * boot. No time limit; past `ARRIVAL_HOLD_WARN_MS` one log line names the room and the hold goes on. With no bot
 * (no goal) nothing ever holds.
 *
 * The REAL pieces, as `jsArrivalRestartDelay.test.js` wires them: the JS runtime (vanilla map) as the page, a real
 * `WasmBridgeAdapter` (`pushArrivalNow`) and the real glue's `_teleport` at the crossing. The bot is the page's own
 * walker (`playback.walkTo` + `play`) walking L0's stairs down into L2; the clock is injected (`now`).
 *
 * ── THE MUTATION LIST (run during development; the reds quoted in the as-built) ──
 *   m26 the crossing never arms the hold (no `arrivalHoldArm = {tick}`)   → 'HOLDS' red
 *   m27 `walkTo` does not end the hold                                     → 'HOLDS … ends on walkTo' red
 *   m28 every teleport boot arms (no DONE/playing check)                    → 'NO BOT' red
 *   m29 the 10 s log line releases the hold                                 → '10 s' red
 *   m30 another boot does not end the hold                                  → 'another boot' red
 *   m31 Stop does not end the hold                                          → 'Stop' red
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ARRIVAL_HOLD_WARN_MS, createJsRuntime } from '../seedlingDemo/jsRuntimeCore.js';
import { SeedlingRegionGlue } from './seedlingRegionGlue.js';
import { WasmBridgeAdapter } from './wasmBridgeAdapter.js';

const CONFIG = JSON.parse(readFileSync(fileURLToPath(new URL('./games/seedling.json', import.meta.url)), 'utf8'));
const MAP = JSON.parse(readFileSync(fileURLToPath(new URL('./atlases/seedling-map.json', import.meta.url)), 'utf8'));
const STAIRS = { kind: 'exit', level: 0, tiles: [[16, 17]], name: 'L0 stairs down (256, 272)' };
const NEXT = { kind: 'exit', level: 2, tiles: [[3, 6]], name: 'L2 teleporter (48, 96)' };

/** The page, the adapter and the glue, wired as on the JS transport; a fake clock. */
function rig() {
    const clock = { t: 1000 };
    let adapter = null;
    const rt = createJsRuntime({ onStateChanged: (name, value) => adapter?._onStateChanged(name, value), now: () => clock.t });
    rt.setVanilla(MAP);
    rt.game.configure(JSON.stringify({ classes: CONFIG.classes, state_properties: CONFIG.state_properties }));
    const win = { __runtimeReady: true, __swfBridge: { game: { wireCheck() {}, botStatus() {} }, queueItems: (items) => rt.queueItems(items) } };
    adapter = new WasmBridgeAdapter({
        config: CONFIG, flashObjectId: `test-${Math.random()}`,
        stateManager: { getLatestStateSnapshot: () => ({ inventory: {} }) },
        dispatcher: { publish: () => {} }, eventBus: { subscribe: () => () => {} }, log: () => {}, pushArrivalNow: true,
    });
    adapter._getWin = () => win;
    adapter._getFlash = () => win.__swfBridge.game;
    adapter.attached = true;
    const glue = new SeedlingRegionGlue({ eventBus: { subscribe: () => () => {}, publish: () => {} }, getDispatcher: () => null,
        loadRegionEvent: 'test:loadRegion', getPanel: () => null });
    glue.adapter = adapter;
    let level = null;
    const crossings = [];
    // the binding's arrival effect, at the crossing: the glue teleports to the arrived level at the crossing's spawn
    adapter.onStateReport = (property, value) => {
        if (property !== 'level' || value === level) return;
        const from = level;
        level = value;
        if (from === null || !rt.run) return;
        const c = rt.run.worldCtor;
        crossings.push({ t: rt.ticks, level: value });
        glue._teleport({ level: value, x: c.x, y: c.y, region: `L${value}` });
    };
    rt.queueItems([{ class: 'game', property: 'menu', value: false }, { invocation: 'new_instance', className: 'Game', args: [0, 80, 128] }]);
    rt.tick();
    return { rt, clock, crossings };
}

/** The bot walks L0's stairs (`walkTo` + `play`) until the crossing; returns at the crossing tick (no boot yet). */
function botToStairs(h) {
    expect(h.rt.playback.walkTo(STAIRS)).toEqual({ ok: true });
    h.rt.playback.play();
    for (let n = 0; n < 3000 && h.crossings.length === 0; n += 1) h.rt.tick();
    expect(h.crossings.map((c) => c.level)).toEqual([2]);
    expect(h.rt.playback.state).toBe('done');
}

const teleportBoots = (rt) => rt.events.filter((e) => e.type === 'boot' && /teleport/.test(e.why ?? ''));
const holdNotes = (rt) => rt.events.filter((e) => e.type === 'arrival-hold');

describe('⛓ THE ARRIVAL HOLD — the JS page holds a bot\'s arrived room until its next goal (no time limit)', () => {
    it('HOLDS: the arrival boot (k = 0) steps nothing, however long the bot takes; it ends on walkTo, and the next ask is at tick 0', () => {
        const h = rig();
        botToStairs(h);
        const boots = teleportBoots(h.rt).length;
        for (let n = 0; n < 60; n += 1) { h.clock.t += 33; h.rt.tick(); }
        expect(teleportBoots(h.rt).length).toBe(boots + 1);
        expect(h.rt.run.level).toBe(2);
        // held from the boot tick on: the arrived run never stepped (its request would be the boot's, perTick 0)
        expect(h.rt.session.perTick).toHaveLength(0);
        expect(h.rt.run.ticksCompleted).toBe(0);
        expect(h.rt.playback.arrivalHold).toMatchObject({ level: 2 });
        // (the clock moved before each of the 60 ticks; the hold began at the first, the boot tick)
        expect(h.rt.playback.arrivalHold.ms).toBe(59 * 33);
        expect(h.rt.playback.walkTo(NEXT)).toEqual({ ok: true });
        expect(h.rt.playback.arrivalHold).toBeNull();
        h.rt.tick();
        expect(h.rt.run.ticksCompleted).toBe(1);
        expect(h.rt.playback.arrivalHoldStats).toMatchObject({ held: 1, endedBy: { walkTo: 1 }, longestMs: 59 * 33, warned: 0 });
    });

    it('Stop ends it (the room plays on as a person\'s); so does reset', () => {
        for (const end of ['stop', 'reset']) {
            const h = rig();
            botToStairs(h);
            for (let n = 0; n < 5; n += 1) h.rt.tick();
            expect(h.rt.playback.arrivalHold).not.toBeNull();
            h.rt.playback[end]();
            expect(h.rt.playback.arrivalHold).toBeNull();
            h.rt.tick(new Set(['right']));
            expect(h.rt.run.ticksCompleted).toBe(1);
            expect(h.rt.playback.arrivalHoldStats.endedBy).toEqual({ [end]: 1 });
        }
    });

    it('another boot (another room change) ends it, and that boot does not hold again', () => {
        const h = rig();
        botToStairs(h);
        for (let n = 0; n < 5; n += 1) h.rt.tick();
        expect(h.rt.playback.arrivalHold).not.toBeNull();
        h.rt.queueItems([{ invocation: 'new_instance', className: 'Game', args: [3, 128, 48] }]);
        h.rt.tick();
        expect(h.rt.run.level).toBe(3);
        expect(h.rt.playback.arrivalHold).toBeNull();
        expect(h.rt.playback.arrivalHoldStats.endedBy).toEqual({ boot: 1 });
        h.rt.tick();
        expect(h.rt.run.ticksCompleted).toBeGreaterThan(0);
    });

    it('10 s: ONE log line names the room, and the hold goes on (no limit)', () => {
        const h = rig();
        botToStairs(h);
        h.rt.tick();
        expect(h.rt.playback.arrivalHold).not.toBeNull();
        h.clock.t += ARRIVAL_HOLD_WARN_MS - 1;
        h.rt.tick();
        expect(holdNotes(h.rt)).toEqual([]);
        h.clock.t += 2;
        h.rt.tick();
        h.clock.t += 60000;
        for (let n = 0; n < 5; n += 1) h.rt.tick();
        expect(holdNotes(h.rt).map((e) => [e.level, /held 10 s/.test(e.message)])).toEqual([[2, true]]);
        expect(h.rt.playback.arrivalHold).toMatchObject({ level: 2 });
        expect(h.rt.run.ticksCompleted).toBe(0);
        expect(h.rt.playback.arrivalHoldStats).toMatchObject({ held: 1, warned: 1, endedBy: {} });
    });

    it('NO BOT: a person walking the same stairs is never held (no goal); nor is a bot whose next goal came before the boot', () => {
        // a person: the walker has no goal. They press, by hand, exactly the keys the bot pressed to the stairs.
        const bot = rig();
        botToStairs(bot);
        const keys = bot.rt.session.perTick.map((k) => new Set(k));
        const person = rig();
        for (const k of keys) { if (person.crossings.length) break; person.rt.tick(k); }
        expect(person.crossings.map((c) => c.level)).toEqual([2]);
        person.rt.tick(new Set(['right']));
        person.rt.tick(new Set(['right']));
        expect(person.rt.run.level).toBe(2);
        expect(person.rt.playback.arrivalHold).toBeNull();
        expect(person.rt.run.ticksCompleted).toBeGreaterThan(0);
        expect(person.rt.playback.arrivalHoldStats.held).toBe(0);

        // the bot, its next goal handed over between the crossing and the boot (the common case): nothing to hold
        const early = rig();
        botToStairs(early);
        expect(early.rt.playback.walkTo(NEXT)).toEqual({ ok: true });
        early.rt.tick();
        expect(early.rt.playback.arrivalHold).toBeNull();
        expect(early.rt.playback.arrivalHoldStats.held).toBe(0);
    });
});
