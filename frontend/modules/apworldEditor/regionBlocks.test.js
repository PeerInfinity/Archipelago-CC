/**
 * apworldEditor/regionBlocks — **AFTER ANY EDIT THE REGIONS TAB IS THE PAGE A FULL FRESH DRAW WOULD MAKE, AND ONLY THE
 * BLOCKS THAT CHANGED WERE DRAWN** (APWORLD-EDITOR-SPEED-1). Cost is counted in blocks drawn and options made, never in
 * milliseconds.
 *
 * ⛓ The worlds are committed presets picked at test time: for every mix of substrates, the smallest document whose slot
 * has rooms. The ops are `RULES_OP_KINDS`: a kind without a sample here, or whose sample no world takes, is red.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { REGISTRY_LIBRARIES } from '../../../scripts/procgen/reference/registry.mjs';
import { getRegionEditor, regionEditors } from '../procgenPipeline/regionEditors.js';
import { substrateRegistry } from '../shared/procgen/substrateRegistry.js';
import { SIDE_WORDS } from './regionLayout.js';
import ApworldEditorUI from './apworldEditorUI.js';
import { fakeDocument, written } from './panelDom.testkit.js';
import { FIELDS_NOT_READ, FIELDS_READ_PER_REGION } from './regionBlockInputs.js';
import { regionRoundTripOf } from './regionRoundTrip.js';
import { RULES_OP_KINDS } from './rulesDocOps.js';
import { initialiseOpFor, initialiseTargets } from './slotInitialise.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
for (const rel of REGISTRY_LIBRARIES) {
    // eslint-disable-next-line no-await-in-loop
    await import(join(ROOT, rel));
}
const clone = (x) => JSON.parse(JSON.stringify(x));

/* ── the worlds ────────────────────────────────────────────────────────── */

/** Big enough for every mix of substrates, small enough to draw many times. */
const MOST_BYTES = 64 * 1024;
const WORLDS = (() => {
    const files = execFileSync('git', ['-C', ROOT, 'ls-files', 'frontend/presets'], { encoding: 'utf8', maxBuffer: 1 << 28 })
        .split('\n').filter((f) => f.endsWith('_rules.json'))
        .map((f) => ({ f, size: statSync(join(ROOT, f)).size })).filter((x) => x.size <= MOST_BYTES)
        .sort((a, b) => a.size - b.size);
    const byMix = new Map();
    for (const { f } of files) {
        const doc = JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
        for (const [p, rooms] of Object.entries(doc.preset_sidecars ?? {})) {
            const mix = [...new Set(Object.values(rooms).map((e) => e.substrate))].sort().join('+');
            if (mix && !byMix.has(mix) && doc.regions?.[p]) byMix.set(mix, { f, doc, p, mix });
        }
    }
    return [...byMix.values()];
})();

/** An op is asked of this many worlds that take it: more say the same and cost a minute. */
const ENOUGH_WORLDS = 3;

/* ── the panel ─────────────────────────────────────────────────────────── */

let drawn = [];
let options = 0;
beforeAll(() => {
    vi.stubGlobal('document', { ...fakeDocument,
        createElement: (tag) => { if (tag === 'option') options += 1; return fakeDocument.createElement(tag); } });
    vi.stubGlobal('alert', () => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => ({ ok: true,
        json: async () => JSON.parse(readFileSync(join(ROOT, 'frontend/schema/rules.schema.json'), 'utf8')) }));
    const draw = ApworldEditorUI.prototype._renderRegion;
    vi.spyOn(ApworldEditorUI.prototype, '_renderRegion').mockImplementation(function counted(name, region) {
        drawn.push(name);
        return draw.call(this, name, region);
    });
});
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function open({ doc, p }) {
    const panel = new ApworldEditorUI({ element: fakeDocument.createElement('div'), on() {} }, {},
        { subscribe: () => () => {}, unsubscribe() {}, publish() {} });
    panel.initialize();
    await vi.waitFor(() => expect(panel._rulesSchema).toBeTruthy());
    panel._chosenPlayer = p;
    panel._openSession(doc, { kind: 'rules', source: 'test' });
    expect(panel.playerId).toBe(p);
    return panel;
}
const page = (panel) => written(panel.scrollContainer);
/** The blocks `act` drew. */
async function drawnBy(act) { drawn = []; await act(); return [...drawn]; }
/** The page with every picker closed, and then with every picker opened: a list can be out of date and not show it. */
function closedAndOpen(panel) {
    const closed = page(panel);
    for (const select of panel.scrollContainer.querySelectorAll('select')) select.fire('mousedown');
    return `${closed}\n${page(panel)}`;
}
/** The page as it stands, and as a full fresh draw makes it; the panel is left on the fresh one. */
function asFresh(panel) {
    const kept = closedAndOpen(panel);
    panel._emptyContainer();
    panel._render();
    const fresh = closedAndOpen(panel);
    panel._render();
    return { kept, fresh };
}
function expectFresh(panel, what) {
    const { kept, fresh } = asFresh(panel);
    if (kept === fresh) return;
    const [a, b] = [kept.split('\n'), fresh.split('\n')];
    const at = a.findIndex((line, i) => line !== b[i]);
    expect(`line ${at}: ${a[at]}`, what).toBe(`line ${at}: ${b[at]}`);
    throw new Error(`${what}: the pages differ`);
}

