/**
 * ⛓ FIXED RESTART DELAY (slice `seedling-solve-ahead`, ⚖ the maintainer 2026-12-02 "Fix the restart delay"): on the JS
 * page, the region glue's arrival teleport boots the arrived room on the tick right after the game's own crossing,
 * k = 0, on every run. Before the fix the teleport waited for the adapter's 100 ms push timer, so it landed k ∈ {0,1,2}
 * ticks later (wall-clock phase; measured on seedling_atlas), and the boot's `seam.time` could not be predicted.
 *
 * The REAL pieces: the JS runtime (`createJsRuntime`, the vanilla map) as the page's `__swfBridge`, a real
 * `WasmBridgeAdapter` (the `pushArrivalNow` the panel sets on the JS transport) and the real glue's `_teleport`,
 * called from the adapter's report hook at the crossing, where the binding's arrival effect calls it. No timer runs
 * here, so a teleport the glue does not push NOW never lands at all.
 *
 * ── THE MUTATION LIST (run during development; the reds quoted in the as-built) ──
 *   m19 the glue's `_teleport` without `this._pushArrival()`  → 'k = 0' red (no boot)
 *   m20 `pushArrival()` ignores `pushArrivalNow` (pushes on every transport) → 'any other transport' red
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createJsRuntime } from '../seedlingDemo/jsRuntimeCore.js';
import { SeedlingRegionGlue } from './seedlingRegionGlue.js';
import { WasmBridgeAdapter } from './wasmBridgeAdapter.js';

const CONFIG = JSON.parse(readFileSync(fileURLToPath(new URL('./games/seedling.json', import.meta.url)), 'utf8'));
const MAP = JSON.parse(readFileSync(fileURLToPath(new URL('./atlases/seedling-map.json', import.meta.url)), 'utf8'));

/** The page, the adapter and the glue, wired as on the JS transport; `pushArrivalNow` as the panel sets it. */
function rig({ pushArrivalNow }) {
    let adapter = null;
    const rt = createJsRuntime({ onStateChanged: (name, value) => adapter?._onStateChanged(name, value) });
    rt.setVanilla(MAP);
    rt.game.configure(JSON.stringify({ classes: CONFIG.classes, state_properties: CONFIG.state_properties }));
    const win = { __runtimeReady: true, __swfBridge: { game: { wireCheck() {}, botStatus() {} }, queueItems: (items) => rt.queueItems(items) } };
    adapter = new WasmBridgeAdapter({
        config: CONFIG, flashObjectId: `test-${Math.random()}`,
        stateManager: { getLatestStateSnapshot: () => ({ inventory: {} }) },
        dispatcher: { publish: () => {} }, eventBus: { subscribe: () => () => {} }, log: () => {},
        pushArrivalNow,
    });
    adapter._getWin = () => win;
    adapter._getFlash = () => win.__swfBridge.game;
    adapter.attached = true;
    const glue = new SeedlingRegionGlue({ eventBus: { subscribe: () => () => {}, publish: () => {} }, getDispatcher: () => null,
        loadRegionEvent: 'test:loadRegion', getPanel: () => null });
    glue.adapter = adapter;
    // the binding's arrival effect, at the crossing: the glue teleports to the arrived level at the crossing's spawn
    let level = null;
    const crossings = [];
    adapter.onStateReport = (property, value) => {
        if (property !== 'level' || value === level) return;
        const from = level;
        level = value;
        if (from === null || !rt.run) return;
        const c = rt.run.worldCtor;
        crossings.push({ t: rt.ticks, level: value, gameTime: rt.run.gameTime });
        glue._teleport({ level: value, x: c.x, y: c.y, region: `L${value}` });
    };
    rt.queueItems([{ class: 'game', property: 'menu', value: false }, { invocation: 'new_instance', className: 'Game', args: [0, 80, 128] }]);
    rt.tick();
    return { rt, glue, adapter, crossings };
}

/** Walk LEFT from L0's start (80, 128) until the level changes (into L94), then `after` more ticks. */
function crossLeft(h, after) {
    const held = new Set(['left']);
    for (let n = 0; n < 2000 && h.crossings.length === 0; n += 1) h.rt.tick(held);
    for (let n = 0; n < after; n += 1) h.rt.tick(new Set());
}

const teleportBoots = (rt) => rt.events.filter((e) => e.type === 'boot' && /teleport/.test(e.why ?? ''));

describe('⛓ FIXED RESTART DELAY — the JS page boots an arrival on the tick after the crossing (k = 0)', () => {
    it('k = 0: the arrival boot lands on the very next tick, its seam.time the crossing\'s clock; the glue counts the push', () => {
        const h = rig({ pushArrivalNow: true });
        const bootsBefore = teleportBoots(h.rt).length;
        crossLeft(h, 1);
        expect(h.crossings).toHaveLength(1);
        const [x] = h.crossings;
        const boots = teleportBoots(h.rt).slice(bootsBefore);
        expect(boots.map((b) => [b.t, b.level])).toEqual([[x.t, x.level]]);
        expect(h.rt.session.staging.seam?.time).toBe(x.gameTime);
        expect(h.glue.stats.arrivalPushes).toBe(1);
        expect(h.glue.stats.teleports).toBe(1);
    });

    it('any other transport (no pushArrivalNow): the glue pushes nothing; the teleport waits for the timer', () => {
        const h = rig({ pushArrivalNow: false });
        const bootsBefore = teleportBoots(h.rt).length;
        crossLeft(h, 5);
        expect(h.crossings).toHaveLength(1);
        expect(teleportBoots(h.rt).slice(bootsBefore)).toEqual([]);
        expect(h.glue.stats.arrivalPushes).toBe(0);
        expect(h.adapter.invokeQueue.length).toBeGreaterThan(0);
    });
});
