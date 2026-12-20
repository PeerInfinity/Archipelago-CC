/**
 * A check and then a ping, through the REAL proxy and the REAL worker module: the snapshot that holds the check's item is
 * published before the ping's promise resolves. The maze walker rests on it: offline, the pong is its sign that no answer
 * to the check is still to come (mazeRoomUI `_settleCheckInTime`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

const PRESET = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'presets', 'concept_trial', 'AP_1', 'AP_1_rules.json');
const originals = { self: globalThis.self, Worker: globalThis.Worker };
afterEach(() => { Object.assign(globalThis, originals); });

describe('a check, then a ping', () => {
    it.each([['accepted', false], ['refused', true]])('%s: the snapshot is published first', async (_label, twice) => {
        vi.resetModules();
        const rules = JSON.parse(readFileSync(PRESET, 'utf8'));
        const seen = [];
        globalThis.Worker = class { postMessage() {} terminate() {} addEventListener() {} };
        const { StateManagerProxy } = await import('./stateManagerProxy.js');
        const proxy = new StateManagerProxy({
            subscribe: () => () => {},
            publish: (name, data) => {
                if (name === 'stateManager:snapshotUpdated') seen.push({ ...data.snapshot.inventory, checked: [...data.snapshot.checkedLocations] });
            },
        });
        let loaded;
        const ready = new Promise((r) => { loaded = r; });
        globalThis.self = { postMessage: (m) => {
            proxy.handleWorkerMessage(structuredClone(m));
            if (m.type === 'rulesLoadedConfirmation') loaded(m.initialSnapshot);
        } };
        await import('./stateManagerWorker.js');
        const { self: worker } = globalThis;
        proxy.worker = { postMessage: (m) => { void worker.onmessage({ data: structuredClone(m) }); }, terminate() {} };
        worker.onmessage({ data: { command: 'initialize', payload: { config: { playerId: '1', settings: {} } } } });
        worker.onmessage({ data: { command: 'loadRules', payload: { loadSeq: 1, rulesData: rules, playerInfo: { playerId: '1', playerName: 'P' } } } });
        const first = await ready;
        proxy.isPotentialStaleSnapshot = false;
        const location = Object.values(rules.regions['1']).flatMap((r) => r.locations ?? [])
            .find((l) => first.locationReachability[l.name] === 'reachable' && l.item && String(l.item.player) === '1');
        if (twice) await proxy.checkLocation(location.name);
        seen.length = 0;

        const check = proxy.checkLocation(location.name).catch(() => {});
        await proxy.pingWorker('mazeRoom:check');
        expect(seen).toHaveLength(1);
        expect(seen[0].checked).toContain(location.name);
        expect(seen[0][location.item.name]).toBeGreaterThan(0);
        await check;
    }, 20_000);
});
