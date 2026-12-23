/**
 * The committed top-down worlds whose locations ask about "this location" (A Link to the Past's bosses), and the logic of
 * one of them: a real state manager, its static data as the proxy hands it out, and the items of the world in a fixed
 * mixed order.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { StateManager } from '../stateManager/stateManager.js';
import { evaluateRule } from '../shared/ruleEngine.js';

const DIR = new URL('../../presets/procgen_topdown/', import.meta.url);
const quiet = { log() {}, debug() {}, info() {}, warn() {}, error() {} };

export const asksForPlace = (rule) => /"type":"name","name":"location"/.test(JSON.stringify(rule ?? null));

export const worldsThatAskForPlaces = () => readdirSync(DIR).filter((d) => existsSync(new URL(`${d}/${d}_rules.json`, DIR)))
    .map((name) => ({ name, doc: JSON.parse(readFileSync(new URL(`${name}/${name}_rules.json`, DIR), 'utf8')) }))
    .filter(({ doc }) => doc.preset_sidecars?.['1'] && asksForPlace(doc.regions['1']));

export class PlaceLogic {
    constructor(doc) {
        this.sm = new StateManager(evaluateRule, quiet);
        this.sm.loadFromJSON(structuredClone(doc), '1');
        const all = Object.values(doc.regions['1']).flatMap((r) => (r.locations ?? []).map((l) => l.item?.name)).filter(Boolean);
        this.items = all.map((name, i) => [(i * 7919) % 1009, name]).sort((a, b) => a[0] - b[0]).map(([, name]) => name);
        this.held = 0;
        const asMap = (v) => (v instanceof Map ? v : new Map((Array.isArray(v) ? v : Object.values(v ?? {})).map((e) => [e.name, e])));
        const data = this.sm.getStaticGameData();
        this.staticData = { ...data, locations: asMap(data.locations), regions: asMap(data.regions) };
        this.snapshot = structuredClone(this.sm.getSnapshot());
    }
    /** Hold the first `share` of the items (never fewer than before), and take the snapshot. */
    hold(share) {
        for (const n = Math.round(share * this.items.length); this.held < n; this.held++) this.sm.addItemToInventory(this.items[this.held], 1);
        this.sm.computeReachableRegions();
        this.snapshot = structuredClone(this.sm.getSnapshot());
        return this.snapshot;
    }
}
