/**
 * lorePanel — what a world has (`worldLore.js`), what counts as met and what is remembered (`loreTracker.js`), and what the
 * panel shows (`lorePanelUI.js`, over a stand-in for the DOM). The worlds are the committed ones that name concepts, and
 * small changes of them. Mutants change the real source text and must turn their assertion red.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../mazeRoom/mazeRoomLibrary.js';
import '../textAdventureSubstrateWrapper/textAdventureSubstrateWrapperLibrary.js';
import { FakeElement } from '../conceptLibraryPanel/fakeElement.testkit.js';
import { MARKS, NOT_REVIEWED, isUnreviewed, loadLibrary, markOf, buildEntries, textsOf } from '../conceptLibraryPanel/conceptLibrary.js';
import { nodePackIo } from '../contentPacks/nodePackIo.js';
import { SHIPPED_PRESETS } from '../procgenPipeline/presetDefs.js';
import { prepareRunFromState, runPresetHeadless } from '../procgenPipeline/presetRun.js';
import { importClosure } from '../../../scripts/procgen/seedlingDerivedRuleTable.js';
import { moduleInfo } from './index.js';
import * as TRACKER from './loreTracker.js';
import * as UI from './lorePanelUI.js';
import * as WORLD from './worldLore.js';

const { LORE_PACK, WORDS } = UI;
const KEY = moduleInfo.storage[0].key;
const preset = (id) => JSON.parse(readFileSync(new URL(`../../presets/${id}/AP_1/AP_1_rules.json`, import.meta.url), 'utf8'));
const MAZE = preset('concept_maze');
const MIXED = preset('concept_trial');
const META = preset('meta_trial');
const regionWith = (doc, id, lib = WORLD) => [...lib.worldLore(doc, 1).inRegion].filter(([, ids]) => ids.includes(id)).map(([r]) => r);
const itemOf = (doc, id) => [...WORLD.worldLore(doc, 1).items].find(([, x]) => x === id)[0];
const NARRATOR = 'meta:character/narrator';
const CHECKS = 'meta:info/checks';

let mutants = 0;
async function mutant(name, from, to) {
    const file = fileURLToPath(new URL(`./${name}`, import.meta.url));
    const src = readFileSync(file, 'utf8');
    expect(src.split(from).length - 1, from).toBe(1);
    const copy = file.replace(/\.js$/, `.mutant-${process.pid}-${mutants += 1}.mjs`);
    writeFileSync(copy, src.replace(from, to));
    try { return await import(/* @vite-ignore */ pathToFileURL(copy).href); } finally { rmSync(copy); }
}

/** The app around a tracker: a storage, the player's region, and loads announced and confirmed as the app does it. */
function app(lib = TRACKER, storage = new Map()) {
    const state = { region: null, storage };
    const tracker = lib.createLoreTracker({ currentRegion: () => state.region, storage: {
        getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => { storage.set(k, v); },
    } });
    const announce = (doc, { source = 'a', player = '1' } = {}) => tracker.documentAnnounced({ rawJsonData: doc, source, selectedPlayerInfo: { playerId: player } });
    const confirm = async ({ source = 'a', player = '1', inventory = {}, region = 'Menu' } = {}) => {
        tracker.loadConfirmed({ source, playerId: player, snapshot: { inventory } });
        state.region = region;   // gameState hears the same event, and may hear it later
        await Promise.resolve();
    };
    return {
        state, tracker, announce, confirm,
        load: async (doc, o = {}) => { announce(doc, o); await confirm(o); },
        go: (region, more = {}) => { state.region = region; tracker.regionChanged({ newRegion: region, ...more }); },
        has: (inventory) => tracker.snapshotUpdated({ snapshot: { inventory } }),
        met: () => [...tracker.unlocked()].sort(),
    };
}

