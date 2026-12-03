/**
 * ⛓ SOLVE AHEAD — the boot-extract identity scenario (`jsRuntimeBootExtract.test.js`): a vanilla page put through
 * every ledger a non-tape boot stages (keys, seal log, totem parts, flags incl. Health, slot order, carried clears, the
 * gameplay stream, the carried clock) and a run of boots; every boot's staging recorded. The fixture
 * (`fixtures/js-boot-extract-golden.json`) was recorded from `jsRuntimeCore.js` BEFORE the extract (main 21f8bf7bf1).
 */
import { readFileSync } from 'node:fs';

import { createJsRuntime } from './jsRuntimeCore.js';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const MAP = readJson('../flashPanel/atlases/seedling-map.json');
const GAME_CONFIG = readJson('../flashPanel/games/seedling.json');
const FULL_CONFIG = { classes: GAME_CONFIG.classes, state_properties: GAME_CONFIG.state_properties, path_reads: GAME_CONFIG.path_reads };

const teleport = ([level, x, y]) => ({ invocation: 'new_instance', className: 'Game', args: [level, x, y] });
const flag = (property, value = true) => ({ class: 'Main', property, value });
const keyCall = (i) => ({ invocation: 'method_call', path: [{ class: 'Main' }], method: 'hasKeySet', args: [i, true] });
const sealCall = (slot, id) => ({ invocation: 'method_call', path: [{ class: 'Main' }], method: 'hasSealPartSet', args: [slot, id] });
const totemCall = (i) => ({ invocation: 'method_call', path: [{ class: 'Main' }], method: 'hasTotemPartSet', args: [i, true] });

/** Plain JSON of a staging (Sets/Maps spelled out, so a deep-equal sees them). */
const plain = (v) => JSON.parse(JSON.stringify(v, (_k, x) => (x instanceof Set ? { $set: [...x] } : x instanceof Map ? { $map: [...x] } : x)));

export function bootExtractScenario() {
    const rt = createJsRuntime();
    rt.game.configure(FULL_CONFIG);
    rt.setVanilla(MAP);
    const boots = [];
    let seen = 0;
    const record = (label) => {
        const n = rt.events.filter((e) => e.type === 'boot').length;
        if (n !== seen) { seen = n; boots.push({ label, boots: n, staging: plain(rt.session?.staging ?? null) }); }
    };
    const run = (n, keys = []) => { for (let i = 0; i < n; i += 1) rt.tick(new Set(keys)); };
    rt.queueItems([{ class: 'game', property: 'menu', value: false }, teleport([0, 80, 128])]);
    run(3); record('start teleport');
    run(40, ['right']); record('walked right');
    rt.queueItems([flag('hasSword'), flag('hitsMax', 6), keyCall(3), keyCall(0), sealCall(0, 5), totemCall(2)]);
    run(5); record('deliveries');
    rt.queueItems([teleport([2, 48, 96])]);
    run(30, ['left']); record('teleport L2');
    rt.queueItems([flag('hasFire')]);
    run(3); record('fire');
    rt.queueItems([teleport([86, 56, 48])]);
    run(5); record('teleport L86');
    run(10, ['left']); run(40, ['up']); record('the house chest (a banked clear)');
    rt.queueItems([teleport([0, 160, 272])]);
    run(20); record('teleport L0 again');
    rt.queueItems([teleport([3, 128, 48])]);
    run(10); record('teleport L3');
    return { boots, events: rt.events.filter((e) => e.type === 'boot').map((e) => ({ level: e.level, x: e.x, y: e.y, why: e.why })) };
}