/* ── one sample per op kind, read off the document ─────────────────────── */

const regionsOf = ({ doc, p }) => doc.regions[p];
const roomsOf = ({ doc, p }) => doc.preset_sidecars[p];
const having = (w, field) => Object.keys(regionsOf(w)).find((r) => regionsOf(w)[r][field]?.length > 0);
const withRoom = (w, ok = () => true) => Object.keys(regionsOf(w)).filter((r) => roomsOf(w)[r] && ok(roomsOf(w)[r], r));
const anItem = (w) => Object.keys(w.doc.items?.[w.p] ?? {})[0];
const rulesOf = (region) => Object.fromEntries(['exits', 'locations'].map((k) => [k,
    Object.fromEntries((region[k] ?? []).map((x) => [x.name, { rule: 'False_' }]))]));
/** Each gives the ops to try on a world (the first that edits it is the sample), and may change the document first. */
const SAMPLES = {
    'add-region': () => [{}],
    'delete-region': (w) => { w.doc.regions[w.p].Spare = { name: 'Spare', exits: [], locations: [] }; return [{ name: 'Spare' }]; },
    'rename-region': (w) => withRoom(w).map((from) => ({ from, to: `${from} renamed` })),
    'add-exit': (w) => withRoom(w).map((region) => ({ region })),
    'delete-exit': (w) => [{ region: having(w, 'exits'), index: 0 }],
    'set-exit-field': (w) => [{ region: having(w, 'exits'), index: 0, field: 'name', value: 'another name' }],
    'add-location': (w) => withRoom(w).map((region) => ({ region })),
    'delete-location': (w) => [{ region: having(w, 'locations'), index: 0 }],
    'rename-location': (w) => [{ region: having(w, 'locations'), index: 0, to: 'another name' }],
    'add-item': () => [{}],
    'delete-item': (w) => { w.doc.items[w.p].Spare = { name: 'Spare' }; return [{ name: 'Spare' }]; },
    'rename-item': (w) => [{ from: anItem(w), to: 'another item' }],
    'set-item-field': (w) => [{ item: anItem(w), field: 'max_count', value: 77 }],
    'set-starting-count': (w) => [{ item: anItem(w), count: 7 }],
    'add-item-group': () => [{ name: 'a group' }],
    'rename-item-group': (w) => { w.doc.item_groups = { ...w.doc.item_groups, [w.p]: ['a group'] }; return [{ name: 'a group', newName: 'b' }]; },
    'delete-item-group': (w) => { w.doc.item_groups = { ...w.doc.item_groups, [w.p]: ['a group'] }; return [{ name: 'a group' }]; },
    'set-progression-mapping': (w) => [{ name: anItem(w), mapping: { base_item: anItem(w), items: [{ name: anItem(w), level: 1 }] } }],
    'set-canonical-placement': (w) => [{ location: regionsOf(w)[having(w, 'locations')]?.locations[0].name, item: anItem(w) },
        { location: regionsOf(w)[having(w, 'locations')]?.locations[0].name, item: Object.keys(w.doc.items[w.p])[1] }],
    'set-meta': () => [{ key: 'game_name', value: 'another game' }],
    'set-start-region': (w) => withRoom(w).map((region) => ({ region })),
    'set-completion-condition': () => [{ condition: { type: 'constant', value: false } }],
    'set-rule-tree': (w) => [{ path: { region: having(w, 'exits'), kind: 'exit', index: 0 }, tree: { rule: 'Has', args: { item_name: anItem(w), count: 2 } } }],
    'replace-region-sidecar': (w) => withRoom(w, (e) => !!e.playable_payload).map((region) => ({ region,
        payload: { ...roomsOf(w)[region].playable_payload, another: 1 }, rules: rulesOf(regionsOf(w)[region]) })),
    'set-region-sidecar': (w) => withRoom(w).map((region) => ({ region, entry: { ...roomsOf(w)[region], biome: 'another' } })),
    'regenerate-region-sidecar': (w) => withRoom(w).map((region) => ({ region, seed: 3 })),
    'replace-region-content': (w) => withRoom(w).map((region) => ({ region,
        source: { kind: 'zone', substrate: 'jta', zoneIdx: 0, zone: { locations: [], payload: { jtaZone: 0 } } } })),
    'initialise-procgen-layout': (w) => {
        delete w.doc.preset_sidecars[w.p];
        delete w.doc.procgen_metadata;
        return initialiseTargets().map((t) => ({ substrate: t.id ?? t, gridDims: { width: 6, height: 6 }, seed: 1, backExits: 'add' }));
    },
    'move-region': (w) => {
        const cells = Object.values(roomsOf(w)).map((e) => e.grid_cell).filter(Boolean);
        const upTo = (k) => Array.from({ length: 1 + Math.max(...cells.map((c) => c[k])) }, (_, i) => i);
        const free = cells.length ? upTo('gx').flatMap((gx) => upTo('gy').map((gy) => ({ gx, gy })))
            .filter((c) => !cells.some((o) => o.gx === c.gx && o.gy === c.gy)) : [];
        return withRoom(w, (e) => !!e.grid_cell).flatMap((region) => free.map((to) => ({ region, to })));
    },
    'swap-regions': (w) => { const [a, b] = withRoom(w, (e) => !!e.grid_cell); return [{ a, b }]; },
    'move-exit-side': (w) => withRoom(w).flatMap((region) => (roomsOf(w)[region].playable_payload?.exits ?? [])
        .flatMap((x) => Object.keys(SIDE_WORDS).map((side) => ({ region, exitId: x.exit_id, side })))),
    'swap-exit-sides': (w) => withRoom(w).flatMap((region) => {
        const ids = (roomsOf(w)[region].playable_payload?.exits ?? []).map((x) => x.exit_id);
        return ids.slice(1).map((exitB) => ({ region, exitA: ids[0], exitB }));
    }),
    'set-key': (w) => [{ key: 'starting_items', value: { ...w.doc.starting_items, [w.p]: [anItem(w)] } },
        { key: 'player_names', value: { [w.p]: 'another player' } }],
    'replace-document': (w) => [{ document: { ...clone(w.doc), game_name: 'another game' } }],
    clear: () => [{}],
};