describe('what a world has', () => {
    it('gates by the room\'s record, or by the generator\'s own answer where the room records none', () => {
        const recorded = (doc, id) => Object.entries(doc.preset_sidecars['1'])
            .filter(([, s]) => s.playable_payload.obstacles?.some((o) => s.playable_payload.obstacleLib[o.id].concept === id)).map(([r]) => r);
        for (const id of ['guardian', 'water']) expect(regionWith(MAZE, id)).toEqual(recorded(MAZE, id));
        const [room] = regionWith(MIXED, 'guardian');
        expect(recorded(MIXED, 'guardian')).toEqual([]);
        expect(MIXED.preset_sidecars['1'][room].substrate).toBe('text_adventure');
        expect(regionWith(MIXED, 'guardian')).toHaveLength(1);   // the room it leaves, not the one behind it
    });
    it('⛔ a room that only knows the sword does not contain it; the item is the item', () => {
        expect(regionWith(MAZE, 'sword')).toEqual([]);
        expect(WORLD.worldLore(MAZE, 1).ids.has('sword')).toBe(true);
    });
    it('characters are in their rooms; their information is there to be read, not to be entered', () => {
        expect(regionWith(META, NARRATOR).length).toBeGreaterThan(0);
        expect(regionWith(META, CHECKS)).toEqual([]);
        expect(WORLD.worldLore(META, 1).ids.has(CHECKS)).toBe(true);
    });
    it('a world with no concept list and no things has nothing, whatever its items are called; nor has another player', () => {
        const plain = structuredClone(MIXED);
        delete plain.procgen_metadata['1'].concepts;
        for (const s of Object.values(plain.preset_sidecars['1'])) for (const o of Object.values(s.playable_payload.obstacleLib ?? {})) delete o.concept;
        expect(Object.keys(plain.items['1'])).toContain(itemOf(MIXED, 'sword'));
        expect(WORLD.worldLore(plain, 1)).toBeNull();
        expect(WORLD.worldLore(META, 2)).toBeNull();
        expect(WORLD.worldLore({}, 1)).toBeNull();
        expect(WORLD.worldLore(null, 1)).toBeNull();
    });
    it('mutants: the item\'s name taken as proof; the gate behind the player counted; two answers taken as one', async () => {
        const plain = structuredClone(MIXED);
        plain.procgen_metadata['1'].concepts = ['water'];
        expect(WORLD.worldLore(plain, 1).items.size).toBe(0);
        const named = await mutant('worldLore.js', 'if (!offered.includes(id)) continue;', 'if (!id) continue;');
        expect(named.worldLore(plain, 1).items.size).toBeGreaterThan(0);

        const [room] = regionWith(MIXED, 'guardian');
        const beyond = structuredClone(MIXED);
        beyond.preset_sidecars['1'][room].playable_payload.exits[0].isBackExit = true;
        expect(regionWith(beyond, 'guardian')).toEqual([]);
        expect(regionWith(beyond, 'guardian', await mutant('worldLore.js', '.filter((e) => !e?.isBackExit)', ''))).toEqual([room]);
    });
});

describe('met', () => {
    it('a gate and a character by entering their region; an item by receiving it; information by reading it', async () => {
        const a = app();
        await a.load(META);
        expect(a.met()).toEqual([]);
        const [guarded] = regionWith(META, 'guardian');
        a.go(guarded);
        expect(a.met()).toEqual([...WORLD.worldLore(META, 1).inRegion.get(guarded)].sort());
        expect(a.met()).toEqual(expect.arrayContaining(['guardian', NARRATOR]));
        a.has({ [itemOf(META, 'sword')]: 1, [itemOf(META, 'swim')]: 0 });
        expect(a.met()).toContain('sword');
        expect(a.met()).not.toContain('swim');
        expect(a.met()).not.toContain(CHECKS);
        a.tracker.thingExamined({ concept: NARRATOR, info: CHECKS });
        expect(a.met()).toContain(CHECKS);
    });
    it('nothing is met twice, and nothing the world does not have', async () => {
        const a = app();
        await a.load(META);
        let changes = 0;
        a.tracker.onChange(() => { changes += 1; });
        const [guarded] = regionWith(META, 'guardian');
        a.go(guarded);
        a.go('Menu');
        a.go(guarded);
        a.tracker.thingExamined({ info: 'meta:info/none' });
        a.tracker.thingExamined({ info: null });
        expect(changes).toBe(1);
        const stored = JSON.parse(a.state.storage.get(KEY));
        for (const ids of Object.values(stored)) expect(new Set(ids).size).toBe(ids.length);
    });
    it('what the player holds, and where the player stands, when the world is loaded counts', async () => {
        const a = app();
        const [wet] = regionWith(MAZE, 'water');
        await a.load(MAZE, { inventory: { [itemOf(MAZE, 'swim')]: 1 }, region: wet });
        expect(a.met()).toEqual(['swim', 'water']);
    });
    it('a world without concepts does nothing: no storage read or written, no hash', async () => {
        const a = app();
        const spy = vi.spyOn(a.state.storage, 'get');
        const doc = { regions: {}, items: { 1: { 'Progressive Sword': {} } }, toJSON: () => { throw new Error('hashed'); } };
        await a.load(doc, { inventory: { 'Progressive Sword': 1 } });
        a.go('anywhere');
        a.has({ 'Progressive Sword': 2 });
        a.tracker.thingExamined({ info: CHECKS });
        a.tracker.forget();
        expect([spy.mock.calls.length, a.state.storage.size, a.tracker.things().size, a.tracker.hasWorld()]).toEqual([0, 0, 0, true]);
    });
});

