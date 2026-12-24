/**
 * AN-REVEAL-1: when a mystery's names may show. The real runtime, the real DiscoveryState and its name gate, over every
 * committed preset whose goal is a question (derived from `frontend/presets/`), each held to an independent reading of
 * the graph: a visit shows once one opener was made AND its needs were met; a question once one of its papers' visits
 * can be made, or it can be solved. Titles and messages name only the preset and node ids.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import './actionNodesLibrary.js';
import { ActionNodesRuntime } from './actionNodesRuntime.js';
import { playLiveToGoal } from './actionLiveSim.js';
import { cardVisibility, loopRecordView, nodeCardModel } from './nodeCard.js';
import { needKindIn, needKindText } from './mysteryNames.js';
import { questionReady } from './actionModel.js';
import { ResourceLedger } from '../resourceChannels/resourceLedger.js';
import { DiscoveryState } from '../discovery/state.js';
import { revealExits, revealStartNeighbourhood } from '../discovery/revealCore.js';
import { HELD_NAME, earnedExits, setNameGate, toldItemText, toldPlacedItemText, toldQueueEntry } from '../discovery/nameGate.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const PRESETS = join(REPO, 'frontend/presets');
const WORLDS = readdirSync(PRESETS).filter((d) => d.startsWith('action_nodes_')).flatMap((d) => readdirSync(join(PRESETS, d))
    .map((s) => join(PRESETS, d, s, `${s}_rules.json`)).filter((f) => existsSync(f))
    .map((f) => ({ name: d, rules: JSON.parse(readFileSync(f, 'utf8')) })));
const questionsOf = (rules) => Object.values(rules.preset_sidecars['1']).flatMap((s) => s.playable_payload?.questions ?? []);
const MYSTERIES = WORLDS.filter((w) => questionsOf(w.rules).length);
const OTHERS = WORLDS.filter((w) => !questionsOf(w.rules).length);

afterEach(() => setNameGate(null));

/** One page: a fresh discovery state and runtime, wired as index.js wires them. `store` outlives it (localStorage). */
function boot(rules, { store = { saved: null }, discoveryOn = true, before = null, gated = true } = {}) {
    const regions = new Map(Object.entries(rules.regions['1']));
    const disc = new DiscoveryState();
    disc.setDependencies({
        eventBus: { publish() {} },
        stateManager: { getStaticData: () => ({ regions }), getStartRegions: () => rules.start_regions['1'].default },
    });
    const reveals = () => {
        revealStartNeighbourhood(disc, regions, disc.getStartRegions());
        for (const { region, exits } of earnedExits()) revealExits(disc, regions, region, exits);
    };
    const startAfresh = () => { disc.clearDiscovery(); reveals(); };
    startAfresh();
    const page = { disc, regions, checked: new Set(), inventory: {}, on: discoveryOn, startAfresh };
    const ledger = new ResourceLedger({ publish() {} });
    const rt = new ActionNodesRuntime({
        ledger: () => ledger,
        publish() {},
        dispatch: (event, d) => { if (event === 'user:locationCheck') page.checked.add(d.locationName); },
        gameState: () => null,
        historyStore: { load: () => store.saved && JSON.parse(store.saved), save: (_k, v) => { store.saved = JSON.stringify(v); } },
        revealExits: (region, exits) => revealExits(disc, regions, region, exits),
        refreshReveals: () => { disc.retryRefused(); reveals(); },
        discoveryOn: () => page.on,
        setNameGate: (gate) => { if (!gated) return; setNameGate(gate); if (gate) startAfresh(); },
    });
    page.rt = rt;
    page.snapshot = () => rt.onSnapshot({ inventory: { ...page.inventory }, checkedLocations: [...page.checked] });
    before?.(page);
    rt.loadWorld(rules, '1');
    page.snapshot();
    return page;
}