describe('the page after an edit', () => {
    it('⛔ every op kind has a sample', () => {
        expect(Object.keys(SAMPLES).sort()).toEqual([...RULES_OP_KINDS].sort());
        expect(WORLDS.length, 'premise: several mixes of substrates').toBeGreaterThan(5);
    });

    it.each([...RULES_OP_KINDS])('%s and its Undo: the same page as a full fresh draw', async (kind) => {
        const took = [];
        for (const { f, doc, p, mix } of WORLDS) {
            if (took.length === ENOUGH_WORLDS) break;
            const w = { doc: clone(doc), p };
            const tries = (SAMPLES[kind]?.(w) ?? []).map((args) => ({ op: kind, player: p, ...args }));
            if (!tries.length) continue;
            // eslint-disable-next-line no-await-in-loop
            const panel = await open(w);
            let landed = null;
            for (const op of tries) {
                try { landed = panel._applyOp(op); } catch { landed = null; }
                if (landed?.ok && landed.applied) break;
                landed = null;
            }
            if (!landed) continue;
            took.push(mix);
            expectFresh(panel, `${kind} on ${f}`);
            panel._undo();
            expectFresh(panel, `the undo of ${kind} on ${f}`);
        }
        expect(took.length, `no world took a ${kind}: the sample proves nothing`).toBeGreaterThan(0);
    });
});