describe('which world', () => {
    /** The guarded region's name exists in both worlds, but only MIXED's holds the guardian. */
    const other = () => {
        const [room] = regionWith(MIXED, 'guardian');
        const doc = structuredClone(MIXED);
        doc.regions['1'][room].exits.forEach((e) => { e.access_rule = { rule: 'True_' }; });
        return { doc, room };
    };
    const staleRegion = async (lib) => {
        const a = app(lib);
        const { doc, room } = other();
        await a.load(doc, { source: 'old', region: room });
        a.announce(MIXED, { source: 'new' });
        a.go(room, {});                                    // the old world's region, the new world's file
        a.has({ [itemOf(MIXED, 'sword')]: 1 });
        await a.confirm({ source: 'new' });
        return a.met();
    };
    it('two loads in a row with equal region names: the old world\'s region and items are not the new one\'s', async () => {
        expect(await staleRegion(TRACKER)).toEqual([]);
    });
    const whileLoading = async (lib) => {
        const a = app(lib);
        const { doc, room } = other();
        a.announce(doc, { source: 'first' });
        a.announce(MIXED, { source: 'second' });
        await a.confirm({ source: 'first', region: room });   // the first world's confirmation, late
        const between = [a.tracker.hasWorld(), a.met()];
        await a.confirm({ source: 'second' });
        return [between, a.tracker.hasWorld(), a.met()];
    };
    it('a load while a world is still loading: only its own confirmation counts', async () => {
        expect(await whileLoading(TRACKER)).toEqual([[false, []], true, []]);
    });
    it('a confirmation that comes before the page\'s first document counts for it', async () => {
        const a = app();
        await a.confirm({ region: regionWith(MAZE, 'water')[0] });
        a.announce(MAZE);
        expect(a.met()).toEqual(['water']);
    });
    it('remembered through a reload of the page and of the world; not for another seed, player or world', async () => {
        const storage = new Map();
        const a = app(TRACKER, storage);
        await a.load(MAZE);
        a.go(regionWith(MAZE, 'guardian')[0]);
        const b = app(TRACKER, storage);
        await b.load(structuredClone(MAZE), { source: 'elsewhere' });
        expect(b.met()).toEqual(['guardian']);
        const two = structuredClone(MAZE);
        for (const part of ['procgen_metadata', 'preset_sidecars', 'regions', 'items']) two[part]['2'] = two[part]['1'];
        await b.load(two);
        expect(b.met()).toEqual([]);
        b.go(regionWith(MAZE, 'guardian')[0]);
        await b.load(two, { player: '2' });
        expect(b.tracker.things().has('guardian')).toBe(true);
        expect(b.met()).toEqual([]);
        await b.load({ ...MAZE, generation_seed: 2 });
        expect(b.met()).toEqual([]);
    });
    it('a new loop or a new game (the start region again, the items gone) forgets nothing', async () => {
        const a = app();
        await a.load(MAZE);
        a.go(regionWith(MAZE, 'guardian')[0]);
        a.has({ [itemOf(MAZE, 'sword')]: 1 });
        const before = a.met();
        a.has({});
        a.go('Menu', { fromReset: true });
        expect(a.met()).toEqual(before);
    });
    const forgetOne = async (lib) => {
        const storage = new Map();
        const a = app(lib, storage);
        const room = regionWith(MAZE, 'guardian')[0];
        await a.load(META);
        a.go(regionWith(META, 'guardian')[0]);
        const kept = a.met();
        await a.load(MAZE);
        a.go(room);
        a.has({ [itemOf(MAZE, 'sword')]: 1 });
        a.tracker.forget();
        const after = a.met();
        a.has({ [itemOf(MAZE, 'sword')]: 1 });
        a.go(room, { resync: true });
        const staying = a.met();
        a.go('Menu');
        a.go(room);
        const again = a.met();
        await a.load(META);
        return { after, staying, again, other: a.met(), kept };
    };
    it('Forget empties this world only; staying meets nothing, entering again does', async () => {
        const r = await forgetOne(TRACKER);
        expect([r.after, r.staying, r.again]).toEqual([[], [], ['guardian']]);
        expect(r.other).toEqual(r.kept);
        expect(r.kept.length).toBeGreaterThan(0);
    });
    it('a storage that was cleared, holds nonsense or is full is no error', async () => {
        const a = app();
        await a.load(MAZE);
        a.go(regionWith(MAZE, 'guardian')[0]);
        a.state.storage.delete(KEY);
        expect(a.met()).toEqual([]);
        for (const bad of ['{', '[1]', 'null', '3']) { a.state.storage.set(KEY, bad); expect(a.met()).toEqual([]); }
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        a.state.storage.set = () => { throw new Error('full'); };
        a.go('Menu');
        a.go(regionWith(MAZE, 'guardian')[0]);
        expect(warn).toHaveBeenCalled();
        warn.mockRestore();
    });
    it('mutants: a document that counts at once; any confirmation taken; the player left out; Forget for all', async () => {
        const atOnce = await mutant('loreTracker.js', 'if (early && sameLoad(early, doc)) begin(doc, early.snapshot);', 'begin(doc, early?.snapshot);');
        expect(await staleRegion(atOnce)).not.toEqual([]);
        const any = await mutant('loreTracker.js', 'if (sameLoad(doc, load)) queueMicrotask', 'queueMicrotask');
        expect(await whileLoading(any)).not.toEqual(await whileLoading(TRACKER));
        const all = await mutant('loreTracker.js', 'writeAll(storage, rest);', 'writeAll(storage, {});');
        expect((await forgetOne(all)).other).toEqual([]);
        const noPlayer = await mutant('loreTracker.js', '}|${doc.playerId}`', '}`');
        const two = structuredClone(MAZE);
        for (const part of ['procgen_metadata', 'preset_sidecars', 'regions', 'items']) two[part]['2'] = two[part]['1'];
        const a = app(noPlayer);
        await a.load(two);
        a.go(regionWith(MAZE, 'guardian')[0]);
        await a.load(two, { player: '2' });
        expect(a.met()).toEqual(['guardian']);
    });
});

