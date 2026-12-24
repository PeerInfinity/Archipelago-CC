/**
 * The Action Nodes panel's model (AN-PANEL-1): lines, buttons, exits, the two switches; and over simulated states of
 * every committed world, that it lists each action once, tells no more than the Region Graph, and greys exactly the
 * buttons whose act `performNode` refuses.
 */
import { afterEach, describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { actionNodesPanelModel, spokenAnswer } from './actionNodesPanel.js';
import { ActionNodesRuntime } from './actionNodesRuntime.js';
import { nodeCardView } from './nodeCardOverlay.js';
import { PLACEHOLDER_TEXT, cardVisibility } from './nodeCard.js';
import { performNode, performable } from './nodeClickAction.js';
import { ACT_ACTION } from './actionGraphCompiler.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { DiscoveryState } from '../discovery/state.js';
import { revealExits, revealStartNeighbourhood } from '../discovery/revealCore.js';
import { earnedExits, setNameGate } from '../discovery/nameGate.js';
import { needKindText } from './mysteryNames.js';
import { discoveryContext, exitVisibility, regionVisibility } from '../regionView/regionViewModel.js';

const PRESETS = join(dirname(fileURLToPath(import.meta.url)), '../../presets');
const P = '1';
const worldsOnDisk = readdirSync(PRESETS).filter((d) => d.startsWith('action_nodes_'));
const rulesOf = (dir) => {
    const seed = readdirSync(join(PRESETS, dir)).find((d) => d.startsWith('AP_'));
    return JSON.parse(readFileSync(join(PRESETS, dir, seed, `${seed}_rules.json`), 'utf8'));
};

/** A committed world through the real runtime, discovery state and card view, with a stand-in for gameState and Loops. */
function worldOf(rules, { loopMode = true, level = () => null } = {}) {
    const regions = new Map(Object.entries(rules.regions[P]));
    const disc = new DiscoveryState();
    disc.setDependencies({ eventBus: { publish() {} }, stateManager: { getStaticData: () => ({ regions, startRegions: ['Menu'] }), getLatestStateSnapshot: () => null } });
    const reveals = () => {
        revealStartNeighbourhood(disc, regions, ['Menu']);
        for (const { region, exits } of earnedExits()) revealExits(disc, regions, region, exits);
    };
    disc.initialize();
    reveals();
    const w = { rules, regions, disc, inventory: {}, checked: [], queue: [], running: false, mana: rules.action_nodes[P].loop?.mana ?? 0 };
    const gs = {
        get isLoopModeActive() { return loopMode; }, startRegions: ['Menu'], getCurrentRegion: () => 'Menu', getLastRegionInPath: () => 'Menu',
        getCurrentMana: () => w.mana, setPerItemManaTable() {},
        addCustomAction: (actionName, params) => { w.queue.push({ type: 'customAction', actionName, params, sourceRegion: params.regionName }); return true; },
    };
    const ledger = new ResourceLedger();
    const rt = new ActionNodesRuntime({
        ledger: () => ledger, publish() {}, gameState: () => gs, gainMana: ({ amount }) => { w.mana += amount; },
        dispatch: (event, data) => { if (event === 'user:locationCheck') w.checked.push(data.locationName); },
        revealExits: (region, exits) => revealExits(disc, regions, region, exits), xpPriceLevel: (_cost, id) => level(id),
        // AN-REVEAL-1: the name gate of a mystery, as index.js wires it.
        discoveryOn: () => true, refreshReveals: () => { disc.retryRefused(); reveals(); },
        setNameGate: (gate) => { setNameGate(gate); if (gate) { disc.clearDiscovery(); reveals(); } },
    });
    rt.loadWorld(rules, P);
    const isDiscovered = (id) => disc.isRegionDiscovered(id);
    const loopState = () => ({ isProcessing: w.running, isPaused: false, getActionQueue: () => w.queue });
    const deps = { runtime: rt, gameState: () => gs, loopState, isDiscovered, dispatcher: { publish() {} }, askRoute: () => 'Cancel' };
    const view = () => nodeCardView({ runtime: rt, loopMode: () => loopMode, loopState, discovery: () => ({ enabled: true, isRegionDiscovered: isDiscovered }) });
    Object.assign(w, {
        rt, deps, view, isDiscovered,
        snap: () => rt.onSnapshot({ inventory: { ...w.inventory }, checkedLocations: [...w.checked] }),
        panel: (extra = {}) => actionNodesPanelModel({ runtime: rt, view: view(), loopMode, canDo: performable(deps), ...extra }),
        act: (id) => rt.perform(id, { fromLoop: true }),
    });
    w.snap();
    return w;
}
afterEach(() => setNameGate(null));
const line = (m, id) => m.lines.find((l) => l.id === id);

describe('the panel model', () => {
    const EXAMPLE = rulesOf('action_nodes_example');
    const TIDE = rulesOf('action_nodes_last_tide');
    let w;
    beforeEach(() => { w = worldOf(EXAMPLE); });

    it('says the loop and the region, and names the button by Loop mode', () => {
        expect(w.panel()).toMatchObject({ empty: false, whereText: w.rt.placeLine().text, actLabel: 'Queue act' });
        expect(w.panel().loopText).toMatch(/^Loop 1/);
        expect(worldOf(EXAMPLE, { loopMode: false }).panel().actLabel).toBe('Act');
    });

    it('lists the actions of the region without the start; a "???" has no facts and no button', () => {
        const m = w.panel();
        expect(m.lines.some((l) => l.id === EXAMPLE.action_nodes[P].start)).toBe(false);
        const unknown = m.lines.filter((l) => l.placeholder);
        expect(unknown.length).toBeGreaterThan(0);
        for (const l of unknown) {
            expect(l.title.startsWith(PLACEHOLDER_TEXT)).toBe(true);
            for (const k of ['price', 'level', 'count', 'canAct', 'text', 'words']) expect(l[k]).toBeUndefined();
        }
    });

    it('a level stands in every named line where a level changes the price ("Level 0" too), else in none', () => {
        expect(w.panel().lines.every((l) => l.placeholder || l.level === null)).toBe(true);
        const named = worldOf(EXAMPLE, { level: () => 0 }).panel().lines.filter((l) => !l.placeholder);
        expect(named.length).toBeGreaterThan(0);
        expect(named.every((l) => l.level === 'Level 0')).toBe(true);
    });

    it('while the queue runs the colour is live and the button judges the end of the queue', () => {
        const id = w.panel().lines.find((l) => l.canAct && w.rt.node(l.id).limit === 1).id;
        performNode(w.deps, id);
        expect(line(w.panel(), id)).toMatchObject({ state: 'done', canAct: false });
        w.running = true;
        expect(line(w.panel(), id)).toMatchObject({ state: 'ready', canAct: false });
    });

    it('allOpen follows the lines that can open', () => {
        const ids = w.panel().lines.filter((l) => !l.placeholder).map((l) => l.id);
        expect(w.panel().allOpen).toBe(false);
        expect(w.panel({ open: new Set(ids) }).allOpen).toBe(true);
        expect(w.panel({ open: new Set(ids.slice(1)) }).allOpen).toBe(false);
    });

    it('"Completed before" off takes the tag from the lines too, not from the cards', () => {
        const id = w.panel().lines.find((l) => l.canAct).id;
        w.act(id);
        w.rt.onLoopReset('loopState:loopReset');
        expect(line(w.panel(), id).completedBefore).toMatch(/completed before · loop 1/);
        const off = w.panel({ showCompletedBefore: false });
        expect(line(off, id).completedBefore).toBeNull();
        expect(off.showCompletedBefore).toBe(false);
        expect(w.view().completedBefore(id)).toBe(1);
    });

    it('exits come apart, only those of this region, and the list follows a move', () => {
        const t = worldOf(TIDE);
        const { model } = t.rt;
        const here = () => t.rt.liveState().at;
        const before = t.panel();
        const from = model.exits.filter((x) => x.from === here());
        expect(before.exits.length).toBeGreaterThan(0);
        expect(before.exits.every((x) => from.some((e) => e.id === x.id) && x.count === '')).toBe(true);
        expect(before.lines.some((l) => model.exitIx.has(l.id))).toBe(false);
        const exit = model.exitIx.get(before.exits.find((x) => !x.placeholder).id);
        t.rt.move(model.exits[exit].id);
        const after = t.panel();
        expect(after.whereText).not.toBe(before.whereText);
        expect(after.lines.every((l) => model.nodes[model.nodeIx.get(l.id)].region === model.exits[exit].to)).toBe(true);
    });

    it('with no way into the world from where the queue ends, every button is grey, as the click is refused', () => {
        const w = worldOf(rulesOf('action_nodes_omsi_town'));
        const live = w.panel().lines.filter((l) => l.canAct).map((l) => l.id);
        expect(live.length).toBeGreaterThan(0);
        w.deps.gameState().getLastRegionInPath = () => 'Elsewhere';
        expect(w.panel().lines.filter((l) => l.canAct)).toEqual([]);
        expect(live.map((id) => dryRun(w, id).ok)).toEqual(live.map(() => false));
    });

    it('after a press only a refusal, or fewer acts than were left, is said', () => {
        const w = worldOf(rulesOf('action_nodes_omsi_town'));
        const { model } = w.rt;
        const lines = () => w.panel({ open: new Set(model.nodeIds) }).lines;
        const many = lines().find((l) => l.canAct && l.repeatable);
        const answer = (id, times) => dryRun(w, id, { times });
        expect([answer(many.id, 1).ok, spokenAnswer(answer(many.id, 1))]).toEqual([true, null]);
        const all = answer(many.id, 'remaining');
        expect([all.ok, all.queued, spokenAnswer(all)]).toEqual([true, model.nodes[model.nodeIx.get(many.id)].limit, null]);
        // Fewer than were left (the plan says why), and a refusal.
        expect(spokenAnswer({ ...all, acts: 1, capped: { by: 'mana', text: 'x' }, text: 'A ×1 of the 3 left (stopped: x)' })).toBe('A ×1 of the 3 left (stopped: x)');
        const no = lines().find((l) => !l.placeholder && !l.canAct);
        const refused = answer(no.id, 1);
        expect([refused.ok, spokenAnswer(refused)]).toEqual([false, refused.text]);
        expect(refused.text).toBeTruthy();
        // The question about a route is a dialog of its own.
        expect(spokenAnswer({ ok: false, text: 'x', dialog: {} })).toBe(null);
    });

    it('with no world it is empty', () => {
        const runtime = new ActionNodesRuntime({});
        expect(actionNodesPanelModel({ runtime, view: nodeCardView({ runtime }), loopMode: false }).empty).toBe(true);
        expect(performable({ runtime })('x')).toBe(false);
    });
});

const nestedIn = {};
describe.each(worldsOnDisk)('over simulated states of %s', (dir) => {
    it('each action once; no more than the Region Graph; grey exactly where the act is refused', () => {
        const rules = rulesOf(dir);
        let seed = 7;
        const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
        let states = 0;
        let nested = 0;
        let needs = 0;
        for (let run = 0; run < 4; run++) {
            const w = worldOf(rules, { loopMode: run % 2 === 0 });
            const { rt } = w;
            const { model } = rt;
            const start = model.nodes[model.startIndex].id;
            const items = Object.keys(rules.action_nodes[P].boosts ?? {}).sort(() => rnd() - 0.5);
            const pool = w.mana;
            for (let step = 0; step < 14; step++) {
                states++;
                const ctx = discoveryContext({ active: true, discovery: w.disc, regions: w.regions });
                const edge = (a, b) => exitVisibility({ source: a, target: b,
                    forwardExitName: w.regions.get(a).exits.find((e) => e.connected_region === b)?.name,
                    reverseExitName: w.regions.get(b).exits.find((e) => e.connected_region === a)?.name }, ctx);
                const m = w.panel({ open: new Set(model.nodeIds) });
                const at = rt.liveState().at;
                // Each action the graph draws in this region, once.
                const drawn = model.nodes.filter((n) => n.id !== start && n.region === at && regionVisibility(n.id, ctx) !== 'hidden').map((n) => n.id);
                expect(m.lines.map((l) => l.id).sort()).toEqual([...drawn].sort());
                for (const l of m.lines) {
                    const named = regionVisibility(l.id, ctx) === 'shown';
                    expect(l.placeholder).toBe(!named);
                    if (l.under) { nested++; expect(edge(l.under, l.id)).not.toBe('hidden'); }
                    // No name of an action the graph does not name, anywhere in the line.
                    const said = JSON.stringify([l.title, l.words, (l.text ?? []).filter((t) => t.cls === 'after')]);
                    for (const n of model.nodes) if (n.id !== start && cardVisibility(model, n.id, w.isDiscovered) !== 'shown') expect(said.includes(`"${n.name}"`) || said.includes(`after ${n.name}`) || said.includes(`and ${n.name}`)).toBe(false);
                    if (rt.hidden(l.id).after) expect([l.under, l.words ?? null]).toEqual([null, null]);
                    // A mystery's visit whose need is not met: at the top, with the kind of need and nothing else.
                    const kind = rt.needKindOf(l.id);
                    if (kind) { needs++; expect([l.under, l.words ?? null]).toEqual([null, null]); }
                    if (l.placeholder) expect([l.title, l.words]).toEqual([[PLACEHOLDER_TEXT, needKindText(kind)].filter(Boolean).join(' '), undefined]);
                }
                // The button is live exactly where the click does something (or asks the way).
                for (const l of [...m.lines, ...m.exits].filter((x) => !x.placeholder)) {
                    const r = dryRun(w, l.id);
                    expect([l.id, l.canAct]).toEqual([l.id, r.ok || r.code === 'route-asked']);
                }
                // Play on: an act, a queued act, an item, a solved question, a new loop.
                const ready = model.nodes.filter((n) => n.id !== start && !rt._whyNotLogic(n.id));
                if (ready.length && rnd() < 0.7) { w.act(ready[Math.floor(rnd() * ready.length)].id); w.mana = Math.max(0, w.mana - 1); }
                if (ready.length && rnd() < 0.4) w.queue.push({ type: 'customAction', actionName: ACT_ACTION, sourceRegion: ready[0].id, params: { nodeId: ready[0].id } });
                if (items.length && rnd() < 0.6) { const it = items.pop(); w.inventory[it] = (w.inventory[it] ?? 0) + 1; }
                const question = (model.questions ?? []).find((q) => !w.checked.includes(q.location));
                if (question && rnd() < 0.2) w.checked.push(question.location);
                if (model.exits?.length && rnd() < 0.3) rt.move(model.exits.find((x) => x.from === at)?.id);
                if (rnd() < 0.2) { w.queue = []; w.mana = pool; rt.onLoopReset('gameState:loopReset'); }
                w.snap();
            }
        }
        expect(states).toBe(56);
        nestedIn[dir] = nested;
        expect(needs > 0).toBe(mysteryOf(rules));
    }, 30000);
});
it('the simulated states had actions standing under others (the check above was not empty)', () => {
    // Not in every world: in some the case keeps every opener back, or the start opens everything.
    expect(Object.keys(nestedIn)).toEqual(worldsOnDisk);
    expect(Object.values(nestedIn).filter((n) => n > 0).length).toBeGreaterThan(worldsOnDisk.length / 2);
});

/** Is the world's goal a question: does its Case carry any? */
function mysteryOf(rules) { return Object.values(rules.preset_sidecars[P]).some((x) => x.playable_payload?.questions?.length); }

/** What the click would answer, with nothing done: the queue refuses every entry, `actNow` / `moveNow` do nothing. */
function dryRun(w, id, opts) {
    const gs = w.deps.gameState();
    const runtime = Object.create(w.rt, { actNow: { value: () => ({ completed: true }) }, moveNow: { value: () => ({ completed: true }) } });
    return performNode({ ...w.deps, runtime, gameState: () => Object.create(gs, { addCustomAction: { value: () => true } }) }, id, opts);
}