/* ── what is drawn ─────────────────────────────────────────────────────── */

/** The most regions among the worlds whose every room opens in an editor (so a refused Edit shows). */
const ONE = WORLDS.filter((w) => Object.values(roomsOf(w)).every((e) => getRegionEditor(e.substrate) && regionRoundTripOf(e.substrate).rt)).reduce((a, b) => (Object.keys(b.doc.regions[b.p]).length > Object.keys(a.doc.regions[a.p]).length ? b : a));
const [A, B] = withRoom(ONE);

describe('which blocks are drawn', () => {
    it('nothing changed: none', async () => {
        const panel = await open(ONE);
        const add = panel.scrollContainer.firstChild;
        expect(await drawnBy(() => panel._render())).toEqual([]);
        expect(panel.scrollContainer.firstChild, 'the button above them loses the focus, as in a full draw').not.toBe(add);
        expect(panel.scrollContainer.firstChild.textContent).toBe(add.textContent);
        expectFresh(panel, 'nothing changed');
    });

    it('one region edited: that one, and that one again on the undo', async () => {
        const panel = await open(ONE);
        const region = having(ONE, 'exits');
        const edit = { op: 'set-exit-field', region, index: 0, field: 'name', value: 'another name' };
        expect(await drawnBy(() => panel._applyOp(edit))).toEqual([region]);
        expect(await drawnBy(() => panel._undo())).toEqual([region]);
    });

    it('⛔ a renamed region: its old neighbours are drawn too, and no picker keeps the old name', async () => {
        const w = WORLDS.find((x) => withRoom(x).some((r) => Object.values(regionsOf(x)).some((o) => o.exits?.some((e) => e.connected_region === r))));
        const from = withRoom(w).find((r) => Object.values(regionsOf(w)).some((o) => o.exits?.some((e) => e.connected_region === r)));
        const panel = await open(w);
        panel._applyOp({ op: 'rename-region', from, to: 'another name' });
        expectFresh(panel, 'rename');
        expect(page(panel)).not.toContain(`"${from}"`);
    });

    it('⛔ a sentence about two regions: the one that was not edited is drawn too', async () => {
        const w = WORLDS.find((x) => withRoom(x, (e) => !!e.grid_cell).length > 1);
        const [a, b] = withRoom(w, (e) => !!e.grid_cell);
        const panel = await open(w);
        // the later region of the two gets the sentence, which names the earlier one
        const entry = { ...roomsOf(w)[a], grid_cell: { ...roomsOf(w)[b].grid_cell } };
        const did = await drawnBy(() => panel._applyOp({ op: 'set-region-sidecar', region: a, entry }));
        expect(did.sort()).toEqual([a, b].sort());
        expectFresh(panel, 'two regions on one cell');
    });

    it('another part of the document changed: all of them, whether a block is known to read it or not', async () => {
        const panel = await open(ONE);
        const did = await drawnBy(() => panel._applyOp({ op: 'set-meta', key: 'game_name', value: 'another game' }));
        expect(did).toEqual(Object.keys(regionsOf(ONE)));
    });

    it('a room editor that registers late is offered', async () => {
        const w = WORLDS.find((x) => withRoom(x, (e) => !getRegionEditor(e.substrate)).length > 0);
        const { substrate } = roomsOf(w)[withRoom(w, (e) => !getRegionEditor(e.substrate))[0]];
        const panel = await open(w);
        regionEditors[substrate] = () => {};
        try {
            panel._render();
            expectFresh(panel, 'a late room editor');
        } finally { delete regionEditors[substrate]; }
    });

    it('a block a person typed in is drawn again, so what they left unapplied goes as it always did', async () => {
        const panel = await open(ONE);
        const block = panel.scrollContainer.children.find((b) => b.dataset.regionName === B);
        const box = block.querySelector('input');
        box.value = 'half a name';
        box.fire('input');
        expect(await drawnBy(() => panel._render())).toEqual([B]);
        expectFresh(panel, 'after typing');
    });

    it('a draw that throws halfway leaves nothing the next draw would keep', async () => {
        const panel = await open(ONE);
        panel._selectedRegion = A;
        panel._render();
        // both A and B are to be drawn now: A is, and B is not
        panel._selectedRegion = B;
        const section = vi.spyOn(ApworldEditorUI.prototype, '_renderExitsSection')
            .mockImplementation((name) => { if (name === B) throw new Error('halfway'); return fakeDocument.createElement('div'); });
        expect(() => panel._render()).toThrow('halfway');
        section.mockRestore();
        expect(await drawnBy(() => panel._render())).toHaveLength(Object.keys(regionsOf(ONE)).length);
        expectFresh(panel, 'after a draw that threw');
    });
});