describe('mutants: every property of the memory can fail', () => {
    const guarded = (doc) => regionWith(doc, 'guardian')[0];
    /** Each: the change to the real source, and what is asked of the real one and of the changed one. */
    const CASES = [
        ['entering a region meets nothing', 'if (here) meet(here);', '', async (lib) => {
            const a = app(lib); await a.load(META); a.go(guarded(META)); return a.met().includes('guardian');
        }],
        ['receiving an item meets nothing', 'if (arrived.length) meet(', 'if (arrived.length < 0) meet(', async (lib) => {
            const a = app(lib); await a.load(META); a.has({ [itemOf(META, 'sword')]: 1 }); return a.met().includes('sword');
        }],
        ['reading meets nothing', 'if (world?.lore && data?.info) meet([data.info]);', '', async (lib) => {
            const a = app(lib); await a.load(META); a.tracker.thingExamined({ info: CHECKS }); return a.met().includes(CHECKS);
        }],
        ['a thing is met again', ' && !known.has(id)', '', async (lib) => {
            const a = app(lib); await a.load(META); a.go(guarded(META)); a.go('Menu'); a.go(guarded(META));
            const [ids] = Object.values(JSON.parse(a.state.storage.get(KEY))); return new Set(ids).size === ids.length;
        }],
        ['a thing this world does not have is met', 'world.lore.ids.has(id) && ', '', async (lib) => {
            const a = app(lib); await a.load(META); a.tracker.thingExamined({ info: 'meta:info/none' }); return a.met().length === 0;
        }],
        ['remembered per file name, not per world', '${hashRulesData(doc.rules)}|', '${doc.source}|', async (lib) => {
            const a = app(lib); await a.load(MAZE); a.go(guarded(MAZE));
            await a.load(MAZE, { source: 'elsewhere' }); return a.met().includes('guardian');
        }],
        ['a new loop forgets', 'regionChanged(data) {', 'regionChanged(data) { if (data?.fromReset) writeAll(storage, {});', async (lib) => {
            const a = app(lib); await a.load(MAZE); a.go(guarded(MAZE)); a.go('Menu', { fromReset: true }); return a.met().includes('guardian');
        }],
        ['Forget forgets nothing', 'writeAll(storage, rest);', '', async (lib) => {
            const a = app(lib); await a.load(MAZE); a.go(guarded(MAZE)); a.tracker.forget(); return a.met().length === 0;
        }],
        ['a world without concepts reads the storage', 'world?.lore ? readAll', 'world ? readAll', async (lib) => {
            const a = app(lib); const spy = vi.spyOn(a.state.storage, 'get'); await a.load({}); a.met(); return spy.mock.calls.length === 0;
        }],
    ];
    it.each(CASES)('%s', async (_, from, to, holds) => {
        expect(await holds(TRACKER)).toBe(true);
        expect(await holds(await mutant('loreTracker.js', from, to))).toBe(false);
    });
});

