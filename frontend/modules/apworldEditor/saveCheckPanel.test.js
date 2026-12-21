/**
 * apworldEditor/saveCheckPanel.test — the panel's side of the check after a save (edit-room-warn): two lines of its own,
 * about the document that was saved and no other, drawn without touching anything else on the page.
 *
 * ⛓ The worker is a stand-in that answers when a row says so; what it was handed is cloned as a real one's would be. The
 * worlds are the committed presets with maze rooms, the smallest first, picked at test time.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { REGISTRY_LIBRARIES } from '../../../scripts/procgen/reference/registry.mjs';
import eventBus from '../../app/core/eventBus.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import ApworldEditorUI from './apworldEditorUI.js';
import { fakeDocument, written } from './panelDom.testkit.js';
import { librarySourceFor } from './librarySourcePicker.js';
import { regenerateRegionEntry } from './regionRegenerate.js';
import { applyRulesDocOp } from './rulesDocOps.js';
import {
    answerSaveCheck, EDITED_ROOM_WORDING, LIBRARY_ROOM_WORDING, LOST_GOAL_WARNING, looserRulesWarning, saveCheckJob,
} from './saveCheck.js';

const started = vi.hoisted(() => []);
vi.mock('./saveCheck.js', async (original) => {
    const real = await original();
    return { ...real, startSaveCheck: (args) => {
        const run = { args, job: structuredClone(real.saveCheckJob(args)), stopped: 0 };
        run.promise = new Promise((resolve) => { run.answer = async (a) => { resolve(a); await run.promise; await Promise.resolve(); }; });
        started.push(run);
        return { promise: run.promise, cancel: () => { run.stopped += 1; run.answer({ ok: false, cancelled: true }); } };
    } };
});

/** Generate's worker, on this thread. */
vi.mock('./regionGenerationRun.js', async (original) => ({ ...await original(),
    runRegenerateInWorker: (args) => ({ promise: Promise.resolve().then(() => ({ ...regenerateRegionEntry(args), ms: 1 })), cancel() {}, startedAt: () => 0, phase: () => 'running' }) }));

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const rel of REGISTRY_LIBRARIES) {
    // eslint-disable-next-line no-await-in-loop
    await import(join(ROOT, rel));
}
const deepFreeze = (o) => {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
    return o;
};