/* ── what an op is not ─────────────────────────────────────────────────── */

describe('causes that are no edit of a region', () => {
    const key = (region) => `${ONE.p}|${region}`;
    /** `[name, what happens, the blocks it must draw ('all', or the regions)]`, in order on one panel. */
    const CAUSES = [
        ['a message beside a room', (s) => { s._opRowMessage = { sidecar: key(A), text: 'hello', refused: true }; }, [A]],
        ['the message goes', (s) => { s._opRowMessage = null; }, [A]],
        ['a region is selected', (s) => { s._selectedRegion = A; }, [A]],
        ['another one is', (s) => { s._selectedRegion = B; }, [A, B]],
        ['a room\'s JSON opens', (s) => { s._expandedSidecarJson.add(`regions|${key(A)}`); }, [A]],
        ['the schema is gone', (s) => { s.schemaWas = s._rulesSchema; s._rulesSchema = null; }, null],
        ['the schema arrives', (s) => { s._rulesSchema = s.schemaWas; delete s.schemaWas; }, null],
        ['the JSON closes', (s) => { s._expandedSidecarJson.clear(); }, [A]],
        ['Edit is refused', (s) => { s._roomVerdicts.set(key(A), { doc: s.rulesDoc, why: 'it was refused' }); }, [A]],
        ['an edit elsewhere ends that refusal', (s) => s._applyOp({ op: 'add-exit', region: B }), [A, B]],
        ['an undo', (s) => s._undo(), null],
        ['a room was lost', (s) => { s._lostEvents = { doc: s.rulesDoc,
            slots: [{ player: ONE.p, regions: [B], text: 'a loss', kind: 'rooms' }] }; }, [B]],
        ['the warning goes', (s) => { s._lostEvents = null; }, [B]],
        ['the generation form opens', (s) => s._openRegionGeneration(ONE.p, A, roomsOf(ONE)[A].substrate), [A]],
        ['the form closes', (s) => s._closeRegionGeneration(), [A]],
        ['the pipeline panel is missing', () => { vi.spyOn(ApworldEditorUI.prototype, '_panelRefusal').mockReturnValue('not loaded'); }, 'all'],
        ['it is there', () => { ApworldEditorUI.prototype._panelRefusal.mockRestore(); }, 'all'],
        ['a substrate registers again, without its round trip', () => {
            const was = substrateRegistry.get(roomsOf(ONE)[A].substrate);
            const { regionRoundTrip, ...now } = was;
            const [get, getAll] = [substrateRegistry.get, substrateRegistry.getAll].map((f) => f.bind(substrateRegistry));
            vi.spyOn(substrateRegistry, 'get').mockImplementation((id) => (id === was.id ? now : get(id)));
            vi.spyOn(substrateRegistry, 'getAll').mockImplementation(() => getAll().map((e) => (e === was ? now : e)));
        }, 'all'],
        ['and with it', () => { substrateRegistry.getAll.mockRestore(); substrateRegistry.get.mockRestore(); }, 'all'],
        ['⛔ a panel field nobody has listed changes', (s) => { s.someNewField = 1; }, 'all'],
        ['…so does one that is a Set', (s) => { s.someNewField = new Set(); }, 'all'],
        ['⛔ and the Set fills up in place', (s) => { s.someNewField.add(1); }, 'all'],
    ];

    it('each draws the blocks it is about, and the page is the fresh one', async () => {
        const panel = await open(ONE);
        const all = Object.keys(regionsOf(ONE));
        for (const [name, act, expected] of CAUSES) {
            const before = page(panel);
            drawn = [];
            act(panel);
            panel._render();
            const did = new Set(drawn);
            if (expected) expect([...did].sort(), name).toEqual([...(expected === 'all' ? all : expected)].sort());
            if (Array.isArray(expected)) expect(page(panel) !== before, `${name}: premise, it shows`).toBe(true);
            expectFresh(panel, name);
        }
    });

    it('the lists of panel fields name real fields, each once', async () => {
        const listed = [...FIELDS_READ_PER_REGION, ...FIELDS_NOT_READ];
        expect(new Set(listed).size).toBe(listed.length);
        const source = readFileSync(join(ROOT, 'frontend/modules/apworldEditor/apworldEditorUI.js'), 'utf8');
        expect(listed.filter((f) => !source.includes(`this.${f}`))).toEqual([]);
    });
});