/** Everything an element and its children say, in text and in attributes. */
const everything = (node) => JSON.stringify([node.text, node.className, node.dataset, node.value, node.children.map(everything)]);

describe('the panel', () => {
    let observers;
    beforeEach(() => {
        observers = [];
        vi.stubGlobal('document', { createElement: (tag) => new FakeElement(tag) });
        vi.stubGlobal('IntersectionObserver', class {
            constructor(fn) { this.fn = fn; observers.push(this); }
            observe() {}
            disconnect() { this.fn = () => {}; }
        });
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

    function open(a, { lib = UI, broken = () => false } = {}) {
        const reads = [];
        const io = nodePackIo();
        const files = { broken };
        const ui = new lib.LorePanelUI(null, a.tracker, { packIo: () => ({ base: io.base, readJson: async (url) => {
            reads.push(url);
            if (files.broken(url)) throw new Error('no');
            return io.readJson(url);
        } }) });
        const root = ui.getRootElement();
        return {
            ui, root, reads, files,
            see: () => observers.at(-1).fn([{ isIntersecting: true }]),
            settled: () => vi.waitFor(() => expect(root.textContent).not.toContain(WORDS.loading)),
            press: (text) => root.all('cl-button').find((b) => b.textContent === text).fire('click'),
        };
    }
    const loreOf = async () => buildEntries((await loadLibrary(nodePackIo())).sets).filter((e) => e.versions.some((v) => v.set === LORE_PACK));

    it('reads nothing until it is seen, and nothing at all for a world that has nothing', async () => {
        const a = app();
        const p = open(a);
        await a.load(META);
        expect([p.reads.length, p.root.children.length]).toEqual([0, 0]);
        const b = app();
        const q = open(b);
        q.see();
        expect(q.root.textContent).toBe(WORDS.noWorld);
        await b.load({});
        expect(q.root.textContent).toBe(WORDS.none + WORDS.where);
        expect(q.reads).toEqual([]);
        await b.load(META);
        await q.settled();
        expect(q.reads.length).toBeGreaterThan(0);
    });
    const lockedLeaks = async (lib) => {
        const a = app();
        await a.load(META);
        const p = open(a, { lib });
        p.see();
        await p.settled();
        const said = everything(p.root);
        const secrets = (await loreOf()).flatMap((e) => [e.id, e.name, ...e.also, ...textsOf(e).filter((t) => t.text.length > 3).map((t) => t.text)]);
        return { rows: p.root.all('lore-locked').length, leaks: secrets.filter((s) => said.includes(JSON.stringify(s).slice(1, -1))) };
    };
    it('⛔ a locked row says nothing of its thing, in text or attribute', async () => {
        const things = WORLD.worldLore(META, 1).ids;
        expect(await lockedLeaks(UI)).toEqual({ rows: (await loreOf()).filter((e) => things.has(e.id)).length, leaks: [] });
    });
    it('mutant: a locked row that carries its id', async () => {
        const m = await mutant('lorePanelUI.js', "el('div', 'lore-locked', WORDS.locked)", "Object.assign(el('div', 'lore-locked', WORDS.locked), { dataset: { id: e.id } })");
        expect((await lockedLeaks(m)).leaks).not.toEqual([]);
    });
    it('a thing met shows its row at once, and its lore text when opened; it stays open', async () => {
        const a = app();
        await a.load(META);
        const p = open(a);
        p.see();
        await p.settled();
        const all = p.root.all('lore-locked').length;
        expect(p.root.all('lore-count')[0].textContent).toBe(WORDS.count(0, all));
        a.has({ [itemOf(META, 'sword')]: 1 });
        expect(p.root.all('lore-count')[0].textContent).toBe(WORDS.count(1, all));
        const row = p.root.all('cl-entry')[0];
        expect([row.dataset.id, row.all('cl-card').length]).toEqual(['sword', 0]);
        row.open = true;
        row.fire('toggle');
        expect(row.all('cl-text').map((t) => t.dataset.slot)).toEqual(['name', 'lore']);
        a.has({ [itemOf(META, 'sword')]: 1, [itemOf(META, 'swim')]: 1 });
        expect(p.root.all('cl-entry').map((r) => r.all('cl-card').length)).toEqual([1, 0]);
    });
    /** Every thing of the world met and opened: what each row and card says that is not the lore's own. */
    const strangers = async (lib) => {
        const a = app();
        await a.load(META);
        for (const room of WORLD.worldLore(META, 1).inRegion.keys()) a.go(room);
        a.has({ [itemOf(META, 'sword')]: 1, [itemOf(META, 'swim')]: 1 });
        a.tracker.thingExamined({ info: CHECKS });
        const p = open(a, { lib });
        p.see();
        await p.settled();
        const found = { rules: 0, others: 0, also: p.root.all('cl-also').length, rowMarks: 0 };
        const entries = await loreOf();
        const rows = p.root.all('cl-entry');
        expect(rows.map((r) => r.dataset.id).sort()).toEqual(entries.map((e) => e.id).sort());
        for (const row of rows) {
            row.open = true;
            row.fire('toggle');
            const own = entries.find((e) => e.id === row.dataset.id).versions.find((v) => v.set === LORE_PACK).texts;
            for (const t of row.all('cl-text')) {
                if (t.dataset.slot === 'rules') found.rules += 1;
                else if (!own.some((o) => t.all('cl-words')[0].textContent === o.text)) found.others += 1;
            }
            const said = row.all('cl-row-marks')[0].children.map((m) => m.textContent);
            const right = [...new Set(own.map((o) => MARKS[markOf(o.source)])), ...(own.some((o) => isUnreviewed(o.source)) ? [NOT_REVIEWED] : [])];
            if (JSON.stringify(said) !== JSON.stringify(right)) found.rowMarks += 1;
        }
        return found;
    };
    it('⛔ a card shows the lore alone: no rules line, no other set\'s text or name, and the row\'s marks are the lore\'s', async () => {
        expect(await strangers(UI)).toEqual({ rules: 0, others: 0, also: 0, rowMarks: 0 });
        // The library does say more of these things, so the row above can fail.
        const all = await loreOf();
        expect(all.some((e) => e.rules.length) && all.some((e) => e.also.length) && all.some((e) => e.versions.length > 1)).toBe(true);
    });
    it('mutants: another set\'s text on the card; the rules line on it; the other names on the row', async () => {
        const others = await strangers(await mutant('lorePanelUI.js', 'versions: e.versions.filter((v) => v.set === LORE_PACK) });', 'versions: e.versions.some((v) => v.set === LORE_PACK) ? e.versions : [] });'));
        expect(others.others).toBeGreaterThan(0);
        expect(others.rowMarks).toBeGreaterThan(0);
        expect((await strangers(await mutant('lorePanelUI.js', 'rules: [], ', ''))).rules).toBeGreaterThan(0);
        expect((await strangers(await mutant('lorePanelUI.js', 'also: [], ', ''))).also).toBeGreaterThan(0);
    });
    it('Forget asks once, in the panel; Keep keeps, Forget locks all', async () => {
        const a = app();
        await a.load(META, { inventory: { [itemOf(META, 'sword')]: 1 } });
        const p = open(a);
        p.see();
        await p.settled();
        p.press(WORDS.forget);
        expect(p.root.textContent).toContain(WORDS.ask);
        p.press(WORDS.no);
        expect(a.met()).toEqual(['sword']);
        p.press(WORDS.forget);
        p.press(WORDS.yes);
        expect([a.met(), p.root.all('cl-entry').length, p.root.textContent.includes(WORDS.ask), p.root.textContent.includes(WORDS.forget)]).toEqual([[], 0, false, false]);
    });
    it('without the lore pack: one line and Try again, which loads; another broken pack does not stop it', async () => {
        const a = app();
        await a.load(META);
        const p = open(a, { broken: (url) => url.includes(`/${LORE_PACK}/`) });
        p.see();
        await p.settled();
        expect(p.root.textContent).toBe(WORDS.failed + WORDS.retry);
        p.files.broken = (url) => url.includes('/maze/');
        p.press(WORDS.retry);
        await p.settled();
        expect(p.root.all('lore-locked').length).toBeGreaterThan(0);
    });
});

describe('the texts and the words', () => {
    it('every text has a source, and what AI wrote says so', async () => {
        const { sets } = await loadLibrary(nodePackIo());
        const lore = buildEntries(sets).flatMap((e) => e.versions).filter((v) => v.set === LORE_PACK);
        expect(lore.length).toBeGreaterThan(0);
        for (const v of lore) {
            expect(v.texts.filter((t) => t.slot === 'lore')).toHaveLength(1);
            for (const t of v.texts) expect(markOf(t.source)).not.toBe('unknown');
        }
        const [{ source }] = lore[0].texts;
        if (source.type === 'model') expect(isUnreviewed(source)).toBe(!source.approved);
    });
    it('no world can select the pack, and the engine closure does not reach it or this module', () => {
        const registry = JSON.parse(readFileSync(new URL('../../packs/packs.json', import.meta.url), 'utf8'));
        const { packs: _, _comment, ...stacks } = registry;
        expect(JSON.stringify(stacks)).not.toContain(`"${LORE_PACK}"`);
        expect(importClosure().filter((f) => /lorePanel|packConcepts|contentPacks/.test(f))).toEqual([]);
    });
    it('the presets the panel names are in the pipeline under exactly these names, and generate worlds with lore as shipped', async () => {
        const named = [...WORDS.where.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
        expect(named.length).toBeGreaterThan(0);
        const withLore = new Set(buildEntries((await loadLibrary(nodePackIo())).sets)
            .filter((e) => e.versions.some((v) => v.set === LORE_PACK)).map((e) => e.id));
        for (const name of named) {
            const hits = SHIPPED_PRESETS.filter((p) => p.label === name);
            expect(hits, name).toHaveLength(1);
            const run = await runPresetHeadless(await prepareRunFromState(structuredClone(hits[0].state), { io: nodePackIo() }));
            const things = [...(WORLD.worldLore(run.rulesJson, 1)?.ids ?? [])];
            expect(things.some((id) => withLore.has(id)), name).toBe(true);
        }
    }, 60000);
    it('names no game, writes no HTML; on in the app, off in the mystery mode', async () => {
        const { sets } = await loadLibrary(nodePackIo());
        for (const f of ['worldLore.js', 'loreTracker.js', 'lorePanelUI.js', 'index.js']) {
            const src = readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
            for (const s of sets) if (s.id !== LORE_PACK) expect(src.includes(`'${s.id}'`), `${f}: ${s.id}`).toBe(false);
            expect(src).not.toMatch(/innerHTML|insertAdjacentHTML/);
        }
        for (const [name, on] of [['modules.json', true], ['modules-mystery.json', false]]) {
            const config = JSON.parse(readFileSync(new URL(`../../module-configs/${name}`, import.meta.url), 'utf8'));
            expect([config.moduleDefinitions[moduleInfo.name].enabled, config.loadPriority.includes(moduleInfo.name)], name).toEqual([on, true]);
        }
    });
});
