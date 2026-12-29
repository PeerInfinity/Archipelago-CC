/**
 * A world whose actions are in no region (⚖ the maintainer 2026-12-29: that code is gone, and old files are refused with a
 * sentence). The graph is refused by name; an old rules file too, and the app says so once per load; a file with a broken region
 * is refused by another name and says nothing of an older version. ONE region without an exit is all a world needs.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGameStateSingleton } from '../gameState/singleton.js';
import { ACTION_GRAPH_REFUSALS as R, validateActionGraph } from './actionGraph.js';
import { compileActionGraph } from './actionGraphCompiler.js';
import { actionNodesPanelModel } from './actionNodesPanel.js';
import { ActionNodesRuntime, getActionNodesRuntime } from './actionNodesRuntime.js';
import { initialize } from './index.js';
import { OLD_WORLD_LINES, ROUTE_OK } from './regionWords.js';
import { ROUTE_DIALOG_KINDS, lastRouteDialog } from './routeDialog.js';

const HARBOUR = JSON.parse(readFileSync(new URL('./fixtures/harbour-morning.json', import.meta.url), 'utf8'));
const RULES = compileActionGraph(HARBOUR).rules;
const changed = (doc, change) => { const d = structuredClone(doc); change(d); return d; };
const block = (d) => d.action_nodes['1'];
const payloads = (d) => Object.values(d.preset_sidecars['1']).map((s) => s.playable_payload);
/** As the compiler wrote it before regions: none in the block, none on a node. */
const OLD = changed(RULES, (d) => {
    delete block(d).regions;
    delete block(d).travel;
    for (const p of payloads(d)) { delete p.region; delete p.region_name; }
});
const NODE = Object.keys(HARBOUR.nodes).find((id) => id !== HARBOUR.start);
const nodeRegion = (value) => changed(RULES, (d) => { d.preset_sidecars['1'][NODE].playable_payload.region = value; });
const BROKEN = [
    ['a node in an unknown region', nodeRegion('moon'), R.NODE_REGION_UNKNOWN],
    ['a node in no region', nodeRegion(undefined), R.NODE_REGION_UNKNOWN],
    ['regions, but no travel', changed(RULES, (d) => { delete block(d).travel; }), R.TRAVEL_START_UNKNOWN],
    ['travel, but no regions', changed(RULES, (d) => { delete block(d).regions; }), R.TRAVEL_START_UNKNOWN],
    ['an empty list of regions', changed(RULES, (d) => { block(d).regions = {}; }), R.TRAVEL_START_UNKNOWN],
    ['a start in an unknown region', changed(RULES, (d) => { block(d).travel.start = 'moon'; }), R.TRAVEL_START_UNKNOWN],
];
const codeOf = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

describe('the graph and the runtime', () => {
    it('a graph without regions is refused by that name alone; with one region and no exit it is valid', () => {
        const bare = changed(HARBOUR, (g) => { delete g.regions; delete g.travel; for (const n of Object.values(g.nodes)) delete n.region; });
        expect(validateActionGraph(bare).errors.map((e) => e.code)).toEqual([R.REGIONS_MISSING]);
        expect([Object.keys(HARBOUR.regions).length, HARBOUR.travel.exits.length]).toEqual([1, 0]);
        expect(validateActionGraph(HARBOUR)).toEqual({ ok: true, errors: [] });
    });
    it('a world with one region loads; an old one is refused by name, and the runtime holds nothing', () => {
        const rt = new ActionNodesRuntime();
        expect(rt.loadWorld(RULES, '1')).toBe(true);
        expect(codeOf(() => rt.loadWorld(OLD, '1'))).toBe(R.REGIONS_MISSING);
        expect(rt.isLoaded()).toBe(false);
    });
    it.each(BROKEN)('%s: refused by its own name', (_what, doc, code) => {
        expect(codeOf(() => new ActionNodesRuntime().loadWorld(doc, '1'))).toBe(code);
    });
});

describe('what the player is told (the app\'s own wiring)', () => {
    let load, warn;
    const panelText = () => actionNodesPanelModel({ runtime: getActionNodesRuntime(), view: null }).text;
    beforeEach(() => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const subs = [];
        const bus = { subscribe: (name, f) => { subs.push([name, f]); return () => {}; }, publish: () => {} };
        createGameStateSingleton(bus);
        initialize('actionNodes', 0, { getEventBus: () => bus, getDispatcher: () => ({ publish() {} }), getModuleFunction: () => null });
        load = (rawJsonData) => subs.filter(([n]) => n === 'stateManager:rawJsonDataLoaded').forEach(([, f]) => f({ rawJsonData }));
    });
    afterEach(() => { lastRouteDialog()?.choose(ROUTE_OK); getActionNodesRuntime().unload(); vi.restoreAllMocks(); });

    it('an old world: the window with OK, and the same words in the panel after it', () => {
        load(OLD);
        expect(lastRouteDialog()).toMatchObject({ kind: ROUTE_DIALOG_KINDS.OLD_WORLD, lines: OLD_WORLD_LINES, buttons: [ROUTE_OK] });
        lastRouteDialog().choose(ROUTE_OK);
        expect(lastRouteDialog()).toBeNull();
        expect(panelText()).toBe(OLD_WORLD_LINES.join(' '));
        load(OLD);
        expect(lastRouteDialog()).not.toBeNull(); // once per load
    });
    it.each([['a good world', RULES], ['a world of another game', {}]])('the next load, %s, takes window and words away', (_what, next) => {
        load(OLD);
        load(next);
        expect(lastRouteDialog()).toBeNull();
        getActionNodesRuntime().unload();
        expect(panelText()).toBe('No ActionNodes node is loaded.');
    });
    it.each(BROKEN)('%s: a console warning as ever, no window, no word of an older version', (_what, doc) => {
        load(doc);
        expect(warn).toHaveBeenCalledWith('[actionNodes] the world could not be loaded', expect.anything());
        expect(lastRouteDialog()).toBeNull();
        expect(getActionNodesRuntime().isLoaded()).toBe(false);
        expect(panelText()).toBe('No ActionNodes node is loaded.');
    });
});