/* ── the pickers ───────────────────────────────────────────────────────── */

describe('the name pickers', () => {
    const picker = (panel, region) => panel.scrollContainer.children.find((b) => b.dataset.regionName === region)
        .querySelectorAll('select').find((s) => s.options[0].textContent === '(select destination)');

    it('closed: the shown name and no list; focused or pressed: every region, the same one picked', async () => {
        const names = Object.keys(regionsOf(ONE));
        const region = having(ONE, 'exits');
        const leadsTo = regionsOf(ONE)[region].exits[0].connected_region;
        for (const use of ['focus', 'mousedown']) {
            // eslint-disable-next-line no-await-in-loop
            const panel = await open(ONE);
            const pick = picker(panel, region);
            expect(pick.options.length).toBeLessThanOrEqual(3);
            expect([pick.value, pick.selectedOptions[0].textContent]).toEqual([leadsTo, leadsTo]);
            if (use === 'focus') pick.focus(); else pick.fire(use);
            expect(pick.options.map((o) => o.value)).toEqual(['', ...names]);
            expect(pick.value).toBe(leadsTo);
        }
    });

    it('holds the widest name, so it is as wide closed as open', async () => {
        const widthOf = (names) => Math.max(...names.map((n) => n.length));
        // an exit that leads to a region whose name is NOT the widest
        const narrow = (w) => Object.keys(regionsOf(w)).find((r) => regionsOf(w)[r].exits?.length
            && regionsOf(w)[r].exits[0].connected_region.length < widthOf(Object.keys(regionsOf(w))));
        const w = WORLDS.find(narrow);
        const held = picker(await open(w), narrow(w)).options.slice(1).map((o) => o.value);
        expect(widthOf(held)).toBe(widthOf(Object.keys(regionsOf(w))));
    });

    it('⛔ a name that is gone stays, marked, closed and filled', async () => {
        const w = { p: ONE.p, doc: clone(ONE.doc) };
        const region = having(w, 'exits');
        regionsOf(w)[region].exits[0].connected_region = 'Nowhere';
        const pick = picker(await open(w), region);
        expect(pick.selectedOptions[0].textContent).toBe('Nowhere (missing)');
        pick.focus();
        expect(pick.selectedOptions[0].textContent).toBe('Nowhere (missing)');
        expect(pick.value).toBe('Nowhere');
    });

    it('the rule editors share one list of item names, and it follows the document', async () => {
        const panel = await open(ONE);
        const offered = () => panel._itemList.el.children.map((o) => o.value);
        const names = () => Object.keys(panel.rulesDoc.items[ONE.p]);
        const ids = new Set(panel.scrollContainer.querySelectorAll('input').map((i) => i.getAttribute('list')).filter(Boolean));
        expect([...ids], 'premise: there are item boxes').toEqual([panel._itemList.el.id]);
        expect(offered()).toEqual(names());
        panel._applyOp({ op: 'rename-item', from: names()[0], to: 'another item' });
        expect(offered()).toContain('another item');
        expect(offered()).toEqual(names());
        expect(panel.scrollContainer.querySelectorAll('datalist')).toEqual([]);
    });

    it('the options a full draw makes do not grow with regions × exits', async () => {
        const panel = await open(ONE);
        const count = () => { options = 0; panel._emptyContainer(); panel._render(); return options; };
        const before = count();
        const more = 40;
        for (let i = 0; i < more; i += 1) panel._applyOp({ op: 'add-region' }, { rerender: false });
        const after = count();
        // the new regions have no exits and no rules: whatever they add to the count, they add to other regions' pickers
        expect(after - before, 'a picker holds at most three options, whatever the number of regions').toBeLessThan(more);
    });
});
