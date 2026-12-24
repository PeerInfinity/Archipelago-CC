import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { actionNodesPanelModel } from './actionNodesPanel.js';
import { ActionNodesRuntime } from './actionNodesRuntime.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { GameState } from '../gameState/state.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const RULES = JSON.parse(readFileSync(join(HERE, '../../presets/action_nodes_example/AP_1/AP_1_rules.json'), 'utf8'));
const PAYLOADS = Object.fromEntries(Object.entries(RULES.preset_sidecars['1']).map(([k, v]) => [k, v.playable_payload]));
const START = RULES.action_nodes['1'].start;
const OPEN = Object.values(PAYLOADS).find((p) => p.kind !== 'start' && p.after.some((s) => s.includes(START)));
const CLOSED = Object.values(PAYLOADS).find((p) => p.kind !== 'start' && !p.after.some((s) => s.includes(START)));

describe('the ActionNodes panel model', () => {
    let rt, gs;
    beforeEach(() => {
        gs = new GameState({ publish() {}, subscribe: () => () => {} });
        const ledger = new ResourceLedger();
        rt = new ActionNodesRuntime({ gameState: () => gs, ledger: () => ledger });
        rt.loadWorld(RULES, '1');
    });

    it('a reachable node is ready; its button is Act outside Loop mode and Queue act in it', () => {
        const m = actionNodesPanelModel({ payload: OPEN, runtime: rt, loopMode: false });
        expect(m).toMatchObject({ name: OPEN.name, status: 'ready', canAct: true, actLabel: 'Act', count: 0, limit: OPEN.limit });
        expect(actionNodesPanelModel({ payload: OPEN, runtime: rt, loopMode: true }).actLabel).toBe('Queue act');
    });

    it('a node not reached is blocked and says why', () => {
        const m = actionNodesPanelModel({ payload: CLOSED, runtime: rt, loopMode: false });
        expect(m.status).toBe('blocked');
        expect(m.canAct).toBe(false);
        expect(m.whyNot).toMatch(/not reached/);
    });

    it('the start has no action; no list of steps between nodes', () => {
        const m = actionNodesPanelModel({ payload: PAYLOADS[START], runtime: rt, loopMode: false });
        expect(m.status).toBe('start');
        expect('exits' in m).toBe(false);
    });

    it('with no world it is empty', () => {
        expect(actionNodesPanelModel({ payload: OPEN, runtime: new ActionNodesRuntime({}), loopMode: false }).empty).toBe(true);
    });
});