/** The graph's own reading, apart from mysteryNames.js: raw payloads only. */
function truthOf(rules) {
    const side = rules.preset_sidecars['1'];
    const block = rules.action_nodes['1'];
    const mystery = rules.world['1'].slot_data.mystery;
    const itemOfPaper = Object.fromEntries(Object.entries(mystery.items).map(([item, paper]) => [paper, item]));
    return { side, block, mystery, itemOfPaper };
}

const rngOf = (seed) => { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; };

/** Everything a mystery may do in play, at random: a paper or a solve arrives, a visit is made, a loop ends. */
function step(page, rnd) {
    const { rt } = page;
    const m = rt.model;
    const papers = [...rt.paperOfItem.keys()].filter((n) => !page.inventory[n]);
    const items = Object.fromEntries(m.boons.map((b) => [b.id, page.inventory[b.name] ?? 0]));
    const solved = new Set(m.questions.filter((q) => page.checked.has(q.location)).map((q) => q.id));
    const ready = m.questions.filter((q) => !solved.has(q.id) && questionReady(q, items, solved));
    const acts = m.nodes.filter((n, i) => i !== m.startIndex && !rt._whyNotLogic(n.id));
    const roll = rnd();
    if (roll < 0.25 && papers.length) page.inventory[papers[Math.floor(rnd() * papers.length)]] = 1;
    else if (roll < 0.4 && ready.length) {
        const q = ready[Math.floor(rnd() * ready.length)];
        page.checked.add(q.location);
        const flag = m.knowledge.find((f) => f.solves === q.id);
        if (flag) page.inventory[flag.item] = 1;
    } else if (roll < 0.9 && acts.length) { rt.perform(acts[Math.floor(rnd() * acts.length)].id); return; } else rt.onLoopReset('test');
    page.snapshot();
}

const allTexts = (page) => {
    const { rt } = page;
    const v = rt.nodeStates();
    return rt.model.nodes.flatMap((n) => {
        const visibility = cardVisibility(rt.toldModel(), n.id, (id) => page.disc.isRegionDiscovered(id));
        const card = nodeCardModel({ payload: rt.payloads[n.id], state: v.states[n.id], visibility, model: rt.toldModel(), needKind: rt.needKindOf(n.id), hidden: rt.hidden(n.id) });
        return [
            visibility === 'shown' ? '' : JSON.stringify(card?.title ?? ''),
            rt.whyNotLeave?.(n.id, n.exits[0]?.name)?.text ?? '',
            JSON.stringify(toldQueueEntry({ type: 'customAction', actionName: 'act', sourceRegion: n.id, params: { nodeId: null, label: n.name } })),
        ].map((text) => ({ about: n.id, text }));
    });
};

it('there are mysteries and other worlds to hold', () => {
    expect(MYSTERIES.length).toBeGreaterThan(1);
    expect(OTHERS.length).toBeGreaterThan(0);
});

it('a visit that needs a paper and a solved question says both, and one kind once the other is met', () => {
    const model = {
        startIndex: 0, questions: [{}], boons: [{ stats: [[0, 1]] }], knowledge: [{ solves: 'q' }],
        nodes: [{}, { reqStats: [[0, 1]], reqRes: [], reqKnow: [0] }],
    };
    const words = (stat, known) => needKindText(needKindIn(model, { stats: [stat], resources: [], known: [known] }, 1));
    expect([words(0, 0), words(0, 1), words(1, 0), words(1, 1)])
        .toEqual(['needs a paper and a question solved', 'needs a paper', 'needs a question solved', '']);
});