/** `[{doc, player, rooms}]`: the documents with a maze room that has a check or an exit, the smallest first. */
const WORLDS = execFileSync('git', ['-C', ROOT, 'ls-files', 'frontend/presets'], { encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\n').filter((f) => f.endsWith('_rules.json')).map((f) => ({ f, size: statSync(join(ROOT, f)).size }))
    .sort((a, b) => a.size - b.size).slice(0, 60).flatMap(({ f }) => {
        const doc = JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
        return Object.entries(doc.preset_sidecars ?? {}).map(([player, entries]) => ({ doc: deepFreeze(doc), player,
            rooms: Object.keys(entries).filter((n) => entries[n].substrate === 'maze' && entries[n].playable_payload?.tiles && doc.regions?.[player]?.[n]) }))
            .filter((w) => w.rooms.length > 0);
    });

/** A save of the room with one floor tile walled up: the op Edit ▸ hands the panel, its rules as they were. */
function savedRoom({ doc, player }, region) {
    const payload = structuredClone(doc.preset_sidecars[player][region].playable_payload);
    const taken = new Set([payload.entrance, ...payload.exits ?? [], ...payload.items ?? [], ...payload.obstacles ?? []].map((c) => `${c?.x},${c?.y}`));
    const at = payload.tiles.findIndex((t, i) => t === 0 && !taken.has(`${i % payload.width},${Math.floor(i / payload.width)}`));
    if (at >= 0) payload.tiles[at] = 1; else payload.tiles[payload.tiles.findIndex((t) => t === 1)] = 0;
    const rules = (list) => Object.fromEntries((list ?? []).map((e) => [e.name, e.access_rule]));
    const r = doc.regions[player][region];
    return { op: { op: 'replace-region-sidecar', player, region, payload, rules: { exits: rules(r.exits), locations: rules(r.locations) } }, moved: 0 };
}

beforeAll(() => {
    vi.stubGlobal('document', fakeDocument);
    vi.stubGlobal('alert', () => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => ({ ok: true,
        json: async () => JSON.parse(readFileSync(join(ROOT, 'frontend/schema/rules.schema.json'), 'utf8')) }));
});
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
beforeEach(() => { started.length = 0; });

async function open({ doc, player }) {
    const panel = new ApworldEditorUI({ element: fakeDocument.createElement('div'), on() {} }, {});
    panel.initialize();
    await vi.waitFor(() => expect(panel._rulesSchema).toBeTruthy());
    panel._chosenPlayer = player;
    panel._openSession(doc, { kind: 'rules', source: 'test' });
    return panel;
}
const lines = (panel) => panel.saveWarnings.children.map((c) => c.textContent);
/** Save `region` through the panel's own door and wait for its check to start. */
async function save(panel, world, region, out = savedRoom(world, region)) {
    const n = started.length;
    panel._onRoomEdited({ region }, out);
    await vi.waitFor(() => expect(started.length).toBe(n + 1));
    return started[n];
}
const looser = [{ kind: 'exit', name: 'east' }, { kind: 'check', name: 'Chest' }];
const BOTH = { ok: true, looser, undecided: null, lostGoal: true };
const W = WORLDS.find((w) => w.rooms.length > 1);

describe('a saved room\'s check on the page', () => {
    it('both lines, the rules first, directly under the status text; the status text is as without it', async () => {
        const panel = await open(W);
        const [region] = W.rooms;
        const run = await save(panel, W, region);
        const status = panel.statusLabel.textContent;
        expect([lines(panel), panel.saveWarnings.hidden]).toEqual([[], true]);
        await run.answer(BOTH);
        expect(lines(panel)).toEqual([looserRulesWarning(region, looser, EDITED_ROOM_WORDING), LOST_GOAL_WARNING]);
        expect(panel.saveWarnings.hidden).toBe(false);
        expect(panel.statusLabel.textContent).toBe(status);
        const kids = panel.rootElement.children;
        expect(kids.indexOf(panel.saveWarnings)).toBe(kids.indexOf(panel.statusLabel) + 1);
    });

    it('is asked about the document after the save, against the world as it was opened: after a second save too', async () => {
        const panel = await open(W);
        for (const region of W.rooms.slice(0, 2)) {
            // eslint-disable-next-line no-await-in-loop
            const run = await save(panel, W, region);
            expect(run.args.before).toEqual(W.doc);
            expect(run.args.after).toBe(panel.rulesDoc);
            expect(run.args.after).not.toEqual(W.doc);
            expect([run.args.player, run.args.region]).toEqual([W.player, region]);
        }
        const other = structuredClone(W.doc);
        other.game_name = 'another world';
        panel._openSession(other, { kind: 'rules', source: 'other' });
        expect((await save(panel, { ...W, doc: other }, W.rooms[0])).args.before).toEqual(other);
    });

    it('the answer draws nothing else: every field keeps its node, its typed text and the focus', async () => {
        const panel = await open(W);
        const run = await save(panel, W, W.rooms[0]);
        const field = panel.scrollContainer.querySelectorAll('input').find((i) => i.type !== 'checkbox');
        field.focus();
        field.value = 'half typed';
        const nodes = panel.scrollContainer.all();
        const page = written(panel.scrollContainer);
        const draws = ['_render', '_renderChrome', '_renderRegionsTab'].map((m) => vi.spyOn(panel, m));
        await run.answer(BOTH);
        expect(lines(panel)).toHaveLength(2);
        for (const d of draws) expect(d).not.toHaveBeenCalled();
        const after = panel.scrollContainer.all();
        expect(after.length).toBe(nodes.length);
        expect(after.every((n, i) => n === nodes[i])).toBe(true);
        expect(written(panel.scrollContainer)).toBe(page);
        expect(field.value).toBe('half typed');
    });

    it.each([
        ['undecided', { ok: true, looser: [], undecided: 'why', lostGoal: false }],
        ['over its time', { ok: false, timedOut: true }],
        ['the worker failed', { ok: false, workerFailed: true, threw: 'worker' }],
        ['the job threw', { ok: false, threw: 'x' }],
    ])('%s: the rules could not be checked, in the warning\'s place', async (_, a) => {
        const panel = await open(W);
        const [region] = W.rooms;
        await (await save(panel, W, region)).answer(a);
        expect([lines(panel), panel.saveWarnings.hidden]).toEqual([[EDITED_ROOM_WORDING.notChecked(region)], false]);
    });

    it('a warned room with an undecided part shows only the warning; a harmless edit nothing', async () => {
        const panel = await open(W);
        const [region] = W.rooms;
        await (await save(panel, W, region)).answer({ ok: true, looser, undecided: 'why', lostGoal: false });
        expect(lines(panel)).toEqual([looserRulesWarning(region, looser, EDITED_ROOM_WORDING)]);
        await (await save(panel, W, W.rooms[1])).answer({ ok: true, looser: [], undecided: null, lostGoal: false });
        expect([lines(panel), panel.saveWarnings.hidden]).toEqual([[], true]);
    });

    it('a room whose substrate checks no rules: no sentence, even over its time', async () => {
        const doc = structuredClone(W.doc);
        const [region] = W.rooms;
        doc.preset_sidecars[W.player][region].substrate = 'no-rule-check';
        const panel = await open({ ...W, doc });
        panel._checkSavedRoom({ before: doc, player: W.player, region, wording: EDITED_ROOM_WORDING });
        await vi.waitFor(() => expect(started).toHaveLength(1));
        await started[0].answer({ ok: false, timedOut: true });
        expect([lines(panel), panel.saveWarnings.hidden]).toEqual([[], true]);
    });

    it('a refused save and one that changed nothing start no check', async () => {
        const panel = await open(W);
        panel._onRoomEdited({ region: W.rooms[0] }, { error: 'no' });
        const same = savedRoom(W, W.rooms[0]);
        same.op.payload = structuredClone(W.doc.preset_sidecars[W.player][W.rooms[0]].playable_payload);
        panel._onRoomEdited({ region: W.rooms[0] }, same);
        await new Promise((r) => { setTimeout(r, 20); });
        expect(started).toEqual([]);
    });
});

describe('the check is about one document', () => {
    it('Undo takes the lines away', async () => {
        const panel = await open(W);
        await (await save(panel, W, W.rooms[0])).answer(BOTH);
        expect(lines(panel)).toHaveLength(2);
        panel._undo();
        expect([lines(panel), panel.saveWarnings.hidden]).toEqual([[], true]);
    });

    it.each([
        ['Undo', (panel) => panel._undo()],
        ['the next change', (panel) => panel._applyOp({ op: 'set-key', key: 'game_name', value: 'other' })],
    ])('%s takes the sentence away', async (_, act) => {
        const panel = await open(W);
        await (await save(panel, W, W.rooms[0])).answer({ ok: false, timedOut: true });
        expect(lines(panel)).toHaveLength(1);
        act(panel);
        expect([lines(panel), panel.saveWarnings.hidden]).toEqual([[], true]);
    });

    it.each([
        ['Undo', (panel) => panel._undo()],
        ['another edit', (panel) => panel._applyOp({ op: 'set-key', key: 'game_name', value: 'other' })],
        ['a new world', (panel) => panel._openSession(structuredClone(W.doc), { kind: 'rules', source: 'other' })],
        ['a closed panel', (panel) => panel.onPanelDestroy()],
    ])('%s stops a running check, and a late answer shows nothing', async (_, act) => {
        const panel = await open(W);
        const run = await save(panel, W, W.rooms[0]);
        act(panel);
        expect(run.stopped).toBe(1);
        await run.answer(BOTH);
        expect(lines(panel)).toEqual([]);
    });

    it('a late answer is dropped even where the worker could not be stopped', async () => {
        const panel = await open(W);
        const run = await save(panel, W, W.rooms[0]);
        panel._saveCheck.handle.cancel = () => {};
        panel._undo();
        await run.answer(BOTH);
        expect(lines(panel)).toEqual([]);
    });

    it('a second save takes the first one\'s place', async () => {
        const panel = await open(W);
        const first = await save(panel, W, W.rooms[0]);
        const second = await save(panel, W, W.rooms[1]);
        expect([first.stopped, second.stopped]).toEqual([1, 0]);
        await second.answer({ ...BOTH, lostGoal: false });
        expect(lines(panel)).toEqual([looserRulesWarning(W.rooms[1], looser, EDITED_ROOM_WORDING)]);
    });

    it('a second check of the same document takes the first one\'s place too', async () => {
        const panel = await open(W);
        const first = await save(panel, W, W.rooms[0]);
        panel._checkSavedRoom({ before: W.doc, player: W.player, region: W.rooms[1], wording: EDITED_ROOM_WORDING });
        await vi.waitFor(() => expect(started.length).toBe(2));
        expect([first.stopped, started[1].stopped]).toEqual([1, 0]);
    });

    it('a Generate neither stops it nor is stopped by it', async () => {
        const panel = await open(W);
        const run = await save(panel, W, W.rooms[0]);
        panel._closeRegionGeneration();
        panel._closeInitialise();
        expect(run.stopped).toBe(0);
        const generate = { cancel: vi.fn() };
        panel._regionGen = { run: { handle: generate } };
        panel._endSaveCheck();
        expect(generate.cancel).not.toHaveBeenCalled();
        panel._regionGen = null;
    });

    it('shows only while its own player slot is the one on the page', async () => {
        const panel = await open(W);
        await (await save(panel, W, W.rooms[0])).answer(BOTH);
        const slot = panel.playerId;
        panel.playerId = `${slot}0`;
        panel._drawSaveCheck();
        expect(lines(panel)).toEqual([]);
        panel.playerId = slot;
        panel._drawSaveCheck();
        expect(lines(panel)).toHaveLength(2);
    });
});

describe('the goal line, over several saves (the real answer)', () => {
    const FALSE = { rule: 'False_' };
    const shut = (rules) => Object.fromEntries(Object.entries(rules).map(([kind, of]) => [kind, Object.fromEntries(Object.keys(of).map((n) => [n, FALSE]))]));
    /** The save, its rules all shut when `lost`, else as the world was opened with. */
    const out = (world, region, lost) => {
        const o = savedRoom(world, region);
        if (lost) o.op.rules = shut(o.op.rules);
        return o;
    };
    const real = (args) => answerSaveCheck(structuredClone(saveCheckJob(args)), { registry: substrateRegistry });
    const after = (world, region) => applyRulesDocOp(world.doc, out(world, region, true).op).doc;
    /** The first committed world one shut room of which loses the goal. */
    const G = WORLDS.flatMap((w) => w.rooms.map((region) => ({ ...w, region })))
        .find((w) => real({ before: w.doc, after: after(w, w.region), player: w.player, region: w.region }).lostGoal);
    const goalLine = async (panel, o) => {
        const run = await save(panel, G, G.region, o);
        await run.answer(real(run.args));
        return lines(panel).includes(LOST_GOAL_WARNING);
    };
    /** Another wall, so the second save is an edit. */
    const again = (o) => {
        const { tiles } = o.op.payload;
        tiles[tiles.indexOf(1)] = 0;
        return o;
    };

    it('a second edit that does not mend it brings the line again; one that mends it does not', async () => {
        const panel = await open(G);
        expect(await goalLine(panel, out(G, G.region, true))).toBe(true);
        expect(await goalLine(panel, again(out(G, G.region, true)))).toBe(true);
        expect(await goalLine(panel, out(G, G.region, false))).toBe(false);
    });

    it('a rule broken by hand before the edit brings it too', async () => {
        const panel = await open(G);
        for (const [i, e] of (G.doc.regions[G.player][G.region].exits ?? []).entries()) {
            expect(panel._applyOp({ op: 'set-rule-tree', player: G.player, path: { region: G.region, kind: 'exit', index: i }, tree: FALSE }).ok, e.name).toBe(true);
        }
        expect(lines(panel)).toEqual([]);
        expect(await goalLine(panel, out(G, G.region, true))).toBe(true);
    });

    it('Apply, whose world comes back to the editor as a load, does not open it anew', async () => {
        const heard = vi.spyOn(eventBus, 'subscribe');
        const panel = await open(G);
        const takeLoad = heard.mock.calls.find(([name]) => name === 'stateManager:rawJsonDataLoaded')[1];
        heard.mockRestore();
        // the state manager hands a loaded document back by reference
        const publish = vi.spyOn(eventBus, 'publish').mockImplementation((name, data) => {
            if (name === 'files:jsonLoaded') takeLoad({ rawJsonData: data.jsonData, source: data.sourceName });
        });
        expect(await goalLine(panel, out(G, G.region, true))).toBe(true);
        await panel._handleApply();
        expect(publish.mock.calls.filter(([name]) => name === 'files:jsonLoaded')).toHaveLength(1);
        publish.mockRestore();
        expect(panel._opMessage).toMatch(/^Applied/);
        expect(await goalLine(panel, again(out(G, G.region, true)))).toBe(true);
    });

    it('another world loaded: its own opened state counts, so one lost when opened never brings it', async () => {
        const panel = await open(G);
        expect(await goalLine(panel, out(G, G.region, true))).toBe(true);
        panel._openSession(structuredClone(after(G, G.region)), { kind: 'rules', source: 'other' });
        expect(lines(panel)).toEqual([]);
        expect(await goalLine(panel, again(out(G, G.region, true)))).toBe(false);
    });
});

describe('the record', () => {
    it('is what the op made of it, before and after the real check ran on it', async () => {
        expect(WORLDS.length).toBeGreaterThan(3);
        for (const world of WORLDS.slice(0, 6)) {
            const region = world.rooms[0];
            // eslint-disable-next-line no-await-in-loop
            const panel = await open(world);
            const out = savedRoom(world, region);
            // eslint-disable-next-line no-await-in-loop
            const run = await save(panel, world, region, out);
            const saved = JSON.stringify(panel.rulesDoc);
            const entry = panel.rulesDoc.regions[world.player][region];
            expect(Object.fromEntries((entry.exits ?? []).map((e) => [e.name, e.access_rule]))).toEqual(out.op.rules.exits);
            const job = deepFreeze(saveCheckJob(run.args));
            const answer = answerSaveCheck(job, { registry: substrateRegistry });
            expect(answer.undecided ?? '').not.toContain('threw');
            // eslint-disable-next-line no-await-in-loop
            await run.answer(answer);
            expect(JSON.stringify(panel.rulesDoc)).toBe(saved);
        }
    });
});

describe('a Generate with a library room', () => {
    const PACK = JSON.parse(readFileSync(join(ROOT, 'frontend/region-libraries/demo-maze-pack.json'), 'utf8'));
    /** Press Generate ▸ on `region` with the first demo room that fits it. */
    async function generate(panel, region) {
        panel._openRegionGeneration(W.player, region, 'maze');
        const gen = panel._regionGen;
        const source = PACK.entries.map((entry) => librarySourceFor(PACK, entry))
            .find((s) => applyRulesDocOp(panel.rulesDoc, { op: 'regenerate-region-sidecar', player: W.player, region, substrate: 'maze', source: s }).ok);
        Object.assign(gen, { source: 'library', library: { status: 'ready', error: null, selected: 'it',
            options: [{ value: 'it', label: 'it', pack_name: 'demo', library_id: source.library_id, entry_id: source.entry_id, disabled: false, source }] } });
        const n = started.length;
        await panel._generateRegion();
        await vi.waitFor(() => expect(started.length).toBe(n + 1));
        return started[n];
    }

    it('is checked as an edited room is, against the world as it was opened, in its own words', async () => {
        const panel = await open(W);
        const [first, second] = W.rooms;
        await generate(panel, first);
        const run = await generate(panel, second);
        expect(run.args.before).toEqual(W.doc);
        expect(run.args.after).toBe(panel.rulesDoc);
        expect([run.args.player, run.args.region]).toEqual([W.player, second]);
        await run.answer(BOTH);
        expect(lines(panel)).toEqual([looserRulesWarning(second, looser, LIBRARY_ROOM_WORDING), LOST_GOAL_WARNING]);
    });

    it('records the room and its rules as one edit, which one Undo takes back with its lines', async () => {
        const world = { ...W, doc: structuredClone(W.doc) };
        const [region] = W.rooms;
        for (const e of world.doc.regions[W.player][region].exits) e.access_rule = { rule: 'Has', args: { item_name: 'World Key' } };
        const panel = await open(world);
        const run = await generate(panel, region);
        await run.answer(BOTH);
        expect(panel.session.ops()).toHaveLength(1);
        expect(JSON.stringify(panel.rulesDoc.regions[W.player][region])).not.toContain('World Key');
        expect(panel._opMessage).toContain(`exit "${world.doc.regions[W.player][region].exits[0].name}"`);
        panel._undo();
        expect(panel.rulesDoc).toEqual(world.doc);
        expect(lines(panel)).toEqual([]);
    });
});