describe.each(MYSTERIES)('$name', ({ rules }) => {
    const { side, itemOfPaper } = truthOf(rules);

    it("a paper's id is its visit's node id, in the graph and in the case's own export", () => {
        const { mystery } = truthOf(rules);
        const m = boot(rules).rt.model;
        for (const paper of Object.values(mystery.items)) expect(m.nodeIx.has(paper), paper).toBe(true);
        const file = join(REPO, 'frontend/modules/mystery-clue-game', mystery.case, 'visits.json');
        if (existsSync(file)) for (const v of JSON.parse(readFileSync(file, 'utf8')).visits) expect(v.paper.id).toBe(v.id);
    });

    it('at load: a named visit to make, and every visit that needs something is unnamed', () => {
        const page = boot(rules);
        const { rt, disc } = page;
        const named = rt.model.nodes.filter((n, i) => i !== rt.model.startIndex && disc.isRegionDiscovered(n.id));
        expect(named.length).toBeGreaterThan(0);
        for (const n of named) expect(rt.needKindOf(n.id), n.id).toBeNull();
        const hidden = rt.model.questions.filter((q) => !disc.isLocationDiscovered(q.location));
        expect(hidden.some((q) => q.goal)).toBe(false);
    });

    it('in play: what shows is exactly what the rule lets show, nothing goes away, no hidden question is solvable', () => {
        for (let seed = 1; seed <= 12; seed += 1) {
            const page = boot(rules);
            const { rt, disc } = page;
            const m = rt.model;
            const rnd = rngOf(seed);
            const expected = new Set();
            const questions = new Set();
            const made = new Set([m.nodes[m.startIndex].id]);
            const grow = () => {
                const solved = new Set(m.questions.filter((q) => page.checked.has(q.location)).map((q) => q.id));
                const items = Object.fromEntries(m.boons.map((b) => [b.id, page.inventory[b.name] ?? 0]));
                const met = (id) => {
                    const req = side[id].playable_payload.requires ?? {};
                    return Object.keys(req.stats ?? {}).every((s) => !itemOfPaper[s] || page.inventory[itemOfPaper[s]])
                        && m.nodes[m.nodeIx.get(id)].reqKnow.every((k) => !m.knowledge[k].solves || solved.has(m.knowledge[k].solves));
                };
                m.nodes.forEach((n, i) => {
                    if (rt.counts[i] >= n.limit) made.add(n.id);
                    if (i === m.startIndex || made.has(n.id) || (met(n.id) && n.after.flat().some((a) => made.has(m.nodes[a].id)))) expected.add(n.id);
                });
                for (const q of m.questions) {
                    const visits = q.ways.flatMap((w) => w.boons.map((b) => page.rt.paperOfItem.get(m.boons.find((x) => x.id === b).name)));
                    if (q.goal || solved.has(q.id) || questionReady(q, items, solved) || visits.some(met)) questions.add(q.id);
                    else if (!questions.has(q.id)) expect(questionReady(q, items, solved)).toBe(false);
                }
            };
            for (let k = 0; k < 60; k += 1) {
                grow();
                expect(m.nodes.filter((n) => disc.isRegionDiscovered(n.id)).map((n) => n.id).sort(), `seed ${seed} step ${k}`).toEqual([...expected].sort());
                expect(m.questions.filter((q) => disc.isLocationDiscovered(q.location)).map((q) => q.id).sort(), `seed ${seed} step ${k}`).toEqual([...questions].sort());
                for (const n of m.nodes) for (const e of n.exits) if (!expected.has(e.target) && m.nodeIx.has(e.target)) expect(disc.isExitDiscovered(n.id, e.name)).toBe(false);
                // ⚖ the maintainer 2026-12-24 (eef305c4, A): a visit may have no card, but then a "???" is on the board.
                const standing = m.nodes.map((n) => cardVisibility(m, n.id, (id) => disc.isRegionDiscovered(id)));
                if (standing.includes('hidden')) expect(standing, `seed ${seed} step ${k}`).toContain('placeholder');
                const unnamed = m.nodes.filter((n) => !expected.has(n.id)).map((n) => n.name);
                for (const { about, text } of allTexts(page)) expect(unnamed.filter((name) => text.includes(name)).length, `text about ${about}`).toBe(0);
                step(page, rnd);
            }
        }
    });

    it('a "???" says the kind of need, in the approved words', () => {
        const { rt } = boot(rules);
        const kinds = rt.model.nodes.map((n) => {
            const req = side[n.id].playable_payload.requires ?? {};
            const paper = Object.keys(req.stats ?? {}).some((s) => itemOfPaper[s]);
            const question = (rt.node(n.id).reqKnow ?? []).some((k) => rt.model.knowledge[k].solves);
            const words = paper && question ? 'needs a paper and a question solved' : paper ? 'needs a paper' : question ? 'needs a question solved' : '';
            expect(needKindText(rt.needKindOf(n.id)), n.id).toBe(words);
            return words;
        });
        expect(kinds.some(Boolean)).toBe(true);
    });

    it('rule and item lines: an own paper not held is "a paper", a hidden question "a question solved", others stay', () => {
        const page = boot(rules);
        const [paper] = page.rt.paperOfItem.keys();
        expect(toldItemText(paper)).toBe('a paper');
        expect(toldPlacedItemText(paper, '2', '1')).toBe(paper);
        expect(toldItemText('A loose note')).toBe('A loose note');
        page.inventory[paper] = 1;
        page.snapshot();
        expect(toldItemText(paper)).toBe(paper);
        const hidden = boot(rules).rt.model.questions.find((q) => !page.disc.isLocationDiscovered(q.location));
        if (hidden) expect(toldItemText(`Solved: ${hidden.location}`)).toBe('a question solved');
    });

    it('the state decides, not the event: everything held before the world loaded, or after a page reload', () => {
        const store = { saved: null };
        const first = boot(rules, { store });
        const rnd = rngOf(7);
        for (let k = 0; k < 80; k += 1) step(first, rnd);
        const again = boot(rules, { store, before: (p) => { p.inventory = { ...first.inventory }; p.checked = new Set(first.checked); } });
        for (const n of again.rt.model.nodes) {
            if (n.location && first.checked.has(n.location)) expect(again.disc.isRegionDiscovered(n.id), n.id).toBe(true);
        }
        const before = [...again.disc.getDiscoveredRegions()].sort();
        again.startAfresh();
        expect([...again.disc.getDiscoveredRegions()].sort()).toEqual(before);
    });

    it('after a page reload nothing is named less than without the gate, but what the gate holds', () => {
        for (let seed = 1; seed <= 4; seed += 1) {
            const store = { saved: null };
            const page = boot(rules, { store });
            const rnd = rngOf(seed);
            for (let k = 0; k < 50; k += 1) {
                step(page, rnd);
                if (k % 5) continue;
                const before = (p) => { p.inventory = { ...page.inventory }; p.checked = new Set(page.checked); };
                const saved = { saved: store.saved };
                setNameGate(null);
                const plain = boot(rules, { store: { ...saved }, before, gated: false });
                const again = boot(rules, { store: { ...saved }, before });
                for (const n of again.rt.model.nodes) {
                    if (plain.disc.isRegionDiscovered(n.id) && again.rt.isNodeShown(n.id)) expect(again.disc.isRegionDiscovered(n.id), `seed ${seed} step ${k} ${n.id}`).toBe(true);
                    if (plain.disc.isRegionDiscovered(n.id) && again.rt.needKindOf(n.id) === null) expect(again.disc.isRegionDiscovered(n.id), `seed ${seed} step ${k} ${n.id}`).toBe(true);
                }
                setNameGate(page.rt.nameGate());
            }
        }
    });

    it('a new game of the same seed names what a first game names, and lists nothing held from the saved history', () => {
        const store = { saved: null };
        const page = boot(rules);
        const fresh = [...page.disc.getDiscoveredRegions()].sort();
        const needy = page.rt.model.nodes.filter((n) => page.rt.needKindOf(n.id)).map((n) => n.id);
        // A first game played on, in which every visit held at a start was made.
        const first = boot(rules, { store });
        const rnd = rngOf(3);
        for (let k = 0; k < 120; k += 1) step(first, rnd);
        for (const id of needy) if (!first.rt.completedLoops.has(id)) first.rt.completedLoops.set(id, 1);
        first.rt._saveHistory();
        first.rt.onLoopReset('test');
        const next = boot(rules, { store });
        expect([...next.disc.getDiscoveredRegions()].sort()).toEqual(fresh);
        for (const c of next.rt.completedBefore()) expect(next.disc.isRegionDiscovered(c.nodeId), c.nodeId).toBe(true);
        // The tag, the step list and the hover texts: nothing on a "???", and no held name in a named visit's steps.
        const { rt } = next;
        const states = rt.nodeStates().states;
        const held = rt.model.nodes.filter((n) => !rt.isNodeShown(n.id));
        expect(held.some((n) => rt.completedBeforeLoopOf(n.id) !== null), 'the old history has a held visit').toBe(true);
        for (const n of rt.model.nodes) {
            const card = nodeCardModel({
                payload: rt.payloads[n.id], state: states[n.id], visibility: rt.isNodeShown(n.id) ? 'shown' : 'placeholder',
                model: rt.toldModel(), completedBefore: rt.completedBeforeLoopOf(n.id), loopRecord: rt.loopRecordOf(n.id),
                recordOpen: true, needKind: rt.needKindOf(n.id), hidden: rt.hidden(n.id),
            });
            if (!rt.isNodeShown(n.id)) expect(Object.keys(card).sort(), n.id).toEqual(['nodeId', 'placeholder', 'state', 'title']);
            else {
                const text = JSON.stringify([card.completedBefore, card.unmet, loopRecordView(rt.toldModel(), rt.loopRecordOf(n.id), 1)]);
                expect(held.filter((h) => text.includes(h.name)).length, n.id).toBe(0);
            }
        }
    });

    it.each([
        ['another seed', (d) => { d.seed = `${d.seed ?? ''}9`; d.seed_name = `${d.seed_name ?? ''}9`; }],
        ['the same rules again: the player\'s own reset', () => {}],
    ])('loaded over a played game in the same page (%s): names what a first game names', (_what, change) => {
        const names = (page) => JSON.stringify([[...page.disc.getDiscoveredRegions()].sort(),
            page.rt.model.nodes.filter((n) => page.rt.isNodeShown(n.id)).map((n) => n.id), [...page.rt.shown.questions].sort()]);
        const fresh = names(boot(rules));
        const page = boot(rules);
        const rnd = rngOf(5);
        for (let k = 0; k < 120; k += 1) step(page, rnd);
        expect(names(page)).not.toBe(fresh);
        const next = structuredClone(rules);
        change(next);
        page.checked.clear();
        page.inventory = {};
        page.rt.loadWorld(next, '1');
        page.snapshot();
        expect(names(page)).toBe(fresh);
    });

    it('in another slot of a multiworld, with every paper elsewhere: held at load, named when the paper arrives', () => {
        // The same world as player 2; its papers lie in another world, so no location here holds one.
        const slot2 = Object.fromEntries(Object.entries(structuredClone(rules)).map(([k, v]) => [k,
            v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).join() === '1' ? { 2: v['1'] } : v]));
        for (const region of Object.values(slot2.regions['2'])) {
            for (const loc of region.locations ?? []) if (loc.item && !loc.item.name?.startsWith('Solved: ')) loc.item = { ...loc.item, name: 'Sword', player: 1 };
        }
        const page = boot(rules);
        const rt = page.rt;
        const shown = () => rt.model.nodes.filter((n) => rt.isNodeShown(n.id)).map((n) => n.id);
        const atLoad = shown();
        page.inventory = {};
        page.checked.clear();
        page.regions = new Map(Object.entries(slot2.regions['2']));
        rt.loadWorld(slot2, '2');
        page.snapshot();
        expect(shown()).toEqual(atLoad);
        expect(rt.paperOfItem.size).toBeGreaterThan(0);
        expect(toldPlacedItemText('Sword', 1, 2)).toBe('Sword');
        const [paper] = rt.paperOfItem.keys();
        expect(toldPlacedItemText(paper, 2, 2)).toBe('a paper');
        // The papers come from the other world, and every opener is made: all visits of papers only are named.
        for (const item of rt.paperOfItem.keys()) page.inventory[item] = 1;
        page.snapshot();
        for (const n of rt.model.nodes) rt.cleared.add(n.id);
        page.snapshot();
        expect(toldItemText(paper)).toBe(paper);
        for (const n of rt.model.nodes) if (!rt.needKindOf(n.id)) expect(rt.isNodeShown(n.id), n.id).toBe(true);
        expect(shown().length).toBeGreaterThanOrEqual(atLoad.length);
    });

    it('a refusal for a paper not held is "needs a paper" and no more; held back by no one, it keeps its name and numbers', () => {
        const page = boot(rules);
        const { rt } = page;
        const whys = () => rt.model.nodes.map((n) => rt.whyNotAct(n.id)).filter((w) => w?.code === 'stat' || w?.code === 'resource').map((w) => w.text);
        const told = whys();
        expect(new Set(told)).toEqual(new Set(told.length ? ['needs a paper'] : []));
        page.on = false;
        expect(whys()).toHaveLength(told.length);
        for (const text of whys()) expect(text).toMatch(/^needs (?!a paper).+ \d+ \(has 0\)$/);
    });

    it('a refused tick is made when the need arrives, and not before', () => {
        const page = boot(rules);
        const { rt, disc } = page;
        const held = rt.model.nodes.find((n) => rt.needKindOf(n.id) !== null);
        expect(disc.toggleRegionDiscovery(held.id)).toBe(false);
        expect(disc.refused.size).toBeGreaterThan(0);
        rt.shown.nodes.add(held.id);
        disc.retryRefused();
        expect(disc.isRegionDiscovered(held.id)).toBe(true);
    });

    it('the bot plays the same acts, loops and rows, and its texts name nothing held', () => {
        const row = (l) => ({ kind: l.kind, entries: l.entries, acts: l.acts, checks: l.checks, attempt: l.attempt });
        const keys = { plain: [], told: [] };
        const plain = playLiveToGoal(rules, { onPlan: (plan) => keys.plain.push(plan.key) });
        const told = playLiveToGoal(rules, { told: true, onPlan: (plan, rt) => {
            keys.told.push(plan.key);
            const held = [
                ...rt.model.nodes.filter((n) => !rt.isNodeShown(n.id)).map((n) => n.name),
                ...rt.model.questions.filter((q) => !rt.shown.questions.has(q.id)).map((q) => q.name),
            ];
            const text = [plan.reason, ...plan.lines].join('\n');
            expect(held.filter((name) => text.includes(name)).length).toBe(0);
        } });
        expect(told.reachedGoal).toBe(true);
        expect(told.loops.map(row)).toEqual(plain.loops.map(row));
        // The key by which the runner knows a plan again: told names ("???") would make two plans one.
        expect(keys.told).toEqual(keys.plain);
    });

    it('with discovery off, every text is as it was', () => {
        const page = boot(rules, { discoveryOn: false });
        const [paper] = page.rt.paperOfItem.keys();
        expect(toldItemText(paper)).toBe(paper);
        expect(page.rt.toldModel()).toBe(page.rt.model);
        const entry = { type: 'regionMove', sourceRegion: 'Menu', destinationRegion: page.rt.model.nodes.find((n) => page.rt.needKindOf(n.id)).id };
        expect(toldQueueEntry(entry)).toBe(entry);
    });
});

describe.each(OTHERS)('$name (no mystery)', ({ rules }) => {
    it('has no gate, no need and the very model', () => {
        const page = boot(rules);
        expect(page.rt.nameGate()).toBeNull();
        expect(page.rt.toldModel()).toBe(page.rt.model);
        for (const n of page.rt.model.nodes) expect(page.rt.needKindOf(n.id)).toBeNull();
        expect(page.disc.refused.size).toBe(0);
        expect(toldItemText(HELD_NAME)).toBe(HELD_NAME);
    });
});
